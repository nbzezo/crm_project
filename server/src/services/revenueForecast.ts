import type { Request } from 'express';
import { db } from '../db/connection.ts';
import { pushScope, scopeWhereOrUnowned } from '../lib/scope.ts';
import { accessOf } from '../middleware/currentUser.ts';
import { groupOf, yearPeriods, type AnchorMode, type RevenueGroup } from './revenueSegments.ts';
import {
  isReplaced,
  loadContractedCells,
  planStatusOf,
  type ForecastCategory,
  type PlanStatus,
} from './dealRevenuePlan.ts';

/*
 * Du bao doanh thu cuoi nam (1.46.0).
 *
 * Moi thang chong cac lop:
 *  ① actual            doanh thu that da doi soat / xuat hoa don / thanh toan
 *  ② contract_forecast o doanh thu dang o buoc "Du kien" (nhap theo hop dong)
 *  ③ won_pending       ke hoach cua co hoi Thang chua co doanh thu that — 100%
 *  ④ pipeline          ke hoach cua co hoi dang mo: commit (hang Cam ket), weighted
 *                      (x xac suat), best (toan bo); co hoi "Loai tru" khong tinh
 *
 * Ba con so:
 *  Cam ket  = ① + ② + ③ + ke hoach cua co hoi hang Cam ket
 *  Du bao   = ① + ② + ③ + Σ(ke hoach x xac suat)
 *  Tot nhat = ① + ② + ③ + toan bo pipeline
 *
 * So voi chi tieu KPI: KPI chi ghi nhan doanh thu Moi / Mo rong, nen dung
 * kpi_forecast = doanh thu (moi buoc) thuoc nhom Moi / Mo rong + ③ + pipeline x xac suat.
 * Phan "mo rong tu Nen" cua KPI khong du bao duoc tu co hoi nen khong cong vao day.
 */

export const NO_AM = 0;

export interface ForecastLayers {
  actual_vnd: number;
  contract_forecast_vnd: number;
  won_pending_vnd: number;
  commit_pipeline_vnd: number;
  weighted_pipeline_vnd: number;
  best_pipeline_vnd: number;
  /** Doanh thu (moi buoc) thuoc nhom Moi / Mo rong — de so voi KPI. */
  new_expansion_vnd: number;
  kpi_target_vnd: number;
}

export interface ForecastFigures extends ForecastLayers {
  commit_vnd: number;
  forecast_vnd: number;
  best_vnd: number;
  kpi_forecast_vnd: number;
}

export interface RevenueCellInput {
  am_user_id: number;
  period: string;
  amount_vnd: number;
  /** true = con o buoc "Du kien". */
  is_forecast_stage: boolean;
  group: RevenueGroup;
}

export interface PlanCellInput {
  deal_id: number;
  am_user_id: number;
  period: string;
  amount_vnd: number;
  status: PlanStatus;
  category: ForecastCategory;
  probability: number;
}

export interface TargetInput {
  am_user_id: number;
  period: string;
  target_vnd: number;
}

function emptyLayers(): ForecastLayers {
  return {
    actual_vnd: 0,
    contract_forecast_vnd: 0,
    won_pending_vnd: 0,
    commit_pipeline_vnd: 0,
    weighted_pipeline_vnd: 0,
    best_pipeline_vnd: 0,
    new_expansion_vnd: 0,
    kpi_target_vnd: 0,
  };
}

export function withFigures(l: ForecastLayers): ForecastFigures {
  const base = l.actual_vnd + l.contract_forecast_vnd + l.won_pending_vnd;
  return {
    ...l,
    commit_vnd: base + l.commit_pipeline_vnd,
    forecast_vnd: base + l.weighted_pipeline_vnd,
    best_vnd: base + l.best_pipeline_vnd,
    kpi_forecast_vnd: l.new_expansion_vnd + l.won_pending_vnd + l.weighted_pipeline_vnd,
  };
}

function addLayers(into: ForecastLayers, from: ForecastLayers): void {
  for (const key of Object.keys(into) as (keyof ForecastLayers)[]) into[key] += from[key];
}

/** Phan cua mot o ke hoach dong vao tung lop. O cua co hoi Thua / dong / Loai tru = 0. */
export function planContribution(cell: PlanCellInput): Partial<ForecastLayers> {
  if (cell.status === 'won_pending') return { won_pending_vnd: cell.amount_vnd };
  if (cell.status !== 'open') return {};
  return {
    commit_pipeline_vnd: cell.category === 'commit' ? cell.amount_vnd : 0,
    weighted_pipeline_vnd: Math.round((cell.amount_vnd * cell.probability) / 100),
    best_pipeline_vnd: cell.amount_vnd,
  };
}

