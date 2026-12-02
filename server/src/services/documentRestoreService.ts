import fs from 'node:fs';
import type { Request } from 'express';
import type { Database } from 'better-sqlite3';
import { accessOf, actorContactId } from '../middleware/currentUser.ts';
import { scopeWhere } from '../lib/scope.ts';
import { storedFilePath } from '../lib/storedFile.ts';
import { HttpError, required } from '../lib/validate.ts';
import { indexDocument } from './ai/documentIndex.ts';
import { downloadBackupCopy } from './backup/driveBackup.ts';

/*
 * Tai lieu da xoa vinh vien va yeu cau khoi phuc (v78, 1.48.0).
 *
 * Xoa vinh vien mot tai lieu CO ban sao tren Drive cua quan tri thi giu lai ban chup dong
 * `documents` trong `deleted_documents` 30 ngay. Trong thoi gian do nguoi thay duoc tai
 * lieu gui yeu cau khoi phuc; quan tri (quyen xuat du lieu, pham vi toan cong ty — cung
 * quyen cau hinh sao luu Drive) duyet thi CRM tai tep tu Drive ve va dung lai tai lieu.
 *
 * Nguoi dung KHONG duoc biet co ban sao tren Drive: moi chu hien ra cho ho chi noi
 * "gui yeu cau khoi phuc / quan tri da duyet", khong nhac toi Drive.
 */

export const RESTORE_WINDOW_DAYS = 30;

/** Nguoi duyet yeu cau khoi phuc = nguoi cau hinh duoc sao luu Drive. */
export function isBackupAdmin(req: Request): boolean {
  const access = accessOf(req);
  return access.can('data.export', 'export') && access.scopeOf('data.export', 'export') === 'all';
}

interface DocumentRow extends Record<string, unknown> {
  id: number;
  name: string;
  file_name: string;
  stored_name: string;
  size: number;
  owner_contact_id: number | null;
  customer_id: number | null;
}

/**
 * Goi TRONG giao dich xoa vinh vien, truoc cau DELETE. Chi giu ban chup khi tep da co ban
 * sao tren Drive — khong co ban sao thi khong co gi de khoi phuc, dung hua voi nguoi dung.
 */
export function rememberDeletedDocument(
  db: Database,
  document: DocumentRow,
  actor: { userId: number | null; contactId: number | null } = { userId: null, contactId: null }
): void {
  const backedUp = db
    .prepare(`SELECT 1 FROM drive_backup_files WHERE stored_name = ?`)
    .get(document.stored_name);
  if (!backedUp) return;
  const until = `+${RESTORE_WINDOW_DAYS} days`;
  db.prepare(
    `INSERT INTO deleted_documents (document_id, name, file_name, stored_name, size,
                                    owner_contact_id, customer_id, snapshot_json,
                                    deleted_by_user_id, deleted_by_contact_id, purge_after)
     VALUES (?, ?, ?, ?, ?,
             (SELECT id FROM contacts WHERE id = ?), (SELECT id FROM customers WHERE id = ?), ?,
             (SELECT id FROM users WHERE id = ?), (SELECT id FROM contacts WHERE id = ?),
             datetime('now','localtime', ?))`
  ).run(
    document.id,
    document.name ?? '',
    document.file_name ?? '',
    document.stored_name,
    document.size ?? 0,
    document.owner_contact_id,
    document.customer_id,
    JSON.stringify(document),
    actor.userId,
    actor.contactId,
    until
  );
  db.prepare(
    `UPDATE drive_backup_files SET purge_after = datetime('now','localtime', ?) WHERE stored_name = ?`
  ).run(until, document.stored_name);
}

/** Bo tai lieu da xoa qua 30 ngay; yeu cau con cho cua chung bi dong lai. */
export function purgeExpiredDeletedDocuments(db: Database): number {
  return db.transaction(() => {
    db.prepare(
      `UPDATE document_restore_requests
          SET status = 'rejected', decided_at = datetime('now','localtime'),
              decision_note = 'Đã quá thời hạn khôi phục ${RESTORE_WINDOW_DAYS} ngày'
        WHERE status = 'pending'
          AND deleted_document_id IN (SELECT id FROM deleted_documents
                                       WHERE purge_after <= datetime('now','localtime'))`
    ).run();
    return db
      .prepare(`DELETE FROM deleted_documents WHERE purge_after <= datetime('now','localtime')`)
      .run().changes;
  })();
}

/* ---------- Phia nguoi dung ---------- */

export interface DeletedDocumentItem {
  id: number;
  name: string;
  file_name: string;
  size: number;
  customer_name: string | null;
  owner_name: string | null;
  deleted_at: string;
  restorable_until: string;
  request: {
    id: number;
    status: 'pending' | 'approved' | 'rejected';
    decision_note: string;
    created_at: string;
  } | null;
}

