import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../db/connection.ts';
import { HttpError, intParam, parseBody, required } from '../lib/validate.ts';
import { afterCursor, decodeCursor, pageLimit, toPage } from '../lib/paging.ts';
import { buildSearchText, fold } from '../lib/viSearch.ts';
import { assertPicklistValue } from '../lib/picklists.ts';
import { assertEntityLinks } from '../lib/entityRelations.ts';
import { unverifyBySource } from '../lib/scoring.ts';
import {
  assertMeetingNoteExists,
  assertQuickNoteExists,
  createDocument,
  permanentlyDeleteDocument,
  DOCUMENT_TEMP_DIR,
} from '../services/documentService.ts';
import { sendDocumentsZip, type ZipDocument } from '../services/zipService.ts';
import { assertDocumentsInScope, documentScope } from '../lib/documentScope.ts';
import { defaultOwner } from '../lib/scope.ts';
import { indexDocument } from '../services/ai/documentIndex.ts';
import { assertCardAccess, assertLinkTargetsInScope } from '../lib/recordAccess.ts';
import { linkedBranch } from '../lib/linkedScope.ts';
import { assertMeetingNoteInScope } from '../lib/meetingNoteScope.ts';
import { isRealDate } from '../lib/dates.ts';
import { accessOf, actorContactId } from '../middleware/currentUser.ts';
import { requestDriveFileSync } from '../services/backup/driveBackup.ts';
import { listDeletedDocuments, requestRestore } from '../services/documentRestoreService.ts';
import {
  followCustomerChange,
  moveToPersonalDrive,
  openDocumentFile,
  returnToServer,
  sendOpenedFile,
  type OpenedFile,
} from '../services/backup/personalDrive.ts';

/**
 * Gan tep vao ban ghi nao thi phai XEM duoc ban ghi do. Tep hien theo ban ghi gan vao
 * (documentScope), nen gan vao khach hang phong khac la day tep sang man hinh cua ho.
 * Chi kiem cac khoa co trong `links` — tuc la khoa nguoi goi vua gui len.
 */
function assertDocumentLinks(req: Request, links: Record<string, unknown>): void {
  assertLinkTargetsInScope(req, links);
  if (typeof links.card_id === 'number') assertCardAccess(req, links.card_id, 'read');
  if (typeof links.meeting_note_id === 'number') {
    assertMeetingNoteInScope(req, links.meeting_note_id, 'read');
  }
  if (typeof links.quick_note_id === 'number') {
    const clause = linkedBranch(req, '?', 'quick_note', 'read');
    const ok =
      clause.sql !== '1 = 0' &&
      db.prepare(`SELECT 1 WHERE ${clause.sql}`).get(links.quick_note_id, ...clause.params);
    if (!ok) throw new HttpError(404, 'Không tìm thấy ghi chú nhanh');
  }
}

const router = Router();

/** Danh sach nay la nguon su that dung chung voi thuoc tinh accept o giao dien. */
const DOCUMENT_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.png',
  '.jpg',
  '.jpeg',
  '.txt',
  '.csv',
  '.zip',
  '.webm',
  '.m4a',
  '.ogg',
] as const;
const ALLOWED = new Set<string>(DOCUMENT_EXTENSIONS);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, DOCUMENT_TEMP_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED.has(ext))
      return cb(new Error(`Định dạng ${ext || 'không xác định'} không được hỗ trợ`));
    cb(null, true);
  },
});

/* v79: tai lieu tren Drive ca nhan ma chu tep khong con doc duoc (ngat ket noi, bi khoa,
   tep mat) — nguoi co quyen xem thay nut "Khôi phục tài liệu". */
const PERSONAL_UNAVAILABLE = `
  CASE WHEN dc.storage = 'personal' AND (
         dc.personal_drive_missing_at IS NOT NULL
         OR NOT EXISTS (SELECT 1 FROM user_drive_accounts ua JOIN users uu ON uu.id = ua.user_id
                         WHERE ua.user_id = dc.personal_drive_user_id AND uu.is_active = 1))
       THEN 1 ELSE 0 END`;

/* Link va ma tep tren Drive ca nhan KHONG tra ve cho ai (Q11: chi chu tep mo duoc,
   qua `GET /:id/personal-drive/open`). Cot cung ten dung SAU `dc.*` thi better-sqlite3
   lay gia tri cot sau — nen hai cot nay bi che. */
