import fs from 'node:fs';
import path from 'node:path';
import type { Database } from 'better-sqlite3';
import { startTrackedScheduler, type SchedulerHandle } from '../../lib/scheduler.ts';
import { FILES_DIR } from '../../db/connection.ts';
import { createBackupFile, gzipFile } from '../../lib/backup.ts';
import { HttpError } from '../../lib/validate.ts';
import { decryptSecret, encryptSecret } from '../ai/secretStore.ts';
import { purgeExpiredDeletedDocuments } from '../documentRestoreService.ts';
import { reconcileOwner } from './personalDrive.ts';
import {
  forgetGoogleAccessToken,
  googleAccessToken,
  revokeGoogleToken,
  type GoogleClient,
} from '../email/googleMail.ts';
import {
  createFolder,
  deleteFile,
  downloadFile,
  folderUsable,
  listFolder,
  uploadFile,
} from './driveApi.ts';
import {
  diskFiles,
  FILES_FOLDER_KEY,
  planFileSync,
  planIsEmpty,
  syncDocumentFiles,
  type FileSyncResult,
} from './driveDocuments.ts';

/*
 * Sao luu CSDL va tep tai len ra Google Drive.
 *
 * Moi lan chay: (1) chup CSDL bang db.backup(), nen gzip, day len thu muc
 * `database/` va xoa ban cu vuot so luong giu lai; (2) dong bo tep tai len
 * (driveDocuments.ts): tep MOI len Drive, xep theo nguoi tai len / khach hang. Tep
 * tai len dat ten khong bao gio ghi de nen chi can biet "ten nay da len chua" (bang
 * drive_backup_files) — khong can so sanh noi dung.
 *
 * Tu v78, phan (2) con chay rieng NGAY sau khi tai len (`requestDriveFileSync`) va o
 * moi lan quet lich 5 phut, khong doi toi ky sao luu CSDL.
 *
 * Xoa tep o CRM (thung rac, mat tren dia) KHONG lan sang Drive. Ngoai le duy nhat: tai
 * lieu da bi xoa VINH VIEN qua 30 ngay thi ban sao cua no bi don (v78).
 */

interface DriveSettingsRow {
  id: 1;
  enabled: number;
  google_client_id: string;
  google_client_secret_ciphertext: string;
  google_client_secret_iv: string;
  google_client_secret_tag: string;
  google_refresh_token_ciphertext: string;
  google_refresh_token_iv: string;
  google_refresh_token_tag: string;
  google_account: string;
  root_folder_id: string;
  db_folder_id: string;
  files_folder_id: string;
  interval_hours: number;
  keep_db_count: number;
  next_run_at: string | null;
  last_run_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  last_db_name: string | null;
  last_db_size: number | null;
  last_files_uploaded: number | null;
  last_files_failed: number | null;
}

export interface DriveBackupConfig {
  enabled: boolean;
  interval_hours: number;
  keep_db_count: number;
  google_client_id: string;
  has_google_client_secret: boolean;
  google_account: string;
  connected: boolean;
  /** Bat va da dang nhap — du dieu kien tu chay theo lich. */
  ready: boolean;
  folder_url: string | null;
  next_run_at: string | null;
  last_run_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  last_db_name: string | null;
  last_db_size: number | null;
  last_files_uploaded: number | null;
  last_files_failed: number | null;
  running: boolean;
  /** Ket qua lan khoi phuc gan nhat — chi nam trong bo nho, mat khi khoi dong lai. */
  last_restore: (RestoreResult & { at: string }) | null;
  /** Tep da len Drive / tep tren dia chua len / tep CRM can ma khong con tren dia. */
  tracked_files: number;
  pending_files: number;
  missing_on_disk: number;
  missing_restorable: number;
  /** Muc Email da co Client ID + Secret — dung lai duoc bang mot cu bam. */
  email_client_available: boolean;
}

export interface DriveBackupUpdate {
  enabled?: boolean;
  intervalHours?: number;
  keepDbCount?: number;
  googleClientId?: string;
  googleClientSecret?: string;
  copyClientFromEmail?: boolean;
}

function row(db: Database): DriveSettingsRow {
  return db.prepare('SELECT * FROM drive_backup_settings WHERE id = 1').get() as DriveSettingsRow;
}

