/**
 * Tab "Dự kiến doanh thu" của cơ hội (v77).
 *
 * Kế hoạch CHỈ LÀ DỰ KIẾN: lưu ở đây không bao giờ tạo dòng hay ô doanh thu thật.
 * Mỗi dòng một dịch vụ, mỗi ô một tháng. Tháng đã có doanh thu thật của cơ hội
 * (qua hợp đồng gắn cơ hội) bị gạch đi — dự báo dùng số thật thay cho kế hoạch.
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Wand2 } from 'lucide-react';
import { api } from '../../api/client';
import { Button, Input, Panel, Select, SkeletonRows, focusRing } from '../common/ui';
import { formatVND, formatVNDInput, formatVNDShort, parseVNDInput } from '../../lib/format';
import { formatPeriod } from '../../lib/revenue';
import { usePermissionCheck } from '../../lib/permissions';
import { useUiStore } from '../../stores/uiStore';
import {
  FORECAST_CATEGORY_HINT,
  FORECAST_CATEGORY_LABEL,
  FORECAST_CATEGORY_ORDER,
  PLAN_STATUS_HINT,
  PLAN_STATUS_LABEL,
} from '../../i18n/forecast';
import type { ContractKind, Deal, DealRevenuePlan, ForecastCategory, Service } from '../../types';

interface DraftLine {
  /** id trên máy chủ; dòng mới chưa lưu thì không có. */
  id?: number;
  key: string;
  service_id: number | null;
  service_name: string | null;
  contract_kind: ContractKind;
  note: string;
  months: Record<string, number>;
  replaced: Set<string>;
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const periodOf = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;

let keySeq = 0;
const nextKey = () => `new-${++keySeq}`;

function toDraft(plan: DealRevenuePlan): DraftLine[] {
  return plan.lines.map((line) => ({
    id: line.id,
    key: `line-${line.id}`,
    service_id: line.service_id,
    service_name: line.service_name,
    contract_kind: line.contract_kind,
    note: line.note,
    months: { ...line.months },
    replaced: new Set(line.replaced_periods),
  }));
}

/** Cộng `count` tháng vào 'YYYY-MM'. */
function addMonths(period: string, count: number): string {
  const index = Number(period.slice(0, 4)) * 12 + Number(period.slice(5, 7)) - 1 + count;
  return periodOf(Math.floor(index / 12), (index % 12) + 1);
}

/** Năm nên mở đầu tiên: năm của tháng kế hoạch sớm nhất còn ở tương lai gần, mặc định năm nay. */
function initialYear(plan: DealRevenuePlan | undefined): number {
  const now = new Date().getFullYear();
  const periods = plan?.lines.flatMap((l) => Object.keys(l.months)).sort() ?? [];
  const firstFromNow = periods.find((p) => Number(p.slice(0, 4)) >= now);
  return firstFromNow ? Number(firstFromNow.slice(0, 4)) : now;
}