/**
 * Gop ba nguon (o doanh thu, o ke hoach da loai phan da thay bang hop dong, chi tieu)
 * thanh 12 thang + tong nam + tung AM. Ham thuan de test khong can CSDL.
 */
export function buildForecast(
  year: number,
  revenue: RevenueCellInput[],
  plan: PlanCellInput[],
  targets: TargetInput[],
  extraAms: number[] = []
) {
  const periods = yearPeriods(year);
  const byAm = new Map<number, Map<string, ForecastLayers>>();
  const cellOf = (am: number, period: string): ForecastLayers => {
    let months = byAm.get(am);
    if (!months) {
      months = new Map(periods.map((p) => [p, emptyLayers()]));
      byAm.set(am, months);
    }
    return months.get(period)!;
  };
  for (const am of extraAms) cellOf(am, periods[0]!);

  for (const r of revenue) {
    if (!periods.includes(r.period)) continue;
    const cell = cellOf(r.am_user_id, r.period);
    if (r.is_forecast_stage) cell.contract_forecast_vnd += r.amount_vnd;
    else cell.actual_vnd += r.amount_vnd;
    if (r.group !== 'base') cell.new_expansion_vnd += r.amount_vnd;
  }
  for (const p of plan) {
    if (!periods.includes(p.period)) continue;
    const cell = cellOf(p.am_user_id, p.period);
    const part = planContribution(p);
    for (const [key, value] of Object.entries(part) as [keyof ForecastLayers, number][])
      cell[key] += value;
  }
  for (const t of targets) {
    if (!periods.includes(t.period)) continue;
    cellOf(t.am_user_id, t.period).kpi_target_vnd += t.target_vnd;
  }

  const totalMonths = new Map(periods.map((p) => [p, emptyLayers()]));
  const amRows = [...byAm.entries()].map(([am, months]) => {
    const total = emptyLayers();
    for (const [period, layers] of months) {
      addLayers(total, layers);
      addLayers(totalMonths.get(period)!, layers);
    }
    return { am_user_id: am, totals: withFigures(total) };
  });
  const yearTotal = emptyLayers();
  for (const layers of totalMonths.values()) addLayers(yearTotal, layers);

  return {
    months: periods.map((period) => ({ period, ...withFigures(totalMonths.get(period)!) })),
    totals: withFigures(yearTotal),
    by_am: amRows,
  };
}

/* ---------- Doc CSDL ---------- */

/** Nguoi dung tuong ung chu so huu (contact) cua co hoi — AM cua phan ke hoach. */
function userByContact(): Map<number, number> {
  const rows = db
    .prepare(`SELECT id, contact_id FROM users WHERE contact_id IS NOT NULL`)
    .all() as { id: number; contact_id: number }[];
  return new Map(rows.map((r) => [r.contact_id, r.id]));
}

function userNames(): Map<number, { name: string; active: boolean }> {
  return new Map(
    (
      db
        .prepare(
          `SELECT id, COALESCE(NULLIF(TRIM(full_name), ''), username) AS name, is_active FROM users`
        )
        .all() as { id: number; name: string; is_active: number }[]
    ).map((u) => [u.id, { name: u.name, active: u.is_active === 1 }])
  );
}

/** `am_user_id` tren query: '' = moi AM, 'none' = chua gan AM, so = mot AM. */
function amFilterOf(value: unknown): number | null {
  if (value === 'none') return NO_AM;
  const n = Number(value);
  return value !== undefined && value !== '' && Number.isInteger(n) && n > 0 ? n : null;
}

