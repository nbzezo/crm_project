import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Database } from 'better-sqlite3';
import type { NextFunction, Response } from 'express';
import { FILES_DIR } from '../../db/connection.ts';
import { storedFilePath } from '../../lib/storedFile.ts';
import { HttpError } from '../../lib/validate.ts';
import { decryptSecret, encryptSecret } from '../ai/secretStore.ts';
import {
  forgetGoogleAccessToken,
  googleAccessToken,
  revokeGoogleToken,
} from '../email/googleMail.ts';
import {
  createFolder,
  deleteFile,
  downloadFile,
  folderUsable,
  moveFile,
  uploadFile,
} from './driveApi.ts';
import {
  backupFileId,
  downloadBackupCopy,
  driveBackupReady,
  driveClientOf,
  requestDriveFileSync,
} from './driveBackup.ts';
import { customerFolderName } from './driveDocuments.ts';

/*
 * Tai lieu luu tren Google Drive CA NHAN cua nguoi tai len (v79, 1.49.0).
 *
 * - Chi NGUOI TAI LEN chuyen duoc tep cua minh len Drive cua minh. Chuyen xong, kiem kich
 *   thuoc + ma bam MD5 khop roi moi xoa ban tren may chu.
 * - Chi chuyen khi tep DA co ban sao tren Drive cua quan tri (sao luu, v78): ban sao do la
 *   luoi an toan khi Drive ca nhan khong doc duoc nua. Nguoi dung khong duoc biet no ton tai.
 * - Moi cho doc tep di qua `openDocumentFile`: may chu -> Drive ca nhan (token cua chu tep)
 *   -> ban sao luu (lang le, danh dau `personal_drive_missing_at` de bao quan tri).
 * - Tai lieu DA CHIA SE ma chu tep khong con doc duoc (ngat ket noi, bi khoa, tep mat) thi
 *   tu dua ve may chu tu ban sao luu. Tai lieu rieng tu thi de nguyen; nguoi co quyen xem
 *   bam "Khoi phuc tai lieu" de dua ve.
 */

export const PERSONAL_ROOT_NAME = 'WorkFlow CRM';

interface AccountRow {
  user_id: number;
  google_account: string;
  refresh_token_ciphertext: string;
  refresh_token_iv: string;
  refresh_token_tag: string;
  root_folder_id: string;
}

export interface PersonalDocument {
  id: number;
  name: string;
  file_name: string;
  stored_name: string;
  mime: string | null;
  size: number;
  customer_id: number | null;
  owner_contact_id: number | null;
  storage: 'server' | 'personal';
  personal_drive_user_id: number | null;
  personal_drive_file_id: string | null;
  personal_drive_missing_at: string | null;
}

function account(db: Database, userId: number): AccountRow | undefined {
  return db.prepare(`SELECT * FROM user_drive_accounts WHERE user_id = ?`).get(userId) as
    AccountRow | undefined;
}

function refreshTokenOf(row: AccountRow): string {
  return decryptSecret({
    ciphertext: row.refresh_token_ciphertext,
    iv: row.refresh_token_iv,
    tag: row.refresh_token_tag,
  });
}

/* ---------- Trang thai va ket noi ---------- */

export interface PersonalDriveStatus {
  /** Quan tri da bat sao luu Drive — dieu kien de dung Drive ca nhan. */
  available: boolean;
  connected: boolean;
  google_account: string;
  folder_url: string | null;
  documents: number;
}

export function personalDriveAvailable(db: Database): boolean {
  return Boolean(driveClientOf(db)) && driveBackupReady(db);
}

export function personalDriveStatus(db: Database, userId: number): PersonalDriveStatus {
  const row = account(db, userId);
  const count = db
    .prepare(
      `SELECT COUNT(*) AS n FROM documents
        WHERE storage = 'personal' AND personal_drive_user_id = ? AND deleted_at IS NULL`
    )
    .get(userId) as { n: number };
  return {
    available: personalDriveAvailable(db),
    connected: Boolean(row),
    google_account: row?.google_account ?? '',
    folder_url: row?.root_folder_id
      ? `https://drive.google.com/drive/folders/${row.root_folder_id}`
      : null,
    documents: count.n,
  };
}