function clientOf(config: DriveSettingsRow): GoogleClient {
  return {
    clientId: config.google_client_id,
    clientSecret: decryptSecret({
      ciphertext: config.google_client_secret_ciphertext,
      iv: config.google_client_secret_iv,
      tag: config.google_client_secret_tag,
    }),
  };
}

function refreshTokenOf(config: DriveSettingsRow): string {
  return decryptSecret({
    ciphertext: config.google_refresh_token_ciphertext,
    iv: config.google_refresh_token_iv,
    tag: config.google_refresh_token_tag,
  });
}

/** Client ID + Secret da khai bao — du de mo trang dang nhap Google. */
export function driveClientOf(db: Database): GoogleClient | null {
  const client = clientOf(row(db));
  return client.clientId && client.clientSecret ? client : null;
}

/* ---------- Trang thai tren dia ---------- */

/** Ten tep ma CSDL tham chieu nhung khong con tren dia. */
function missingStoredNames(db: Database): string[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT stored_name FROM documents
        WHERE stored_name IS NOT NULL AND stored_name <> '' AND storage = 'server'`
    )
    .all() as { stored_name: string }[];
  return rows
    .map((r) => r.stored_name)
    .filter((name) => !fs.existsSync(path.join(FILES_DIR, name)));
}

export function getDriveBackupConfig(db: Database): DriveBackupConfig {
  const config = row(db);
  const tracked = new Set(
    (
      db.prepare('SELECT stored_name FROM drive_backup_files').all() as { stored_name: string }[]
    ).map((r) => r.stored_name)
  );
  const missing = missingStoredNames(db);
  const connected = Boolean(config.google_account && refreshTokenOf(config));
  const emailClient = db
    .prepare(
      `SELECT google_client_id AS id, google_client_secret_ciphertext AS secret
         FROM email_settings WHERE id = 1`
    )
    .get() as { id: string; secret: string } | undefined;

  return {
    enabled: Boolean(config.enabled),
    interval_hours: config.interval_hours,
    keep_db_count: config.keep_db_count,
    google_client_id: config.google_client_id,
    has_google_client_secret: Boolean(config.google_client_secret_ciphertext),
    google_account: config.google_account,
    connected,
    ready: Boolean(config.enabled) && connected,
    folder_url: config.root_folder_id
      ? `https://drive.google.com/drive/folders/${config.root_folder_id}`
      : null,
    next_run_at: config.next_run_at,
    last_run_at: config.last_run_at,
    last_success_at: config.last_success_at,
    last_error: config.last_error,
    last_db_name: config.last_db_name,
    last_db_size: config.last_db_size,
    last_files_uploaded: config.last_files_uploaded,
    last_files_failed: config.last_files_failed,
    running,
    last_restore: lastRestore,
    tracked_files: tracked.size,
    pending_files: diskFiles().filter((name) => !tracked.has(name)).length,
    missing_on_disk: missing.length,
    missing_restorable: missing.filter((name) => tracked.has(name)).length,
    email_client_available: Boolean(emailClient?.id && emailClient.secret),
  };
}

/* ---------- Cau hinh va ket noi ---------- */

export function updateDriveBackupConfig(db: Database, update: DriveBackupUpdate): void {
  const current = row(db);

  let clientId = current.google_client_id;
  let secret = {
    ciphertext: current.google_client_secret_ciphertext,
    iv: current.google_client_secret_iv,
    tag: current.google_client_secret_tag,
  };
  if (update.copyClientFromEmail) {
    const email = db
      .prepare(
        `SELECT google_client_id, google_client_secret_ciphertext AS c,
                google_client_secret_iv AS i, google_client_secret_tag AS t
           FROM email_settings WHERE id = 1`
      )
      .get() as { google_client_id: string; c: string; i: string; t: string };
    if (!email.google_client_id || !email.c) {
      throw new HttpError(400, 'Mục Email chưa có Client ID / Client Secret để dùng lại');
    }
    /* Sao chep nguyen khoi da ma hoa: cung khoa cai dat nen giai ma duoc, va gia
       tri ro khong di qua bo nho cua route. */
    clientId = email.google_client_id;
    secret = { ciphertext: email.c, iv: email.i, tag: email.t };
  }
  if (update.googleClientId !== undefined) clientId = update.googleClientId.trim();
  if (update.googleClientSecret) secret = encryptSecret(update.googleClientSecret.trim());

  /* Token gan voi OAuth client da cap no, va voi Drive thi con nghiem trong hon:
     `drive.file` chi cho thay tep do CHINH client do tao. Doi client la mat quyen
     voi moi tep cu — bo thu muc / theo doi cu, de lan sau tao lai tu dau thay vi
     tin rang chung con do. */
  const clientChanged =
    clientId !== current.google_client_id ||
    secret.ciphertext !== current.google_client_secret_ciphertext;

  db.prepare(
    `UPDATE drive_backup_settings
        SET enabled = ?, interval_hours = ?, keep_db_count = ?,
            google_client_id = ?, google_client_secret_ciphertext = ?,
            google_client_secret_iv = ?, google_client_secret_tag = ?,
            updated_at = datetime('now','localtime')
      WHERE id = 1`
  ).run(
    update.enabled === undefined ? current.enabled : update.enabled ? 1 : 0,
    update.intervalHours ?? current.interval_hours,
    update.keepDbCount ?? current.keep_db_count,
    clientId,
    secret.ciphertext,
    secret.iv,
    secret.tag
  );

  if (clientChanged && current.google_account) clearConnection(db, { forgetFolders: true });
}

