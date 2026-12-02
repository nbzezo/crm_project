import fs from 'node:fs';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import Database from 'better-sqlite3';
import { BACKUP_DIR, db } from '../db/connection.ts';
import { createBackupFile } from '../lib/backup.ts';
import { HttpError } from '../lib/validate.ts';
import { accessOf, requirePermission } from '../middleware/currentUser.ts';
import { isFeedSuperAdmin, memberGroupsSql } from '../services/feedService.ts';

/**
 * Xuat du lieu doi pham vi TOAN CONG TY, khong chi doi co quyen xuat.
 *
 * Ban xuat JSON va CSV la nhung cau truy van viet tay tren toan bang — chung
 * KHONG di qua lop loc pham vi. Mot vi tri duoc cau hinh `data.export` o muc
 * `Của mình` se nhan ve toan bo CSDL trong khi nguoi cau hinh tin rang ho vua
 * gioi han lai. Tu choi thang con hon im lang lam sai y dinh cua ho.
 *
 * Muon xuat theo pham vi hep hon thi phai ghep bo loc vao tung cau CSV truoc —
 * khi do bo dieu kien nay di.
 */
function requireFullExportScope(req: Request, _res: Response, next: NextFunction): void {
  if (accessOf(req).scopeOf('data.export', 'export') === 'all') {
    next();
    return;
  }
  next(
    new HttpError(
      403,
      'Xuất dữ liệu cần phạm vi Toàn công ty. Bản xuất không lọc theo đơn vị được.'
    )
  );
}
import { fold } from '../lib/viSearch.ts';
import { scopeWhereOrUnowned, type ScopeClause } from '../lib/scope.ts';
import { linkedBranch, taskBranch } from '../lib/linkedScope.ts';
import { documentScope } from '../lib/documentScope.ts';
import type { PermissionResource } from '@workflow/contracts';
import { todayLocal } from '../lib/dates.ts';
import { telemetrySnapshot } from '../lib/telemetry.ts';
import { workerPoolStats } from '../lib/workerPool.ts';
import { responseCacheStats } from '../lib/responseCache.ts';
import { schedulerStats } from '../lib/scheduler.ts';

const router = Router();

router.get('/telemetry', requirePermission('settings.app', 'read'), (_req, res) => {
  res.json({
    ...telemetrySnapshot(),
    worker_pool: workerPoolStats(),
    cache: responseCacheStats(),
    scheduler: schedulerStats(),
  });
});

/*
 * Danh sach bang duoc xuat qua GET /export.
 *
 * Day tung la mang viet tay dung o schema v10/v11 roi khong duoc cap nhat theo 18
 * phien ban migration sau do — am tham bo sot 21 bang (toan bo AI, Du an, Delivery,
 * Bàn giao...) khoi ban xuat/sao luu JSON ma khong canh bao gi. server/src/test/
 * exportTables.test.ts doi chieu danh sach nay voi moi CREATE TABLE that o schema
 * moi nhat — quen them bang moi vao day se lam test do fail, khong con am tham nua.
 */
