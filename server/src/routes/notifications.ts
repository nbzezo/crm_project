import { Router, type Request } from 'express';
import { z } from 'zod';
import { firstStatusOfKind, requireActiveStatus } from '../lib/taskStatuses.ts';
import { db } from '../db/connection.ts';
import { accessOf, actorContactId } from '../middleware/currentUser.ts';
import { assertCardAccess, ownerInScope } from '../lib/recordAccess.ts';
import { HttpError, parseBody, required } from '../lib/validate.ts';
import { setCardStatus } from '../services/cardService.ts';
import { guardLeaveStatus } from '../services/taskFlowService.ts';
import { feedNotificationsFor } from '../services/feedNotify.ts';
import { isBackupAdmin } from '../services/documentRestoreService.ts';

const router = Router();
const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Thời điểm phải có dạng YYYY-MM-DDTHH:mm');

type NotificationKind = 'reminder' | 'event' | 'task' | 'crm' | 'system' | 'feed';
type Severity = 'info' | 'warning' | 'critical';

interface SourceRow {
  id: number;
  title: string;
  body: string;
  due_at: string | null;
  created_at: string;
  link: string | null;
  card_id: number | null;
  customer_id: number | null;
  deal_id: number | null;
  severity: Severity;
  previous_is_read?: number;
  source_can_undo?: number;
}

interface StateRow {
  notification_key: string;
  is_read: number;
  snoozed_until: string | null;
}

interface NotificationItem extends SourceRow {
  key: string;
  kind: NotificationKind;
  source_id: number;
  is_read: boolean;
  snoozed_until: string | null;
  can_complete: boolean;
  can_undo: boolean;
}

const prefixTable = {
  reminder: 'reminders',
  event: 'calendar_events',
  task: 'cards',
  ai: 'ai_notifications',
  /* v69: thong bao Bang tin — moi dong thuoc MOT nguoi nhan, xem services/feedNotify.ts. */
  feed: 'feed_notifications',
  /* v78: yeu cau khoi phuc tai lieu — dang cho (quan tri) hoac da xu ly (nguoi yeu cau). */
  docreq: 'document_restore_requests',
  /* v79: tai lieu tren Drive ca nhan khong doc duoc — chi quan tri sao luu. */
  docdrive: 'documents',
} as const;

function parseKey(key: string): { prefix: keyof typeof prefixTable; id: number } {
  const match = /^(reminder|event|task|ai|feed|docreq|docdrive)-(\d+)$/.exec(key);
  if (!match) throw new HttpError(400, 'Khóa thông báo không hợp lệ');
  return { prefix: match[1] as keyof typeof prefixTable, id: Number(match[2]) };
}

/**
 * Thong bao AI / CRM tro toi mot ban ghi qua `link`: chi hien voi nguoi xem duoc ban
 * ghi do. Canh bao khong gan ban ghi nao (tong hop toan he thong) chi danh cho nguoi
 * co pham vi `ai` toan cong ty — noi dung cua no cong don tren du lieu cua moi nguoi.
 */
export function aiNotificationVisible(req: Request, link: string | null): boolean {
  const match = /^\/(deals|customers|contracts)\/(\d+)/.exec(link ?? '');
  if (!match) return accessOf(req).visibleContactIds('ai', 'read') === 'all';
  const id = Number(match[2]);
  if (match[1] === 'deals') {
    const row = db.prepare(`SELECT owner_contact_id AS owner FROM deals WHERE id = ?`).get(id) as
      { owner: number | null } | undefined;
    return row != null && ownerInScope(req, 'deals', 'read', row.owner);
  }
  if (match[1] === 'customers') {
    const row = db
      .prepare(`SELECT owner_contact_id AS owner FROM customers WHERE id = ?`)
      .get(id) as { owner: number | null } | undefined;
    return row != null && ownerInScope(req, 'customers', 'read', row.owner);
  }
  const row = db
    .prepare(
      `SELECT COALESCE(d.owner_contact_id, c.owner_contact_id) AS owner
         FROM contracts x
         LEFT JOIN deals d ON d.id = x.deal_id
         LEFT JOIN customers c ON c.id = x.customer_id
        WHERE x.id = ?`
    )
    .get(id) as { owner: number | null } | undefined;
  return row != null && ownerInScope(req, 'contracts', 'read', row.owner);
}