function loadRevenueCells(req: Request, year: number, amFilter: number | null): RevenueCellInput[] {
  const where = [`c.org_kind = 'customer'`];
  const params: unknown[] = [];
  if (amFilter === NO_AM) where.push('cs.am_user_id IS NULL');
  else if (amFilter !== null) {
    where.push('cs.am_user_id = ?');
    params.push(amFilter);
  }
  pushScope(
    where,
    params,
    scopeWhereOrUnowned(req, 'report.forecast', 'read', 'cs.owner_contact_id')
  );
  const lines = db
    .prepare(
      `SELECT cs.id, cs.am_user_id, cs.contract_kind, cs.revenue_anchor_mode, cs.revenue_anchor_period
         FROM customer_services cs JOIN customers c ON c.id = cs.customer_id
        WHERE ${where.join(' AND ')}`
    )
    .all(...params) as {
    id: number;
    am_user_id: number | null;
    contract_kind: 'new' | 'expansion';
    revenue_anchor_mode: AnchorMode;
    revenue_anchor_period: string | null;
  }[];
  if (lines.length === 0) return [];
  const ids = JSON.stringify(lines.map((l) => l.id));
  const first = new Map(
    (
      db
        .prepare(
          `SELECT sr.line_id, MIN(sr.period) AS period FROM json_each(?) ids
             JOIN service_revenues sr ON sr.line_id = ids.value
            WHERE sr.amount_vnd > 0 GROUP BY sr.line_id`
        )
        .all(ids) as { line_id: number; period: string }[]
    ).map((r) => [r.line_id, r.period])
  );
  const info = new Map(lines.map((l) => [l.id, l]));
  const cells = db
    .prepare(
      `SELECT sr.line_id, sr.period, sr.amount_vnd, sr.stage FROM json_each(?) ids
         JOIN service_revenues sr ON sr.line_id = ids.value
        WHERE sr.period LIKE ? AND sr.amount_vnd > 0`
    )
    .all(ids, `${year}-%`) as {
    line_id: number;
    period: string;
    amount_vnd: number;
    stage: string;
  }[];
  return cells.map((cell) => {
    const line = info.get(cell.line_id)!;
    return {
      am_user_id: line.am_user_id ?? NO_AM,
      period: cell.period,
      amount_vnd: cell.amount_vnd,
      is_forecast_stage: cell.stage === 'forecast',
      group: groupOf(cell.period, line.contract_kind, {
        mode: line.revenue_anchor_mode ?? 'auto',
        manual_period: line.revenue_anchor_period,
        first_period: first.get(cell.line_id) ?? null,
      }),
    };
  });
}

export interface ForecastDealRow {
  id: number;
  title: string;
  customer_id: number;
  customer_name: string;
  stage: string;
  probability: number;
  forecast_category: ForecastCategory;
  status: PlanStatus;
  expected_close_date: string | null;
  am_user_id: number;
  am_name: string;
  /** Ke hoach trong nam chua co doanh thu that thay the. */
  year_plan_vnd: number;
  /** Phan dong vao con so Du bao (x xac suat; Thang chua HD = 100%). */
  weighted_vnd: number;
  /** Phan ke hoach trong nam da co doanh thu that cua co hoi. */
  replaced_vnd: number;
  months: Record<string, number>;
}

