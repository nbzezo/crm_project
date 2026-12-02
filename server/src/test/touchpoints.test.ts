import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-touchpoints-'));
process.env.WORKFLOW_DATA_DIR = fixtureRoot;
process.env.WORKFLOW_DB_PATH = ':memory:';

const { db, closeDatabase } = await import('../db/connection.ts');
const { customerLastTouchSql, dealLastTouchSql } = await import('../lib/touchpoints.ts');

after(() => {
  closeDatabase();
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
});

const id = (sql: string, ...args: unknown[]) =>
  Number(db.prepare(sql).run(...args).lastInsertRowid);
const customer = (name: string) =>
  id(`INSERT INTO customers (name, org_kind, status) VALUES (?, 'customer', 'customer')`, name);
const deal = (customerId: number, title: string) =>
  id(
    `INSERT INTO deals (customer_id, title, stage, value_vnd) VALUES (?, ?, 'negotiating', 1)`,
    customerId,
    title
  );
const project = (customerId: number | null, name: string) =>
  id(`INSERT INTO projects (customer_id, name) VALUES (?, ?)`, customerId, name);
const interaction = (customerId: number, dealId: number | null, at: string) =>
  id(
    `INSERT INTO interactions (customer_id, deal_id, type, occurred_at, summary) VALUES (?, ?, 'call', ?, 'x')`,
    customerId,
    dealId,
    at
  );
const note = (n: {
  customer?: number | null;
  deal?: number | null;
  project?: number | null;
  at: string | null;
  purpose?: string;
  deleted?: boolean;
}) =>
  id(
    `INSERT INTO meeting_notes (customer_id, deal_id, project_id, title, meeting_at, purpose_key, deleted_at)
     VALUES (?, ?, ?, 'BB', ?, ?, ?)`,
    n.customer ?? null,
    n.deal ?? null,
    n.project ?? null,
    n.at,
    n.purpose ?? 'meeting',
    n.deleted ? '2026-01-01 00:00' : null
  );

test('lần liên hệ cuối viết thẳng khớp view customer_touchpoints với mọi cơ hội và khách', () => {
  const future = (
    db.prepare(`SELECT date('now','localtime','+3 days') AS d`).get() as { d: string }
  ).d;
  const a = customer('A');
  const b = customer('B');
  const c = customer('C khong lien he');
  const da = deal(a, 'Co hoi A');
  const db2 = deal(b, 'Co hoi B');
  const dEmpty = deal(c, 'Co hoi trong');
  const pa = project(a, 'Du an A');
  const pNone = project(null, 'Du an noi bo');

  interaction(a, null, '2026-01-02 08:00');
  interaction(a, da, '2026-01-05');
  // Bien ban gan thang khach, kem co hoi: tinh cho ca khach lan co hoi.
  note({ customer: a, deal: da, at: '2026-02-01 09:00' });
  // Khach rong -> lay khach qua co hoi.
  note({ customer: null, deal: db2, at: '2026-03-01 10:00' });
  // Khach rong, khong co hoi -> lay khach qua du an.
  note({ customer: null, project: pa, at: '2026-04-01 11:00' });
  note({ customer: null, project: pNone, at: '2026-05-01' });
  // Khong duoc tinh: hop tuong lai, da xoa, sai muc dich, khong co gio.
  note({ customer: b, deal: db2, at: `${future} 09:00` });
  note({ customer: null, deal: da, at: '2026-06-01', deleted: true });
  note({ customer: null, deal: db2, at: '2026-07-01', purpose: 'plan' });
  note({ customer: a, deal: da, at: null });

  const deals = db
    .prepare(
      `SELECT d.id, ${dealLastTouchSql('d.id')} AS fast,
              (SELECT MAX(i.occurred_at) FROM customer_touchpoints i WHERE i.deal_id = d.id) AS view
         FROM deals d ORDER BY d.id`
    )
    .all() as { id: number; fast: string | null; view: string | null }[];
  const customers = db
    .prepare(
      `SELECT c.id, ${customerLastTouchSql('c.id')} AS fast,
              (SELECT MAX(i.occurred_at) FROM customer_touchpoints i WHERE i.customer_id = c.id) AS view
         FROM customers c ORDER BY c.id`
    )
    .all() as { id: number; fast: string | null; view: string | null }[];

  for (const row of [...deals, ...customers]) assert.equal(row.fast, row.view, `#${row.id}`);
  assert.deepEqual(
    deals.map((row) => [row.id, row.fast]),
    [
      [da, '2026-02-01 09:00'],
      [db2, '2026-03-01 10:00'],
      [dEmpty, null],
    ]
  );
  assert.deepEqual(
    customers.map((row) => [row.id, row.fast]),
    [
      [a, '2026-04-01 11:00'],
      [b, '2026-03-01 10:00'],
      [c, null],
    ]
  );
});

test('truy vấn viết thẳng đi theo chỉ mục, không quét bảng hay dựng chỉ mục tạm', () => {
  const planOf = (sql: string) =>
    (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail);
  for (const detail of [
    ...planOf(`SELECT d.id, ${dealLastTouchSql('d.id')} FROM deals d`),
    ...planOf(`SELECT c.id, ${customerLastTouchSql('c.id')} FROM customers c`),
  ]) {
    assert.doesNotMatch(detail, /AUTOMATIC/, detail);
    assert.doesNotMatch(detail, /^SCAN tp_/, detail);
  }
});