/**
 * Nguon cua mot khoa thong bao phai thuoc HOP THU CUA NGUOI GOI — cung luat voi
 * GET / ben duoi. Ngoai pham vi thi nhu khong ton tai.
 */
function ensureSource(req: Request, key: string, action: 'read' | 'update' = 'read') {
  const parsed = parseKey(key);
  const me = actorContactId(req);
  const gone = 'Thông báo không còn tồn tại';
  if (parsed.prefix === 'feed') {
    /* Thong bao Bang tin cua nguoi khac phai nhu khong ton tai. */
    required(
      db
        .prepare(`SELECT id FROM feed_notifications WHERE id = ? AND contact_id = ?`)
        .get(parsed.id, me ?? 0),
      gone
    );
    return parsed;
  }
  if (parsed.prefix === 'task') {
    assertCardAccess(req, parsed.id, action, gone);
    return parsed;
  }
  if (parsed.prefix === 'docdrive') {
    if (action !== 'read' || unreadablePersonalRows(req, parsed.id).length === 0) {
      throw new HttpError(404, gone);
    }
    return parsed;
  }
  if (parsed.prefix === 'docreq') {
    if (action !== 'read' || !restoreRequestVisible(req, parsed.id)) throw new HttpError(404, gone);
    return parsed;
  }
  if (parsed.prefix === 'ai') {
    const row = required(
      db.prepare(`SELECT link FROM ai_notifications WHERE id = ?`).get(parsed.id) as
        { link: string | null } | undefined,
      gone
    );
    if (!aiNotificationVisible(req, row.link)) throw new HttpError(404, gone);
    return parsed;
  }
  const row = required(
    db
      .prepare(`SELECT owner_contact_id FROM ${prefixTable[parsed.prefix]} WHERE id = ?`)
      .get(parsed.id) as { owner_contact_id: number | null } | undefined,
    gone
  );
  if (!ownerInScope(req, 'tasks', action, row.owner_contact_id)) throw new HttpError(404, gone);
  return parsed;
}

/** Thong bao yeu cau khoi phuc: quan tri thay yeu cau dang cho, nguoi gui thay ket qua. */
function restoreRequestRows(req: Request, me: number | null, onlyId?: number): SourceRow[] {
  const admin = isBackupAdmin(req);
  return db
    .prepare(
      `SELECT r.id,
              CASE r.status WHEN 'pending' THEN 'Yêu cầu khôi phục tài liệu'
                            WHEN 'approved' THEN 'Tài liệu đã được khôi phục'
                            ELSE 'Yêu cầu khôi phục bị từ chối' END AS title,
              CASE r.status WHEN 'pending'
                     THEN r.requested_by_name || ' muốn khôi phục “' || r.document_name || '”'
                   ELSE '“' || r.document_name || '”'
                        || CASE WHEN r.decision_note <> '' THEN ' — ' || r.decision_note ELSE '' END
              END AS body,
              NULL AS due_at, COALESCE(r.decided_at, r.created_at) AS created_at,
              CASE r.status WHEN 'pending' THEN '/settings?tab=backup'
                            WHEN 'approved' THEN '/documents?tab=files&focus=' || r.restored_document_id
                            ELSE '/documents?tab=files&view=deleted' END AS link,
              NULL AS card_id, NULL AS customer_id, NULL AS deal_id,
              CASE r.status WHEN 'rejected' THEN 'warning' ELSE 'info' END AS severity,
              0 AS source_can_undo
         FROM document_restore_requests r
        WHERE (? IS NULL OR r.id = ?)
          AND ((? = 1 AND r.status = 'pending')
            OR (r.status <> 'pending' AND r.requested_by_contact_id = ?
                AND r.decided_at >= datetime('now','localtime','-30 days')))
        ORDER BY created_at DESC LIMIT 100`
    )
    .all(onlyId ?? null, onlyId ?? null, admin ? 1 : 0, me ?? -1) as SourceRow[];
}