export function saveUserDriveConnection(
  db: Database,
  userId: number,
  connection: { refreshToken: string; account: string }
): void {
  const current = account(db, userId);
  const token = encryptSecret(connection.refreshToken);
  /* Doi sang tai khoan Google khac: thu muc cu nam o Drive cua tai khoan kia. */
  if (current && current.google_account !== connection.account) {
    db.prepare(`DELETE FROM user_drive_folders WHERE user_id = ?`).run(userId);
  }
  db.prepare(
    `INSERT INTO user_drive_accounts
       (user_id, google_account, refresh_token_ciphertext, refresh_token_iv, refresh_token_tag,
        root_folder_id)
     VALUES (?, ?, ?, ?, ?, '')
     ON CONFLICT(user_id) DO UPDATE SET
       google_account = excluded.google_account,
       refresh_token_ciphertext = excluded.refresh_token_ciphertext,
       refresh_token_iv = excluded.refresh_token_iv,
       refresh_token_tag = excluded.refresh_token_tag,
       root_folder_id = CASE WHEN user_drive_accounts.google_account = excluded.google_account
                             THEN user_drive_accounts.root_folder_id ELSE '' END,
       connected_at = datetime('now','localtime')`
  ).run(userId, connection.account, token.ciphertext, token.iv, token.tag);
  /* Ket noi lai cung tai khoan: tep cu doc duoc tro lai. */
  db.prepare(
    `UPDATE documents SET personal_drive_missing_at = NULL
      WHERE storage = 'personal' AND personal_drive_user_id = ?`
  ).run(userId);
}

/**
 * Ngat ket noi: tai lieu da chia se ve may chu ngay (tu ban sao luu), tai lieu rieng tu
 * danh dau "khong doc duoc". Tep tren Drive ca nhan giu nguyen.
 */
export async function disconnectUserDrive(
  db: Database,
  userId: number
): Promise<{ returned: number }> {
  const row = account(db, userId);
  if (!row) throw new HttpError(400, 'Chưa kết nối Google Drive');
  const token = refreshTokenOf(row);
  db.prepare(`DELETE FROM user_drive_accounts WHERE user_id = ?`).run(userId);
  forgetGoogleAccessToken(token || undefined);
  if (token) await revokeGoogleToken(token);
  const result = await reconcileOwner(db, userId);
  return { returned: result.returned };
}

async function userToken(db: Database, userId: number): Promise<string> {
  const row = account(db, userId);
  const client = driveClientOf(db);
  if (!row || !client) throw new HttpError(400, 'Chưa kết nối Google Drive cá nhân');
  return googleAccessToken(client, refreshTokenOf(row));
}

/* ---------- Thu muc trong Drive ca nhan ---------- */

async function ensureRoot(db: Database, userId: number, token: string): Promise<string> {
  const row = account(db, userId);
  let root = row?.root_folder_id ?? '';
  if (root && !(await folderUsable(token, root))) {
    root = '';
    db.prepare(`DELETE FROM user_drive_folders WHERE user_id = ?`).run(userId);
  }
  if (!root) {
    root = await createFolder(token, PERSONAL_ROOT_NAME);
    db.prepare(`UPDATE user_drive_accounts SET root_folder_id = ? WHERE user_id = ?`).run(
      root,
      userId
    );
  }
  return root;
}

async function customerFolder(
  db: Database,
  userId: number,
  token: string,
  customerId: number | null
): Promise<string> {
  const root = await ensureRoot(db, userId, token);
  const customer = customerId
    ? (db.prepare(`SELECT name, tax_code FROM customers WHERE id = ?`).get(customerId) as
        { name: string; tax_code: string | null } | undefined)
    : undefined;
  const key = `c:${customer ? customerId : 0}`;
  const name = customerFolderName({
    customer_id: customer ? customerId : null,
    customer_name: customer?.name ?? null,
    tax_code: customer?.tax_code ?? null,
  });
  const cached = db
    .prepare(`SELECT drive_folder_id FROM user_drive_folders WHERE user_id = ? AND folder_key = ?`)
    .get(userId, key) as { drive_folder_id: string } | undefined;
  if (cached && (await folderUsable(token, cached.drive_folder_id))) return cached.drive_folder_id;
  const id = await createFolder(token, name, root);
  db.prepare(
    `INSERT OR REPLACE INTO user_drive_folders (user_id, folder_key, drive_folder_id, name)
     VALUES (?, ?, ?, ?)`
  ).run(userId, key, id, name);
  return id;
}

/* ---------- Chuyen len / dua ve ---------- */