const DOC_SELECT = `
  SELECT dc.*, NULL AS personal_drive_link, NULL AS personal_drive_file_id,
         ${PERSONAL_UNAVAILABLE} AS personal_unavailable,
         c.name AS customer_name, d.title AS deal_title, k.name AS contract_name,
         q.code AS quotation_code, ct.full_name AS contact_name
    FROM documents dc
    LEFT JOIN customers c ON c.id = dc.customer_id
    LEFT JOIN deals d ON d.id = dc.deal_id
    LEFT JOIN contracts k ON k.id = dc.contract_id
    LEFT JOIN quotations q ON q.id = dc.quotation_id
    LEFT JOIN contacts ct ON ct.id = dc.contact_id`;

const LINK_COLUMNS = [
  'customer_id',
  'contact_id',
  'deal_id',
  'contract_id',
  'quotation_id',
  'card_id',
  'quick_note_id',
  'meeting_note_id',
] as const;

const emptyDateToNull = z.preprocess(
  (value) => (value === '' || value === undefined ? undefined : value),
  z.string().refine(isRealDate, 'Ngày không hợp lệ').nullable().optional()
);

const metadataSchema = z.object({
  name: z.string().trim().min(1).optional(),
  doc_type: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(5000).optional(),
  tags: z.string().max(1000).optional(),
  owner: z.string().trim().max(200).nullable().optional(),
  effective_date: emptyDateToNull,
  expires_at: emptyDateToNull,
  confidentiality: z.enum(['public', 'internal', 'confidential']).optional(),
  customer_id: z.coerce.number().int().nullable().optional(),
  contact_id: z.coerce.number().int().nullable().optional(),
  deal_id: z.coerce.number().int().nullable().optional(),
  contract_id: z.coerce.number().int().nullable().optional(),
  quotation_id: z.coerce.number().int().nullable().optional(),
  card_id: z.coerce.number().int().nullable().optional(),
  quick_note_id: z.coerce.number().int().nullable().optional(),
  meeting_note_id: z.coerce.number().int().nullable().optional(),
});

function assertDocumentDates(value: Record<string, unknown>): void {
  const from = value.effective_date as string | null | undefined;
  const to = value.expires_at as string | null | undefined;
  if (from && to && to < from) {
    throw new HttpError(422, 'Ngày hết hạn không được trước ngày hiệu lực', {
      code: 'INVALID_DATE_RANGE',
      start_field: 'effective_date',
      end_field: 'expires_at',
    });
  }
}

const idsSchema = z.object({ ids: z.array(z.number().int().positive()).min(1).max(200) });

function reload(id: number) {
  return db.prepare(`${DOC_SELECT} WHERE dc.id = ?`).get(id);
}

/** Tep tren Drive ca nhan theo khach hang moi sang thu muc tuong ung. Loi chi ghi log. */
function followPersonalFolder(id: number): void {
  followCustomerChange(db, id).catch((error: unknown) =>
    console.warn(`[personal-drive] Khong chuyen thu muc tai lieu ${id}:`, error)
  );
}

function placeholders(ids: number[]): string {
  return ids.map(() => '?').join(',');
}

/** Dieu kien loc thu vien tai lieu — dung chung cho danh sach day du va ban phan trang. */
function documentWhere(req: Request): { where: string[]; params: unknown[] } {
  const where: string[] = [
    req.query.trash === '1' ? 'dc.deleted_at IS NOT NULL' : 'dc.deleted_at IS NULL',
  ];
  const params: unknown[] = [];
  /* Pham vi du lieu (1.28.2) — moi danh sach, so dem cua kho tep deu qua day. */
  const scope = documentScope(req, 'read');
  if (scope.sql) {
    where.push(scope.sql);
    params.push(...scope.params);
  }
  const q = fold(String(req.query.q ?? '').trim());
  if (q) {
    where.push(`dc.search_text LIKE '%' || ? || '%'`);
    params.push(q);
  }
  /* `id`: mo dung mot tai lieu tu lien ket (?focus=) khi no chua nam trong trang dau. */
  for (const key of ['id', ...LINK_COLUMNS, 'doc_type', 'confidentiality'] as string[]) {
    if (req.query[key]) {
      where.push(`dc.${key} = ?`);
      params.push(
        key === 'doc_type' || key === 'confidentiality'
          ? String(req.query[key])
          : Number(req.query[key])
      );
    }
  }
  return { where, params };
}