/** Luu ket qua dang nhap Google. Tu bat sao luu; ban dau tien chay o lan quet ke tiep. */
export function saveDriveConnection(
  db: Database,
  connection: { refreshToken: string; account: string }
): void {
  const current = row(db);
  const token = encryptSecret(connection.refreshToken);
  /* Doi sang tai khoan Google khac: thu muc va tep cu nam o Drive cua nguoi kia. */
  if (current.google_account && current.google_account !== connection.account) {
    clearConnection(db, { forgetFolders: true });
  }
  db.prepare(
    `UPDATE drive_backup_settings
        SET enabled = 1, google_account = ?, last_error = NULL, next_run_at = NULL,
            google_refresh_token_ciphertext = ?, google_refresh_token_iv = ?,
            google_refresh_token_tag = ?, updated_at = datetime('now','localtime')
      WHERE id = 1`
  ).run(connection.account, token.ciphertext, token.iv, token.tag);
}

function clearConnection(db: Database, options: { forgetFolders: boolean }): void {
  const token = refreshTokenOf(row(db));
  db.prepare(
    `UPDATE drive_backup_settings
        SET enabled = 0, google_account = '', google_refresh_token_ciphertext = '',
            google_refresh_token_iv = '', google_refresh_token_tag = '',
            updated_at = datetime('now','localtime')
      WHERE id = 1`
  ).run();
  if (options.forgetFolders) forgetFolders(db);
  forgetGoogleAccessToken(token || undefined);
}

function forgetFolders(db: Database): void {
  db.prepare(
    `UPDATE drive_backup_settings
        SET root_folder_id = '', db_folder_id = '', files_folder_id = ''
      WHERE id = 1`
  ).run();
  db.prepare('DELETE FROM drive_backup_files').run();
  db.prepare('DELETE FROM drive_backup_folders').run();
}

/** Ngat ket noi: xoa token o day va thu hoi no phia Google. Tep tren Drive van nguyen. */
export async function disconnectDrive(db: Database): Promise<void> {
  const token = refreshTokenOf(row(db));
  clearConnection(db, { forgetFolders: false });
  if (token) await revokeGoogleToken(token);
}

export function setDriveLastError(db: Database, message: string | null): void {
  db.prepare('UPDATE drive_backup_settings SET last_error = ? WHERE id = 1').run(message);
}

/* ---------- Chay sao luu ---------- */

let running = false;
let lastRestore: (RestoreResult & { at: string }) | null = null;

const ROOT_FOLDER_NAME = 'WorkFlow CRM — Sao lưu';

async function accessToken(config: DriveSettingsRow): Promise<string> {
  const refreshToken = refreshTokenOf(config);
  const client = clientOf(config);
  if (!config.google_account || !refreshToken || !client.clientSecret) {
    throw new HttpError(400, 'Chưa đăng nhập tài khoản Google cho sao lưu Drive');
  }
  return googleAccessToken(client, refreshToken);
}