function loadDocument(db: Database, id: number): PersonalDocument {
  const doc = db.prepare(`SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL`).get(id) as
    PersonalDocument | undefined;
  if (!doc) throw new HttpError(404, 'Không tìm thấy tài liệu');
  return doc;
}

function md5(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('md5');
    fs.createReadStream(filePath)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });
}

/**
 * Chuyen MOT tai lieu len Drive ca nhan cua nguoi tai len. `actor` phai la chinh nguoi do
 * (routes da kiem quyen xem; o day kiem quyen SO HUU).
 */
export async function moveToPersonalDrive(
  db: Database,
  documentId: number,
  actor: { userId: number; contactId: number | null }
): Promise<void> {
  const doc = loadDocument(db, documentId);
  if (actor.contactId == null || doc.owner_contact_id !== actor.contactId) {
    throw new HttpError(403, 'Chỉ người tải tệp lên mới chuyển được tệp này lên Drive của mình');
  }
  if (doc.storage === 'personal') return;
  if (!personalDriveAvailable(db)) {
    throw new HttpError(409, 'Quản trị viên chưa bật lưu trữ Google Drive cho CRM');
  }
  if (!account(db, actor.userId)) {
    throw new HttpError(400, 'Hãy kết nối Google Drive của bạn trong Cài đặt → Tài khoản trước');
  }
  const local = storedFilePath(doc.stored_name);
  if (!fs.existsSync(local)) throw new HttpError(404, 'Tệp không còn trên máy chủ');
  if (!backupFileId(db, doc.stored_name)) {
    /* Ban sao luu chua kip len (vua tai len): nhac chay ngay, bao nguoi dung thu lai. */
    requestDriveFileSync(db);
    throw new HttpError(409, 'Tệp vừa tải lên đang được xử lý — thử lại sau ít phút.');
  }

  const token = await userToken(db, actor.userId);
  const parent = await customerFolder(db, actor.userId, token, doc.customer_id);
  const created = await uploadFile(token, {
    filePath: local,
    name: doc.file_name || doc.name,
    parentId: parent,
    mime: doc.mime ?? undefined,
    description: 'Tệp tài liệu của WorkFlow CRM.',
  });
  const size = fs.statSync(local).size;
  const hash = await md5(local);
  const sizeOk = created.size === undefined || Number(created.size) === size;
  const hashOk = !created.md5Checksum || created.md5Checksum === hash;
  if (!sizeOk || !hashOk) {
    await deleteFile(token, created.id).catch(() => undefined);
    throw new HttpError(
      502,
      'Tệp trên Google Drive không khớp với bản gốc — chưa chuyển, hãy thử lại.'
    );
  }

  const updated = db
    .prepare(
      `UPDATE documents
          SET storage = 'personal', personal_drive_user_id = ?, personal_drive_file_id = ?,
              personal_drive_link = ?, personal_drive_missing_at = NULL,
              updated_at = datetime('now','localtime')
        WHERE id = ? AND storage = 'server' AND deleted_at IS NULL`
    )
    .run(
      actor.userId,
      created.id,
      created.webViewLink ?? `https://drive.google.com/file/d/${created.id}/view`,
      documentId
    );
  if (updated.changes === 0) {
    /* Bi xoa / chuyen giua chung: bo ban vua tai len, giu tep may chu. */
    await deleteFile(token, created.id).catch(() => undefined);
    return;
  }
  fs.rmSync(local, { force: true });
}

/**
 * Dua tai lieu ve may chu. `source`:
 *  - 'personal': chu tep bam "Đưa về máy chủ" — lay tu Drive ca nhan (hong thi lay ban sao
 *    luu), roi xoa ban tren Drive ca nhan.
 *  - 'backup': tu dong / nguoi co quyen xem bam "Khôi phục tài liệu" — lay tu ban sao luu,
 *    KHONG dong toi Drive ca nhan cua nguoi khac.
 */