/** Moc sap xep cua thu vien: ngay xoa (thung rac) hoac ngay tai len. */
const DOC_SORT_KEY = 'COALESCE(dc.deleted_at, dc.created_at)';

router.get('/', (req, res) => {
  const { where, params } = documentWhere(req);
  res.json(
    db
      .prepare(
        `${DOC_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${DOC_SORT_KEY} DESC, dc.id DESC`
      )
      .all(...params)
  );
});

/**
 * Thu vien tai lieu theo trang (1.21.0) — moi nhat truoc, tai dan khi cuon. Ban day
 * du `GET /` van giu cho cac khung tai lieu gan voi mot khach / co hoi / the (it dong).
 */
router.get('/page', (req, res) => {
  const { where, params } = documentWhere(req);
  const limit = pageLimit(req.query.limit);
  const after = afterCursor(decodeCursor(req.query.cursor), DOC_SORT_KEY, 'dc.id');
  if (after.sql) {
    where.push(after.sql);
    params.push(...after.params);
  }
  const rows = db
    .prepare(
      `${DOC_SELECT} WHERE ${where.join(' AND ')} ORDER BY ${DOC_SORT_KEY} DESC, dc.id DESC LIMIT ?`
    )
    .all(...params, limit + 1) as Record<string, unknown>[];
  res.json(
    toPage(
      rows,
      limit,
      (row) => String(row.deleted_at ?? row.created_at),
      (row) => Number(row.id)
    )
  );
});

/*
 * Tai lieu da xoa vinh vien con trong han khoi phuc (v78). Nguoi dung chi gui YEU CAU;
 * quan tri duyet o Cai dat -> Sao luu (routes/driveBackup.ts).
 */
router.get('/deleted', (req, res) => {
  res.json(listDeletedDocuments(db, req));
});

router.post('/deleted/:id/restore-request', (req, res) => {
  const id = intParam(req.params.id);
  const { reason } = parseBody(z.object({ reason: z.string().trim().max(1000).default('') }), req);
  res.status(201).json({ id: requestRestore(db, req, id, reason) });
});

/* ---------- Drive ca nhan (v79) ----------

   Chuyen len: chi nguoi tai len (kiem trong moveToPersonalDrive). Dua ve: chu tep lay tu
   Drive cua minh; nguoi khac co quyen xem chi dua ve duoc khi chu tep khong con doc duoc
   Drive (ngat ket noi, bi khoa, tep mat) — lay tu ban sao luu. */

function actorOf(req: Request) {
  return { userId: accessOf(req).userId, contactId: actorContactId(req) };
}