/** Ai thay tai lieu da xoa: nguoi trong pham vi xem tai lieu cua chu tep, hoac nguoi da xoa no. */
function deletedScope(req: Request): { sql: string; params: unknown[] } {
  const own = scopeWhere(req, 'documents', 'read', 'dd.owner_contact_id');
  if (own.sql === '') return { sql: '1 = 1', params: [] };
  const me = actorContactId(req);
  return {
    sql: `(${own.sql} OR dd.deleted_by_contact_id = ?)`,
    params: [...own.params, me ?? 0],
  };
}

export function listDeletedDocuments(db: Database, req: Request): DeletedDocumentItem[] {
  const scope = deletedScope(req);
  const rows = db
    .prepare(
      `SELECT dd.id, dd.name, dd.file_name, dd.size, cu.name AS customer_name,
              ct.full_name AS owner_name, dd.deleted_at, dd.purge_after AS restorable_until,
              r.id AS request_id, r.status AS request_status, r.decision_note,
              r.created_at AS request_created_at
         FROM deleted_documents dd
         LEFT JOIN customers cu ON cu.id = dd.customer_id
         LEFT JOIN contacts ct ON ct.id = dd.owner_contact_id
         LEFT JOIN document_restore_requests r ON r.id = (
           SELECT id FROM document_restore_requests
            WHERE deleted_document_id = dd.id ORDER BY id DESC LIMIT 1)
        WHERE dd.purge_after > datetime('now','localtime') AND ${scope.sql}
        ORDER BY dd.deleted_at DESC, dd.id DESC
        LIMIT 500`
    )
    .all(...scope.params) as (Omit<DeletedDocumentItem, 'request'> & {
    request_id: number | null;
    request_status: 'pending' | 'approved' | 'rejected' | null;
    decision_note: string | null;
    request_created_at: string | null;
  })[];
  return rows.map(({ request_id, request_status, decision_note, request_created_at, ...item }) => ({
    ...item,
    request:
      request_id != null && request_status
        ? {
            id: request_id,
            status: request_status,
            decision_note: decision_note ?? '',
            created_at: request_created_at ?? '',
          }
        : null,
  }));
}

function actorName(db: Database, req: Request): string {
  const access = accessOf(req);
  const row = db
    .prepare(
      `SELECT COALESCE(NULLIF(c.full_name, ''), NULLIF(u.full_name, ''), u.username) AS name
         FROM users u LEFT JOIN contacts c ON c.id = ?
        WHERE u.id = ?`
    )
    .get(access.contactId, access.userId) as { name: string | null } | undefined;
  return row?.name ?? 'Hệ thống';
}

export function requestRestore(
  db: Database,
  req: Request,
  deletedId: number,
  reason: string
): number {
  const scope = deletedScope(req);
  const item = required(
    db
      .prepare(
        `SELECT dd.id, dd.name FROM deleted_documents dd
          WHERE dd.id = ? AND dd.purge_after > datetime('now','localtime') AND ${scope.sql}`
      )
      .get(deletedId, ...scope.params) as { id: number; name: string } | undefined,
    'Không tìm thấy tài liệu đã xóa, hoặc đã quá thời hạn khôi phục'
  );
  const pending = db
    .prepare(
      `SELECT id FROM document_restore_requests WHERE deleted_document_id = ? AND status = 'pending'`
    )
    .get(item.id);
  if (pending) throw new HttpError(409, 'Tài liệu này đã có yêu cầu khôi phục đang chờ duyệt');
  return Number(
    db
      .prepare(
        `INSERT INTO document_restore_requests
           (deleted_document_id, document_name, requested_by_contact_id, requested_by_name, reason)
         VALUES (?, ?, (SELECT id FROM contacts WHERE id = ?), ?, ?)`
      )
      .run(item.id, item.name, actorContactId(req), actorName(db, req), reason.trim())
      .lastInsertRowid
  );
}

/* ---------- Phia quan tri ---------- */

export interface RestoreRequestItem {
  id: number;
  deleted_document_id: number | null;
  document_name: string;
  file_name: string | null;
  size: number | null;
  customer_name: string | null;
  owner_name: string | null;
  deleted_at: string | null;
  restorable_until: string | null;
  requested_by_name: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  decided_by_name: string;
  decision_note: string;
  created_at: string;
  decided_at: string | null;
}

/** Yeu cau dang cho, cong voi cac yeu cau da xu ly trong 30 ngay qua. */
export function listRestoreRequests(db: Database): RestoreRequestItem[] {
  return db
    .prepare(
      `SELECT r.id, r.deleted_document_id, r.document_name, dd.file_name, dd.size,
              cu.name AS customer_name, ct.full_name AS owner_name, dd.deleted_at,
              dd.purge_after AS restorable_until, r.requested_by_name, r.reason, r.status,
              r.decided_by_name, r.decision_note, r.created_at, r.decided_at
         FROM document_restore_requests r
         LEFT JOIN deleted_documents dd ON dd.id = r.deleted_document_id
         LEFT JOIN customers cu ON cu.id = dd.customer_id
         LEFT JOIN contacts ct ON ct.id = dd.owner_contact_id
        WHERE r.status = 'pending'
           OR r.decided_at >= datetime('now','localtime','-${RESTORE_WINDOW_DAYS} days')
        ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC, r.id DESC
        LIMIT 200`
    )
    .all() as RestoreRequestItem[];
}