/** Quan tri: tai lieu tren Drive ca nhan dang phai phuc vu tu ban sao luu. */
function unreadablePersonalRows(req: Request, onlyId?: number): SourceRow[] {
  if (!isBackupAdmin(req)) return [];
  return db
    .prepare(
      `SELECT d.id, 'Tài liệu trên Drive cá nhân không đọc được' AS title,
              '“' || d.name || '” của ' || COALESCE(c.full_name, 'người đã nghỉ')
                || ' — đang dùng bản sao lưu' AS body,
              NULL AS due_at, d.personal_drive_missing_at AS created_at,
              '/documents?tab=files&focus=' || d.id AS link,
              NULL AS card_id, NULL AS customer_id, NULL AS deal_id,
              'warning' AS severity, 0 AS source_can_undo
         FROM documents d
         LEFT JOIN contacts c ON c.id = d.owner_contact_id
        WHERE d.storage = 'personal' AND d.personal_drive_missing_at IS NOT NULL
          AND d.deleted_at IS NULL AND (? IS NULL OR d.id = ?)
        ORDER BY d.personal_drive_missing_at DESC LIMIT 100`
    )
    .all(onlyId ?? null, onlyId ?? null) as SourceRow[];
}

function restoreRequestVisible(req: Request, id: number): boolean {
  return restoreRequestRows(req, actorContactId(req), id).length > 0;
}

/** Trang thai doc / hoan la cua tung nguoi (v72). */
function requireMe(req: Request): number {
  const me = actorContactId(req);
  if (me == null) throw new HttpError(400, 'Tài khoản chưa gắn với nhân sự');
  return me;
}

function upsertState(
  contactId: number,
  key: string,
  isRead: boolean,
  snoozedUntil: string | null | undefined
) {
  db.prepare(
    `INSERT INTO notification_states
       (contact_id, notification_key, is_read, read_at, snoozed_until, updated_at)
     VALUES (?, ?, ?, CASE WHEN ? = 1 THEN datetime('now','localtime') END, ?, datetime('now','localtime'))
     ON CONFLICT(contact_id, notification_key) DO UPDATE SET
       is_read = excluded.is_read,
       read_at = CASE WHEN excluded.is_read = 1 THEN COALESCE(notification_states.read_at, datetime('now','localtime'))
                      ELSE NULL END,
       snoozed_until = CASE WHEN ? = 1 THEN notification_states.snoozed_until
                            ELSE excluded.snoozed_until END,
       updated_at = datetime('now','localtime')`
  ).run(
    contactId,
    key,
    isRead ? 1 : 0,
    isRead ? 1 : 0,
    snoozedUntil ?? null,
    snoozedUntil === undefined ? 1 : 0
  );
}

function notificationLink(
  row: SourceRow,
  source: 'reminder' | 'event' | 'task' | 'ai' | 'feed' | 'docreq' | 'docdrive'
) {
  if (row.card_id) return null;
  if (row.deal_id) return `/deals/${row.deal_id}`;
  if (row.customer_id) return `/customers/${row.customer_id}`;
  if (source === 'reminder') {
    return `/calendar?cv=list&cd=${row.due_at?.slice(0, 10) ?? ''}&focus=reminder-${row.id}`;
  }
  if (source === 'event') {
    return row.link;
  }
  return row.link;
}

