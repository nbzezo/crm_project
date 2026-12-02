import { z } from 'zod';
import { db } from '../db/connection.ts';
import { HttpError } from '../lib/validate.ts';

/*
 * Ke hoach doanh thu theo thang cua co hoi (v77).
 *
 * KE HOACH CHI LA DU KIEN: khong ham nao o day ghi vao customer_services hay
 * service_revenues. Doanh thu that van nhap theo hop dong ky thuc te ben man Doanh thu.
 *
 * Trang thai cua ke hoach suy ra luc doc:
 *  - `open`         co hoi dang mo — tinh vao du bao theo xac suat;
 *  - `omitted`      co hoi dang mo nhung nguoi ban xep "Loai tru";
 *  - `won_pending`  co hoi Thang, chua co doanh thu that — tinh 100%;
 *  - `lost`         co hoi Thua — khong tinh;
 *  - `closed`       nguoi dung bam "Dong ke hoach" — khong tinh.
 * Rieng tung thang: da co doanh thu that cua chinh co hoi (dong doanh thu -> hop dong
 * -> contracts.deal_id, cung dich vu) thi thang do cua ke hoach "da thay bang hop dong".
 */

export const FORECAST_CATEGORIES = ['commit', 'best_case', 'pipeline', 'omitted'] as const;
export type ForecastCategory = (typeof FORECAST_CATEGORIES)[number];

export type PlanStatus = 'open' | 'omitted' | 'won_pending' | 'lost' | 'closed';

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Tran so tien mot o — 10 nghin ty, du xa cho moi hop dong va an toan voi so nguyen JS. */
const MAX_AMOUNT = 10_000_000_000_000;

export const revenuePlanSchema = z.object({
  lines: z
    .array(
      z.object({
        id: z.number().int().positive().optional(),
        service_id: z.number().int().positive().nullable().optional(),
        contract_kind: z.enum(['new', 'expansion']).optional(),
        note: z.string().max(1000).optional(),
        /** { 'YYYY-MM': so tien }. O bang 0 hoac thieu = khong co doanh thu thang do. */
        months: z
          .record(
            z.string().regex(PERIOD, 'Kỳ phải có dạng YYYY-MM'),
            z.number().int().min(0).max(MAX_AMOUNT)
          )
          .refine((m) => Object.keys(m).length <= 120, 'Tối đa 120 tháng cho một dòng kế hoạch'),
      })
    )
    .max(50, 'Tối đa 50 dòng kế hoạch cho một cơ hội'),
});
export type RevenuePlanInput = z.infer<typeof revenuePlanSchema>;

export function planStatusOf(deal: {
  stage_category: string;
  forecast_category: string;
  revenue_plan_closed_at: string | null;
}): PlanStatus {
  if (deal.revenue_plan_closed_at) return 'closed';
  if (deal.stage_category === 'lost') return 'lost';
  if (deal.stage_category === 'won') return 'won_pending';
  return deal.forecast_category === 'omitted' ? 'omitted' : 'open';
}

/** Mot thang doanh thu that cua co hoi: dich vu (null = khong ro) va ky. */
export interface ContractedCell {
  service_id: number | null;
  period: string;
  amount_vnd: number;
}

/**
 * Thang `period` cua dong ke hoach dich vu `serviceId` da co doanh thu that chua.
 * Mot ben khong ghi dich vu thi coi nhu khop — thieu thong tin thi tranh cong hai lan.
 */
export function isReplaced(
  serviceId: number | null,
  period: string,
  contracted: readonly ContractedCell[]
): boolean {
  return contracted.some(
    (c) =>
      c.period === period &&
      c.amount_vnd > 0 &&
      (serviceId === null || c.service_id === null || c.service_id === serviceId)
  );
}

/** Doanh thu that (amount > 0) cua cac co hoi, qua hop dong gan co hoi. */
export function loadContractedCells(dealIds: number[]): Map<number, ContractedCell[]> {
  const out = new Map<number, ContractedCell[]>();
  if (dealIds.length === 0) return out;
  const rows = db
    .prepare(
      `SELECT k.deal_id, cs.service_id, sr.period, SUM(sr.amount_vnd) AS amount_vnd
         FROM json_each(?) ids
         JOIN contracts k ON k.deal_id = ids.value
         JOIN customer_services cs ON cs.contract_id = k.id
         JOIN service_revenues sr ON sr.line_id = cs.id
        WHERE sr.amount_vnd > 0
        GROUP BY k.deal_id, cs.service_id, sr.period`
    )
    .all(JSON.stringify(dealIds)) as (ContractedCell & { deal_id: number })[];
  for (const row of rows) {
    const list = out.get(row.deal_id) ?? [];
    list.push({ service_id: row.service_id, period: row.period, amount_vnd: row.amount_vnd });
    out.set(row.deal_id, list);
  }
  return out;
}

interface PlanLineRow {
  id: number;
  deal_id: number;
  service_id: number | null;
  service_name: string | null;
  contract_kind: 'new' | 'expansion';
  note: string;
  position: number;
}