/** Dam bao ba thu muc con ton tai; tao lai cai nao bi xoa tren Drive. */
async function ensureFolders(
  db: Database,
  token: string
): Promise<{ root: string; dbFolder: string; filesFolder: string }> {
  const config = row(db);
  let { root_folder_id: root, db_folder_id: dbFolder, files_folder_id: filesFolder } = config;

  if (root && !(await folderUsable(token, root))) {
    /* Thu muc goc bi xoa: moi thu ben trong cung mat — theo doi cu khong con dung. */
    root = dbFolder = filesFolder = '';
    db.prepare('DELETE FROM drive_backup_files').run();
    db.prepare('DELETE FROM drive_backup_folders').run();
  }
  if (!root) root = await createFolder(token, ROOT_FOLDER_NAME);
  if (dbFolder && !(await folderUsable(token, dbFolder))) dbFolder = '';
  if (!dbFolder) dbFolder = await createFolder(token, 'database', root);
  if (filesFolder && !(await folderUsable(token, filesFolder))) {
    filesFolder = '';
    /* Chi tep nam trong `files/` (cau truc cu, hoac tep khong thuoc tai lieu nao). */
    db.prepare(`DELETE FROM drive_backup_files WHERE folder_key IS NULL OR folder_key = ?`).run(
      FILES_FOLDER_KEY
    );
  }
  if (!filesFolder) filesFolder = await createFolder(token, 'files', root);

  db.prepare(
    `UPDATE drive_backup_settings
        SET root_folder_id = ?, db_folder_id = ?, files_folder_id = ? WHERE id = 1`
  ).run(root, dbFolder, filesFolder);
  return { root, dbFolder, filesFolder };
}

export interface DriveBackupResult {
  dbName: string;
  dbSize: number;
  filesUploaded: number;
  filesFailed: number;
  errors: string[];
}

async function backupDatabase(
  db: Database,
  token: string,
  dbFolder: string
): Promise<{ name: string; size: number }> {
  const snapshot = await createBackupFile(db, { temporary: true });
  const compressed = `${snapshot.path}.gz`;
  try {
    await gzipFile(snapshot.path);
    const name = `${snapshot.name}.gz`;
    await uploadFile(token, {
      filePath: compressed,
      name,
      parentId: dbFolder,
      mime: 'application/gzip',
      description:
        'Bản sao lưu CSDL WorkFlow (SQLite, nén gzip). Giải nén rồi đổi tên thành app.db.',
    });
    return { name, size: fs.statSync(compressed).size };
  } finally {
    /* Ban chup tam chi sinh ra de day len Drive — de lai thi moi dem sao luu
       them mot tep vao danh sach "Sao luu" o Cai dat va an dung luong o. */
    fs.rmSync(snapshot.path, { force: true });
    fs.rmSync(compressed, { force: true });
  }
}

async function pruneDatabaseBackups(token: string, dbFolder: string, keep: number): Promise<void> {
  const backups = (await listFolder(token, dbFolder)).filter((f) =>
    /^app-.*\.db\.gz$/.test(f.name)
  );
  for (const old of backups.slice(keep)) await deleteFile(token, old.id);
}

/**
 * Chay mot lan sao luu. Ban sao CSDL la phan quan trong nhat: loi o do la that bai
 * ca lan chay. Loi tung tep thi gom lai va bao, vi mot tep hong khong duoc chan
 * ban sao CSDL cua ngay hom do.
 */
export async function runDriveBackup(db: Database): Promise<DriveBackupResult> {
  if (running) throw new HttpError(409, 'Đang có một lần sao lưu lên Drive chạy — chờ nó xong.');
  running = true;
  try {
    const config = row(db);
    const token = await accessToken(config);
    const { root, dbFolder, filesFolder } = await ensureFolders(db, token);

    const database = await backupDatabase(db, token, dbFolder);
    try {
      await pruneDatabaseBackups(token, dbFolder, config.keep_db_count);
    } catch (error) {
      /* Don dep that bai khong lam mat ban sao vua tao. */
      console.warn('[drive-backup] Khong don duoc ban sao CSDL cu:', error);
    }
    const files = await syncDocumentFiles(db, token, { root, files: filesFolder });

    db.prepare(
      `UPDATE drive_backup_settings
          SET last_success_at = datetime('now','localtime'), last_db_name = ?, last_db_size = ?,
              last_files_uploaded = ?, last_files_failed = ?
        WHERE id = 1`
    ).run(database.name, database.size, files.uploaded, files.failed);

    return {
      dbName: database.name,
      dbSize: database.size,
      filesUploaded: files.uploaded,
      filesFailed: files.failed,
      errors: files.errors,
    };
  } finally {
    running = false;
    if (syncAgain) requestDriveFileSync(db);
  }
}

