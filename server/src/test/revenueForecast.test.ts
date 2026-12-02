import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/*
 * Ke hoach doanh thu cua co hoi va du bao cuoi nam (v77 / 1.46.0).
 *
 * Dieu quan trong nhat: ke hoach CHI LA DU KIEN — co hoi Thang khong sinh doanh thu
 * that; ke hoach chi rut khoi du bao khi doanh thu that cua chinh co hoi (qua hop dong)
 * da co o thang do.
 */

const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-forecast-'));
process.env.WORKFLOW_DATA_DIR = fixtureRoot;
process.env.WORKFLOW_DB_PATH = ':memory:';
// Test ghi thang vao CSDL roi doc lai ngay — bo nho dem phan hoi se tra so cu.
process.env.WORKFLOW_RESPONSE_CACHE = 'off';
process.env.WORKFLOW_SESSION_SECRET = 'test-secret-value-at-least-32-characters-long';
process.env.WORKFLOW_ADMIN_USER = 'admin';
process.env.WORKFLOW_ADMIN_PASSWORD = 'admin-password-1';
process.env.WORKFLOW_ADMIN_EMAIL = 'admin@congty.vn';

const { createApp } = await import('../app.ts');
const { db, closeDatabase } = await import('../db/connection.ts');
const { ensureAdminUser } = await import('../services/auth/bootstrapAdmin.ts');
const { buildForecast, planContribution } = await import('../services/revenueForecast.ts');
const { isReplaced } = await import('../services/dealRevenuePlan.ts');

await ensureAdminUser();

let server: Server;
let baseUrl = '';
let cookie = '';

const customer = Number(
  db.prepare(`INSERT INTO customers (name, org_kind) VALUES ('Khách A', 'customer')`).run()
    .lastInsertRowid
);
const own = Number(
  db.prepare(`INSERT INTO customers (name, org_kind) VALUES ('Công ty mình', 'own')`).run()
    .lastInsertRowid
);
const lanContact = Number(
  db.prepare(`INSERT INTO contacts (customer_id, full_name) VALUES (?, 'Lan')`).run(own)
    .lastInsertRowid
);
const lan = Number(
  db
    .prepare(
      `INSERT INTO users (username, password_hash, password_salt, email, full_name, contact_id)
       VALUES ('lan', 'x', 'x', 'lan@congty.vn', 'Lan', ?)`
    )
    .run(lanContact).lastInsertRowid
);
const svcA = Number(
  db.prepare(`INSERT INTO services (name) VALUES ('Dịch vụ A')`).run().lastInsertRowid
);
const svcB = Number(
  db.prepare(`INSERT INTO services (name) VALUES ('Dịch vụ B')`).run().lastInsertRowid
);

function addDeal(title: string, stage: string, probability: number): number {
  return Number(
    db
      .prepare(
        `INSERT INTO deals (customer_id, title, stage, probability, value_vnd, owner_contact_id)
         VALUES (?, ?, ?, ?, 0, ?)`
      )
      .run(customer, title, stage, probability, lanContact).lastInsertRowid
  );
}

before(async () => {
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Khong khoi dong duoc test server');
  baseUrl = `http://127.0.0.1:${address.port}`;
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin-password-1' }),
  });
  cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
});