export const EXPORT_TABLES = [
  'customers',
  'contacts',
  'deals',
  'contracts',
  'quotations',
  'documents',
  'services',
  'customer_services',
  'service_revenues',
  // v45 — TB thang nam truoc de so sanh doanh thu Nen
  'revenue_baselines',
  // v46 — chi tieu KPI doanh thu theo AM
  'revenue_kpi_targets',
  'boards',
  'lists',
  'cards',
  // v44 — theo doi va dong thoi gian cong viec
  'task_watchers',
  'task_activity',
  'checklist_items',
  // v66 — quy trinh theo trang thai (cha truoc con)
  'card_flows',
  'card_flow_steps',
  // v67 — trang thai cong viec cau hinh duoc
  'task_statuses',
  'labels',
  // card_labels la VIEW tu v9 (chi cac lien ket loai 'card'); label_links moi la bang goc
  'card_labels',
  'label_links',
  'card_comments',
  'interactions',
  'reminders',
  // v11 — lich ca nhan
  'calendar_events',
  // v10 — cham diem co hoi. deal_scorecard la VIEW nen khong xuat.
  'deal_scores',
  'deal_committee',
  'deal_events',
  'deal_competitors',
  'deal_score_history',
  // v70 — danh gia 4 cau hoi va nhat ky quyet dinh
  'deal_assessments',
  'deal_decisions',
  // v71 — danh gia nhanh 10 cau
  'deal_quick_answers',
  // v77 — ke hoach doanh thu theo thang cua co hoi
  'deal_revenue_lines',
  'deal_revenue_forecasts',
  'app_settings',
  // v6 — truong thong tin tuy chinh theo bang
  'card_fields',
  'card_field_values',
  // v13 — AI Copilot da nha cung cap
  'ai_provider_configs',
  'ai_models',
  'ai_usage_logs',
  'ai_feedback',
  'ai_action_proposals',
  'ai_document_chunks',
  'ai_automations',
  'ai_automation_runs',
  'ai_notifications',
  // v16 — nhat ky nhac viec
  'task_nudges',
  // v17 — lop du an
  'projects',
  // v18 — truot han, phu thuoc
  'card_due_changes',
  'card_dependencies',
  // v20 — trung tam thong bao
  'notification_states',
  // v21 — thong bao qua Telegram
  'telegram_settings',
  'telegram_sent_log',
  // v23 — nhat ky thay doi CRM/du an
  'entity_change_log',
  // v24 — checklist ban giao
  'deal_handover_items',
  // v26 — rui ro du an
  'project_risks',
  // v30 — ghi chu hop cho Co hoi va Du an
  'meeting_notes',
  'meeting_note_attendees',
  // v32 — Ghi chu nhanh (Quick Notes)
  'quick_notes',
  'quick_note_relations',
  // v37 — phien chat voi Tro ly AI
  'ai_chat_sessions',
  'ai_chat_messages',
  /* v39 — so do to chuc va phan quyen. La du lieu NGHIEP VU, khong phai du lieu
     dang nhap: mat cay don vi va ma tran quyen thi khoi phuc xong van phai dung
     lai ca cau hinh bang tay. `users` / `sessions` / token / SMTP thi van o
     ngoai (xem NON_BUSINESS trong exportTables.test.ts). */
  'org_unit_kinds',
  'org_units',
  'positions',
  'position_permissions',
  'user_positions',
  // v54 — goi y co hoi / ban them va quyet dinh nhan-bo qua
  'customer_suggestions',
  // v62 — danh muc dong (ly do thua, loai tuong tac, loai tai lieu...)
  'picklist_items',
  // v64 — pipeline va giai doan co hoi
  'pipelines',
  'pipeline_stages',
  // v68 — bang tin nhom (cha truoc con)
  'feed_groups',
  'feed_group_members',
  'feed_posts',
  'feed_post_attachments',
  'feed_post_links',
  'feed_post_reactions',
  'feed_comments',
  'feed_comment_likes',
  'feed_mentions',
  'feed_post_acks',
  'feed_post_saves',
  'feed_poll_options',
  'feed_poll_votes',
  'feed_event_rsvps',
  // v69 — thong bao bang tin theo tung nguoi nhan
  'feed_notifications',
] as const;

