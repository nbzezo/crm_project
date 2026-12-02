import fs from 'node:fs';
import path from 'node:path';
import type { Database } from 'better-sqlite3';
import { FILES_DIR } from '../../db/connection.ts';
import {
  createFolder,
  deleteFile,
  folderUsable,
  moveFile,
  renameFile,
  uploadFile,
} from './driveApi.ts';

/*
 * Dong bo TEP tai len voi Drive cua quan tri (v78, 1.48.0).
 *
 * Tep cua tai lieu xep theo nguoi tai len roi theo khach hang:
 *
 *   WorkFlow CRM — Sao lưu/
 *     database/                       ban sao CSDL (driveBackup.ts)
 *     files/                          tep khong thuoc tai lieu nao (cau truc cu)
 *     Tài liệu/
 *       <Nguoi tai len>/
 *         <Khach hang (MST)>/         hoac _Chưa gắn khách hàng
 *
 * Moi tep co mot "khoa thu muc" (`u:<contact>/c:<customer>`), tinh lai tu `documents`
 * (va `deleted_documents` cho tai lieu da xoa vinh vien) o moi lan chay. Lech voi khoa da
 * luu thi chuyen tep — gan tai lieu sang khach hang khac hay doi nguoi tai len thi tep tu
 * di theo; doi ten khach hang / nguoi dung thi doi ten thu muc.
 *
 * Ban sao chi bi xoa khi tai lieu da bi xoa vinh vien qua 30 ngay (`purge_after`) — xoa
 * tep o CRM bang cach khac (mat tren dia, thung rac) KHONG lan sang Drive.
 */

export const DOCS_FOLDER_KEY = 'docs';
export const FILES_FOLDER_KEY = 'files';
const DOCS_FOLDER_NAME = 'Tài liệu';
const UNKNOWN_OWNER = '_Không rõ người tải lên';
const NO_CUSTOMER = '_Chưa gắn khách hàng';
/** Ten thu muc qua dai kho doc tren Drive; cat bot, giu phan ma so de khong trung. */
const MAX_FOLDER_NAME = 150;
/** Mot lan chay chuyen toi da ngan nay tep — lan dau xep lai kho cu co the rat nhieu tep. */
export const MAX_MOVES_PER_PASS = 300;
const MAX_CONSECUTIVE_FAILURES = 3;

interface FolderSpec {
  name: string;
  /** Khoa thu muc cha; '' = thu muc goc sao luu. */
  parent: string;
}

interface PlacementRow {
  stored_name: string;
  owner_id: number | null;
  owner_name: string | null;
  customer_id: number | null;
  customer_name: string | null;
  tax_code: string | null;
}

export interface Layout {
  /** stored_name -> khoa thu muc dich. Tep khong co trong day -> `files`. */
  placement: Map<string, string>;
  /** Khoa -> ten + cha, cho moi thu muc nam duoi `Tài liệu/`. */
  folders: Map<string, FolderSpec>;
}

function clip(name: string, suffix = ''): string {
  const room = MAX_FOLDER_NAME - suffix.length;
  const base = name.trim().replace(/\s+/g, ' ');
  return `${base.length > room ? `${base.slice(0, room - 1).trimEnd()}…` : base}${suffix}`;
}

export function customerFolderName(row: {
  customer_id: number | null;
  customer_name: string | null;
  tax_code: string | null;
}): string {
  if (row.customer_id == null || !row.customer_name) return NO_CUSTOMER;
  const code = row.tax_code?.trim() || `KH-${row.customer_id}`;
  return clip(row.customer_name, ` (${code})`);
}

