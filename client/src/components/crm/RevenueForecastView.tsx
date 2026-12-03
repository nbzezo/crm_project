/**
 * Dự báo doanh thu cuối năm (1.46.0) — màn Doanh thu → Dự báo.
 *
 * Mỗi tháng chồng các lớp: thực tế · dự kiến theo hợp đồng · cơ hội Thành công chờ hợp đồng
 * (100%) · pipeline × xác suất. Ba con số năm: Cam kết, Dự báo, Tốt nhất. Kế hoạch của
 * cơ hội chỉ là dự kiến — không bao giờ ghi sang doanh thu thật.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { api, qs } from '../../api/client';
import { ChartDataTable } from '../common/ChartDataTable';
import { RevenueChartEmpty } from './RevenueChartEmpty';
import { DataFreshness } from '../common/DataFreshness';
import { EmptyState, Panel, SkeletonRows, TableHead, focusRing } from '../common/ui';
import { REVENUE_GROUP_COLORS, REVENUE_STAGE_COLORS, t } from '../../i18n/vi';
import { FORECAST_CATEGORY_LABEL, PLAN_STATUS_LABEL } from '../../i18n/forecast';
import { formatVND, formatVNDShort } from '../../lib/format';
import { computedAtOf, freshUrl, refreshFresh } from '../../lib/freshFetch';
import { usePermissionCheck } from '../../lib/permissions';
import { stageLabel } from '../../lib/crmConfig';
import type { ForecastDeal, ForecastFigures, ForecastResponse } from '../../types';

const AXIS_PROPS = { tick: { fontSize: 12 }, tickLine: false };
const NO_AM_LABEL = 'Chưa gán AM';

const LAYERS: { key: keyof ForecastFigures; label: string; color: string }[] = [
  { key: 'actual_vnd', label: 'Thực tế', color: REVENUE_STAGE_COLORS.paid },
  { key: 'contract_forecast_vnd', label: 'Dự kiến theo HĐ', color: REVENUE_STAGE_COLORS.forecast },
  { key: 'won_pending_vnd', label: 'Thành công, chờ HĐ', color: REVENUE_GROUP_COLORS.expansion },
  {
    key: 'weighted_pipeline_vnd',
    label: 'Pipeline × xác suất',
    color: REVENUE_GROUP_COLORS.base,
  },
];

function percent(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—';
}

export function RevenueForecastView({
  year,
  amUserId,
}: {
  year: number;
  /** '' = mọi AM, 'none' = chưa gán AM, id người dùng. */
  amUserId: string;
}) {
  const queryClient = useQueryClient();
  const allowed = usePermissionCheck();
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ['forecast', year, amUserId],
    queryFn: ({ queryKey }) =>
      api.get<ForecastResponse>(
        freshUrl(`/api/forecast${qs({ year, am_user_id: amUserId || undefined })}`, queryKey)
      ),
  });

  if (error) {
    return (
      <Panel title={`Dự báo doanh thu — năm ${year}`}>
        <EmptyState message="Không tải được dự báo. Kiểm tra quyền Dự báo doanh thu trong Cài đặt → Vị trí & phân quyền." />
      </Panel>
    );
  }
  if (isLoading || !data) {
    return (
      <Panel title={`Dự báo doanh thu — năm ${year}`}>
        <SkeletonRows rows={5} cols={6} />
      </Panel>
    );
  }

  const { totals } = data;
  const gap = totals.kpi_target_vnd - totals.kpi_forecast_vnd;
  const wonPending = data.deals.filter((d) => d.status === 'won_pending');
  const pipeline = data.deals.filter((d) => d.status !== 'won_pending');
  const chartData = data.months.map((m, i) => ({
    name: `T${i + 1}`,
    ...Object.fromEntries(LAYERS.map((l) => [l.key, m[l.key]])),
    target: m.kpi_target_vnd,
  }));
  /* Mọi lớp và chỉ tiêu đều 0: ô trống có lời giải thích thay cho khung trục rỗng. */
  const chartEmpty = data.months.every(
    (m) => m.kpi_target_vnd === 0 && LAYERS.every((l) => m[l.key] === 0)
  );

  const rowsSpec: { label: string; key: keyof ForecastFigures; strong?: boolean }[] = [
    { label: 'Thực tế (đã đối soát trở lên)', key: 'actual_vnd' },
    { label: 'Dự kiến theo hợp đồng', key: 'contract_forecast_vnd' },
    { label: 'Thành công, chờ hợp đồng (100%)', key: 'won_pending_vnd' },
    { label: 'Pipeline hạng Cam kết', key: 'commit_pipeline_vnd' },
    { label: 'Pipeline × xác suất', key: 'weighted_pipeline_vnd' },
    { label: 'Pipeline toàn bộ', key: 'best_pipeline_vnd' },
    { label: 'Cam kết', key: 'commit_vnd', strong: true },
    { label: 'Dự báo', key: 'forecast_vnd', strong: true },
    { label: 'Tốt nhất', key: 'best_vnd', strong: true },
    { label: 'Mới + Mở rộng dự báo', key: 'kpi_forecast_vnd' },
    { label: 'Chỉ tiêu KPI', key: 'kpi_target_vnd' },
  ];

  return (
    <>
      <Panel
        title={`Dự báo doanh thu — năm ${year}`}
        action={
          allowed('report.forecast:export') ? (
            <a
              href={`/api/forecast/export.xlsx${qs({ year, am_user_id: amUserId || undefined })}`}
              className={`inline-flex items-center gap-1.5 rounded-control px-3 py-1.5 text-sm font-medium text-tr-subtle transition hover:bg-tr-hover ${focusRing}`}
            >
              <Download size={16} aria-hidden="true" /> Xuất Excel
            </a>
          ) : undefined
        }
      >
        <DataFreshness
          computedAt={computedAtOf(data)}
          refreshing={isFetching}
          onRefresh={() => void refreshFresh(queryClient, 'forecast')}
        />
        <p className="mb-3 text-xs text-tr-muted">
          Thực tế và dự kiến lấy từ doanh thu đã nhập theo hợp đồng. Phần cơ hội lấy từ tab &quot;Dự
          kiến doanh thu&quot; của từng cơ hội: đang mở tính theo xác suất, đã Thành công mà chưa có
          doanh thu thật tính 100%. Tháng nào cơ hội đã có doanh thu thật (qua hợp đồng gắn cơ hội)
          thì dùng số thật, bỏ kế hoạch.
        </p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat
            label="Cam kết"
            value={formatVND(totals.commit_vnd)}
            hint="Thực tế + dự kiến HĐ + Thành công chờ HĐ + cơ hội hạng Cam kết"
          />
          <Stat
            label="Dự báo"
            value={formatVND(totals.forecast_vnd)}
            hint="Thực tế + dự kiến HĐ + Thành công chờ HĐ + pipeline × xác suất"
            strong
          />
          <Stat
            label="Tốt nhất"
            value={formatVND(totals.best_vnd)}
            hint="Thực tế + dự kiến HĐ + Thành công chờ HĐ + toàn bộ pipeline"
          />
          <Stat
            label="Chỉ tiêu KPI năm"
            value={formatVND(totals.kpi_target_vnd)}
            hint={
              totals.kpi_target_vnd > 0
                ? `Mới + Mở rộng dự báo: ${formatVND(totals.kpi_forecast_vnd)} (${percent(totals.kpi_forecast_vnd, totals.kpi_target_vnd)})`
                : 'Chưa đặt chỉ tiêu — đặt ở màn KPI.'
            }
          />
          <Stat
            label={
              totals.kpi_target_vnd <= 0
                ? 'So với KPI'
                : gap > 0
                  ? 'Còn thiếu so với KPI'
                  : 'Vượt KPI'
            }
            value={totals.kpi_target_vnd > 0 ? formatVND(Math.abs(gap)) : '—'}
            hint="So phần Mới + Mở rộng dự báo với chỉ tiêu (không gồm mở rộng từ Nền)"
            tone={totals.kpi_target_vnd > 0 && gap > 0 ? 'text-tr-danger' : undefined}
          />
        </div>

        {chartEmpty ? (
          <RevenueChartEmpty
            className="mt-4 h-56"
            message={t.revenue.forecastChartEmpty(year)}
            hint={t.revenue.forecastChartEmptyHint}
          />
        ) : (
          <>
            <div className="mt-4 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="name" {...AXIS_PROPS} />
                  <YAxis
                    {...AXIS_PROPS}
                    tickFormatter={(v: number) => formatVNDShort(v)}
                    width={64}
                  />
                  <Tooltip
                    formatter={(value) => formatVND(Number(value))}
                    contentStyle={{
                      background: 'var(--tr-panel)',
                      border: '1px solid var(--tr-border)',
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {LAYERS.map((l) => (
                    <Bar key={l.key} dataKey={l.key} stackId="f" name={l.label} fill={l.color} />
                  ))}
                  <Bar
                    dataKey="target"
                    name="Chỉ tiêu KPI"
                    fill="var(--tr-muted)"
                    fillOpacity={0.55}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <ChartDataTable
              caption={`Dự báo doanh thu ${year} theo tháng`}
              valueLabel="Dự báo / chỉ tiêu"
              rows={data.months.map((m, i) => ({
                name: `T${i + 1}`,
                value: `${formatVNDShort(m.forecast_vnd)} / ${formatVNDShort(m.kpi_target_vnd)}`,
              }))}
            />
          </>
        )}

        <div className="tr-scroll mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <TableHead>
              <tr>
                <th scope="col" className="px-3 py-2 whitespace-nowrap">
                  Lớp
                </th>
                {data.months.map((m, i) => (
                  <th
                    key={m.period}
                    scope="col"
                    className={`px-2 py-2 text-right ${m.period === data.current_period ? 'text-tr-primary' : ''}`}
                  >
                    T{i + 1}
                  </th>
                ))}
                <th scope="col" className="px-3 py-2 text-right whitespace-nowrap">
                  Cả năm
                </th>
              </tr>
            </TableHead>
            <tbody className="divide-y divide-tr-border">
              {rowsSpec.map((spec) => (
                <tr key={spec.key} className={spec.strong ? 'bg-tr-surface font-semibold' : ''}>
                  <th scope="row" className="px-3 py-1.5 text-left font-medium whitespace-nowrap">
                    {spec.label}
                  </th>
                  {data.months.map((m) => (
                    <td key={m.period} className="px-2 py-1.5 text-right tabular-nums">
                      {m[spec.key] ? formatVNDShort(m[spec.key]) : '—'}
                    </td>
                  ))}
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatVNDShort(totals[spec.key])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Theo AM">
        <div className="tr-scroll overflow-x-auto">
          <table className="w-full text-sm">
            <TableHead>
              <tr>
                <th scope="col" className="px-3 py-2">
                  AM
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Thực tế
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Dự kiến HĐ
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Thành công chờ HĐ
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Cam kết
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Dự báo
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Tốt nhất
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Chỉ tiêu KPI
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Đạt (Mới + MR)
                </th>
              </tr>
            </TableHead>
            <tbody className="divide-y divide-tr-border">
              {data.by_am.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-4 text-center text-tr-muted">
                    Chưa có số liệu trong năm {year}.
                  </td>
                </tr>
              )}
              {data.by_am.map((row) => (
                <tr key={row.am_user_id}>
                  <th scope="row" className="px-3 py-1.5 text-left font-medium">
                    {row.am_name || NO_AM_LABEL}
                  </th>
                  {(
                    [
                      'actual_vnd',
                      'contract_forecast_vnd',
                      'won_pending_vnd',
                      'commit_vnd',
                      'forecast_vnd',
                      'best_vnd',
                      'kpi_target_vnd',
                    ] as const
                  ).map((key) => (
                    <td
                      key={key}
                      className={`px-3 py-1.5 text-right tabular-nums ${key === 'forecast_vnd' ? 'font-semibold' : ''}`}
                    >
                      {formatVNDShort(row.totals[key])}
                    </td>
                  ))}
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {percent(row.totals.kpi_forecast_vnd, row.totals.kpi_target_vnd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <DealTable
        title={`Thành công nhưng chưa có hợp đồng (${wonPending.length})`}
        description="Đã tính 100% vào dự báo nhưng chưa có doanh thu thật. Cần đôn đốc ký hợp đồng và nhập doanh thu ở màn Doanh thu."
        deals={wonPending}
      />
      <DealTable
        title={`Cơ hội đang theo (${pipeline.length})`}
        description="Sắp theo phần tính vào Dự báo — các cơ hội lớn nhất có thể lấp khoảng cách với chỉ tiêu."
        deals={pipeline}
      />
    </>
  );
}

function DealTable({
  title,
  description,
  deals,
}: {
  title: string;
  description: string;
  deals: ForecastDeal[];
}) {
  return (
    <Panel title={title}>
      <p className="mb-2 text-xs text-tr-muted">{description}</p>
      {deals.length === 0 ? (
        <p className="py-3 text-sm text-tr-muted">Không có cơ hội nào.</p>
      ) : (
        <div className="tr-scroll overflow-x-auto">
          <table className="w-full text-sm">
            <TableHead>
              <tr>
                <th scope="col" className="px-3 py-2">
                  Cơ hội
                </th>
                <th scope="col" className="px-3 py-2">
                  AM
                </th>
                <th scope="col" className="px-3 py-2">
                  Giai đoạn
                </th>
                <th scope="col" className="px-3 py-2">
                  Hạng mục
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Xác suất
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Kế hoạch trong năm
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Tính vào Dự báo
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Đã có DT thật
                </th>
              </tr>
            </TableHead>
            <tbody className="divide-y divide-tr-border">
              {deals.map((d) => (
                <tr key={d.id}>
                  <td className="px-3 py-1.5">
                    <Link
                      to={`/deals/${d.id}?tab=revenue`}
                      className={`font-medium text-tr-primary hover:underline ${focusRing}`}
                    >
                      {d.title}
                    </Link>
                    <div className="text-xs text-tr-muted">{d.customer_name}</div>
                  </td>
                  <td className="px-3 py-1.5">{d.am_name || NO_AM_LABEL}</td>
                  <td className="px-3 py-1.5">
                    {d.status === 'won_pending' ? PLAN_STATUS_LABEL[d.status] : stageLabel(d.stage)}
                  </td>
                  <td className="px-3 py-1.5">{FORECAST_CATEGORY_LABEL[d.forecast_category]}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {d.status === 'won_pending' ? '100%' : `${d.probability}%`}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatVND(d.year_plan_vnd)}
                  </td>
                  <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                    {formatVND(d.weighted_vnd)}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-tr-muted">
                    {d.replaced_vnd ? formatVND(d.replaced_vnd) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
  strong,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: string;
  strong?: boolean;
}) {
  return (
    <div
      className={`rounded-panel border bg-tr-panel p-3 ${strong ? 'border-tr-primary' : 'border-tr-border'}`}
    >
      <div className="text-xs font-medium text-tr-subtle">{label}</div>
      <div className={`mt-1 text-lg font-semibold tabular-nums ${tone ?? 'text-tr-text'}`}>
        {value}
      </div>
      {hint && <div className="mt-1 text-xs text-tr-muted">{hint}</div>}
    </div>
  );
}