after(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  );
  closeDatabase();
  if (fixtureRoot.startsWith(os.tmpdir())) fs.rmSync(fixtureRoot, { recursive: true, force: true });
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function call(method: string, pathname: string, body?: unknown): Promise<Json> {
  /* GET bo qua bo nho dem phan hoi (5 phut) de doc dung so vua ghi. */
  const url =
    method === 'GET'
      ? `${baseUrl}${pathname}${pathname.includes('?') ? '&' : '?'}fresh=1`
      : `${baseUrl}${pathname}`;
  const res = await fetch(url, {
    method,
    headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(res.ok, `${method} ${pathname} -> ${res.status} ${await res.clone().text()}`);
  return res.json();
}

async function status(method: string, pathname: string, body?: unknown): Promise<number> {
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: { cookie, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res.status;
}

const months = (from: number, count: number, amount: number) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [`2026-${String(from + i).padStart(2, '0')}`, amount])
  );

test('planContribution: dang mo x xac suat, Thang 100%, Loai tru / Thua / dong = 0', () => {
  const base = { deal_id: 1, am_user_id: 0, period: '2026-01', amount_vnd: 1000, probability: 40 };
  assert.deepEqual(planContribution({ ...base, status: 'open', category: 'pipeline' }), {
    commit_pipeline_vnd: 0,
    weighted_pipeline_vnd: 400,
    best_pipeline_vnd: 1000,
  });
  assert.equal(
    planContribution({ ...base, status: 'open', category: 'commit' }).commit_pipeline_vnd,
    1000
  );
  assert.deepEqual(planContribution({ ...base, status: 'won_pending', category: 'pipeline' }), {
    won_pending_vnd: 1000,
  });
  for (const s of ['omitted', 'lost', 'closed'] as const)
    assert.deepEqual(planContribution({ ...base, status: s, category: 'pipeline' }), {});
});

test('buildForecast: ba con so va so voi KPI', () => {
  const report = buildForecast(
    2026,
    [
      {
        am_user_id: 1,
        period: '2026-01',
        amount_vnd: 100,
        is_forecast_stage: false,
        group: 'base',
      },
      { am_user_id: 1, period: '2026-02', amount_vnd: 50, is_forecast_stage: true, group: 'new' },
    ],
    [
      {
        deal_id: 9,
        am_user_id: 1,
        period: '2026-03',
        amount_vnd: 200,
        status: 'open',
        category: 'commit',
        probability: 50,
      },
      {
        deal_id: 8,
        am_user_id: 2,
        period: '2026-03',
        amount_vnd: 30,
        status: 'won_pending',
        category: 'pipeline',
        probability: 100,
      },
    ],
    [{ am_user_id: 1, period: '2026-03', target_vnd: 500 }]
  );
  assert.equal(report.totals.actual_vnd, 100);
  assert.equal(report.totals.contract_forecast_vnd, 50);
  assert.equal(report.totals.commit_vnd, 100 + 50 + 30 + 200);
  assert.equal(report.totals.forecast_vnd, 100 + 50 + 30 + 100);
  assert.equal(report.totals.best_vnd, 100 + 50 + 30 + 200);
  /* Nen (100) khong tinh vao phan so voi KPI. */
  assert.equal(report.totals.kpi_forecast_vnd, 50 + 30 + 100);
  assert.equal(report.totals.kpi_target_vnd, 500);
  assert.equal(report.months.length, 12);
  assert.equal(report.by_am.find((r) => r.am_user_id === 2)?.totals.forecast_vnd, 30);
});

test('isReplaced: khop theo ky va dich vu; thieu dich vu thi coi nhu khop', () => {
  const c = [{ service_id: 5, period: '2026-03', amount_vnd: 10 }];
  assert.equal(isReplaced(5, '2026-03', c), true);
  assert.equal(isReplaced(6, '2026-03', c), false);
  assert.equal(isReplaced(5, '2026-04', c), false);
  assert.equal(isReplaced(null, '2026-03', c), true);
  assert.equal(
    isReplaced(6, '2026-03', [{ service_id: null, period: '2026-03', amount_vnd: 1 }]),
    true
  );
});

test('luu / doc ke hoach theo dich vu; sua, them, xoa dong', async () => {
  const deal = addDeal('Triển khai CRM', 'negotiating', 60);
  const saved = await call('PUT', `/api/deals/${deal}/revenue-plan`, {
    lines: [
      { service_id: svcA, contract_kind: 'new', months: months(10, 3, 100) },
      { service_id: svcB, contract_kind: 'expansion', months: { '2026-12': 50, '2026-11': 0 } },
    ],
  });
  assert.equal(saved.lines.length, 2);
  assert.equal(saved.plan_total_vnd, 350);
  assert.equal(saved.status, 'open');
  /* O bang 0 khong luu. */
  assert.deepEqual(saved.lines[1].months, { '2026-12': 50 });

  const [first] = saved.lines;
  const again = await call('PUT', `/api/deals/${deal}/revenue-plan`, {
    lines: [{ id: first.id, service_id: svcA, months: { '2026-10': 70 } }],
  });
  assert.equal(again.lines.length, 1);
  assert.equal(again.lines[0].id, first.id);
  assert.equal(again.plan_total_vnd, 70);

  /* Dong cua co hoi khac / dich vu khong ton tai bi tu choi. */
  assert.equal(
    await status('PUT', `/api/deals/${deal}/revenue-plan`, {
      lines: [{ id: 999999, months: {} }],
    }),
    422
  );
  assert.equal(
    await status('PUT', `/api/deals/${deal}/revenue-plan`, {
      lines: [{ service_id: 999999, months: {} }],
    }),
    422
  );
  assert.equal(
    await status('PUT', `/api/deals/${deal}/revenue-plan`, {
      lines: [{ months: { '2026-13': 5 } }],
    }),
    400
  );
});

test('co hoi Thang KHONG tu sinh doanh thu; du bao tinh 100% cho toi khi co hop dong', async () => {
  const deal = addDeal('Gia hạn hạ tầng', 'negotiating', 50);
  await call('PUT', `/api/deals/${deal}/revenue-plan`, {
    lines: [{ service_id: svcA, months: months(1, 12, 10) }],
  });
  const linesBefore = (
    db.prepare(`SELECT COUNT(*) AS n FROM customer_services`).get() as { n: number }
  ).n;
  const cellsBefore = (
    db.prepare(`SELECT COUNT(*) AS n FROM service_revenues`).get() as { n: number }
  ).n;

  await call('PATCH', `/api/deals/${deal}/move`, { stage: 'won' });
  assert.equal(
    (db.prepare(`SELECT COUNT(*) AS n FROM customer_services`).get() as { n: number }).n,
    linesBefore
  );
  assert.equal(
    (db.prepare(`SELECT COUNT(*) AS n FROM service_revenues`).get() as { n: number }).n,
    cellsBefore
  );

  const plan = await call('GET', `/api/deals/${deal}/revenue-plan`);
  assert.equal(plan.status, 'won_pending');

  let report = await call('GET', '/api/forecast?year=2026');
  let row = report.deals.find((d: Json) => d.id === deal);
  assert.equal(row.status, 'won_pending');
  assert.equal(row.year_plan_vnd, 120);
  assert.equal(row.weighted_vnd, 120);
  assert.equal(row.am_user_id, lan);

  /* Hop dong that ky cho co hoi, admin nhap doanh thu thang 1-3 cho dich vu A. */
  const contract = Number(
    db
      .prepare(`INSERT INTO contracts (customer_id, deal_id, name) VALUES (?, ?, 'HĐ 01')`)
      .run(customer, deal).lastInsertRowid
  );
  const line = Number(
    db
      .prepare(
        `INSERT INTO customer_services (customer_id, service_id, contract_id, am_user_id) VALUES (?, ?, ?, ?)`
      )
      .run(customer, svcA, contract, lan).lastInsertRowid
  );
  for (const p of ['2026-01', '2026-02', '2026-03'])
    db.prepare(
      `INSERT INTO service_revenues (line_id, period, amount_vnd, forecast_vnd, stage) VALUES (?, ?, 8, 8, 'paid')`
    ).run(line, p);

  report = await call('GET', '/api/forecast?year=2026');
  row = report.deals.find((d: Json) => d.id === deal);
  assert.equal(row.replaced_vnd, 30);
  assert.equal(row.year_plan_vnd, 90);
  const jan = report.months.find((m: Json) => m.period === '2026-01');
  /* Thang 1 chi con doanh thu that (8), khong cong them ke hoach (10). */
  assert.equal(jan.won_pending_vnd, 0);
  assert.ok(jan.actual_vnd >= 8);

  const detail = await call('GET', `/api/deals/${deal}/revenue-plan`);
  assert.deepEqual(detail.lines[0].replaced_periods, ['2026-01', '2026-02', '2026-03']);
  assert.equal(detail.contracted_total_vnd, 24);
});

test('hang muc, Loai tru, Thua va Dong ke hoach', async () => {
  const deal = addDeal('Mở rộng kho', 'quoted', 40);
  await call('PUT', `/api/deals/${deal}/revenue-plan`, {
    lines: [{ service_id: svcB, months: { '2026-06': 1000 } }],
  });
  const june = async () =>
    (await call('GET', '/api/forecast?year=2026')).months.find((m: Json) => m.period === '2026-06');
  const before = await june();

  await call('PATCH', `/api/deals/${deal}`, { forecast_category: 'commit' });
  const commit = await june();
  assert.equal(commit.commit_pipeline_vnd - before.commit_pipeline_vnd, 1000);
  assert.equal(commit.weighted_pipeline_vnd, before.weighted_pipeline_vnd);

  await call('PATCH', `/api/deals/${deal}`, { forecast_category: 'omitted' });
  const omitted = await june();
  assert.equal(omitted.best_pipeline_vnd, before.best_pipeline_vnd - 1000);

  await call('PATCH', `/api/deals/${deal}`, {
    forecast_category: 'pipeline',
    revenue_plan_closed: true,
  });
  assert.equal((await call('GET', `/api/deals/${deal}/revenue-plan`)).status, 'closed');
  assert.equal((await june()).best_pipeline_vnd, before.best_pipeline_vnd - 1000);

  await call('PATCH', `/api/deals/${deal}`, { revenue_plan_closed: false });
  assert.equal((await june()).best_pipeline_vnd, before.best_pipeline_vnd);
  assert.equal((await june()).weighted_pipeline_vnd, before.weighted_pipeline_vnd);
});

test('quyen report.forecast: chi Quan tri he thong va Tong giam doc duoc cap san', () => {
  const rows = db
    .prepare(
      `SELECT p.code, pp.action, pp.scope FROM position_permissions pp
         JOIN positions p ON p.id = pp.position_id
        WHERE pp.resource = 'report.forecast' ORDER BY p.code, pp.action`
    )
    .all() as { code: string; action: string; scope: string }[];
  assert.deepEqual(
    rows.map((r) => `${r.code}:${r.action}:${r.scope}`),
    ['ceo:export:all', 'ceo:read:all', 'system_admin:export:all', 'system_admin:read:all']
  );
});

test('xuat Excel du bao', async () => {
  const res = await fetch(`${baseUrl}/api/forecast/export.xlsx?year=2026`, { headers: { cookie } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /spreadsheetml/);
  assert.ok((await res.arrayBuffer()).byteLength > 1000);
});