/** Tinh thu muc dich cua moi tep tu CSDL. Tai lieu dang dung thang tai lieu da xoa. */
export function computeLayout(db: Database): Layout {
  const rows = db
    .prepare(
      `SELECT x.stored_name, x.owner_id, ct.full_name AS owner_name,
              x.customer_id, cu.name AS customer_name, cu.tax_code
         FROM (SELECT stored_name, owner_contact_id AS owner_id, customer_id, 0 AS rank
                 FROM deleted_documents
               UNION ALL
               SELECT stored_name, owner_contact_id, customer_id, 1
                 FROM documents
                WHERE stored_name IS NOT NULL AND stored_name <> '') x
         LEFT JOIN contacts ct ON ct.id = x.owner_id
         LEFT JOIN customers cu ON cu.id = x.customer_id
        ORDER BY x.rank`
    )
    .all() as PlacementRow[];

  const placement = new Map<string, string>();
  const folders = new Map<string, FolderSpec>();
  folders.set(DOCS_FOLDER_KEY, { name: DOCS_FOLDER_NAME, parent: '' });
  for (const row of rows) {
    const ownerKey = `u:${row.owner_id ?? 0}`;
    const key = `${ownerKey}/c:${row.customer_id ?? 0}`;
    folders.set(ownerKey, {
      name: row.owner_id != null && row.owner_name ? clip(row.owner_name) : UNKNOWN_OWNER,
      parent: DOCS_FOLDER_KEY,
    });
    folders.set(key, { name: customerFolderName(row), parent: ownerKey });
    /* Hang `documents` den sau nen ghi de hang da xoa cung ten (vua khoi phuc lai). */
    placement.set(row.stored_name, key);
  }
  return { placement, folders };
}

export function diskFiles(): string[] {
  if (!fs.existsSync(FILES_DIR)) return [];
  return fs
    .readdirSync(FILES_DIR, { withFileTypes: true })
    .filter(
      (entry) => entry.isFile() && !entry.name.startsWith('.') && !entry.name.endsWith('.part')
    )
    .map((entry) => entry.name)
    .sort();
}

interface TrackedRow {
  stored_name: string;
  drive_file_id: string;
  folder_key: string | null;
  purge_after: string | null;
}

interface FolderRow {
  folder_key: string;
  drive_folder_id: string;
  name: string;
}

export interface FileSyncPlan {
  layout: Layout;
  uploads: string[];
  moves: { row: TrackedRow; target: string }[];
  renames: { row: FolderRow; name: string }[];
  purges: TrackedRow[];
}

const now = (db: Database) =>
  (db.prepare(`SELECT datetime('now','localtime') AS now`).get() as { now: string }).now;

/** Viec can lam — tinh hoan toan tu CSDL va o dia, chua cham toi Drive. */
export function planFileSync(db: Database): FileSyncPlan {
  const layout = computeLayout(db);
  const tracked = db
    .prepare(`SELECT stored_name, drive_file_id, folder_key, purge_after FROM drive_backup_files`)
    .all() as TrackedRow[];
  const byName = new Set(tracked.map((r) => r.stored_name));
  const current = now(db);

  const purges = tracked.filter((r) => r.purge_after != null && r.purge_after <= current);
  const purged = new Set(purges.map((r) => r.stored_name));
  const moves = tracked
    .filter((r) => !purged.has(r.stored_name))
    .map((row) => ({ row, target: layout.placement.get(row.stored_name) ?? FILES_FOLDER_KEY }))
    .filter(({ row, target }) => (row.folder_key ?? FILES_FOLDER_KEY) !== target);
  const folders = db
    .prepare(`SELECT folder_key, drive_folder_id, name FROM drive_backup_folders`)
    .all() as FolderRow[];
  const renames = folders
    .map((row) => ({ row, name: layout.folders.get(row.folder_key)?.name ?? row.name }))
    .filter(({ row, name }) => name !== row.name);

  return {
    layout,
    uploads: diskFiles().filter((name) => !byName.has(name)),
    moves,
    renames,
    purges,
  };
}

export function planIsEmpty(plan: FileSyncPlan): boolean {
  return (
    plan.uploads.length === 0 &&
    plan.moves.length === 0 &&
    plan.renames.length === 0 &&
    plan.purges.length === 0
  );
}

/** Thu muc CRM tren Drive theo khoa, tao dan khi can. Mot doi tuong cho moi lan chay. */
class FolderResolver {
  private cache = new Map<string, string>();
  private db: Database;
  private token: string;
  private roots: { root: string; files: string };
  private specs: Map<string, FolderSpec>;

  constructor(
    db: Database,
    token: string,
    roots: { root: string; files: string },
    specs: Map<string, FolderSpec>
  ) {
    this.db = db;
    this.token = token;
    this.roots = roots;
    this.specs = specs;
  }