function loadPlan(req: Request, year: number, amFilter: number | null) {
  const where = [`c.org_kind = 'customer'`];
  const params: unknown[] = [`${year}-%`];
  pushScope(
    where,
    params,
    scopeWhereOrUnowned(req, 'report.forecast', 'read', 'd.owner_contact_id')
  );
  const deals = db
    .prepare(
      `SELECT d.id, d.title, d.customer_id, c.name AS customer_name, d.stage, d.stage_category,
              d.probability, d.forecast_category, d.revenue_plan_closed_at, d.expected_close_date,
              d.owner_contact_id
         FROM deals d JOIN customers c ON c.id = d.customer_id
        WHERE EXISTS (SELECT 1 FROM deal_revenue_lines l
                        JOIN deal_revenue_forecasts f ON f.line_id = l.id
                       WHERE l.deal_id = d.id AND f.period LIKE ? AND f.amount_vnd > 0)
          AND ${where.join(' AND ')}`
    )
    .all(...params) as {
    id: number;
    title: string;
    customer_id: number;
    customer_name: string;
    stage: string;
    stage_category: string;
    probability: number;
    forecast_category: ForecastCategory;
    revenue_plan_closed_at: string | null;
    expected_close_date: string | null;
    owner_contact_id: number | null;
  }[];
  const users = userByContact();
  const names = userNames();
  const withAm = deals
    .map((d) => {
      const am = d.owner_contact_id != null ? (users.get(d.owner_contact_id) ?? NO_AM) : NO_AM;
      return { ...d, am_user_id: am, status: planStatusOf(d) };
    })
    .filter((d) => amFilter === null || d.am_user_id === amFilter);
  if (withAm.length === 0) return { cells: [] as PlanCellInput[], deals: [] as ForecastDealRow[] };

  const dealIds = withAm.map((d) => d.id);
  const rows = db
    .prepare(
      `SELECT l.deal_id, l.service_id, f.period, f.amount_vnd FROM json_each(?) ids
         JOIN deal_revenue_lines l ON l.deal_id = ids.value
         JOIN deal_revenue_forecasts f ON f.line_id = l.id
        WHERE f.period LIKE ? AND f.amount_vnd > 0`
    )
    .all(JSON.stringify(dealIds), `${year}-%`) as {
    deal_id: number;
    service_id: number | null;
    period: string;
    amount_vnd: number;
  }[];
  const contracted = loadContractedCells(dealIds);
  const info = new Map(withAm.map((d) => [d.id, d]));
  const cells: PlanCellInput[] = [];
  const summary = new Map<
    number,
    { plan: number; weighted: number; replaced: number; months: Record<string, number> }
  >();
  for (const row of rows) {
    const deal = info.get(row.deal_id)!;
    const s = summary.get(row.deal_id) ?? { plan: 0, weighted: 0, replaced: 0, months: {} };
    summary.set(row.deal_id, s);
    if (isReplaced(row.service_id, row.period, contracted.get(row.deal_id) ?? [])) {
      s.replaced += row.amount_vnd;
      continue;
    }
    const cell: PlanCellInput = {
      deal_id: row.deal_id,
      am_user_id: deal.am_user_id,
      period: row.period,
      amount_vnd: row.amount_vnd,
      status: deal.status,
      category: deal.forecast_category,
      probability: deal.probability,
    };
    cells.push(cell);
    const part = planContribution(cell);
    s.plan += row.amount_vnd;
    s.weighted += (part.won_pending_vnd ?? 0) + (part.weighted_pipeline_vnd ?? 0);
    s.months[row.period] = (s.months[row.period] ?? 0) + row.amount_vnd;
  }

  const dealRows: ForecastDealRow[] = withAm
    .map((d) => {
      const s = summary.get(d.id) ?? { plan: 0, weighted: 0, replaced: 0, months: {} };
      return {
        id: d.id,
        title: d.title,
        customer_id: d.customer_id,
        customer_name: d.customer_name,
        stage: d.stage,
        probability: d.probability,
        forecast_category: d.forecast_category,
        status: d.status,
        expected_close_date: d.expected_close_date,
        am_user_id: d.am_user_id,
        am_name:
          d.am_user_id === NO_AM ? '' : (names.get(d.am_user_id)?.name ?? `#${d.am_user_id}`),
        year_plan_vnd: s.plan,
        weighted_vnd: s.weighted,
        replaced_vnd: s.replaced,
        months: s.months,
      };
    })
    .filter((d) => d.status === 'open' || d.status === 'won_pending' || d.status === 'omitted')
    .filter((d) => d.year_plan_vnd > 0)
    .sort((a, b) => b.weighted_vnd - a.weighted_vnd || b.year_plan_vnd - a.year_plan_vnd);
  return { cells, deals: dealRows };
}

/** Chi tieu KPI trong pham vi nguoi xem: `all` thay het, con lai chi AM ma ho thay duoc. */
function loadTargets(req: Request, year: number, amFilter: number | null): TargetInput[] {
  const rows = db
    .prepare(
      `SELECT t.am_user_id, t.period, t.target_vnd, u.contact_id
         FROM revenue_kpi_targets t LEFT JOIN users u ON u.id = t.am_user_id
        WHERE t.period LIKE ?`
    )
    .all(`${year}-%`) as (TargetInput & { contact_id: number | null })[];
  const visible = accessOf(req).visibleContactIds('report.forecast', 'read');
  return rows.filter((r) => {
    if (amFilter !== null && r.am_user_id !== amFilter) return false;
    if (visible === 'all') return true;
    return r.contact_id != null && visible.includes(r.contact_id);
  });
}

export function revenueForecastReport(req: Request, year: number) {
  const amFilter = amFilterOf(req.query.am_user_id);
  const revenue = loadRevenueCells(req, year, amFilter);
  const { cells, deals } = loadPlan(req, year, amFilter);
  const targets = loadTargets(req, year, amFilter);
  const report = buildForecast(year, revenue, cells, targets);
  const names = userNames();
  const nameOf = (id: number) => (id === NO_AM ? '' : (names.get(id)?.name ?? `#${id}`));
  const now = new Date();
  return {
    year,
    current_period: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
    months: report.months,
    totals: report.totals,
    by_am: report.by_am
      .map((row) => ({ ...row, am_name: nameOf(row.am_user_id) }))
      .sort((a, b) =>
        a.am_user_id === NO_AM
          ? 1
          : b.am_user_id === NO_AM
            ? -1
            : a.am_name.localeCompare(b.am_name, 'vi')
      ),
    deals,
  };
}