router.get('/', (req, res) => {
  const me = actorContactId(req);
  /* Hop thu la CUA TOI: nhac hen va lich minh tao (ban ghi vo chu truoc v40 van hien). */
  const reminders = db
    .prepare(
      `SELECT r.id, r.title,
              COALESCE(NULLIF(r.note, ''), k.title, d.title, c.name, 'Nhắc hẹn cá nhân') AS body,
              r.due_at, r.created_at, NULL AS link, r.card_id, r.customer_id, r.deal_id,
              CASE WHEN r.due_at < strftime('%Y-%m-%dT%H:%M','now','localtime')
                   THEN 'warning' ELSE 'info' END AS severity,
              1 AS source_can_undo
         FROM reminders r
         LEFT JOIN cards k ON k.id = r.card_id
        LEFT JOIN customers c ON c.id = r.customer_id
        LEFT JOIN deals d ON d.id = r.deal_id
        WHERE r.is_done = 0
          AND (r.owner_contact_id IS NULL OR r.owner_contact_id = ?)
          AND r.due_at <= strftime('%Y-%m-%dT%H:%M', datetime('now','localtime','+7 days'))
        ORDER BY r.due_at LIMIT 100`
    )
    .all(me) as SourceRow[];

  const events = db
    .prepare(
      `SELECT e.id, e.title,
              COALESCE(NULLIF(e.description, ''), NULLIF(e.location, ''), 'Sự kiện trong lịch') AS body,
              strftime('%Y-%m-%dT%H:%M', datetime(e.start_at, '-' || e.reminder_minutes || ' minutes')) AS due_at,
              e.created_at,
              '/calendar?cv=list&cd=' || substr(e.start_at, 1, 10) || '&focus=event-' || e.id AS link,
              NULL AS card_id, NULL AS customer_id, NULL AS deal_id,
              CASE WHEN strftime('%Y-%m-%dT%H:%M', datetime(e.start_at, '-' || e.reminder_minutes || ' minutes'))
                              < strftime('%Y-%m-%dT%H:%M','now','localtime')
                   THEN 'warning' ELSE 'info' END AS severity,
              1 AS source_can_undo
         FROM calendar_events e
        WHERE e.status = 'pending' AND e.reminder_minutes IS NOT NULL
          AND strftime('%Y-%m-%dT%H:%M', datetime(e.start_at, '-' || e.reminder_minutes || ' minutes'))
              <= strftime('%Y-%m-%dT%H:%M', datetime('now','localtime','+7 days'))
          AND e.start_at >= strftime('%Y-%m-%dT%H:%M', datetime('now','localtime','-30 days'))
          AND (e.owner_contact_id IS NULL OR e.owner_contact_id = ?)
        ORDER BY due_at LIMIT 100`
    )
    .all(me) as SourceRow[];

  const tasks = db
    .prepare(
      `SELECT k.id, k.title,
              b.name || ' · ' || l.name || COALESCE(' · ' || a.full_name, '') AS body,
              k.due_date || 'T23:59' AS due_at, k.created_at, NULL AS link,
              k.id AS card_id, k.customer_id, k.deal_id,
              CASE WHEN k.due_date < date('now','localtime') OR k.priority = 'urgent' THEN 'critical'
                   WHEN k.priority = 'high' THEN 'warning' ELSE 'info' END AS severity,
              CASE WHEN k.recur_rule IS NULL THEN 1 ELSE 0 END AS source_can_undo
         FROM cards k
         JOIN lists l ON l.id = k.list_id
         JOIN boards b ON b.id = l.board_id
         LEFT JOIN contacts a ON a.id = k.assignee_contact_id
        WHERE k.is_done = 0 AND k.is_archived = 0 AND b.is_archived = 0
          AND k.due_date IS NOT NULL
          AND k.due_date <= date('now','localtime','+7 days')
          /* Hop thu la CUA TOI: viec minh phu trach, cong voi viec chua giao cho ai
             (deo ai nhan thi khong ai thay no den han). Truoc v37 "toi" la co
             contacts.is_me dung chung cho ca he thong. */
          AND (k.assignee_contact_id IS NULL OR k.assignee_contact_id = ?)
        ORDER BY k.due_date, k.priority DESC LIMIT 100`
    )
    .all(me) as SourceRow[];

  const ai = (
    db
      .prepare(
        `SELECT id, title, body, NULL AS due_at, created_at, link,
                NULL AS card_id, NULL AS customer_id, NULL AS deal_id,
                severity, is_read AS previous_is_read, 0 AS source_can_undo
           FROM ai_notifications
          ORDER BY created_at DESC LIMIT 100`
      )
      .all() as SourceRow[]
  ).filter((row) => aiNotificationVisible(req, row.link));

  const feed: SourceRow[] =
    me == null
      ? []
      : feedNotificationsFor(me).map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          due_at: null,
          created_at: n.created_at,
          link: `/feed/posts/${n.post_id}`,
          card_id: null,
          customer_id: null,
          deal_id: null,
          severity: n.severity,
          previous_is_read: n.is_read,
          source_can_undo: 0,
        }));

  const restoreRequests = restoreRequestRows(req, me);
  const unreadablePersonal = unreadablePersonalRows(req);

  const states = new Map(
    (
      db
        .prepare(
          `SELECT notification_key, is_read, snoozed_until FROM notification_states
            WHERE contact_id = ?`
        )
        .all(me ?? 0) as StateRow[]
    ).map((state) => [state.notification_key, state])
  );
  const now = db.prepare(`SELECT strftime('%Y-%m-%dT%H:%M','now','localtime') AS now`).get() as {
    now: string;
  };
  const items: NotificationItem[] = [];

  const append = (
    rows: SourceRow[],
    source: 'reminder' | 'event' | 'task' | 'ai' | 'feed' | 'docreq' | 'docdrive'
  ) => {
    for (const row of rows) {
      const key = `${source}-${row.id}`;
      const state = states.get(key);
      if (state?.snoozed_until && state.snoozed_until > now.now) continue;
      const crmLink =
        row.link?.startsWith('/deals/') ||
        row.link?.startsWith('/customers/') ||
        row.link?.startsWith('/contracts');
      const kind: NotificationKind =
        source === 'ai'
          ? crmLink
            ? 'crm'
            : 'system'
          : source === 'docreq' || source === 'docdrive'
            ? 'system'
            : source === 'feed'
              ? 'feed'
              : source;
      const { previous_is_read: previousIsRead, source_can_undo: sourceCanUndo, ...itemRow } = row;
      items.push({
        ...itemRow,
        key,
        kind,
        source_id: row.id,
        link: notificationLink(row, source),
        is_read: state ? state.is_read === 1 : previousIsRead === 1,
        snoozed_until: state?.snoozed_until ?? null,
        can_complete: source === 'reminder' || source === 'event' || source === 'task',
        can_undo:
          (source === 'reminder' || source === 'event' || source === 'task') && sourceCanUndo === 1,
      });
    }
  };

  append(reminders, 'reminder');
  append(events, 'event');
  append(tasks, 'task');
  append(ai, 'ai');
  append(feed, 'feed');
  append(restoreRequests, 'docreq');
  append(unreadablePersonal, 'docdrive');
  items.sort((a, b) => {
    if (a.due_at && b.due_at) return a.due_at.localeCompare(b.due_at);
    if (a.due_at) return -1;
    if (b.due_at) return 1;
    return b.created_at.localeCompare(a.created_at);
  });

  const counts: Record<NotificationKind, number> = {
    reminder: 0,
    event: 0,
    task: 0,
    crm: 0,
    system: 0,
    feed: 0,
  };
  for (const item of items) counts[item.kind] += 1;
  res.json({ items, unread_count: items.filter((item) => !item.is_read).length, counts });
});