export function DealRevenuePlanPanel({ deal }: { deal: Deal }) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const allowed = usePermissionCheck();
  const canEdit = allowed('deals:update');
  const key = ['deal', deal.id, 'revenue-plan'] as const;

  const { data: plan, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => api.get<DealRevenuePlan>(`/api/deals/${deal.id}/revenue-plan`),
  });
  /* Danh mục dịch vụ cần quyền xem dịch vụ; không có quyền thì chỉ giữ dịch vụ đã chọn. */
  const { data: services = [] } = useQuery({
    queryKey: ['services'],
    queryFn: () => api.get<Service[]>('/api/services'),
    enabled: allowed('services:read'),
  });

  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [dirty, setDirty] = useState(false);
  const [year, setYear] = useState<number | null>(null);
  const [fillFor, setFillFor] = useState<string | null>(null);

  useEffect(() => {
    if (!plan || dirty) return;
    setDraft(toDraft(plan));
    setYear((y) => y ?? initialYear(plan));
  }, [plan, dirty]);

  const shownYear = year ?? new Date().getFullYear();
  const update = (lineKey: string, patch: Partial<DraftLine>) => {
    setDirty(true);
    setDraft((lines) => lines.map((l) => (l.key === lineKey ? { ...l, ...patch } : l)));
  };
  const setCell = (line: DraftLine, period: string, amount: number) =>
    update(line.key, { months: { ...line.months, [period]: amount } });

  const save = useMutation({
    mutationFn: () =>
      api.put<DealRevenuePlan>(`/api/deals/${deal.id}/revenue-plan`, {
        lines: draft.map((l) => ({
          ...(l.id ? { id: l.id } : {}),
          service_id: l.service_id,
          contract_kind: l.contract_kind,
          note: l.note,
          months: Object.fromEntries(Object.entries(l.months).filter(([, v]) => v > 0)),
        })),
      }),
    onSuccess: (next) => {
      queryClient.setQueryData(key, next);
      setDirty(false);
      setDraft(toDraft(next));
      void queryClient.invalidateQueries({ queryKey: ['forecast'] });
      pushToast('Đã lưu kế hoạch doanh thu');
    },
    onError: (error: Error) => pushToast(error.message || 'Không lưu được kế hoạch'),
  });

  const patchDeal = useMutation({
    mutationFn: (body: { forecast_category?: ForecastCategory; revenue_plan_closed?: boolean }) =>
      api.patch<Deal>(`/api/deals/${deal.id}`, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ['deal', deal.id, 'full'] });
      void queryClient.invalidateQueries({ queryKey: ['forecast'] });
    },
    onError: (error: Error) => pushToast(error.message || 'Không cập nhật được cơ hội'),
  });

  const totals = useMemo(() => {
    let all = 0;
    let inYear = 0;
    const byMonth: Record<string, number> = {};
    for (const line of draft) {
      for (const [period, amount] of Object.entries(line.months)) {
        all += amount;
        if (period.startsWith(`${shownYear}-`)) {
          inYear += amount;
          byMonth[period] = (byMonth[period] ?? 0) + amount;
        }
      }
    }
    return { all, inYear, byMonth };
  }, [draft, shownYear]);

  if (isLoading || !plan) return <SkeletonRows rows={4} />;

  const status = plan.status;
  const closed = Boolean(plan.revenue_plan_closed_at);
  const weight = status === 'won_pending' ? 100 : status === 'open' ? plan.probability : 0;
  const diff = totals.all - (deal.value_vnd ?? 0);
  const serviceOptions = [
    ...services.map((s) => ({ id: s.id, name: s.name })),
    ...draft
      .filter((l) => l.service_id != null && !services.some((s) => s.id === l.service_id))
      .map((l) => ({ id: l.service_id as number, name: l.service_name ?? `#${l.service_id}` })),
  ];

  return (
    <div className="space-y-4">
      <Panel
        title="Dự kiến doanh thu"
        action={
          <span
            className="rounded-full bg-tr-hover px-2.5 py-0.5 text-xs font-medium text-tr-text"
            title={PLAN_STATUS_HINT[status]}
          >
            {PLAN_STATUS_LABEL[status]}
          </span>
        }
      >
        <p className="mb-3 text-sm text-tr-subtle">
          Doanh thu dự kiến theo tháng của từng dịch vụ, dùng để dự báo doanh thu cuối năm. Đây chỉ
          là kế hoạch: khi cơ hội Thành công, hệ thống <strong>không</strong> tự chuyển sang doanh
          thu — doanh thu thật vẫn nhập theo hợp đồng ký thực tế ở màn Doanh thu.
        </p>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Stat label="Tổng kế hoạch" value={formatVND(totals.all)} />
          <Stat
            label="So với giá trị cơ hội"
            value={diff === 0 ? 'Khớp' : `${diff > 0 ? '+' : '−'}${formatVND(Math.abs(diff))}`}
            tone={diff === 0 || totals.all === 0 ? undefined : 'warning'}
            hint={`Giá trị cơ hội: ${formatVND(deal.value_vnd)}`}
          />
          <Stat
            label="Đã có doanh thu thật"
            value={formatVND(plan.contracted_total_vnd)}
            hint="Doanh thu đã nhập của các hợp đồng gắn cơ hội này"
          />
          <Stat
            label={`Tính vào Dự báo (${weight}%)`}
            value={formatVND(Math.round(((totals.all - plan.replaced_total_vnd) * weight) / 100))}
            hint={PLAN_STATUS_HINT[status]}
          />
        </dl>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-tr-border pt-3">
          <label className="flex items-center gap-2 text-sm text-tr-text">
            Hạng mục dự báo
            <Select
              fullWidth={false}
              className="w-40"
              value={plan.forecast_category}
              disabled={!canEdit || patchDeal.isPending}
              onChange={(e) =>
                patchDeal.mutate({ forecast_category: e.target.value as ForecastCategory })
              }
              title={FORECAST_CATEGORY_HINT[plan.forecast_category]}
            >
              {FORECAST_CATEGORY_ORDER.map((c) => (
                <option key={c} value={c}>
                  {FORECAST_CATEGORY_LABEL[c]}
                </option>
              ))}
            </Select>
          </label>
          {canEdit && (
            <Button
              size="sm"
              variant="ghost"
              disabled={patchDeal.isPending}
              onClick={() => patchDeal.mutate({ revenue_plan_closed: !closed })}
              title={
                closed
                  ? 'Tính lại kế hoạch này vào dự báo'
                  : 'Rút kế hoạch khỏi dự báo — dùng khi doanh thu thật đã nhập nhưng hợp đồng chưa gắn với cơ hội'
              }
            >
              {closed ? 'Mở lại kế hoạch' : 'Đóng kế hoạch'}
            </Button>
          )}
          <span className="text-xs text-tr-muted">
            {FORECAST_CATEGORY_HINT[plan.forecast_category]}
          </span>
        </div>
      </Panel>

      <Panel
        title={`Kế hoạch theo tháng — năm ${shownYear}`}
        action={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setYear(shownYear - 1)}>
              ‹ {shownYear - 1}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setYear(shownYear + 1)}>
              {shownYear + 1} ›
            </Button>
          </div>
        }
      >
        <div className="-mx-3.5 overflow-x-auto sm:-mx-4">
          <table className="w-full min-w-[1560px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-tr-border text-left text-xs text-tr-muted">
                <th scope="col" className="sticky left-0 z-10 bg-tr-panel px-3 py-2 font-medium">
                  Dịch vụ / loại
                </th>
                {MONTHS.map((m) => (
                  <th key={m} scope="col" className="px-1 py-2 text-right font-medium">
                    T{m}
                  </th>
                ))}
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  Cả năm
                </th>
                <th scope="col" className="w-10">
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {draft.length === 0 && (
                <tr>
                  <td colSpan={15} className="px-3 py-6 text-center text-tr-muted">
                    Chưa có kế hoạch. Thêm một dòng cho mỗi dịch vụ dự kiến bán.
                  </td>
                </tr>
              )}
              {draft.map((line) => {
                const lineYear = MONTHS.reduce(
                  (s, m) => s + (line.months[periodOf(shownYear, m)] ?? 0),
                  0
                );
                return (
                  <tr key={line.key} className="border-b border-tr-border align-top">
                    <td className="sticky left-0 z-10 w-60 min-w-60 bg-tr-panel px-3 py-1.5">
                      <div className="space-y-1">
                        <Select
                          aria-label="Dịch vụ"
                          value={line.service_id ?? ''}
                          disabled={!canEdit}
                          onChange={(e) => {
                            const id = e.target.value ? Number(e.target.value) : null;
                            update(line.key, {
                              service_id: id,
                              service_name: serviceOptions.find((s) => s.id === id)?.name ?? null,
                            });
                          }}
                        >
                          <option value="">— Chưa chọn dịch vụ —</option>
                          {serviceOptions.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </Select>
                        <div className="flex items-center gap-1">
                          <Select
                            aria-label="Loại hợp đồng"
                            value={line.contract_kind}
                            disabled={!canEdit}
                            onChange={(e) =>
                              update(line.key, { contract_kind: e.target.value as ContractKind })
                            }
                          >
                            <option value="new">Mới</option>
                            <option value="expansion">Mở rộng</option>
                          </Select>
                          {canEdit && (
                            <button
                              type="button"
                              title="Điền nhanh"
                              aria-label="Điền nhanh"
                              onClick={() => setFillFor(fillFor === line.key ? null : line.key)}
                              className={`rounded-control p-1.5 text-tr-muted hover:bg-tr-hover hover:text-tr-primary ${focusRing}`}
                            >
                              <Wand2 size={15} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        {fillFor === line.key && (
                          <QuickFill
                            defaultStart={
                              (plan.expected_close_date
                                ? addMonths(plan.expected_close_date.slice(0, 7), 1)
                                : null) ?? periodOf(shownYear, new Date().getMonth() + 1)
                            }
                            onApply={(months) => {
                              update(line.key, { months: { ...line.months, ...months } });
                              setFillFor(null);
                              const first = Object.keys(months).sort()[0];
                              if (first) setYear(Number(first.slice(0, 4)));
                            }}
                            onCancel={() => setFillFor(null)}
                          />
                        )}
                      </div>
                    </td>
                    {MONTHS.map((m) => {
                      const period = periodOf(shownYear, m);
                      const replaced = line.replaced.has(period);
                      return (
                        <td key={m} className="px-0.5 py-1.5">
                          <input
                            inputMode="numeric"
                            aria-label={`${line.service_name ?? 'Dòng'} ${formatPeriod(period)}`}
                            title={
                              replaced
                                ? 'Tháng này đã có doanh thu thật của cơ hội — dự báo dùng số thật'
                                : undefined
                            }
                            disabled={!canEdit}
                            value={formatVNDInput(line.months[period] ?? 0)}
                            onChange={(e) => setCell(line, period, parseVNDInput(e.target.value))}
                            className={`w-full min-w-[96px] rounded-control-inner border border-tr-border bg-tr-panel px-1.5 py-1 text-right text-xs tabular-nums text-tr-text ${replaced ? 'line-through opacity-60' : ''} ${focusRing}`}
                          />
                        </td>
                      );
                    })}
                    <td className="px-2 py-2 text-right text-xs font-medium tabular-nums text-tr-text">
                      {formatVNDShort(lineYear)}
                    </td>
                    <td className="px-1 py-1.5">
                      {canEdit && (
                        <button
                          type="button"
                          aria-label="Xóa dòng kế hoạch"
                          onClick={() => {
                            setDirty(true);
                            setDraft((lines) => lines.filter((l) => l.key !== line.key));
                          }}
                          className={`rounded-control p-1.5 text-tr-muted hover:bg-tr-hover hover:text-tr-danger ${focusRing}`}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="text-xs font-medium text-tr-text">
                <td className="sticky left-0 z-10 bg-tr-panel px-3 py-2">Tổng kế hoạch</td>
                {MONTHS.map((m) => (
                  <td key={m} className="px-1 py-2 text-right tabular-nums">
                    {formatVNDShort(totals.byMonth[periodOf(shownYear, m)] ?? 0)}
                  </td>
                ))}
                <td className="px-2 py-2 text-right tabular-nums">
                  {formatVNDShort(totals.inYear)}
                </td>
                <td />
              </tr>
              <tr className="text-xs text-tr-muted">
                <td className="sticky left-0 z-10 bg-tr-panel px-3 py-2">
                  Doanh thu thật (theo hợp đồng)
                </td>
                {MONTHS.map((m) => (
                  <td key={m} className="px-1 py-2 text-right tabular-nums">
                    {formatVNDShort(plan.contracted_months[periodOf(shownYear, m)] ?? 0)}
                  </td>
                ))}
                <td className="px-2 py-2 text-right tabular-nums">
                  {formatVNDShort(
                    MONTHS.reduce(
                      (s, m) => s + (plan.contracted_months[periodOf(shownYear, m)] ?? 0),
                      0
                    )
                  )}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {canEdit && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                setDirty(true);
                setDraft((lines) => [
                  ...lines,
                  {
                    key: nextKey(),
                    service_id: null,
                    service_name: null,
                    contract_kind: 'new',
                    note: '',
                    months: {},
                    replaced: new Set(),
                  },
                ]);
              }}
            >
              <Plus size={15} aria-hidden="true" /> Thêm dịch vụ
            </Button>
            <span className="flex-1" />
            {dirty && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDirty(false);
                  setDraft(toDraft(plan));
                }}
              >
                Hủy thay đổi
              </Button>
            )}
            <Button
              size="sm"
              variant="primary"
              disabled={!dirty || save.isPending}
              onClick={() => save.mutate()}
            >
              {save.isPending ? 'Đang lưu…' : 'Lưu kế hoạch'}
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'warning';
}) {
  return (
    <div title={hint}>
      <dt className="text-xs text-tr-muted">{label}</dt>
      <dd
        className={`mt-0.5 font-semibold tabular-nums ${tone === 'warning' ? 'text-tr-warning' : 'text-tr-text'}`}
      >
        {value}
      </dd>
    </div>
  );
}

/** Điền nhanh: rải đều N tháng từ tháng bắt đầu, cộng phí một lần vào tháng đầu. */
function QuickFill({
  defaultStart,
  onApply,
  onCancel,
}: {
  defaultStart: string;
  onApply: (months: Record<string, number>) => void;
  onCancel: () => void;
}) {
  const [start, setStart] = useState(defaultStart);
  const [count, setCount] = useState('12');
  const [monthly, setMonthly] = useState(0);
  const [oneTime, setOneTime] = useState(0);
  const n = Math.max(0, Math.min(120, Number(count) || 0));
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(start) && (n > 0 || oneTime > 0);

  return (
    <div className="space-y-1.5 rounded-control border border-tr-border bg-tr-hover p-2 text-xs">
      <label className="block">
        Tháng bắt đầu
        <Input type="month" value={start} onChange={(e) => setStart(e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        <label className="block">
          Số tháng
          <Input
            inputMode="numeric"
            value={count}
            onChange={(e) => setCount(e.target.value.replace(/[^\d]/g, ''))}
          />
        </label>
        <label className="block">
          Mỗi tháng
          <Input
            inputMode="numeric"
            value={formatVNDInput(monthly)}
            onChange={(e) => setMonthly(parseVNDInput(e.target.value))}
          />
        </label>
      </div>
      <label className="block">
        Phí một lần (tháng đầu)
        <Input
          inputMode="numeric"
          value={formatVNDInput(oneTime)}
          onChange={(e) => setOneTime(parseVNDInput(e.target.value))}
        />
      </label>
      <div className="flex justify-end gap-1.5 pt-1">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Hủy
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={!valid}
          onClick={() => {
            const months: Record<string, number> = {};
            for (let i = 0; i < n; i++) months[addMonths(start, i)] = monthly;
            if (oneTime > 0) months[start] = (months[start] ?? 0) + oneTime;
            onApply(months);
          }}
        >
          Điền
        </Button>
      </div>
    </div>
  );
}