/* ---------- Dong bo tep giua cac ky sao luu ---------- */

let syncAgain = false;
let syncTimer: NodeJS.Timeout | null = null;
/** Cho bao lau sau lan tai len cuoi moi day len — gom ca loat tai len vao mot lan chay. */
export const fileSyncDelay = { ms: 5_000 };

function readyToSync(config: DriveSettingsRow): boolean {
  return Boolean(config.enabled && config.google_account && refreshTokenOf(config));
}

/** Sao luu Drive cua quan tri dang bat va da dang nhap — dieu kien cua Drive ca nhan (v79). */
export function driveBackupReady(db: Database): boolean {
  return readyToSync(row(db));
}

/**
 * Chi dong bo tep (khong chup CSDL). Khong co viec gi thi khong goi Drive lan nao — chay
 * moi 5 phut van re. Tra ve null khi khong chay (dang ban / chua san sang / khong co viec).
 */
export async function runDriveFileSync(db: Database): Promise<FileSyncResult | null> {
  const config = row(db);
  if (!readyToSync(config)) return null;
  if (running) {
    syncAgain = true;
    return null;
  }
  const plan = planFileSync(db);
  if (planIsEmpty(plan)) return null;
  running = true;
  syncAgain = false;
  try {
    const token = await accessToken(config);
    const { root, filesFolder } = await ensureFolders(db, token);
    const result = await syncDocumentFiles(db, token, { root, files: filesFolder });
    if (result.failed > 0) {
      setDriveLastError(db, `${result.failed} tệp chưa sao lưu được: ${result.errors.join('; ')}`);
    }
    return result;
  } catch (error) {
    setDriveLastError(db, error instanceof Error ? error.message : 'Lỗi không xác định');
    throw error;
  } finally {
    running = false;
    if (syncAgain) requestDriveFileSync(db);
  }
}

/**
 * Hen mot lan dong bo tep sau `fileSyncDelay` — goi sau moi thao tac lam tep doi cho
 * (tai len, gan khach hang khac, xoa vinh vien). Goi nhieu lan lien tiep chi chay mot lan.
 */
export function requestDriveFileSync(db: Database): void {
  if (!readyToSync(row(db))) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    runDriveFileSync(db).catch((error: unknown) =>
      console.warn('[drive-backup] Dong bo tep len Drive that bai:', error)
    );
  }, fileSyncDelay.ms);
  syncTimer.unref();
}

/** Huy lan dong bo dang hen (dong may chu / ket thuc test). */
export function cancelDriveFileSync(): void {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = null;
}

/**
 * Chay va ghi ket qua vao cau hinh — cho ca nut "Sao luu ngay" lan lich dinh ky.
 * Luon doi lich ke ca khi loi (giong sao luu Telegram) de loi dai han khong thanh
 * vong lap thu lai moi lan quet.
 */
export async function runAndRecordDriveBackup(db: Database): Promise<DriveBackupResult> {
  try {
    const result = await runDriveBackup(db);
    setDriveLastError(
      db,
      result.filesFailed > 0
        ? `${result.filesFailed} tệp chưa sao lưu được: ${result.errors.join('; ')}`
        : null
    );
    return result;
  } catch (error) {
    /* 409 "dang chay" khong phai loi cua lan chay nay — dung ghi de len ket qua cua lan dang chay. */
    if (!(error instanceof HttpError && error.status === 409)) {
      setDriveLastError(db, error instanceof Error ? error.message : 'Lỗi không xác định');
    }
    throw error;
  } finally {
    db.prepare(
      `UPDATE drive_backup_settings
          SET last_run_at = datetime('now','localtime'),
              next_run_at = datetime('now','localtime', '+' || interval_hours || ' hours')
        WHERE id = 1`
    ).run();
  }
}

/* ---------- Khoi phuc tep thieu ---------- */

export interface RestoreResult {
  restored: number;
  failed: number;
  /** Tep CSDL can nhung chua tung len Drive — khong co gi de khoi phuc. */
  notBackedUp: number;
}