/** Ke hoach day du cua mot co hoi — cho tab "Dự kiến doanh thu". */
export function loadRevenuePlan(dealId: number) {
  const deal = db
    .prepare(
      `SELECT id, value_vnd, probability, stage, stage_category, forecast_category,
              revenue_plan_closed_at, expected_close_date
         FROM deals WHERE id = ?`
    )
    .get(dealId) as
    | {
        id: number;
        value_vnd: number;
        probability: number;
        stage: string;
        stage_category: string;
        forecast_category: ForecastCategory;
        revenue_plan_closed_at: string | null;
        expected_close_date: string | null;
      }
    | undefined;
  if (!deal) throw new HttpError(404, 'Không tìm thấy cơ hội');

  const lines = db
    .prepare(
      `SELECT l.id, l.deal_id, l.service_id, s.name AS service_name, l.contract_kind, l.note, l.position
         FROM deal_revenue_lines l LEFT JOIN services s ON s.id = l.service_id
        WHERE l.deal_id = ? ORDER BY l.position, l.id`
    )
    .all(dealId) as PlanLineRow[];
  const cells = db
    .prepare(
      `SELECT f.line_id, f.period, f.amount_vnd FROM deal_revenue_forecasts f
         JOIN deal_revenue_lines l ON l.id = f.line_id
        WHERE l.deal_id = ? AND f.amount_vnd > 0 ORDER BY f.period`
    )
    .all(dealId) as { line_id: number; period: string; amount_vnd: number }[];
  const contracted = loadContractedCells([dealId]).get(dealId) ?? [];

  const byLine = new Map<number, Record<string, number>>();
  for (const cell of cells) {
    const months = byLine.get(cell.line_id) ?? {};
    months[cell.period] = cell.amount_vnd;
    byLine.set(cell.line_id, months);
  }

  let planTotal = 0;
  let replacedTotal = 0;
  const outLines = lines.map((line) => {
    const months = byLine.get(line.id) ?? {};
    const replaced = Object.keys(months).filter((p) => isReplaced(line.service_id, p, contracted));
    const total = Object.values(months).reduce((s, v) => s + v, 0);
    planTotal += total;
    replacedTotal += replaced.reduce((s, p) => s + (months[p] ?? 0), 0);
    return { ...line, months, total_vnd: total, replaced_periods: replaced };
  });

  /* Doanh thu that cua co hoi theo thang — de doi chieu ke hoach voi hop dong. */
  const contractedMonths: Record<string, number> = {};
  for (const c of contracted)
    contractedMonths[c.period] = (contractedMonths[c.period] ?? 0) + c.amount_vnd;

  return {
    deal_id: dealId,
    status: planStatusOf(deal),
    forecast_category: deal.forecast_category,
    revenue_plan_closed_at: deal.revenue_plan_closed_at,
    probability: deal.probability,
    value_vnd: deal.value_vnd,
    expected_close_date: deal.expected_close_date,
    lines: outLines,
    plan_total_vnd: planTotal,
    /** Phan ke hoach da co doanh thu that thay the. */
    replaced_total_vnd: replacedTotal,
    contracted_months: contractedMonths,
    contracted_total_vnd: Object.values(contractedMonths).reduce((s, v) => s + v, 0),
  };
}

/**
 * Ghi lai toan bo ke hoach cua co hoi: dong co `id` thi sua, khong co thi them, dong
 * cu khong con trong danh sach thi xoa. O tien chi giu so > 0.
 */
export function saveRevenuePlan(dealId: number, input: RevenuePlanInput): void {
  const existing = new Set(
    (
      db.prepare(`SELECT id FROM deal_revenue_lines WHERE deal_id = ?`).all(dealId) as {
        id: number;
      }[]
    ).map((r) => r.id)
  );
  for (const line of input.lines) {
    if (line.id !== undefined && !existing.has(line.id))
      throw new HttpError(422, 'Dòng kế hoạch không thuộc cơ hội này');
  }
  const serviceIds = [
    ...new Set(input.lines.map((l) => l.service_id).filter((v): v is number => v != null)),
  ];
  if (serviceIds.length > 0) {
    const found = db
      .prepare(`SELECT COUNT(*) AS n FROM services WHERE id IN (SELECT value FROM json_each(?))`)
      .get(JSON.stringify(serviceIds)) as { n: number };
    if (found.n !== serviceIds.length) throw new HttpError(422, 'Dịch vụ không tồn tại');
  }

  const insertLine = db.prepare(
    `INSERT INTO deal_revenue_lines (deal_id, service_id, contract_kind, note, position)
     VALUES (?, ?, ?, ?, ?)`
  );
  const updateLine = db.prepare(
    `UPDATE deal_revenue_lines SET service_id = ?, contract_kind = ?, note = ?, position = ?,
            updated_at = datetime('now','localtime')
      WHERE id = ?`
  );
  const clearCells = db.prepare(`DELETE FROM deal_revenue_forecasts WHERE line_id = ?`);
  const insertCell = db.prepare(
    `INSERT INTO deal_revenue_forecasts (line_id, period, amount_vnd) VALUES (?, ?, ?)`
  );

  db.transaction(() => {
    const kept = new Set<number>();
    input.lines.forEach((line, index) => {
      const position = (index + 1) * 1024;
      let id = line.id;
      if (id === undefined) {
        id = Number(
          insertLine.run(
            dealId,
            line.service_id ?? null,
            line.contract_kind ?? 'new',
            line.note ?? '',
            position
          ).lastInsertRowid
        );
      } else {
        updateLine.run(
          line.service_id ?? null,
          line.contract_kind ?? 'new',
          line.note ?? '',
          position,
          id
        );
        clearCells.run(id);
      }
      kept.add(id);
      for (const [period, amount] of Object.entries(line.months)) {
        if (amount > 0) insertCell.run(id, period, amount);
      }
    });
    const removed = [...existing].filter((id) => !kept.has(id));
    if (removed.length > 0) {
      db.prepare(`DELETE FROM deal_revenue_lines WHERE id IN (SELECT value FROM json_each(?))`).run(
        JSON.stringify(removed)
      );
    }
    db.prepare(`UPDATE deals SET updated_at = datetime('now','localtime') WHERE id = ?`).run(
      dealId
    );
  })();
}