function pendingRequest(db: Database, requestId: number) {
  const request = required(
    db.prepare(`SELECT * FROM document_restore_requests WHERE id = ?`).get(requestId) as
      { id: number; status: string; deleted_document_id: number | null } | undefined,
    'Không tìm thấy yêu cầu khôi phục'
  );
  if (request.status !== 'pending') {
    throw new HttpError(409, 'Yêu cầu này đã được xử lý');
  }
  return request;
}

export function rejectRestore(db: Database, req: Request, requestId: number, note: string): void {
  pendingRequest(db, requestId);
  db.prepare(
    `UPDATE document_restore_requests
        SET status = 'rejected', decided_by_name = ?, decision_note = ?,
            decided_at = datetime('now','localtime')
      WHERE id = ? AND status = 'pending'`
  ).run(actorName(db, req), note.trim(), requestId);
}

/** Dua dong `documents` tu ban chup ve: chi cot con ton tai, khoa ngoai mat thi de trong. */
function reinsertDocument(db: Database, snapshot: Record<string, unknown>): number {
  const columns = (db.prepare(`PRAGMA table_info(documents)`).all() as { name: string }[]).map(
    (c) => c.name
  );
  const values: Record<string, unknown> = {};
  for (const column of columns) if (column in snapshot) values[column] = snapshot[column];

  for (const fk of db.prepare(`PRAGMA foreign_key_list(documents)`).all() as {
    table: string;
    from: string;
    to: string | null;
  }[]) {
    const value = values[fk.from];
    if (value == null) continue;
    const exists = db
      .prepare(`SELECT 1 FROM "${fk.table}" WHERE "${fk.to ?? 'id'}" = ?`)
      .get(value);
    if (!exists) values[fk.from] = null;
  }
  if (values.id != null && db.prepare(`SELECT 1 FROM documents WHERE id = ?`).get(values.id)) {
    delete values.id;
  }
  values.deleted_at = null;
  delete values.updated_at;
  /* Khoi phuc luon ve MAY CHU (tep lay tu ban sao luu), du luc xoa no nam o Drive ca nhan. */
  if ('storage' in values) {
    values.storage = 'server';
    values.personal_drive_user_id = null;
    values.personal_drive_file_id = null;
    values.personal_drive_link = null;
    values.personal_drive_missing_at = null;
  }

  const names = Object.keys(values);
  const info = db
    .prepare(
      `INSERT INTO documents (${names.map((n) => `"${n}"`).join(', ')}, updated_at)
       VALUES (${names.map(() => '?').join(', ')}, datetime('now','localtime'))`
    )
    .run(...names.map((n) => values[n] as never));
  return Number(info.lastInsertRowid);
}

/**
 * Duyet: tai tep tu Drive ve (neu chua co tren dia), dung lai tai lieu, bo ban chup. Tai
 * ve TRUOC giao dich — loi mang thi khong doi gi trong CSDL, quan tri bam lai duoc.
 */
export async function approveRestore(
  db: Database,
  req: Request,
  requestId: number
): Promise<number> {
  const request = pendingRequest(db, requestId);
  const deleted = required(
    db
      .prepare(`SELECT * FROM deleted_documents WHERE id = ?`)
      .get(request.deleted_document_id ?? 0) as
      { id: number; stored_name: string; snapshot_json: string } | undefined,
    'Tài liệu đã quá thời hạn khôi phục'
  );
  const target = storedFilePath(deleted.stored_name);
  if (!fs.existsSync(target)) await downloadBackupCopy(db, deleted.stored_name, target);

  const documentId = db.transaction(() => {
    pendingRequest(db, requestId);
    const id = reinsertDocument(db, JSON.parse(deleted.snapshot_json) as Record<string, unknown>);
    db.prepare(`UPDATE drive_backup_files SET purge_after = NULL WHERE stored_name = ?`).run(
      deleted.stored_name
    );
    db.prepare(
      `UPDATE document_restore_requests
          SET status = 'approved', decided_by_name = ?, decided_at = datetime('now','localtime'),
              restored_document_id = ?
        WHERE id = ?`
    ).run(actorName(db, req), id, requestId);
    /* Yeu cau cu (da tu choi) tro toi ban chup tu ve NULL nho ON DELETE SET NULL. */
    db.prepare(`DELETE FROM deleted_documents WHERE id = ?`).run(deleted.id);
    return id;
  })();
  void indexDocument(db, documentId).catch((error: unknown) =>
    console.warn('[ai-index] Khong lap duoc chi muc tai lieu vua khoi phuc:', error)
  );
  return documentId;
}