  async id(key: string): Promise<string> {
    if (key === '') return this.roots.root;
    if (key === FILES_FOLDER_KEY) return this.roots.files;
    const cached = this.cache.get(key);
    if (cached) return cached;
    const row = this.db
      .prepare(`SELECT drive_folder_id FROM drive_backup_folders WHERE folder_key = ?`)
      .get(key) as { drive_folder_id: string } | undefined;
    if (row) {
      this.cache.set(key, row.drive_folder_id);
      return row.drive_folder_id;
    }
    const spec = this.specs.get(key);
    if (!spec) throw new Error(`Không rõ thư mục cho khóa ${key}`);
    const parent = await this.id(spec.parent);
    const created = await createFolder(this.token, spec.name, parent);
    this.db
      .prepare(
        `INSERT OR REPLACE INTO drive_backup_folders (folder_key, drive_folder_id, name)
         VALUES (?, ?, ?)`
      )
      .run(key, created, spec.name);
    this.cache.set(key, created);
    return created;
  }

  /**
   * Thao tac vao thu muc `key` vua loi: neu thu muc (hoac cha cua no) da bi xoa tay tren
   * Drive thi quen no cung moi thu muc con, de lan thu lai tao moi. Tra ve true khi da quen.
   */
  async forgetIfGone(key: string): Promise<boolean> {
    let gone = '';
    for (let probe = key; probe && probe !== FILES_FOLDER_KEY;) {
      const id = this.cache.get(probe);
      if (id && !(await folderUsable(this.token, id))) gone = probe;
      probe = this.specs.get(probe)?.parent ?? '';
    }
    if (!gone) return false;
    const all = this.db.prepare(`SELECT folder_key FROM drive_backup_folders`).all() as {
      folder_key: string;
    }[];
    const below = (k: string) =>
      gone === DOCS_FOLDER_KEY ? k.startsWith('u:') : k.startsWith(`${gone}/`);
    const keys = new Set([gone, ...all.map((r) => r.folder_key).filter(below)]);
    const dropFolder = this.db.prepare(`DELETE FROM drive_backup_folders WHERE folder_key = ?`);
    /* Tep nam trong thu muc da mat cung mat theo — bo theo doi de tai len lai. */
    const dropFiles = this.db.prepare(`DELETE FROM drive_backup_files WHERE folder_key = ?`);
    for (const k of keys) {
      dropFolder.run(k);
      dropFiles.run(k);
      this.cache.delete(k);
    }
    return true;
  }
}

export interface FileSyncResult {
  uploaded: number;
  moved: number;
  purged: number;
  failed: number;
  errors: string[];
}