/** FR-SRC-01: tim Account, Contact, Opportunity, Contract, Document (khong dau). */
router.get('/search', (req, res) => {
  const q = fold(String(req.query.q ?? '').trim());
  if (!q) {
    res.json({
      cards: [],
      customers: [],
      contacts: [],
      deals: [],
      contracts: [],
      documents: [],
      quickNotes: [],
      posts: [],
    });
    return;
  }
  const like = `%${q}%`;
  const access = accessOf(req);
  /* Moi nhom ket qua di qua DUNG luat pham vi cua man hinh tuong ung — tim kiem tung
     tra ve khach hang, co hoi, tep va ca ghi chu nhanh (du lieu ca nhan) cua toan
     cong ty. Khong co quyen doc loai nao thi nhom do rong. */
  const scoped = (resource: PermissionResource, clause: () => ScopeClause): ScopeClause | null =>
    access.can(resource, 'read') ? clause() : null;
  const run = (clause: ScopeClause | null, sql: (where: string) => string, ...params: unknown[]) =>
    clause === null
      ? []
      : db.prepare(sql(clause.sql ? ` AND ${clause.sql}` : '')).all(...params, ...clause.params);

  const cards = run(
    scoped('tasks', () => taskBranch(req, 'k.id')),
    (scope) =>
      `SELECT k.id, k.title, k.priority, k.due_date, k.is_done, b.name AS board_name, c.name AS customer_name
         FROM cards k
         JOIN lists l ON l.id = k.list_id
         JOIN boards b ON b.id = l.board_id
         LEFT JOIN customers c ON c.id = k.customer_id
        WHERE k.search_text LIKE ? AND k.is_archived = 0${scope}
        ORDER BY k.is_done, k.updated_at DESC LIMIT 8`,
    like
  );

  const customers = run(
    scoped('customers', () => scopeWhereOrUnowned(req, 'customers', 'read', 'owner_contact_id')),
    /* Muc nay hien duoi tieu de "Khach hang" nen chi liet ke org_kind='customer';
       to chuc noi bo / doi tac tim o trang To chuc & nhan su. */
    (scope) =>
      `SELECT id, name, industry, phone, status FROM customers
        WHERE org_kind = 'customer' AND search_text LIKE ?${scope} ORDER BY name LIMIT 8`,
    like
  );

  /* Nguoi lien he cua khach hang theo pham vi `contacts`; nhan su noi bo (to chuc
     khong phai khach hang) ai dang nhap cung thay o So do to chuc nen giu nguyen. */
  const contactScope = scoped('contacts', () => linkedBranch(req, 'ct.id', 'contact', 'read'));
  const contacts = (
    db
      .prepare(
        `SELECT ct.id, ct.customer_id, ct.full_name, ct.title, ct.phone, ct.email, c.name AS customer_name
           FROM contacts ct JOIN customers c ON c.id = ct.customer_id
          WHERE c.org_kind <> 'customer'${
            contactScope === null
              ? ''
              : contactScope.sql
                ? ` OR ${contactScope.sql}`
                : ` OR c.org_kind = 'customer'`
          }`
      )
      .all(...(contactScope?.params ?? [])) as {
      full_name: string;
      title: string | null;
      customer_name: string;
    }[]
  )
    .filter(
      (c) =>
        fold(c.full_name).includes(q) ||
        fold(c.title ?? '').includes(q) ||
        fold(c.customer_name).includes(q)
    )
    .slice(0, 8);

  const deals = run(
    scoped('deals', () => scopeWhereOrUnowned(req, 'deals', 'read', 'd.owner_contact_id')),
    (scope) =>
      `SELECT d.id, d.title, d.stage, d.value_vnd, c.name AS customer_name
         FROM deals d JOIN customers c ON c.id = d.customer_id AND c.org_kind = 'customer'
        WHERE (d.search_text LIKE ? OR c.search_text LIKE ?)${scope}
        ORDER BY d.updated_at DESC LIMIT 8`,
    like,
    like
  );

  const contracts = run(
    scoped('contracts', () =>
      scopeWhereOrUnowned(
        req,
        'contracts',
        'read',
        'COALESCE(dd.owner_contact_id, c.owner_contact_id)'
      )
    ),
    (scope) =>
      `SELECT k.id, k.name, k.number, k.status, k.end_date, k.value_vnd, c.name AS customer_name
         FROM contracts k JOIN customers c ON c.id = k.customer_id AND c.org_kind = 'customer'
         LEFT JOIN deals dd ON dd.id = k.deal_id
        WHERE (k.search_text LIKE ? OR c.search_text LIKE ?)${scope}
        ORDER BY k.end_date LIMIT 8`,
    like,
    like
  );

  const documents = run(
    scoped('documents', () => documentScope(req, 'read', 'dc')),
    (scope) =>
      `SELECT dc.id, dc.name, dc.doc_type, dc.file_name, c.name AS customer_name
         FROM documents dc
         LEFT JOIN customers c ON c.id = dc.customer_id
        WHERE dc.deleted_at IS NULL
          AND dc.search_text LIKE ?${scope} ORDER BY dc.created_at DESC LIMIT 8`,
    like
  );

  /* Ghi chu nhanh la du lieu ca nhan — cap tren cung khong thay (xem dataScope.test.ts). */
  const quickNotes = run(
    scoped('notes', () => linkedBranch(req, 'id', 'quick_note', 'read')),
    (scope) =>
      `SELECT id, title, updated_at FROM quick_notes
        WHERE deleted_at IS NULL AND search_text LIKE ?${scope}
        ORDER BY updated_at DESC LIMIT 8`,
    like
  );

  /* Bang tin (1.34.0): chi bai cua nhom minh tham gia, cong voi nhom tu lap cong khai
     — cung ranh gioi voi trang Bang tin (services/feedService.ts). */
  const groups = memberGroupsSql(accessOf(req).contactId);
  const posts = db
    .prepare(
      `SELECT p.id, substr(p.body, 1, 160) AS excerpt, p.kind, p.created_at,
              g.name AS group_name, c.full_name AS author_name
         FROM feed_posts p
         JOIN feed_groups g ON g.id = p.group_id
         LEFT JOIN contacts c ON c.id = p.author_contact_id
        WHERE p.deleted_at IS NULL AND p.status = 'published' AND p.search_text LIKE ?
          AND (p.group_id IN (${groups.sql})
               OR (g.kind = 'custom' AND g.visibility = 'public' AND g.is_archived = 0)
               ${isFeedSuperAdmin(req) ? 'OR 1' : ''})
        ORDER BY p.created_at DESC LIMIT 8`
    )
    .all(like, ...groups.params);

  res.json({ cards, customers, contacts, deals, contracts, documents, quickNotes, posts });
});