router.patch('/:key/state', (req, res) => {
  const key = req.params.key ?? '';
  const parsed = ensureSource(req, key);
  const me = requireMe(req);
  const body = parseBody(
    z
      .object({
        is_read: z.boolean().optional(),
        snoozed_until: localDateTime.nullable().optional(),
      })
      .refine((value) => value.is_read !== undefined || value.snoozed_until !== undefined, {
        message: 'Cần ít nhất một trạng thái để cập nhật',
      }),
    req
  );
  const current = db
    .prepare(
      `SELECT is_read FROM notification_states WHERE contact_id = ? AND notification_key = ?`
    )
    .get(me, key) as { is_read: number } | undefined;
  const isRead = body.is_read ?? current?.is_read === 1;
  upsertState(me, key, isRead, body.snoozed_until);
  /* Chi Bang tin moi la dong rieng tung nguoi; `ai_notifications.is_read` dung chung
     nen khong ghi nua — trang thai doc nay da nam trong notification_states (v72). */
  if (parsed.prefix === 'feed' && body.is_read !== undefined) {
    db.prepare(`UPDATE ${prefixTable[parsed.prefix]} SET is_read = ? WHERE id = ?`).run(
      isRead ? 1 : 0,
      parsed.id
    );
  }
  res.json({ key, is_read: isRead, snoozed_until: body.snoozed_until });
});