/** Chay mot lan dong bo tep. Loi tung tep duoc gom lai; loi lien tiep thi dung som. */
export async function syncDocumentFiles(
  db: Database,
  token: string,
  roots: { root: string; files: string },
  plan: FileSyncPlan = planFileSync(db)
): Promise<FileSyncResult> {
  const folders = new FolderResolver(db, token, roots, plan.layout.folders);
  const result: FileSyncResult = { uploaded: 0, moved: 0, purged: 0, failed: 0, errors: [] };
  let consecutive = 0;
  const stopped = () => consecutive >= MAX_CONSECUTIVE_FAILURES;
  const fail = (name: string, error: unknown) => {
    result.failed += 1;
    consecutive += 1;
    const message = error instanceof Error ? error.message : String(error);
    if (result.errors.length < 3) result.errors.push(`${name}: ${message}`);
  };

  /* Thu muc `Tài liệu/` bi xoa tay: moi thu muc con va tep trong do cung mat. */
  const docsRow = db
    .prepare(`SELECT drive_folder_id FROM drive_backup_folders WHERE folder_key = ?`)
    .get(DOCS_FOLDER_KEY) as { drive_folder_id: string } | undefined;
  if (docsRow && !(await folderUsable(token, docsRow.drive_folder_id))) {
    db.prepare(`DELETE FROM drive_backup_folders`).run();
    db.prepare(`DELETE FROM drive_backup_files WHERE folder_key LIKE 'u:%'`).run();
    plan = planFileSync(db);
  }

  const original = db.prepare('SELECT file_name FROM documents WHERE stored_name = ? LIMIT 1');
  const record = db.prepare(
    `INSERT OR REPLACE INTO drive_backup_files (stored_name, drive_file_id, size, folder_key)
     VALUES (?, ?, ?, ?)`
  );

  /* 1. Tep moi. */
  for (const name of plan.uploads) {
    if (stopped()) {
      result.failed += 1;
      continue;
    }
    const filePath = path.join(FILES_DIR, name);
    const key = plan.layout.placement.get(name) ?? FILES_FOLDER_KEY;
    const originalName = (original.get(name) as { file_name: string } | undefined)?.file_name;
    const upload = async () =>
      uploadFile(token, {
        filePath,
        name,
        parentId: await folders.id(key),
        /* Ten tren dia la ten ky thuat (`<thoi gian>-<ngau nhien>.<duoi>`); ten goc nam
           trong mo ta de khoi phuc tay tu Drive van doc duoc. */
        description: originalName ? `Tên gốc: ${originalName}` : undefined,
      });
    try {
      let created;
      try {
        created = await upload();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error;
        if (!(await folders.forgetIfGone(key))) throw error;
        created = await upload();
      }
      record.run(name, created.id, fs.statSync(filePath).size, key);
      result.uploaded += 1;
      consecutive = 0;
    } catch (error) {
      /* Tep bi xoa giua chung: khong phai loi sao luu. */
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      fail(name, error);
    }
  }

  /* 2. Tep doi cho (gan khach hang khac, xep lai kho cu). */
  const setKey = db.prepare(`UPDATE drive_backup_files SET folder_key = ? WHERE stored_name = ?`);
  const untrack = db.prepare(`DELETE FROM drive_backup_files WHERE stored_name = ?`);
  for (const { row, target } of plan.moves.slice(0, MAX_MOVES_PER_PASS)) {
    if (stopped()) break;
    try {
      let moved: boolean;
      try {
        moved = await moveFile(token, row.drive_file_id, await folders.id(target));
      } catch (error) {
        if (!(await folders.forgetIfGone(target))) throw error;
        moved = await moveFile(token, row.drive_file_id, await folders.id(target));
      }
      /* Tep da bi xoa tay tren Drive: bo theo doi, lan sau tai len lai neu con tren dia. */
      if (moved) setKey.run(target, row.stored_name);
      else untrack.run(row.stored_name);
      result.moved += 1;
      consecutive = 0;
    } catch (error) {
      fail(row.stored_name, error);
    }
  }

  /* 3. Doi ten thu muc (doi ten khach hang / nguoi dung). Loi o day khong dang dung lai. */
  const setName = db.prepare(`UPDATE drive_backup_folders SET name = ? WHERE folder_key = ?`);
  for (const { row, name } of plan.renames) {
    if (stopped()) break;
    try {
      await renameFile(token, row.drive_folder_id, name);
      setName.run(name, row.folder_key);
    } catch (error) {
      console.warn(`[drive-backup] Khong doi ten duoc thu muc ${row.folder_key}:`, error);
    }
  }

  /* 4. Ban sao cua tai lieu da xoa vinh vien qua 30 ngay. */
  const stillUsed = db.prepare(`SELECT 1 FROM documents WHERE stored_name = ? LIMIT 1`);
  const keep = db.prepare(`UPDATE drive_backup_files SET purge_after = NULL WHERE stored_name = ?`);
  for (const row of plan.purges) {
    if (stopped()) break;
    /* Ten tep lai dang duoc dung (da khoi phuc): giu. */
    if (stillUsed.get(row.stored_name)) {
      keep.run(row.stored_name);
      continue;
    }
    try {
      await deleteFile(token, row.drive_file_id);
      untrack.run(row.stored_name);
      result.purged += 1;
      consecutive = 0;
    } catch (error) {
      fail(row.stored_name, error);
    }
  }

  if (stopped()) {
    result.errors.push(
      'Dừng sớm vì nhiều tệp liên tiếp bị lỗi — các tệp còn lại sẽ thử lại ở lần sau.'
    );
  }
  return result;
}