/* Ban sao luu la NGUYEN tep CSDL — cung dieu kien voi /export: can pham vi toan cong ty. */
router.get(
  '/backups',
  requirePermission('data.export', 'export'),
  requireFullExportScope,
  (_req, res) => {
    const files = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.endsWith('.db'))
      .map((f) => {
        const stat = fs.statSync(path.join(BACKUP_DIR, f));
        return { name: f, size: stat.size, created_at: stat.mtime.toISOString() };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    res.json(files);
  }
);

router.post(
  '/backup',
  requirePermission('data.export', 'export'),
  requireFullExportScope,
  async (_req, res, next) => {
    try {
      const file = await createBackupFile(db);
      /* Khong tra duong dan tuyet doi tren may chu ra client. */
      res.json({ name: file.name, size: file.size });
    } catch (err) {
      next(err);
    }
  }
);

const SAFE_BACKUP_NAME = /^[\w.-]+\.db$/;

router.get(
  '/backups/:name/download',
  requirePermission('data.export', 'export'),
  requireFullExportScope,
  (req, res) => {
    const name = String(req.params.name);
    if (!SAFE_BACKUP_NAME.test(name)) throw new HttpError(400, 'Tên file không hợp lệ');
    const file = path.join(BACKUP_DIR, name);
    if (!fs.existsSync(file)) throw new HttpError(404, 'Không tìm thấy bản sao lưu');
    res.download(file, name);
  }
);

router.get(
  '/export',
  requirePermission('data.export', 'export'),
  requireFullExportScope,
  async (_req, res, next) => {
    const date = todayLocal().replace(/-/g, '');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=workflow-export-${date}.json`);
    try {
      await streamExport(res);
    } catch (err) {
      /* Da gui mot phan thi khong doi duoc ma loi nua — cat ket noi de tep tai ve
         hong ro rang thay vi trong nhu day du. */
      if (res.headersSent) res.destroy(err instanceof Error ? err : undefined);
      else next(err);
    }
  }
);

/**
 * Ghi ban xuat theo luong (1.24.0): `{ exported_at, data: { bang: [dong, ...] } }`,
 * moi dong mot dong JSON.
 *
 * Truoc day dung ca CSDL thanh MOT chuoi trong RAM (328 MB chuoi, 1,7 GB RAM voi 120.000
 * viec) — them du lieu la cham gioi han do dai chuoi cua Node hoac het RAM container.
 *
 * Doc tu mot ket noi CHI DOC rieng, trong mot giao dich: ban xuat la anh chup nhat
 * quan cua mot thoi diem (che do WAL cho doc song song), va ket noi chinh van phuc vu
 * nguoi dung khac trong luc cho mang day du lieu di. CSDL trong bo nho (test) khong mo
 * duoc ket noi thu hai nen doc thang tren ket noi chinh.
 */
async function streamExport(res: Response): Promise<void> {
  const file = db.name;
  const source =
    file && file !== ':memory:' && fs.existsSync(file)
      ? new Database(file, { readonly: true, fileMustExist: true })
      : null;
  const write = async (chunk: string) => {
    if (res.destroyed) throw new Error('Người dùng đã hủy tải bản xuất');
    if (!res.write(chunk)) {
      await new Promise<void>((resolve, reject) => {
        const onDrain = () => {
          res.off('close', onClose);
          resolve();
        };
        const onClose = () => {
          res.off('drain', onDrain);
          reject(new Error('Người dùng đã hủy tải bản xuất'));
        };
        res.once('drain', onDrain);
        res.once('close', onClose);
      });
    }
  };
  try {
    source?.exec('BEGIN');
    await write(`{"exported_at":${JSON.stringify(new Date().toISOString())},"data":{`);
    let firstTable = true;
    for (const table of EXPORT_TABLES) {
      await write(`${firstTable ? '' : ','}\n${JSON.stringify(table)}:[`);
      firstTable = false;
      const statement = (source ?? db).prepare(`SELECT * FROM ${table}`);
      /* Ket noi rieng: duyet tung dong. Ket noi chinh (test): lay het — trong luc
         duyet, ket noi bi giu ban, khong duoc nhuong cho request khac. */
      const rows = source ? statement.iterate() : statement.all();
      let first = true;
      let buffer = '';
      for (const row of rows) {
        buffer += `${first ? '' : ','}\n${JSON.stringify(row)}`;
        first = false;
        if (buffer.length > 64 * 1024) {
          await write(buffer);
          buffer = '';
        }
      }
      await write(`${buffer}]`);
    }
    await write('}}\n');
    res.end();
  } finally {
    if (source) {
      if (source.inTransaction) source.exec('COMMIT');
      source.close();
    }
  }
}

/* ---------- NFR-06: xuat CSV cho Account / Contact / Opportunity / Task ---------- */

const CSV_QUERIES: Record<string, { sql: string; label: string }> = {
  customers: {
    label: 'khach-hang',
    sql: `SELECT name AS "Tên doanh nghiệp", short_name AS "Tên viết tắt", tax_code AS "Mã số thuế",
                 industry AS "Ngành nghề", size AS "Quy mô", source AS "Nguồn", status AS "Trạng thái",
                 phone AS "Điện thoại", email AS "Email", website AS "Website", address AS "Địa chỉ",
                 notes AS "Ghi chú" FROM customers WHERE org_kind = 'customer' ORDER BY name`,
  },
  contacts: {
    label: 'nguoi-lien-he',
    sql: `SELECT ct.full_name AS "Họ tên", c.name AS "Doanh nghiệp", ct.title AS "Chức vụ",
                 ct.department AS "Phòng ban", ct.phone AS "Điện thoại", ct.email AS "Email",
                 ct.zalo AS "Zalo", ct.linkedin AS "LinkedIn", ct.buying_role AS "Vai trò mua",
                 ct.relationship AS "Mức độ quan hệ", ct.notes AS "Ghi chú"
            FROM contacts ct JOIN customers c ON c.id = ct.customer_id ORDER BY c.name, ct.full_name`,
  },
  deals: {
    label: 'co-hoi',
    sql: `SELECT d.title AS "Tên cơ hội", c.name AS "Doanh nghiệp", d.product AS "Sản phẩm",
                 COALESCE(ps.label, d.stage) AS "Giai đoạn", d.probability AS "Xác suất %", d.value_vnd AS "Giá trị",
                 d.won_value_vnd AS "Giá trị chốt", d.expected_close_date AS "Dự kiến chốt",
                 d.next_action AS "Hành động tiếp theo", d.next_action_date AS "Ngày hành động",
                 d.source AS "Nguồn", d.competitor AS "Đối thủ",
                 COALESCE(lr.label, d.lost_reason) AS "Lý do thua",
                 d.bant_total AS "BANT", d.p4_total AS "4P", s.quadrant AS "Ô ma trận",
                 CASE WHEN s.v1_no_event = 1 OR s.v2_no_economic = 1 THEN 'Có' ELSE '' END AS "Veto",
                 s.score_age_days AS "Tuổi điểm (ngày)",
                 d.notes AS "Ghi chú"
            FROM deals d JOIN customers c ON c.id = d.customer_id AND c.org_kind = 'customer'
            JOIN deal_scorecard s ON s.deal_id = d.id
            LEFT JOIN picklist_items lr ON lr.list_key = 'lost_reason' AND lr.item_key = d.lost_reason
            LEFT JOIN pipeline_stages ps ON ps.key = d.stage
           ORDER BY d.updated_at DESC`,
  },
  /* Xuat chi tiet cham diem: moi dong mot yeu to, kem bang chung — de ra soat
     xem diem nao dang duoc cham ma khong co can cu. */
  scores: {
    label: 'cham-diem-co-hoi',
    sql: `SELECT d.title AS "Cơ hội", c.name AS "Doanh nghiệp", sc.factor AS "Yếu tố",
                 CASE WHEN sc.factor IN ('budget','authority','need','timeline') THEN 'BANT' ELSE '4P' END AS "Trục",
                 sc.score AS "Điểm", sc.status AS "Trạng thái",
                 CASE sc.verified WHEN 1 THEN 'Đã xác thực' ELSE 'Chưa xác thực' END AS "Xác thực",
                 sc.evidence AS "Bằng chứng", sc.challenge AS "Phản biện", sc.scored_at AS "Chấm lúc"
            FROM deal_scores sc
            JOIN deals d ON d.id = sc.deal_id
            JOIN customers c ON c.id = d.customer_id AND c.org_kind = 'customer'
           ORDER BY d.id, sc.factor`,
  },
  tasks: {
    label: 'cong-viec',
    sql: `SELECT k.title AS "Công việc", b.name AS "Bảng", l.name AS "Danh sách",
                 c.name AS "Khách hàng", d.title AS "Cơ hội", k.priority AS "Ưu tiên",
                 ac.full_name AS "Người phụ trách", ao.name AS "Tổ chức phụ trách",
                 pr.name AS "Dự án",
                 k.start_date AS "Bắt đầu", k.due_date AS "Hạn",
                 k.baseline_due_date AS "Hạn ban đầu",
                 (SELECT COUNT(*) FROM card_due_changes dc WHERE dc.card_id = k.id) AS "Số lần dời hạn",
                 k.estimate_hours AS "Ước lượng (giờ)", k.spent_hours AS "Đã dùng (giờ)",
                 k.status AS "Vòng đời", k.blocked_reason AS "Lý do bị chặn",
                 CASE k.is_done WHEN 1 THEN 'Hoàn thành' ELSE 'Đang mở' END AS "Trạng thái"
            FROM cards k JOIN lists l ON l.id = k.list_id JOIN boards b ON b.id = l.board_id
            LEFT JOIN customers c ON c.id = k.customer_id
            LEFT JOIN deals d ON d.id = k.deal_id
            LEFT JOIN contacts ac ON ac.id = k.assignee_contact_id
            LEFT JOIN customers ao ON ao.id = k.assignee_org_id
            LEFT JOIN projects pr ON pr.id = b.project_id
           WHERE k.is_archived = 0 ORDER BY k.due_date IS NULL, k.due_date`,
  },
  contracts: {
    label: 'hop-dong',
    sql: `SELECT k.name AS "Tên hợp đồng", k.number AS "Số hợp đồng", c.name AS "Doanh nghiệp",
                 k.value_vnd AS "Giá trị", k.sign_date AS "Ngày ký", k.start_date AS "Bắt đầu",
                 k.end_date AS "Kết thúc", k.status AS "Trạng thái",
                 k.payment_terms AS "Điều khoản thanh toán", k.notes AS "Ghi chú"
            FROM contracts k JOIN customers c ON c.id = k.customer_id AND c.org_kind = 'customer' ORDER BY k.end_date`,
  },
  revenues: {
    label: 'doanh-thu',
    sql: `SELECT c.name AS "Khách hàng", s.name AS "Dịch vụ sử dụng", cs.am AS "AM",
                 CASE cs.contract_kind WHEN 'expansion' THEN 'Mở rộng' ELSE 'Mới' END AS "Loại hợp đồng",
                 CASE cs.contract_term WHEN 'long' THEN 'Lâu dài' WHEN 'short' THEN 'Ngắn hạn'
                      WHEN 'trial' THEN 'Dùng thử' ELSE 'Khác' END AS "Thời hạn",
                 CASE cs.status WHEN 'using' THEN 'Đang sử dụng' WHEN 'pending' THEN 'Chờ triển khai'
                      WHEN 'paused' THEN 'Tạm dừng' ELSE 'Đã ngừng' END AS "Tình trạng hợp đồng",
                 r.period AS "Kỳ", r.forecast_vnd AS "Doanh thu dự kiến",
                 r.amount_vnd AS "Doanh thu thực tế",
                 r.amount_vnd - r.forecast_vnd AS "Chênh lệch",
                 CASE r.stage WHEN 'forecast' THEN 'Dự kiến' WHEN 'reconciled' THEN 'Đã đối soát'
                      WHEN 'invoiced' THEN 'Đã xuất hóa đơn' ELSE 'Đã thanh toán' END AS "Trạng thái",
                 r.note AS "Ghi chú"
            FROM service_revenues r
            JOIN customer_services cs ON cs.id = r.line_id
            JOIN customers c ON c.id = cs.customer_id AND c.org_kind = 'customer'
            LEFT JOIN services s ON s.id = cs.service_id
           ORDER BY r.period, c.name COLLATE NOCASE`,
  },
};

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Ghi vao response, cho `drain` khi bo dem day; nem loi khi nguoi dung huy tai. */
async function writeOrWait(res: Response, chunk: string): Promise<void> {
  if (res.destroyed) throw new Error('Người dùng đã hủy tải bản xuất');
  if (res.write(chunk)) return;
  await new Promise<void>((resolve, reject) => {
    const onDrain = () => {
      res.off('close', onClose);
      resolve();
    };
    const onClose = () => {
      res.off('drain', onDrain);
      reject(new Error('Người dùng đã hủy tải bản xuất'));
    };
    res.once('drain', onDrain);
    res.once('close', onClose);
  });
}

router.get(
  '/export/:entity.csv',
  requirePermission('data.export', 'export'),
  requireFullExportScope,
  async (req, res, next) => {
    const entity = String(req.params.entity);
    const query = CSV_QUERIES[entity];
    if (!query) throw new HttpError(404, 'Không hỗ trợ xuất dữ liệu này');

    /* Ghi theo luong tren mot ket noi CHI DOC rieng (giong /export): truoc 1.37.1 la
       `.all()` + dung ca tep CSV thanh mot chuoi trong RAM — hang tram MB voi bang
       doanh thu lon, va chan moi request khac trong luc dung chuoi. */
    const file = db.name;
    const source =
      file && file !== ':memory:' && fs.existsSync(file)
        ? new Database(file, { readonly: true, fileMustExist: true })
        : null;
    const date = todayLocal();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename=${query.label}-${date}.csv`);
    try {
      const statement = (source ?? db).prepare(query.sql);
      const headers = statement.columns().map((column) => column.name);
      // BOM de Excel tren Windows doc dung tieng Viet
      let buffer = '﻿' + headers.join(',');
      /* Ket noi rieng: duyet tung dong. Ket noi chinh (test, CSDL bo nho): lay het —
         trong luc duyet ket noi bi giu, khong nhuong duoc cho request khac. */
      const rows = (source ? statement.iterate() : statement.all()) as Iterable<
        Record<string, unknown>
      >;
      for (const row of rows) {
        buffer += '\r\n' + headers.map((h) => csvCell(row[h])).join(',');
        if (buffer.length > 64 * 1024) {
          await writeOrWait(res, buffer);
          buffer = '';
        }
      }
      res.end(buffer);
    } catch (error) {
      if (res.headersSent) res.destroy();
      else next(error);
    } finally {
      source?.close();
    }
  }
);

export default router;