router.post('/read-all', (req, res) => {
  const { keys } = parseBody(z.object({ keys: z.array(z.string()).min(1).max(250) }), req);
  const me = requireMe(req);
  db.transaction(() => {
    for (const key of [...new Set(keys)]) {
      const parsed = ensureSource(req, key);
      upsertState(me, key, true, undefined);
      if (parsed.prefix === 'feed') {
        db.prepare(`UPDATE ${prefixTable[parsed.prefix]} SET is_read = 1 WHERE id = ?`).run(
          parsed.id
        );
      }
    }
  })();
  res.json({ ok: true });
});

router.post('/:key/complete', (req, res) => {
  const key = req.params.key ?? '';
  const parsed = ensureSource(req, key, 'update');
  const body = parseBody(
    z.object({
      done: z.boolean(),
      /* Khoa trang thai de hoan tac (v67: cau hinh duoc). */
      restore_status: z.string().trim().min(1).max(60).optional(),
      skip_flow: z.boolean().optional(),
    }),
    req
  );
  let previousStatus: string | undefined;

  if (parsed.prefix === 'reminder') {
    db.prepare(`UPDATE reminders SET is_done = ? WHERE id = ?`).run(body.done ? 1 : 0, parsed.id);
  } else if (parsed.prefix === 'event') {
    db.prepare(
      `UPDATE calendar_events
          SET status = ?, completed_at = CASE WHEN ? = 1 THEN datetime('now','localtime') ELSE NULL END,
              updated_at = datetime('now','localtime')
        WHERE id = ?`
    ).run(body.done ? 'done' : 'pending', body.done ? 1 : 0, parsed.id);
  } else if (parsed.prefix === 'task') {
    const card = required(
      db
        .prepare(`SELECT COALESCE(status_key, status) AS status FROM cards WHERE id = ?`)
        .get(parsed.id),
      'Không tìm thấy công việc'
    ) as { status: string };
    previousStatus = card.status;
    const next = body.done
      ? firstStatusOfKind(db, 'done')
      : body.restore_status
        ? requireActiveStatus(db, body.restore_status).key
        : firstStatusOfKind(db, 'todo');
    const actor = actorContactId(req);
    guardLeaveStatus(parsed.id, card.status, next, { skip: body.skip_flow, actorContactId: actor });
    setCardStatus(parsed.id, next, { actorContactId: actor });
  } else {
    throw new HttpError(400, 'Cảnh báo CRM/hệ thống không có hành động hoàn thành');
  }

  const me = actorContactId(req);
  if (me != null) upsertState(me, key, body.done, undefined);
  res.json({ ok: true, previous_status: previousStatus });
});

export default router;
