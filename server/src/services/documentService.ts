import fs from 'node:fs';
import path from 'node:path';
import { db, FILES_DIR } from '../db/connection.ts';
import { assertEntityLinks, type EntityLinks } from '../lib/entityRelations.ts';
import { unverifyBySource } from '../lib/scoring.ts';
import { buildSearchText } from '../lib/viSearch.ts';
import { required } from '../lib/validate.ts';
import { indexDocument } from './ai/documentIndex.ts';
import { storedFilePath } from '../lib/storedFile.ts';
import { requestDriveFileSync } from './backup/driveBackup.ts';
import { rememberDeletedDocument } from './documentRestoreService.ts';
import { deletePersonalCopy } from './backup/personalDrive.ts';

export const DOCUMENT_TEMP_DIR = path.join(FILES_DIR, '.tmp');
fs.mkdirSync(DOCUMENT_TEMP_DIR, { recursive: true });

/**
 * `quick_note_id` nam ngoai `EntityLinks`/`assertEntityLinks` (xem entityRelations.ts)
 * nen phai tu kiem tra ton tai o day — thieu buoc nay thi mot id sai se roi thang
 * xuong INSERT/UPDATE va vo ra loi khoa ngoai tho (500) thay vi 404 gon gang.
 */
export function assertQuickNoteExists(quickNoteId: number | null | undefined): void {
  if (quickNoteId == null) return;
  required(
    db.prepare(`SELECT id FROM quick_notes WHERE id = ? AND deleted_at IS NULL`).get(quickNoteId),
    'Không tìm thấy ghi chú nhanh'
  );
}

/** Tuong tu assertQuickNoteExists — dinh kem tep (vd. ghi am) vao mot Ghi chu hop. */
export function assertMeetingNoteExists(meetingNoteId: number | null | undefined): void {
  if (meetingNoteId == null) return;
  required(
    db
      .prepare(`SELECT id FROM meeting_notes WHERE id = ? AND deleted_at IS NULL`)
      .get(meetingNoteId),
    'Không tìm thấy ghi chú hop'
  );
}

interface DocumentInput extends EntityLinks {
  /** Rieng Ghi chu nhanh — ngoai nhom EntityLinks dung chung (khong thuoc chuoi "cung khach hang"). */
  quick_note_id?: number | null;
  /** Rieng Ghi chu hop — cung ly do voi quick_note_id o tren. */
  meeting_note_id?: number | null;
  name?: string;
  doc_type?: string;
  description?: string;
  tags?: string;
  owner?: string | null;
  effective_date?: string | null;
  expires_at?: string | null;
  confidentiality?: 'public' | 'internal' | 'confidential';
  /** Nguoi tai len (v65) — co so cua pham vi du lieu kho tep, xem lib/documentScope.ts. */
  owner_contact_id?: number | null;
}

/** Dua file tu kho tam sang kho chinh va chi commit metadata khi ca hai buoc thanh cong. */
export function createDocument(file: Express.Multer.File, body: DocumentInput): number {
  const finalPath = path.join(FILES_DIR, file.filename);
  let committed = false;
  try {
    assertEntityLinks(db, body);
    assertQuickNoteExists(body.quick_note_id);
    assertMeetingNoteExists(body.meeting_note_id);
    const name = body.name?.trim() || file.originalname;
    fs.renameSync(file.path, finalPath);
    const id = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO documents (name, doc_type, file_name, stored_name, mime, size,
                                  customer_id, contact_id, deal_id, contract_id, quotation_id, card_id,
                                  quick_note_id, meeting_note_id,
                                  description, tags, owner, effective_date, expires_at, confidentiality,
                                  search_text, owner_contact_id, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now','localtime'))`
        )
        .run(
          name,
          body.doc_type ?? 'other',
          file.originalname,
          file.filename,
          file.mimetype,
          file.size,
          body.customer_id ?? null,
          body.contact_id ?? null,
          body.deal_id ?? null,
          body.contract_id ?? null,
          body.quotation_id ?? null,
          body.card_id ?? null,
          body.quick_note_id ?? null,
          body.meeting_note_id ?? null,
          body.description ?? '',
          body.tags ?? '',
          body.owner ?? null,
          body.effective_date ?? null,
          body.expires_at ?? null,
          body.confidentiality ?? 'internal',
          buildSearchText(name, file.originalname, body.description, body.tags, body.owner),
          body.owner_contact_id ?? null
        );
      return Number(info.lastInsertRowid);
    })();
    committed = true;
    /* Chep ngay len Drive cua quan tri (neu da bat sao luu) — khong doi toi ky sao luu. */
    requestDriveFileSync(db);
    // Upload van thanh cong du chi muc hong; co the lap lai tu trang Tro ly AI.
    // Chay nen vi doc PDF/DOCX ton thoi gian, khong duoc giu chan phan hoi upload.
    void indexDocument(db, id).catch((error: unknown) =>
      console.warn('[ai-index] Khong lap duoc chi muc tai lieu moi:', error)
    );
    return id;
  } finally {
    if (!committed) {
      for (const candidate of [file.path, finalPath]) {
        if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
      }
    }
  }
}