router.post('/bulk/personal-drive', async (req, res, next) => {
  try {
    const { ids } = parseBody(idsSchema, req);
    assertDocumentsInScope(req, ids, 'update');
    const failed: { id: number; error: string }[] = [];
    let moved = 0;
    for (const id of ids) {
      try {
        await moveToPersonalDrive(db, id, actorOf(req));
        moved += 1;
      } catch (error) {
        failed.push({ id, error: error instanceof Error ? error.message : String(error) });
      }
    }
    res.json({ moved, failed });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/personal-drive', async (req, res, next) => {
  try {
    const id = intParam(req.params.id);
    assertDocumentsInScope(req, [id], 'update');
    await moveToPersonalDrive(db, id, actorOf(req));
    res.json(reload(id));
  } catch (error) {
    next(error);
  }
});

/* Mo tep tren Drive ca nhan — chi chu tep (Q11). Nguoi khac tai ve qua CRM. */
router.get('/:id/personal-drive/open', (req, res) => {
  const id = intParam(req.params.id);
  assertDocumentsInScope(req, [id], 'read');
  const doc = required(
    db
      .prepare(
        `SELECT owner_contact_id, storage, personal_drive_link FROM documents
          WHERE id = ? AND deleted_at IS NULL`
      )
      .get(id) as
      | { owner_contact_id: number | null; storage: string; personal_drive_link: string | null }
      | undefined,
    'Không tìm thấy tài liệu'
  );
  const me = actorContactId(req);
  if (me == null || doc.owner_contact_id !== me) {
    throw new HttpError(403, 'Chỉ người tải lên mới mở được tệp trên Google Drive của họ');
  }
  if (doc.storage !== 'personal' || !doc.personal_drive_link) {
    throw new HttpError(404, 'Tài liệu này không nằm trên Google Drive của bạn');
  }
  res.redirect(doc.personal_drive_link);
});

router.post('/:id/return-to-server', async (req, res, next) => {
  try {
    const id = intParam(req.params.id);
    assertDocumentsInScope(req, [id], 'read');
    const doc = required(
      db.prepare(`${DOC_SELECT} WHERE dc.id = ? AND dc.deleted_at IS NULL`).get(id) as
        | { storage: string; owner_contact_id: number | null; personal_unavailable: number }
        | undefined,
      'Không tìm thấy tài liệu'
    );
    if (doc.storage !== 'personal') {
      res.json(reload(id));
      return;
    }
    const me = actorContactId(req);
    const isOwner = me != null && doc.owner_contact_id === me;
    if (!isOwner && !doc.personal_unavailable) {
      throw new HttpError(403, 'Tài liệu đang do người tải lên quản lý trên Google Drive của họ');
    }
    await returnToServer(db, id, isOwner ? 'personal' : 'backup');
    res.json(reload(id));
  } catch (error) {
    next(error);
  }
});

/** Chi so dem — cho nhan so tren tab va goi y cheo tab cua trang Tai lieu. */
router.get('/count', (req, res) => {
  const { where, params } = documentWhere(req);
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM documents dc WHERE ${where.join(' AND ')}`)
    .get(...params) as { n: number };
  res.json({ count: row.n });
});

router.get('/download.zip', async (req, res, next) => {
  const ids = String(req.query.ids ?? '')
    .split(',')
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0)
    .slice(0, 200);
  if (ids.length === 0) throw new HttpError(400, 'Chưa chọn tài liệu để tải');
  assertDocumentsInScope(req, ids, 'read');
  const documents = db
    .prepare(
      `SELECT id, file_name, stored_name FROM documents WHERE deleted_at IS NULL AND id IN (${placeholders(ids)}) ORDER BY id`
    )
    .all(...ids) as ZipDocument[];
  if (documents.length === 0) throw new HttpError(404, 'Không tìm thấy tài liệu có thể tải');
  try {
    await sendDocumentsZip(res, documents);
  } catch (error) {
    /* Da gui header ZIP thi khong tra JSON loi duoc nua — chi dong ket noi. */
    if (res.headersSent) res.destroy();
    else next(error);
  }
});

router.post('/', upload.single('file'), (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, 'Chưa chọn tệp để tải lên');
  let body: z.infer<typeof metadataSchema>;
  try {
    body = parseBody(metadataSchema, req);
    assertPicklistValue(db, 'doc_type', body.doc_type);
    assertDocumentLinks(req, body);
  } catch (error) {
    /* Tep da nam o thu muc tam — tu choi thi don luon, khong de rac tich lai. */
    fs.rmSync(file.path, { force: true });
    throw error;
  }
  const id = createDocument(file, { ...body, owner_contact_id: defaultOwner(req) });
  res.status(201).json(reload(id));
});

router.patch('/bulk', (req, res) => {
  const body = parseBody(idsSchema.and(metadataSchema.partial()), req);
  const { ids, ...patch } = body;
  assertDocumentsInScope(req, ids, 'update');
  assertPicklistValue(db, 'doc_type', patch.doc_type);
  assertDocumentLinks(req, patch);
  const rows = db
    .prepare(`SELECT * FROM documents WHERE deleted_at IS NULL AND id IN (${placeholders(ids)})`)
    .all(...ids) as Record<string, unknown>[];
  if (rows.length !== ids.length)
    throw new HttpError(404, 'Một hoặc nhiều tài liệu không còn tồn tại');

  db.transaction(() => {
    for (const current of rows) {
      const merged = { ...current, ...patch } as Record<string, unknown>;
      assertEntityLinks(db, {
        customer_id: merged.customer_id as number | null,
        contact_id: merged.contact_id as number | null,
        deal_id: merged.deal_id as number | null,
        contract_id: merged.contract_id as number | null,
        quotation_id: merged.quotation_id as number | null,
        card_id: merged.card_id as number | null,
      });
      assertDocumentDates(merged);
      assertQuickNoteExists(merged.quick_note_id as number | null);
      assertMeetingNoteExists(merged.meeting_note_id as number | null);
      db.prepare(
        `UPDATE documents SET name = ?, doc_type = ?, customer_id = ?, contact_id = ?, deal_id = ?,
                contract_id = ?, quotation_id = ?, card_id = ?, quick_note_id = ?, meeting_note_id = ?, description = ?, tags = ?, owner = ?,
                effective_date = ?, expires_at = ?, confidentiality = ?, search_text = ?,
                updated_at = datetime('now','localtime') WHERE id = ?`
      ).run(
        merged.name,
        merged.doc_type,
        merged.customer_id ?? null,
        merged.contact_id ?? null,
        merged.deal_id ?? null,
        merged.contract_id ?? null,
        merged.quotation_id ?? null,
        merged.card_id ?? null,
        merged.quick_note_id ?? null,
        merged.meeting_note_id ?? null,
        merged.description ?? '',
        merged.tags ?? '',
        merged.owner ?? null,
        merged.effective_date ?? null,
        merged.expires_at ?? null,
        merged.confidentiality ?? 'internal',
        buildSearchText(
          merged.name as string,
          merged.file_name as string,
          merged.description as string,
          merged.tags as string,
          merged.owner as string | null
        ),
        merged.id
      );
    }
  })();
  /* Doi khach hang thi tep tren Drive cua quan tri doi thu muc theo. */
  requestDriveFileSync(db);
  for (const row of rows) followPersonalFolder(Number(row.id));
  res.json({ updated: rows.length });
});

router.post('/bulk/trash', (req, res) => {
  const { ids } = parseBody(idsSchema, req);
  assertDocumentsInScope(req, ids, 'delete');
  const result = db.transaction(() => {
    const updated = db
      .prepare(
        `UPDATE documents SET deleted_at = datetime('now','localtime'), updated_at = datetime('now','localtime') WHERE deleted_at IS NULL AND id IN (${placeholders(ids)})`
      )
      .run(...ids);
    for (const id of ids) unverifyBySource(db, 'document', id);
    return updated;
  })();
  res.json({ trashed: result.changes });
});

router.post('/bulk/restore', (req, res) => {
  const { ids } = parseBody(idsSchema, req);
  assertDocumentsInScope(req, ids, 'delete', true);
  const result = db
    .prepare(
      `UPDATE documents SET deleted_at = NULL, updated_at = datetime('now','localtime') WHERE deleted_at IS NOT NULL AND id IN (${placeholders(ids)})`
    )
    .run(...ids);
  res.json({ restored: result.changes });
});

router.get('/:id/download', async (req, res, next) => {
  const id = intParam(req.params.id);
  assertDocumentsInScope(req, [id], 'read');
  const doc = required(
    db.prepare(`SELECT * FROM documents WHERE id = ? AND deleted_at IS NULL`).get(id),
    'Không tìm thấy tài liệu'
  ) as { id: number; stored_name: string; file_name: string; mime: string };
  let opened: OpenedFile;
  try {
    /* Tep o may chu, hoac tren Drive ca nhan cua nguoi tai len (v79). */
    opened = await openDocumentFile(db, doc);
  } catch (error) {
    next(error);
    return;
  }
  /*
   * `.webm` la kieu container dung chung cho ca audio va video nen thu vien
   * mime cua Express doan theo duoi tep se luon ra "video/webm" — sai voi ghi
   * am chi co audio (VoiceNoteRecorder.tsx), khien mot so trinh phat kem
   * duong hon co the tu choi phat. Dat Content-Type tu mime that su da luu
   * luc tai len (chinh xac hon suy doan theo duoi tep) TRUOC khi goi download
   * de "send" (ben trong res.download) khong tu ghi de.
   */
  res.type(doc.mime);
  sendOpenedFile(res, next, opened, { downloadName: doc.file_name });
});

router.patch('/:id', (req, res) => {
  const id = intParam(req.params.id);
  assertDocumentsInScope(req, [id], 'update', true);
  const body = parseBody(metadataSchema.partial(), req);
  assertDocumentLinks(req, body);
  const current = required(
    db.prepare(`SELECT * FROM documents WHERE id = ?`).get(id),
    'Không tìm thấy tài liệu'
  ) as Record<string, unknown>;
  const merged = { ...current, ...body } as Record<string, unknown>;
  assertPicklistValue(db, 'doc_type', body.doc_type, current.doc_type as string);
  assertEntityLinks(db, {
    customer_id: merged.customer_id as number | null,
    contact_id: merged.contact_id as number | null,
    deal_id: merged.deal_id as number | null,
    contract_id: merged.contract_id as number | null,
    quotation_id: merged.quotation_id as number | null,
    card_id: merged.card_id as number | null,
  });
  assertDocumentDates(merged);
  assertQuickNoteExists(merged.quick_note_id as number | null);
  assertMeetingNoteExists(merged.meeting_note_id as number | null);
  db.prepare(
    `UPDATE documents SET name = ?, doc_type = ?, customer_id = ?, contact_id = ?, deal_id = ?,
            contract_id = ?, quotation_id = ?, card_id = ?, quick_note_id = ?, meeting_note_id = ?, description = ?, tags = ?, owner = ?,
            effective_date = ?, expires_at = ?, confidentiality = ?, search_text = ?,
            updated_at = datetime('now','localtime') WHERE id = ?`
  ).run(
    merged.name,
    merged.doc_type,
    merged.customer_id ?? null,
    merged.contact_id ?? null,
    merged.deal_id ?? null,
    merged.contract_id ?? null,
    merged.quotation_id ?? null,
    merged.card_id ?? null,
    merged.quick_note_id ?? null,
    merged.meeting_note_id ?? null,
    merged.description ?? '',
    merged.tags ?? '',
    merged.owner ?? null,
    merged.effective_date ?? null,
    merged.expires_at ?? null,
    merged.confidentiality ?? 'internal',
    buildSearchText(
      merged.name as string,
      merged.file_name as string,
      merged.description as string,
      merged.tags as string,
      merged.owner as string | null
    ),
    id
  );
  requestDriveFileSync(db);
  followPersonalFolder(id);
  // Lap chi muc chay nen: doc PDF/DOCX ton thoi gian va khong duoc lam cham phan hoi.
  void indexDocument(db, id).catch((error: unknown) =>
    console.warn('[ai-index] Khong cap nhat duoc chi muc tai lieu:', error)
  );
  res.json(reload(id));
});

router.post('/:id/restore', (req, res) => {
  const id = intParam(req.params.id);
  assertDocumentsInScope(req, [id], 'delete', true);
  const result = db
    .prepare(
      `UPDATE documents SET deleted_at = NULL, updated_at = datetime('now','localtime') WHERE id = ? AND deleted_at IS NOT NULL`
    )
    .run(id);
  if (result.changes === 0) throw new HttpError(404, 'Không tìm thấy tài liệu trong thùng rác');
  void indexDocument(db, id).catch((error: unknown) =>
    console.warn('[ai-index] Khong khoi phuc duoc chi muc tai lieu:', error)
  );
  res.json(reload(id));
});

router.delete('/:id/permanent', (req, res) => {
  const id = intParam(req.params.id);
  assertDocumentsInScope(req, [id], 'delete', true);
  required(
    db.prepare(`SELECT id FROM documents WHERE id = ? AND deleted_at IS NOT NULL`).get(id),
    'Chỉ tài liệu trong thùng rác mới được xóa vĩnh viễn'
  );
  permanentlyDeleteDocument(id, {
    userId: accessOf(req).userId || null,
    contactId: actorContactId(req),
  });
  res.json({ ok: true });
});

router.delete('/:id', (req, res) => {
  const id = intParam(req.params.id);
  assertDocumentsInScope(req, [id], 'delete');
  const result = db.transaction(() => {
    const updated = db
      .prepare(
        `UPDATE documents SET deleted_at = datetime('now','localtime'), updated_at = datetime('now','localtime') WHERE id = ? AND deleted_at IS NULL`
      )
      .run(id);
    if (updated.changes > 0) unverifyBySource(db, 'document', id);
    return updated;
  })();
  if (result.changes === 0) throw new HttpError(404, 'Không tìm thấy tài liệu');
  res.json({ ok: true });
});

export default router;