/**
 * Tai ve cac tep CSDL tham chieu nhung da mat khoi dia (xoa nham, hong o).
 *
 * Chi THEM tep, khong bao gio ghi de tep dang co. Khoi phuc CSDL thi KHONG lam o
 * day: thay `app.db` dang mo bang mot ban cu tu giao dien web de mat du lieu cua
 * moi nguoi ke tu ban sao do. Cach khoi phuc CSDL duoc ghi o README.
 */
export async function restoreMissingFiles(db: Database): Promise<RestoreResult> {
  if (running) throw new HttpError(409, 'Đang có một lần sao lưu lên Drive chạy — chờ nó xong.');
  running = true;
  try {
    const token = await accessToken(row(db));
    const tracked = db.prepare(
      'SELECT drive_file_id FROM drive_backup_files WHERE stored_name = ?'
    );

    const result: RestoreResult = { restored: 0, failed: 0, notBackedUp: 0 };
    lastRestore = null;
    for (const name of missingStoredNames(db)) {
      /* Ten phai la ten tep tran, khong co duong dan — chan viec mot dong CSDL
         bi sua tay tro `../` ra ngoai thu muc tep. */
      if (name !== path.basename(name)) continue;
      const found = tracked.get(name) as { drive_file_id: string } | undefined;
      if (!found) {
        result.notBackedUp += 1;
        continue;
      }
      try {
        await downloadFile(token, found.drive_file_id, path.join(FILES_DIR, name));
        result.restored += 1;
      } catch (error) {
        result.failed += 1;
        console.warn(`[drive-backup] Khong khoi phuc duoc ${name}:`, error);
      }
    }
    lastRestore = { ...result, at: new Date().toISOString() };
    return result;
  } finally {
    running = false;
  }
}

/* ---------- Lich chay ---------- */

export async function runDueDriveBackupCheck(db: Database): Promise<void> {
  /* Chi CSDL — chay ca khi chua ket noi Drive, de tai lieu da xoa khong nam lai mai. */
  purgeExpiredDeletedDocuments(db);
  if (running) return;
  const config = row(db);
  if (!config.enabled) return;
  const due = db
    .prepare(
      `SELECT 1 FROM drive_backup_settings
        WHERE id = 1 AND (next_run_at IS NULL OR next_run_at <= datetime('now','localtime'))`
    )
    .get();
  if (!config.google_account || !refreshTokenOf(config)) return;
  /* Drive ca nhan (v79): chu tep ngat ket noi / bi khoa thi tai lieu da chia se ve may chu. */
  await reconcileOwner(db).catch((error: unknown) =>
    console.error('[personal-drive] Doi chieu tai lieu tren Drive ca nhan that bai:', error)
  );
  if (!due) {
    /* Chua den ky sao luu CSDL: van quet bu tep (tai len truoc khi ket noi, lan dong
       bo ngay sau tai len bi loi...). */
    await runDriveFileSync(db).catch((error: unknown) =>
      console.error('[drive-backup] Quet bu tep len Drive that bai:', error)
    );
    return;
  }

  try {
    await runAndRecordDriveBackup(db);
  } catch (error) {
    console.error('[drive-backup] Sao luu dinh ky len Drive that bai:', error);
  }
}

let scheduler: SchedulerHandle | null = null;

export function startDriveBackupScheduler(db: Database) {
  if (scheduler) return scheduler;
  scheduler = startTrackedScheduler({
    intervalMs: 5 * 60_000,
    initialDelayMs: 30_000,
    job: () => runDueDriveBackupCheck(db),
    onError: (error) => console.error('[drive-backup] Quet lich loi:', error),
  });
  return scheduler;
}

/* ---------- Ban sao cua mot tep ---------- */

/** Id tep tren Drive cua mot ten luu tru — null khi chua (hoac khong con) sao luu. */
export function backupFileId(db: Database, storedName: string): string | null {
  const found = db
    .prepare(`SELECT drive_file_id FROM drive_backup_files WHERE stored_name = ?`)
    .get(storedName) as { drive_file_id: string } | undefined;
  return found?.drive_file_id ?? null;
}

/** Tai ban sao cua MOT tep ve dia (khoi phuc tai lieu da xoa vinh vien). */
export async function downloadBackupCopy(
  db: Database,
  storedName: string,
  destination: string
): Promise<void> {
  const fileId = backupFileId(db, storedName);
  if (!fileId) throw new HttpError(409, 'Tệp này không có bản sao lưu trên Google Drive');
  const token = await accessToken(row(db));
  await downloadFile(token, fileId, destination);
}