export async function returnToServer(
  db: Database,
  documentId: number,
  source: 'personal' | 'backup'
): Promise<void> {
  const doc = loadDocument(db, documentId);
  if (doc.storage !== 'personal') return;
  const target = storedFilePath(doc.stored_name);
  let removeFrom: { token: string; fileId: string } | null = null;

  if (!fs.existsSync(target)) {
    let fetched = false;
    if (source === 'personal' && doc.personal_drive_user_id && doc.personal_drive_file_id) {
      try {
        const token = await userToken(db, doc.personal_drive_user_id);
        await downloadFile(token, doc.personal_drive_file_id, target);
        removeFrom = { token, fileId: doc.personal_drive_file_id };
        fetched = true;
      } catch (error) {
        console.warn(
          `[personal-drive] Khong lay duoc tai lieu ${documentId} tu Drive ca nhan:`,
          error
        );
      }
    }
    if (!fetched) await downloadBackupCopy(db, doc.stored_name, target);
  }

  db.prepare(
    `UPDATE documents
        SET storage = 'server', personal_drive_user_id = NULL, personal_drive_file_id = NULL,
            personal_drive_link = NULL, personal_drive_missing_at = NULL,
            updated_at = datetime('now','localtime')
      WHERE id = ? AND storage = 'personal'`
  ).run(documentId);
  if (removeFrom) await deleteFile(removeFrom.token, removeFrom.fileId).catch(() => undefined);
}

/* ---------- Doc tep ---------- */

/** Tai lieu da chia se voi nguoi khac (xem docs/PLAN-LUU-TRU-GOOGLE-DRIVE.md). */
export function isSharedDocument(db: Database, documentId: number): boolean {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM documents d
          WHERE d.id = ? AND (
            d.group_id IS NOT NULL
            OR EXISTS (SELECT 1 FROM feed_post_attachments a WHERE a.document_id = d.id)
            OR EXISTS (SELECT 1 FROM share_links s
                        WHERE s.entity_type = 'document' AND s.entity_id = d.id
                          AND s.revoked_at IS NULL
                          AND (s.expires_at IS NULL OR s.expires_at > datetime('now','localtime')))
            OR EXISTS (SELECT 1 FROM cards k
                        WHERE k.id = d.card_id AND k.assignee_contact_id IS NOT NULL
                          AND k.assignee_contact_id <> COALESCE(d.owner_contact_id, -1))
            OR EXISTS (SELECT 1 FROM task_watchers w
                        WHERE w.card_id = d.card_id
                          AND w.contact_id <> COALESCE(d.owner_contact_id, -1))
            OR EXISTS (SELECT 1 FROM meeting_note_attendees m
                        WHERE m.meeting_note_id = d.meeting_note_id
                          AND m.contact_id <> COALESCE(d.owner_contact_id, -1))
          )`
      )
      .get(documentId)
  );
}

/** Chu tep con doc duoc Drive ca nhan khong (con ket noi, tai khoan con hoat dong). */
function ownerReachable(db: Database, userId: number | null): boolean {
  if (userId == null) return false;
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM user_drive_accounts a JOIN users u ON u.id = a.user_id
          WHERE a.user_id = ? AND u.is_active = 1`
      )
      .get(userId)
  );
}

function markMissing(db: Database, documentId: number): void {
  db.prepare(
    `UPDATE documents SET personal_drive_missing_at = COALESCE(personal_drive_missing_at,
                                                               datetime('now','localtime'))
      WHERE id = ? AND storage = 'personal'`
  ).run(documentId);
}

export interface OpenedFile {
  path: string;
  /** Goi khi da gui xong: xoa tep tam (neu co). */
  release: () => void;
}

/**
 * Gui tep da mo cho trinh duyet roi don tep tam. Tep tam nam trong `files/.tmp/`: `send`
 * mac dinh tu choi duong dan co thu muc bat dau bang dau cham, va khi co callback thi loi
 * chi vao callback — khong ai tra loi request. Vi vay cho phep dotfiles va tu chuyen loi.
 */
export function sendOpenedFile(
  res: Response,
  next: NextFunction,
  opened: OpenedFile,
  options: { downloadName?: string } = {}
): void {
  const done = (error?: Error) => {
    opened.release();
    if (error && !res.headersSent) next(error);
  };
  if (options.downloadName !== undefined) {
    res.download(opened.path, options.downloadName, { dotfiles: 'allow' }, done);
  } else {
    res.sendFile(opened.path, { dotfiles: 'allow' }, done);
  }
}

const TEMP_DIR = () => path.join(FILES_DIR, '.tmp');

/**
 * Duong dan doc duoc cua tep tai lieu. Tep o may chu thi tra thang; tep tren Drive ca
 * nhan thi tai ve tep tam. Drive ca nhan khong doc duoc thi lang le dung ban sao luu.
 */