/** Id cac the trong danh sach, cong them the con truc tiep cua chung (toi da 1 cap). */
function withChildCardIds(cardIds: number[]): number[] {
  if (cardIds.length === 0) return [];
  const placeholders = cardIds.map(() => '?').join(',');
  const children = db
    .prepare(`SELECT id FROM cards WHERE parent_id IN (${placeholders})`)
    .all(...cardIds) as { id: number }[];
  return [...new Set([...cardIds, ...children.map((row) => row.id)])];
}

/**
 * Soft-delete tai lieu dinh kem cua cac the SAP bi xoa qua FK CASCADE (xoa the,
 * danh sach hoac bang chua the).
 *
 * `documents.card_id` khai bao `ON DELETE CASCADE` nen neu goi thang DELETE tren
 * cards/lists/boards, SQLite se hard-delete dong tai lieu tuong ung — bo qua Thung
 * rac va `unverifyBySource` ma duong xoa "chinh thong" (`DELETE /api/documents/:id`)
 * luon di qua. Goi ham nay TRUOC cau DELETE de tai lieu di dung duong do.
 */
export function softDeleteDocumentsForCards(cardIds: number[]): void {
  const ids = withChildCardIds(cardIds);
  if (ids.length === 0) return;
  const placeholders = ids.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT id FROM documents WHERE card_id IN (${placeholders}) AND deleted_at IS NULL`)
    .all(...ids) as { id: number }[];
  if (rows.length === 0) return;
  db.prepare(
    `UPDATE documents SET deleted_at = datetime('now','localtime'), updated_at = datetime('now','localtime')
      WHERE card_id IN (${placeholders}) AND deleted_at IS NULL`
  ).run(...ids);
  for (const row of rows) unverifyBySource(db, 'document', row.id);
}

/**
 * Xoa vinh vien (ca file tren dia) toan bo tai lieu dinh kem cua MOT Ghi chu
 * nhanh SAP bi xoa hang — cung bay `documents.quick_note_id ON DELETE CASCADE`
 * nhu `softDeleteDocumentsForCards` o tren: neu de SQLite tu cascade, no se
 * hard-delete thang dong `documents` ma KHONG qua `permanentlyDeleteDocument`
 * (ham xoa file that su tren dia theo kieu hai pha an toan), de lai file rac
 * vinh vien tren dia. Goi ham nay TRUOC cau DELETE tren quick_notes.
 *
 * Xoa CA tai lieu da o Thung rac cua no (deleted_at da co) — ghi chu me sap bien
 * mat hoan toan nen khong con ly do giu lai tai lieu con cua no o dang cho don.
 */
export function permanentlyDeleteDocumentsForQuickNote(quickNoteId: number): void {
  const rows = db.prepare(`SELECT id FROM documents WHERE quick_note_id = ?`).all(quickNoteId) as {
    id: number;
  }[];
  for (const row of rows) permanentlyDeleteDocument(row.id);
}

/**
 * Xoa theo kieu hai pha: dua file vao kho tam, commit DB, sau do huy file.
 *
 * v78: tep co ban sao tren Drive thi giu ban chup 30 ngay de nguoi dung gui yeu cau khoi
 * phuc (documentRestoreService.ts). `actor` la nguoi bam xoa — de ho van thay muc da xoa
 * du tai lieu nam ngoai pham vi xem cua ho.
 */
export function permanentlyDeleteDocument(
  id: number,
  actor?: { userId: number | null; contactId: number | null }
): void {
  const document = required(
    db.prepare(`SELECT * FROM documents WHERE id = ?`).get(id) as
      | (Record<string, unknown> & {
          id: number;
          name: string;
          file_name: string;
          stored_name: string;
          size: number;
          owner_contact_id: number | null;
          customer_id: number | null;
        })
      | undefined,
    'Không tìm thấy tài liệu'
  );
  const filePath = storedFilePath(document.stored_name);
  const trashPath = path.join(DOCUMENT_TEMP_DIR, `delete-${Date.now()}-${document.stored_name}`);
  const hadFile = fs.existsSync(filePath);
  if (hadFile) fs.renameSync(filePath, trashPath);
  try {
    db.transaction(() => {
      unverifyBySource(db, 'document', id);
      rememberDeletedDocument(db, document, actor);
      db.prepare(`DELETE FROM documents WHERE id = ?`).run(id);
    })();
  } catch (error) {
    if (hadFile && fs.existsSync(trashPath)) fs.renameSync(trashPath, filePath);
    throw error;
  }
  if (hadFile && fs.existsSync(trashPath)) fs.unlinkSync(trashPath);
  /* Tai lieu nam tren Drive ca nhan (v79): xoa luon tep CRM da tao o do. */
  if (document.storage === 'personal') {
    deletePersonalCopy(db, {
      personal_drive_user_id: (document.personal_drive_user_id as number | null) ?? null,
      personal_drive_file_id: (document.personal_drive_file_id as string | null) ?? null,
    }).catch((error: unknown) =>
      console.warn(
        `[personal-drive] Khong xoa duoc ban tren Drive ca nhan cua tai lieu ${id}:`,
        error
      )
    );
  }
}