export async function openDocumentFile(
  db: Database,
  doc: Pick<PersonalDocument, 'id' | 'stored_name'> &
    Partial<Pick<PersonalDocument, 'storage' | 'personal_drive_user_id' | 'personal_drive_file_id'>>
): Promise<OpenedFile> {
  const full =
    doc.storage === undefined
      ? (db.prepare(`SELECT * FROM documents WHERE id = ?`).get(doc.id) as
          PersonalDocument | undefined)
      : (doc as PersonalDocument);
  if (!full || full.storage !== 'personal') {
    const local = storedFilePath(doc.stored_name);
    if (!fs.existsSync(local)) throw new HttpError(404, 'Tệp không còn trên ổ đĩa');
    return { path: local, release: () => undefined };
  }

  fs.mkdirSync(TEMP_DIR(), { recursive: true });
  const temp = path.join(
    TEMP_DIR(),
    `open-${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${path.basename(full.stored_name)}`
  );
  const release = () => fs.rmSync(temp, { force: true });

  if (ownerReachable(db, full.personal_drive_user_id) && full.personal_drive_file_id) {
    try {
      const token = await userToken(db, full.personal_drive_user_id as number);
      await downloadFile(token, full.personal_drive_file_id, temp);
      return { path: temp, release };
    } catch (error) {
      console.warn(`[personal-drive] Tai lieu ${full.id}: Drive ca nhan khong doc duoc:`, error);
    }
  }

  /* Drive ca nhan khong doc duoc: ban sao luu. Tai lieu da chia se thi dua ve may chu
     luon de nguoi duoc chia se khong phu thuoc vao Drive cua nguoi kia nua. */
  markMissing(db, full.id);
  if (isSharedDocument(db, full.id)) {
    await returnToServer(db, full.id, 'backup');
    return { path: storedFilePath(full.stored_name), release: () => undefined };
  }
  try {
    await downloadBackupCopy(db, full.stored_name, temp);
  } catch (error) {
    release();
    throw error instanceof HttpError && error.status === 409
      ? new HttpError(404, 'Tệp không còn đọc được')
      : error;
  }
  return { path: temp, release };
}

/* ---------- Doi chieu dinh ky ---------- */

/**
 * Tai lieu tren Drive ca nhan cua mot nguoi (hoac moi nguoi) ma chu tep khong con doc duoc:
 * da chia se -> ve may chu; rieng tu -> danh dau. Chay sau khi ngat ket noi va moi lan quet.
 */
export async function reconcileOwner(
  db: Database,
  userId?: number
): Promise<{ returned: number; marked: number }> {
  const rows = db
    .prepare(
      `SELECT d.id, d.personal_drive_user_id FROM documents d
        WHERE d.storage = 'personal' AND d.deleted_at IS NULL
          AND (? IS NULL OR d.personal_drive_user_id = ?)`
    )
    .all(userId ?? null, userId ?? null) as { id: number; personal_drive_user_id: number | null }[];
  let returned = 0;
  let marked = 0;
  for (const row of rows) {
    if (ownerReachable(db, row.personal_drive_user_id)) continue;
    if (isSharedDocument(db, row.id)) {
      try {
        await returnToServer(db, row.id, 'backup');
        returned += 1;
      } catch (error) {
        markMissing(db, row.id);
        console.warn(`[personal-drive] Khong dua duoc tai lieu ${row.id} ve may chu:`, error);
      }
    } else {
      markMissing(db, row.id);
      marked += 1;
    }
  }
  return { returned, marked };
}

/** Chuyen tep tren Drive ca nhan sang thu muc khach hang moi (gan khach hang khac). */
export async function followCustomerChange(db: Database, documentId: number): Promise<void> {
  const doc = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(documentId) as
    PersonalDocument | undefined;
  if (!doc || doc.storage !== 'personal' || !doc.personal_drive_file_id) return;
  if (!ownerReachable(db, doc.personal_drive_user_id)) return;
  const userId = doc.personal_drive_user_id as number;
  const token = await userToken(db, userId);
  await moveFile(
    token,
    doc.personal_drive_file_id,
    await customerFolder(db, userId, token, doc.customer_id)
  );
}

/** Xoa vinh vien tai lieu tren Drive ca nhan: xoa ca tep CRM da tao trong Drive do. */
export async function deletePersonalCopy(
  db: Database,
  doc: { personal_drive_user_id: number | null; personal_drive_file_id: string | null }
): Promise<void> {
  if (!doc.personal_drive_file_id || !ownerReachable(db, doc.personal_drive_user_id)) return;
  const token = await userToken(db, doc.personal_drive_user_id as number);
  await deleteFile(token, doc.personal_drive_file_id);
}
