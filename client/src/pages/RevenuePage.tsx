import { Suspense, lazy, useCallback, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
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
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Circle,
  CircleCheck,
  CircleDot,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  MoreHorizontal,
  CalendarRange,
  Pencil,
  Plus,
  Settings2,
} from 'lucide-react';
import { api, qs } from '../api/client';
import { loadRevenueLinesInChunks, type RevenueLineChunk } from '../lib/revenueChunks';
import { ChartDataTable } from '../components/common/ChartDataTable';
import { RevenueCustomerFilter } from '../components/crm/RevenueCustomerFilter';
import { RevenueLineActions } from '../components/crm/RevenueLineActions';
import { RevenueFunnelCards } from '../components/crm/RevenueFunnelCards';
import { RevenueGroupOverview } from '../components/crm/RevenueGroupOverview';
import { RevenueBaseComparison } from '../components/crm/RevenueBaseComparison';
import { RevenueKpiView } from '../components/crm/RevenueKpiView';
import { RevenueForecastView } from '../components/crm/RevenueForecastView';
import { RevenueChartEmpty } from '../components/crm/RevenueChartEmpty';
import { usePermissionCheck } from '../lib/permissions';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { PageHeader, PageShell } from '../components/common/PageShell';
import { usePageToolbar } from '../components/layout/pageToolbar';
import { Badge, type BadgeTone } from '../components/common/Badge';
import { Tabs } from '../components/common/Tabs';
import { Popover, PopoverItem, usePopover } from '../components/common/Popover';
import {
  AddButton,
  Button,
  EmptyState,
  IconButton,
  Input,
  Panel,
  Segmented,
  Select,
  SkeletonRows,
  TableHead,
  focusRing,
} from '../components/common/ui';
import {
  REVENUE_GROUP_COLORS,
  REVENUE_STAGE_COLORS,
  REVENUE_STAGE_ORDER,
  SERVICE_STATUS_ORDER,
  t,
} from '../i18n/vi';
import { formatVND, formatVNDInput, formatVNDShort, parseVNDInput } from '../lib/format';
import {
  formatPeriod,
  funnel,
  groupLinesByCustomer,
  receivable,
  totalsFromCells,
  type RevenueCustomerGroup,
} from '../lib/revenue';
import type {
  RevenueCell,
  RevenueAmOption,
  RevenueComparisonResponse,
  RevenueCustomerOption,
  RevenueGroup,
  RevenueLine,
  RevenueLinesResponse,
  RevenueStage,
  RevenueSummary,
  Service,
  ServiceStatus,
} from '../types';
import { computedAtOf, freshUrl, refreshFresh } from '../lib/freshFetch';
import { DataFreshness } from '../components/common/DataFreshness';
import { LoadMoreSentinel } from '../components/common/LoadMoreSentinel';

/* Lazy: modal chi tai khi nguoi dung mo. Nhap tinh thi chunk cua no nam
   trong bundle cua trang du phan lon luot xem khong bao gio mo toi. */
const RevenueLineForm = lazy(() =>
  import('../components/crm/RevenueLineForm').then((module) => ({
    default: module.RevenueLineForm,
  }))
);
const MonthlyRevenueModal = lazy(() =>
  import('../components/crm/MonthlyRevenueModal').then((module) => ({
    default: module.MonthlyRevenueModal,
  }))
);
const RevenueAnchorDialog = lazy(() =>
  import('../components/crm/RevenueAnchorDialog').then((module) => ({
    default: module.RevenueAnchorDialog,
  }))
);
const RevenueImportDialog = lazy(() =>
  import('../components/crm/RevenueImportDialog').then((module) => ({
    default: module.RevenueImportDialog,
  }))
);
const ServiceCatalog = lazy(() =>
  import('../components/crm/ServiceCatalog').then((module) => ({ default: module.ServiceCatalog }))
);

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

const GROUP_BY_CUSTOMER_KEY = 'workflow-revenue-group-by-customer-v1';

/** Dải màu ở mép trái ô đầu, đánh dấu các dòng thuộc một nhóm khách hàng mà không thụt chữ. */
const GROUP_RAIL = 'shadow-[inset_3px_0_0_color-mix(in_srgb,var(--tr-primary)_55%,transparent)]';

/** Sắp xếp dòng theo doanh thu năm; null giữ thứ tự máy chủ trả về. */
function sortByTotal(lines: RevenueLine[], dir: 'desc' | 'asc' | null): RevenueLine[] {
  if (!dir) return lines;
  return [...lines].sort((a, b) =>
    dir === 'desc'
      ? b.totals.amount_vnd - a.totals.amount_vnd
      : a.totals.amount_vnd - b.totals.amount_vnd
  );
}

function periodOf(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/* Mau truc/nhan lay tu token trong index.css (khoi `.recharts-*`), khong dat o day. */
const AXIS_PROPS = {
  tick: { fontSize: 12 },
  tickLine: false,
};

type RevenueView = 'total' | 'new' | 'base' | 'kpi' | 'forecast';
type KindFilter = 'new_expansion' | 'new' | 'expansion';

const VIEW_OPTIONS: { value: RevenueView; label: string }[] = [
  { value: 'total', label: t.revenueView.total },
  { value: 'new', label: t.revenueView.new },
  { value: 'base', label: t.revenueView.base },
  { value: 'kpi', label: 'KPI' },
  { value: 'forecast', label: 'Dự báo' },
];

const VIEW_DESCRIPTION: Record<RevenueView, string> = {
  total: 'Gộp doanh thu Mới, Mở rộng và Nền.',
  new: 'Doanh thu trong 12 tháng đầu kể từ tháng phát sinh doanh thu đầu tiên của hợp đồng mới hoặc mở rộng.',
  base: 'Doanh thu của hợp đồng từ tháng thứ 13 trở đi, so với năm trước.',
  kpi: 'Chỉ tiêu theo AM; ghi nhận doanh thu mới, mở rộng và mở rộng từ Nền (đã đối soát).',
  forecast:
    'Dự báo doanh thu cuối năm: thực tế + dự kiến theo hợp đồng + kế hoạch doanh thu của cơ hội.',
};

const KIND_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: 'new_expansion', label: 'Tất cả' },
  { value: 'new', label: 'Mới' },
  { value: 'expansion', label: 'Mở rộng' },
];

function groupSetOf(view: RevenueView, kind: KindFilter): Set<RevenueGroup> | null {
  if (view === 'base') return new Set(['base']);
  if (view === 'total' || view === 'kpi' || view === 'forecast') return null;
  return kind === 'new_expansion' ? new Set(['new', 'expansion']) : new Set([kind]);
}

const CHART_VIEW_OPTIONS = [
  { value: 'monthly' as const, label: 'Theo tháng' },
  { value: 'cumulative' as const, label: 'Lũy kế' },
];

/** So dong bang doanh thu ve them moi lan cuon toi cuoi. */
const REVENUE_RENDER_STEP = 200;

export default function RevenuePage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const params = useParams();
  const allowed = usePermissionCheck();
  const canForecast = allowed('report.forecast:read');
  const view: RevenueView =
    params.view === 'new' ||
    params.view === 'base' ||
    params.view === 'kpi' ||
    (params.view === 'forecast' && canForecast)
      ? params.view
      : 'total';
  /* Hai màn tổng hợp riêng (KPI, Dự báo) không dùng bảng dòng doanh thu. */
  const summaryView = view === 'kpi' || view === 'forecast';
  const [kind, setKind] = useState<KindFilter>('new_expansion');
  const groupSet = groupSetOf(view, kind);
  const group = view === 'total' || summaryView ? undefined : view === 'base' ? 'base' : kind;
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState('');
  const [serviceId, setServiceId] = useState('');
  /** id người dùng làm AM, 'none' = chưa gán AM. */
  const [am, setAm] = useState('');
  /** Khách hàng chọn ở bộ lọc tiêu đề cột Khách hàng; rỗng = mọi khách. */
  const [customerIds, setCustomerIds] = useState<number[]>([]);
  const [contractKind, setContractKind] = useState('');
  const [contractTerm, setContractTerm] = useState('');
  /** Chỉ các dòng còn tiền đã xuất hoá đơn mà chưa thu (cột Công nợ > 0). */
  const [debtOnly, setDebtOnly] = useState(false);
  /** Sắp xếp theo cột Doanh thu; null = thứ tự mặc định (theo tên khách). */
  const [totalSort, setTotalSort] = useState<'desc' | 'asc' | null>(null);
  const [chartView, setChartView] = useState<'monthly' | 'cumulative'>('monthly');
  const [chartOpen, setChartOpen] = useState(() => {
    try {
      return localStorage.getItem('workflow-revenue-chart-open-v1') === '1';
    } catch {
      return false;
    }
  });
  const [lineForm, setLineForm] = useState<{
    open: boolean;
    line?: RevenueLine | null;
    /** Thêm dòng từ trong một nhóm khách hàng — điền sẵn khách hàng. */
    customerId?: number;
  }>({
    open: false,
  });
  /** Gom các dòng của cùng khách hàng thành nhóm; mặc định bật, nhớ theo trình duyệt. */
  const [groupByCustomer, setGroupByCustomer] = useState(() => {
    try {
      return localStorage.getItem(GROUP_BY_CUSTOMER_KEY) !== '0';
    } catch {
      return true;
    }
  });
  /** Khách hàng đang thu gọn nhóm — mặc định mọi nhóm đều mở. */
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const [monthsFor, setMonthsFor] = useState<RevenueLine | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [anchorFor, setAnchorFor] = useState<RevenueLine | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  /** Nhập bù một tháng trước mốc tự động — chờ người dùng xác nhận. */
  const [retroSave, setRetroSave] = useState<{
    line: RevenueLine;
    period: string;
    amount_vnd: number;
  } | null>(null);
  /** Tháng đang mở menu "chuyển trạng thái cả cột". */
  const [bulkMonth, setBulkMonth] = useState<number | null>(null);
  const bulkPopover = usePopover();
  const moreMenu = usePopover();

  /* Bộ lọc nghiệp vụ, dùng chung cho bảng, bảng tổng, KPI và file mẫu nhập. */
  const baseFilters = {
    q: term,
    status,
    service_id: serviceId,
    am_user_id: am,
    customer_ids: customerIds.join(','),
    contract_kind: contractKind,
    contract_term: contractTerm,
    has_debt: debtOnly ? '1' : '',
  };
  const filters = { ...baseFilters, group };
  const listKey = ['revenues', 'lines', year, filters] as const;
  const hasActiveFilters = Boolean(
    term ||
    status ||
    serviceId ||
    am ||
    customerIds.length ||
    contractKind ||
    contractTerm ||
    debtOnly
  );

  const clearFilters = () => {
    setTerm('');
    setStatus('');
    setServiceId('');
    setAm('');
    setCustomerIds([]);
    setContractKind('');
    setContractTerm('');
    setDebtOnly(false);
  };
  const toggleGroupByCustomer = (next: boolean) => {
    setGroupByCustomer(next);
    try {
      localStorage.setItem(GROUP_BY_CUSTOMER_KEY, next ? '1' : '0');
    } catch {
      // Trinh duyet chan storage thi chi khong nho lua chon.
    }
  };
  const toggleCustomer = (customerId: number) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(customerId)) next.delete(customerId);
      else next.add(customerId);
      return next;
    });
  const toggleChart = () => {
    setChartOpen((open) => {
      const next = !open;
      try {
        localStorage.setItem('workflow-revenue-chart-open-v1', next ? '1' : '0');
      } catch {
        // Trinh duyet chan storage khong duoc lam hong viec mo bang.
      }
      return next;
    });
  };

  const { data, isLoading } = useQuery({
    queryKey: listKey,
    enabled: !summaryView,
    /* Tai theo khuc (1.41.0): 10.000 dong cua ca cong ty la 21 MB trong mot request. Khuc
       dau hien ngay, cac khuc sau noi vao; luc chua du thi `progress` bao cho bang biet. */
    queryFn: ({ signal }) =>
      loadRevenueLinesInChunks(
        (limit, offset) =>
          api.get<RevenueLineChunk>(
            `/api/revenues/lines${qs({ year, ...filters, limit, offset })}`,
            { signal }
          ),
        (partial) => {
          if (!signal.aborted) queryClient.setQueryData<RevenueLinesResponse>(listKey, partial);
        },
        signal
      ),
  });
  const loadingMore = data?.progress;
  const lines = useMemo(() => sortByTotal(data?.lines ?? [], totalSort), [data, totalSort]);
  const customerGroups = useMemo(() => {
    const groups = groupLinesByCustomer(lines);
    if (!totalSort) return groups;
    const sum = (g: RevenueCustomerGroup) => g.lines.reduce((a, l) => a + l.totals.amount_vnd, 0);
    return groups.sort((a, b) => (totalSort === 'desc' ? sum(b) - sum(a) : sum(a) - sum(b)));
  }, [lines, totalSort]);
  const multiLineGroups = customerGroups.filter((g) => g.lines.length > 1);

  /* Ve dan (1.23.0): moi dong la 12 o thang co the sua; ve mot luc vai nghin dong
     (100 sale ~ 20.000 dong dich vu) lam treo trinh duyet. Dong tong cuoi bang van
     tinh tren TOAN BO du lieu, chi phan dong hien thi bi cat. */
  const [renderLimit, setRenderLimit] = useState(REVENUE_RENDER_STEP);
  const renderMoreRows = useCallback(
    () => setRenderLimit((limit) => limit + REVENUE_RENDER_STEP),
    []
  );
  type TableRow =
    | { kind: 'line'; line: RevenueLine; grouped: boolean }
    | { kind: 'header'; group: RevenueCustomerGroup }
    | { kind: 'add'; group: RevenueCustomerGroup };
  const tableRows = useMemo<TableRow[]>(
    () =>
      groupByCustomer
        ? customerGroups.flatMap((g): TableRow[] => {
            const [onlyLine] = g.lines;
            return g.lines.length === 1 && onlyLine
              ? [{ kind: 'line', line: onlyLine, grouped: false }]
              : collapsed.has(g.customer_id)
                ? [{ kind: 'header', group: g }]
                : [
                    { kind: 'header', group: g },
                    ...g.lines.map((line): TableRow => ({ kind: 'line', line, grouped: true })),
                    { kind: 'add', group: g },
                  ];
          })
        : lines.map((line): TableRow => ({ kind: 'line', line, grouped: false })),
    [collapsed, customerGroups, groupByCustomer, lines]
  );
  const hiddenRevenueRows = Math.max(0, tableRows.length - renderLimit);

  const { data: summary, isFetching: summaryFetching } = useQuery({
    queryKey: ['revenues', 'summary', year, filters],
    enabled: !summaryView,
    queryFn: ({ queryKey }) =>
      api.get<RevenueSummary>(
        freshUrl(`/api/revenues/summary${qs({ year, ...filters })}`, queryKey)
      ),
  });

  /* So sánh năm trước: màn hình Nền (chỉ tháng Nền) và màn hình Tổng (mọi tháng). */
  /* Man Tong chi can so tong ca nam (`lines=none`, nho, duoc luu dem); man Nen moi
     can bang chi tiet tung dong. Khoa gom ca hai tham so — truoc day thieu `group`
     nen doi man co the lay nham du lieu cua man kia. */
  const comparisonParams =
    view === 'base' ? { group: 'base' } : { group: 'all', lines: 'none' as const };
  const { data: comparison, isLoading: comparisonLoading } = useQuery({
    queryKey: ['revenues', 'comparison', year, filters, comparisonParams],
    queryFn: ({ queryKey }) =>
      api.get<RevenueComparisonResponse>(
        freshUrl(
          `/api/revenues/comparison${qs({ year, ...filters, ...comparisonParams })}`,
          queryKey
        )
      ),
    enabled: view === 'total' || view === 'base',
  });

  const { data: years = [] } = useQuery({
    queryKey: ['revenues', 'years'],
    queryFn: () => api.get<number[]>('/api/revenues/years'),
  });

  const { data: services = [] } = useQuery({
    queryKey: ['services'],
    queryFn: () => api.get<Service[]>('/api/services'),
  });

  const { data: customerOptions = [] } = useQuery({
    queryKey: ['revenues', 'customers'],
    queryFn: () => api.get<RevenueCustomerOption[]>('/api/revenues/customers'),
  });

  const { data: ams = [] } = useQuery({
    queryKey: ['revenues', 'ams'],
    queryFn: () => api.get<RevenueAmOption[]>('/api/revenues/ams'),
  });

  const refreshTotals = () => {
    void queryClient.invalidateQueries({ queryKey: ['revenues', 'summary'] });
    void queryClient.invalidateQueries({ queryKey: ['revenues', 'comparison'] });
    void queryClient.invalidateQueries({ queryKey: ['revenues', 'years'] });
  };

  /** Ghi một ô tháng (số tiền và/hoặc trạng thái) rồi vá thẳng vào cache cho khỏi nháy. */
  const saveCell = useMutation({
    mutationFn: (input: {
      lineId: number;
      period: string;
      amount_vnd?: number;
      stage?: RevenueStage;
    }) =>
      api.put<RevenueCell & { line_id: number; period: string }>(
        `/api/revenues/lines/${input.lineId}/revenue`,
        { period: input.period, amount_vnd: input.amount_vnd, stage: input.stage }
      ),
    onSuccess: (cell) => {
      /* Bang con dang noi khuc: va vao ban tam se bi khuc cuoi ghi de — tai lai cho chac. */
      if (queryClient.getQueryData<RevenueLinesResponse>(listKey)?.progress) {
        void queryClient.invalidateQueries({ queryKey: listKey });
        refreshTotals();
        return;
      }
      queryClient.setQueryData<RevenueLinesResponse>(listKey, (old) =>
        old
          ? {
              ...old,
              lines: old.lines.map((line) =>
                line.id !== cell.line_id
                  ? line
                  : recomputeTotals({
                      ...line,
                      months: { ...line.months, [cell.period]: cell },
                    })
              ),
            }
          : old
      );
      refreshTotals();
    },
  });

  /** Chuyển trạng thái cho tất cả dòng đang hiển thị trong một tháng. */
  const bulkStage = useMutation({
    mutationFn: (input: { period: string; stage: RevenueStage }) =>
      api.put<{ updated: number }>('/api/revenues/period-stage', {
        period: input.period,
        stage: input.stage,
        line_ids: lines.map((l) => l.id),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['revenues'] });
    },
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/api/revenues/lines/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['revenues'] }),
  });

  /** Tháng của dòng nằm ngoài nhóm đang xem — hiện mờ, không cộng vào tổng. */
  const outOfGroup = (line: RevenueLine, period: string) =>
    groupSet !== null && !groupSet.has(line.groups?.[period] ?? 'new');

  /**
   * Ghi số tiền một ô. Nhập bù vào tháng TRƯỚC mốc tự động sẽ kéo mốc lùi lại và
   * làm nhiều tháng đổi nhóm — hỏi lại trước khi lưu.
   */
  const saveAmount = (line: RevenueLine, period: string, amount_vnd: number) => {
    const first = line.anchor?.first_period;
    if (line.anchor?.mode === 'auto' && first && amount_vnd > 0 && period < first) {
      setRetroSave({ line, period, amount_vnd });
      return;
    }
    saveCell.mutate({ lineId: line.id, period, amount_vnd });
  };

  /** Tổng doanh thu từng tháng của các dòng đang hiển thị — dòng chân bảng. */
  const groupKey = groupSet ? [...groupSet].join(',') : '';
  const monthTotals = useMemo(
    () =>
      MONTHS.map((m) => {
        const period = periodOf(year, m);
        const only = groupKey ? new Set(groupKey.split(',')) : null;
        return lines.reduce(
          (sum, line) =>
            only && !only.has(line.groups?.[period] ?? 'new')
              ? sum
              : sum + (line.months[period]?.amount_vnd ?? 0),
          0
        );
      }),
    [lines, year, groupKey]
  );
  const grandTotal = monthTotals.reduce((a, b) => a + b, 0);

  const chartData = MONTHS.map((m) => {
    const row = summary?.months.find((x) => x.period === periodOf(year, m));
    return {
      name: `T${m}`,
      forecast: row?.stage_forecast_vnd ?? 0,
      reconciled: row?.stage_reconciled_vnd ?? 0,
      invoiced: row?.stage_invoiced_vnd ?? 0,
      paid: row?.stage_paid_vnd ?? 0,
    };
  });

  /** Cùng dữ liệu tháng, cộng dồn dần — không cần API riêng. */
  const cumulativeChartData = (() => {
    const running = { forecast: 0, reconciled: 0, invoiced: 0, paid: 0 };
    return chartData.map((row) => {
      running.forecast += row.forecast;
      running.reconciled += row.reconciled;
      running.invoiced += row.invoiced;
      running.paid += row.paid;
      return { name: row.name, ...running };
    });
  })();

  const total = funnel(summary?.totals);
  /* Đã tải xong mà mọi tháng đều 0 (năm chưa nhập, hoặc bộ lọc loại hết): vẽ ô trống
     có lời giải thích + thao tác, thay cho khung trục 0–4 rỗng của Recharts. */
  const revenueEmpty =
    summary !== undefined &&
    chartData.every((row) => row.forecast + row.reconciled + row.invoiced + row.paid === 0);
  const chartEmptyState = (withActions: boolean) => (
    <RevenueChartEmpty
      message={hasActiveFilters ? t.revenue.chartEmptyFiltered(year) : t.revenue.chartEmpty(year)}
      hint={hasActiveFilters ? t.revenue.chartEmptyFilteredHint : t.revenue.chartEmptyHint}
      actions={
        withActions ? (
          hasActiveFilters ? (
            <Button variant="secondary" onClick={clearFilters}>
              {t.common.clearFilter}
            </Button>
          ) : (
            <>
              <Button onClick={() => setImportOpen(true)}>
                <FileSpreadsheet size={16} aria-hidden="true" /> Nhập Excel
              </Button>
              <Button variant="primary" onClick={() => setLineForm({ open: true, line: null })}>
                <Plus size={16} aria-hidden="true" /> {t.revenue.newLine}
              </Button>
            </>
          )
        ) : undefined
      }
    />
  );
  const yearOptions = years.includes(year) ? years : [year, ...years];

  /** Một dòng doanh thu; trong nhóm khách hàng thì ô đầu ghi hợp đồng thay cho tên khách. */
  const renderLine = (line: RevenueLine, inGroup: boolean) => (
    <tr key={line.id} className="group hover:bg-tr-hover">
      <td
        className={`sticky left-0 z-10 border-r border-tr-border bg-tr-panel px-3 py-1.5 group-hover:bg-tr-hover ${inGroup ? GROUP_RAIL : ''}`}
      >
        {inGroup ? (
          <div className={line.contract_name ? 'text-tr-text' : 'text-xs text-tr-muted'}>
            {line.contract_name ?? 'Không gắn hợp đồng'}
          </div>
        ) : (
          <>
            <Link
              to={`/customers/${line.customer_id}`}
              className="font-medium text-tr-text hover:text-tr-primary hover:underline"
            >
              {line.customer_name}
            </Link>
            {line.contract_name && (
              <div className="text-xs text-tr-muted">{line.contract_name}</div>
            )}
          </>
        )}
        <GroupBadge line={line} year={year} onEdit={() => setAnchorFor(line)} />
      </td>
      <td className="px-3 py-1.5 whitespace-nowrap text-tr-subtle">
        {line.am_name ?? (line.am ? `${line.am} (chưa ghép người dùng)` : '—')}
      </td>
      <td className="px-3 py-1.5 whitespace-nowrap text-tr-subtle">
        {t.contractKind[line.contract_kind]}
      </td>
      <td className="px-3 py-1.5 whitespace-nowrap text-tr-subtle">
        {t.contractTerm[line.contract_term]}
      </td>
      <td className="px-3 py-1.5 whitespace-nowrap text-tr-text">
        {line.service_name || <span className="text-tr-muted">— chưa gán —</span>}
      </td>
      <td className="px-3 py-1.5">
        <Badge tone={SERVICE_STATUS_TONE[line.status] ?? 'neutral'} dot>
          {t.serviceStatus[line.status] ?? line.status}
        </Badge>
      </td>
      <td
        className="bg-tr-surface px-3 py-1.5 text-right font-semibold tabular-nums text-tr-text"
        title={`${t.revenue.forecast}: ${formatVND(line.totals.forecast_vnd)}`}
      >
        {formatVNDInput(line.totals.amount_vnd) || '0'}
      </td>
      <td
        className="bg-tr-surface px-3 py-1.5 text-right tabular-nums"
        title={t.revenue.receivableHint}
      >
        {receivable(line.totals) > 0 ? (
          <span className="font-semibold text-tr-warning">
            {formatVNDInput(receivable(line.totals))}
          </span>
        ) : (
          <span className="text-tr-muted">—</span>
        )}
      </td>
      {MONTHS.map((m) => {
        const period = periodOf(year, m);
        const cell = line.months[period];
        return (
          <MonthCell
            key={m}
            cell={cell}
            monthLabel={`T${m}`}
            outOfGroup={
              outOfGroup(line, period)
                ? `Tháng này thuộc nhóm ${t.revenueGroup[line.groups[period] ?? 'new'] ?? ''}`
                : undefined
            }
            onAmount={(amount_vnd) => saveAmount(line, period, amount_vnd)}
            onStage={(stage) => saveCell.mutate({ lineId: line.id, period, stage })}
          />
        );
      })}
      <td className="px-2 py-1.5">
        <RevenueLineActions
          line={line}
          onMonths={setMonthsFor}
          onAnchor={setAnchorFor}
          onEdit={(next) => setLineForm({ open: true, line: next })}
          onDelete={(next) => setDeleteId(next.id)}
        />
      </td>
    </tr>
  );

  /** Dòng tổng của một khách hàng có nhiều dòng doanh thu, kèm nút mở / thu gọn. */
  const renderGroupHeader = (g: RevenueCustomerGroup) => {
    const open = !collapsed.has(g.customer_id);
    const amNames = [
      ...new Set(g.lines.map((l) => l.am_name ?? l.am).filter((name): name is string => !!name)),
    ];
    const services = [
      ...new Set(g.lines.map((l) => l.service_name).filter((name): name is string => !!name)),
    ];
    const total = g.lines.reduce((sum, l) => sum + l.totals.amount_vnd, 0);
    const debt = g.lines.reduce((sum, l) => sum + receivable(l.totals), 0);
    return (
      <tr key={`customer-${g.customer_id}`} className="bg-tr-surface font-semibold">
        <td
          className={`sticky left-0 z-10 border-r border-tr-border bg-tr-surface px-3 py-2 ${GROUP_RAIL}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Link
                to={`/customers/${g.customer_id}`}
                className="text-tr-text hover:text-tr-primary hover:underline"
              >
                {g.customer_name}
              </Link>
              <div className="text-xs font-normal text-tr-muted">
                {g.contract_count} hợp đồng · {g.service_count} dịch vụ
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleCustomer(g.customer_id)}
              aria-expanded={open}
              aria-label={`${open ? 'Thu gọn' : 'Mở'} ${g.lines.length} dòng doanh thu của ${g.customer_name}`}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-tr-primary/25 bg-tr-primary/10 py-0.5 pr-1.5 pl-2 text-xs font-semibold whitespace-nowrap text-tr-primary transition hover:bg-tr-primary/15 ${focusRing}`}
            >
              {g.lines.length} dòng
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={`transition-transform motion-reduce:transition-none ${open ? '' : '-rotate-90'}`}
              />
            </button>
          </div>
        </td>
        <td className="px-3 py-2 whitespace-nowrap text-tr-subtle">{amNames.join(', ') || '—'}</td>
        <td colSpan={4} className="px-3 py-2 text-xs font-normal text-tr-muted">
          {open ? '' : services.join(' · ')}
        </td>
        <td className="px-3 py-2 text-right tabular-nums text-tr-text">
          {formatVNDInput(total) || '0'}
        </td>
        <td className="px-3 py-2 text-right tabular-nums">
          {debt > 0 ? (
            <span className="text-tr-warning">{formatVNDInput(debt)}</span>
          ) : (
            <span className="font-normal text-tr-muted">—</span>
          )}
        </td>
        {MONTHS.map((m) => {
          const period = periodOf(year, m);
          const value = g.lines.reduce(
            (sum, l) => (outOfGroup(l, period) ? sum : sum + (l.months[period]?.amount_vnd ?? 0)),
            0
          );
          return (
            <td key={m} className="px-2 py-2 text-right tabular-nums text-tr-text">
              {formatVNDInput(value) || <span className="font-normal text-tr-muted">—</span>}
            </td>
          );
        })}
        <td />
      </tr>
    );
  };

  /** Cuối mỗi nhóm: thêm dòng doanh thu mới cho đúng khách hàng đó. */
  const renderAddRow = (g: RevenueCustomerGroup) => (
    <tr key={`add-${g.customer_id}`}>
      <td
        className={`sticky left-0 z-10 border-r border-tr-border bg-tr-panel px-3 py-1 ${GROUP_RAIL}`}
      >
        <button
          type="button"
          onClick={() => setLineForm({ open: true, line: null, customerId: g.customer_id })}
          className={`inline-flex items-center gap-1 rounded-control-inner px-1 py-0.5 text-xs text-tr-primary hover:underline ${focusRing}`}
        >
          <Plus size={14} aria-hidden="true" /> Thêm dòng doanh thu
        </button>
      </td>
      <td colSpan={20} />
    </tr>
  );

  const inToolbar = usePageToolbar() !== null;
  const secondaryActions = (
    <>
      <a
        href="/api/export/revenues.csv"
        className={`inline-flex items-center gap-1.5 rounded-control px-3 py-1.5 text-sm font-medium text-tr-subtle transition hover:bg-tr-hover ${focusRing}`}
      >
        <Download size={16} aria-hidden="true" /> Xuất CSV
      </a>
      <Button onClick={() => setImportOpen(true)}>
        <FileSpreadsheet size={16} aria-hidden="true" /> Nhập Excel
      </Button>
      <Button onClick={() => setCatalogOpen(true)}>
        <Settings2 size={16} aria-hidden="true" /> {t.service.manage}
      </Button>
    </>
  );
  const addLineButton = (
    <AddButton label={t.revenue.newLine} onClick={() => setLineForm({ open: true, line: null })} />
  );

  return (
    <PageShell width="wide">
      <PageHeader
        toolbar
        title={t.nav.revenue}
        description={VIEW_DESCRIPTION[view]}
        align="center"
        toolbarActions={addLineButton}
        actions={
          <div className="flex items-center gap-2">
            {/* Dien thoai: thao tac phu gom vao menu "…", chi con nut Them chinh (1.47.0). */}
            <div className="flex items-center gap-2 max-md:hidden">{secondaryActions}</div>
            <IconButton label="Thao tác doanh thu" className="md:hidden" onClick={moreMenu.show}>
              <MoreHorizontal size={16} aria-hidden="true" />
            </IconButton>
            {addLineButton}
          </div>
        }
      />
      {!summaryView && (
        <DataFreshness
          computedAt={computedAtOf(summary)}
          refreshing={summaryFetching}
          onRefresh={() => void refreshFresh(queryClient, 'revenues')}
        />
      )}

      {/* Ba man hinh Tong / Moi + Mo rong / Nen (+ KPI, Du bao) la cac PHAN NOI DUNG
          khac nhau, moi phan co duong dan rieng -> Tabs (1.47.0), khong phai Segmented.
          activation="manual": mui ten chi doi tieu diem, khong doi route tung buoc. */}
      <Tabs
        value={view}
        onChange={(next) => navigate(next === 'total' ? '/revenue' : `/revenue/${next}`)}
        items={(canForecast
          ? VIEW_OPTIONS
          : VIEW_OPTIONS.filter((o) => o.value !== 'forecast')
        ).map((o) => ({ value: o.value, label: o.label }))}
        ariaLabel="Màn hình doanh thu"
        idPrefix="revenue-view"
        activation="manual"
        panelClassName="space-y-4"
        /* Tu xl (1.52.0) nut Them len thanh tren; ba thao tac phu ve cuoi hang tab. */
        actions={
          inToolbar ? <div className="flex items-center gap-2">{secondaryActions}</div> : undefined
        }
      >
        {view === 'new' && (
          <Segmented label="Loại hợp đồng" value={kind} onChange={setKind} options={KIND_OPTIONS} />
        )}

        {/* Thanh lọc: năm, tìm kiếm, bộ lọc nghiệp vụ */}
        {/* Moi o loc co nhan hien that phia tren (label htmlFor): truoc chi thay gia tri
            dang chon ("Tất cả", "Mọi AM"…) nen khong biet o do loc cai gi. items-end de
            o checkbox va nut Xoa bo loc thang hang voi day o nhap, khong voi nhan. */}
        <div className="grid grid-cols-2 items-end gap-2 rounded-panel border border-tr-border bg-tr-panel p-2.5 sm:flex sm:flex-wrap">
          {/* min-w-28: du cho "2026" kem mui ten o chon. */}
          <FilterField
            id="revenue-filter-year"
            label={t.revenue.year}
            className="order-2 w-full sm:order-none sm:w-auto sm:min-w-28"
          >
            <Select
              id="revenue-filter-year"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </FilterField>
          {view !== 'forecast' && (
            <FilterField
              id="revenue-filter-customer"
              label={t.card.customer}
              className="order-1 col-span-2 min-w-0 sm:order-none sm:col-span-1 sm:min-w-[200px] sm:flex-1 sm:max-w-xs"
            >
              <Input
                id="revenue-filter-customer"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder={t.revenue.searchPlaceholder}
              />
            </FilterField>
          )}
          {view !== 'forecast' && (
            <FilterField
              id="revenue-filter-service"
              label={t.revenue.service}
              className="order-3 w-full sm:order-none sm:w-44"
            >
              <Select
                id="revenue-filter-service"
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
              >
                <option value="">Mọi dịch vụ</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </FilterField>
          )}
          {view !== 'forecast' && (
            <FilterField
              id="revenue-filter-status"
              label={t.revenue.status}
              className="order-4 w-full sm:order-none sm:w-40"
            >
              <Select
                id="revenue-filter-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">{t.common.all}</option>
                {SERVICE_STATUS_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {t.serviceStatus[s]}
                  </option>
                ))}
              </Select>
            </FilterField>
          )}
          <FilterField
            id="revenue-filter-am"
            label={t.revenue.am}
            className="order-5 w-full sm:order-none sm:w-36"
          >
            <Select id="revenue-filter-am" value={am} onChange={(e) => setAm(e.target.value)}>
              <option value="">Mọi AM</option>
              {ams.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {a.is_active ? '' : ' (đã nghỉ)'}
                </option>
              ))}
              <option value="none">Chưa gán AM</option>
            </Select>
          </FilterField>
          {view !== 'forecast' && (
            <FilterField
              id="revenue-filter-contract-kind"
              label={t.revenue.contractKind}
              className="order-5 w-full sm:order-none sm:w-36"
            >
              <Select
                id="revenue-filter-contract-kind"
                value={contractKind}
                onChange={(e) => setContractKind(e.target.value)}
              >
                <option value="">Mọi loại HĐ</option>
                {Object.entries(t.contractKind).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </FilterField>
          )}
          {view !== 'forecast' && (
            <FilterField
              id="revenue-filter-contract-term"
              label={t.revenue.contractTerm}
              className="order-5 w-full sm:order-none sm:w-36"
            >
              <Select
                id="revenue-filter-contract-term"
                value={contractTerm}
                onChange={(e) => setContractTerm(e.target.value)}
              >
                <option value="">Mọi thời hạn</option>
                {Object.entries(t.contractTerm).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </FilterField>
          )}
          {/* KPI không lọc theo công nợ nên ẩn ô này ở màn KPI. */}
          {!summaryView && (
            <label
              className="order-5 col-span-2 flex min-h-10 items-center gap-2 text-sm text-tr-text sm:order-none sm:col-span-1"
              title={t.revenue.receivableHint}
            >
              <input
                type="checkbox"
                checked={debtOnly}
                onChange={(e) => setDebtOnly(e.target.checked)}
                className="h-4 w-4 rounded-compact border-tr-border"
              />
              Chỉ dòng còn công nợ
            </label>
          )}
          {customerIds.length > 0 && (
            <span className="order-6 col-span-2 inline-flex items-center gap-1 rounded-control bg-tr-hover px-2 py-1 text-xs text-tr-text sm:order-none sm:col-span-1">
              {customerIds.length === 1
                ? (customerOptions.find((c) => c.id === customerIds[0])?.name ?? '1 khách hàng')
                : `${customerIds.length} khách hàng`}
              <button
                type="button"
                onClick={() => setCustomerIds([])}
                aria-label="Bỏ lọc khách hàng"
                className={`rounded-control-inner px-1 text-tr-muted hover:text-tr-primary ${focusRing}`}
              >
                ×
              </button>
            </span>
          )}
          {hasActiveFilters && (
            <Button
              className="order-6 col-span-2 sm:order-none sm:col-span-1"
              variant="ghost"
              size="sm"
              onClick={clearFilters}
            >
              {t.common.clearFilter}
            </Button>
          )}
        </div>

        {view === 'forecast' ? (
          <RevenueForecastView year={year} amUserId={am} />
        ) : view === 'kpi' ? (
          <RevenueKpiView year={year} filters={baseFilters} />
        ) : (
          <>
            {/* Phễu doanh thu năm: cùng một khoản tiền đi qua các giai đoạn */}
            <RevenueFunnelCards
              total={total}
              detailed
              lineCount={summary?.line_count ?? 0}
              year={year}
            />

            {view === 'total' && (
              <RevenueGroupOverview
                year={year}
                summary={summary}
                comparison={comparison}
                emptyState={chartEmptyState(true)}
              />
            )}
            {view === 'base' && (
              <RevenueBaseComparison year={year} data={comparison} isLoading={comparisonLoading} />
            )}

            <Panel
              title={`Doanh thu theo tháng — năm ${year}`}
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-expanded={chartOpen}
                    onClick={toggleChart}
                    className={`rounded-control px-2.5 py-1 text-xs font-medium text-tr-subtle hover:bg-tr-hover ${focusRing}`}
                  >
                    {chartOpen ? 'Ẩn biểu đồ' : 'Hiện biểu đồ'}
                  </button>
                  {chartOpen && (
                    <Segmented
                      label="Chế độ xem biểu đồ"
                      value={chartView}
                      onChange={setChartView}
                      options={CHART_VIEW_OPTIONS}
                    />
                  )}
                </div>
              }
            >
              {/* Man Tong da co o trong (kem thao tac) o bieu do co cau ngay phia tren —
                  o day chi nhac lai thong diep, khong lap them bo nut. */}
              {chartOpen && revenueEmpty && chartEmptyState(view !== 'total')}
              {chartOpen && !revenueEmpty && (
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartView === 'monthly' ? chartData : cumulativeChartData}
                      margin={{ top: 4, right: 8, bottom: 0, left: 8 }}
                    >
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="name" {...AXIS_PROPS} />
                      <YAxis
                        {...AXIS_PROPS}
                        tickFormatter={(v: number) => formatVNDShort(v)}
                        width={64}
                      />
                      <Tooltip content={<RevenueChartTooltip />} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      {REVENUE_STAGE_ORDER.map((stage) => (
                        <Bar
                          key={stage}
                          dataKey={stage}
                          stackId="revenue"
                          name={t.revenueStage[stage]}
                          fill={REVENUE_STAGE_COLORS[stage]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
              {/* Bieu do cot chong 4 giai doan: khong the doc bang ban phim hay trinh
            doc man hinh neu khong co bang kem theo. */}
              {chartOpen && !revenueEmpty && (
                <ChartDataTable
                  caption={`Doanh thu ${year} theo tháng — ${chartView === 'monthly' ? 'theo tháng' : 'lũy kế'}`}
                  valueLabel="Tổng"
                  rows={(chartView === 'monthly' ? chartData : cumulativeChartData).map((row) => ({
                    name: row.name,
                    value: REVENUE_STAGE_ORDER.map(
                      (stage) => `${t.revenueStage[stage]} ${formatVNDShort(row[stage])}`
                    ).join(' · '),
                  }))}
                />
              )}
            </Panel>

            {/* Bảng nhập doanh thu 12 tháng */}
            {loadingMore && (
              <p role="status" className="text-xs text-tr-muted">
                Đang tải {loadingMore.loaded.toLocaleString('vi-VN')} /{' '}
                {loadingMore.total.toLocaleString('vi-VN')} dòng doanh thu — tổng chân bảng sẽ đủ
                khi tải xong.
              </p>
            )}
            {isLoading ? (
              <div className="rounded-panel border border-tr-border bg-tr-panel">
                <SkeletonRows rows={6} cols={6} />
              </div>
            ) : lines.length === 0 ? (
              hasActiveFilters ? (
                <EmptyState
                  message={t.revenue.noResults}
                  action={
                    <Button variant="secondary" onClick={clearFilters}>
                      {t.common.clearFilter}
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  message={t.revenue.noLines}
                  action={
                    <Button
                      variant="primary"
                      onClick={() => setLineForm({ open: true, line: null })}
                    >
                      <Plus size={16} /> {t.revenue.newLine}
                    </Button>
                  }
                />
              )
            ) : (
              <div className="overflow-hidden rounded-panel border border-tr-border bg-tr-panel shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b border-tr-border px-3 py-2 text-xs text-tr-muted">
                  <span className="hidden flex-wrap items-center gap-3 md:flex">
                    <label className="flex items-center gap-2 text-sm font-medium text-tr-text">
                      <input
                        id="revenue-group-by-customer"
                        type="checkbox"
                        checked={groupByCustomer}
                        onChange={(event) => toggleGroupByCustomer(event.target.checked)}
                        className="h-4 w-4 rounded-compact border-tr-border"
                      />
                      Nhóm theo khách hàng
                    </label>
                    {groupByCustomer && multiLineGroups.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setCollapsed(new Set())}
                          className={`rounded-control-inner px-1 py-0.5 hover:text-tr-primary ${focusRing}`}
                        >
                          Mở tất cả
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsed(new Set(multiLineGroups.map((g) => g.customer_id)))
                          }
                          className={`rounded-control-inner px-1 py-0.5 hover:text-tr-primary ${focusRing}`}
                        >
                          Thu gọn tất cả
                        </button>
                      </>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1.5" title={t.revenue.guideFlow}>
                    <Info size={14} className="shrink-0" aria-hidden="true" />
                    {t.revenue.guide}
                  </span>
                  <span className="flex flex-wrap items-center gap-3">
                    {REVENUE_STAGE_ORDER.map((stage) => (
                      <span key={stage} className="flex items-center gap-1.5">
                        <RevenueStageGlyph stage={stage} />
                        {t.revenueStage[stage]}
                      </span>
                    ))}
                  </span>
                </div>
                <div className="divide-y divide-tr-border md:hidden">
                  {lines.slice(0, renderLimit).map((line) => {
                    const paid = MONTHS.filter(
                      (month) => line.months[periodOf(year, month)]?.stage === 'paid'
                    ).length;
                    return (
                      <button
                        key={line.id}
                        type="button"
                        onClick={() => setMonthsFor(line)}
                        className="flex min-h-24 w-full flex-col gap-2 px-3 py-3 text-left text-tr-text"
                      >
                        <span className="flex w-full items-start justify-between gap-3">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">
                              {line.customer_name}
                            </span>
                            <span className="block truncate text-xs text-tr-muted">
                              {line.service_name ?? 'Chưa gán dịch vụ'}
                            </span>
                          </span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums">
                            {formatVNDShort(line.totals.amount_vnd)}
                          </span>
                        </span>
                        <span className="grid h-2 w-full grid-cols-12 gap-0.5" aria-hidden="true">
                          {MONTHS.map((month) => {
                            const stage = line.months[periodOf(year, month)]?.stage;
                            return (
                              <span
                                key={month}
                                className={`rounded-full ${stage === 'paid' ? 'bg-tr-success' : stage ? 'bg-tr-warning' : 'bg-tr-hover-strong'}`}
                              />
                            );
                          })}
                        </span>
                        <span className="text-xs text-tr-muted">Đã thu {paid}/12 tháng</span>
                      </button>
                    );
                  })}
                </div>
                <div className="tr-scroll hidden max-h-[70vh] overflow-auto md:block">
                  <table className="w-full text-sm">
                    <TableHead className="sticky top-0 z-20 shadow-[0_1px_0_var(--tr-border)]">
                      <tr>
                        <th
                          scope="col"
                          className="sticky top-0 left-0 z-30 min-w-64 border-r border-tr-border bg-tr-surface px-3 py-2.5"
                        >
                          <span className="flex items-center justify-between gap-2">
                            {t.card.customer}
                            <RevenueCustomerFilter
                              options={customerOptions}
                              selected={customerIds}
                              onChange={setCustomerIds}
                            />
                          </span>
                        </th>
                        <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                          {t.revenue.am}
                        </th>
                        <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                          {t.revenue.contractKind}
                        </th>
                        <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                          {t.revenue.contractTerm}
                        </th>
                        <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                          {t.revenue.service}
                        </th>
                        <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                          {t.revenue.status}
                        </th>
                        <th
                          scope="col"
                          className="px-3 py-2.5 text-right whitespace-nowrap"
                          aria-sort={
                            totalSort === 'desc'
                              ? 'descending'
                              : totalSort === 'asc'
                                ? 'ascending'
                                : 'none'
                          }
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setTotalSort((prev) =>
                                prev === null ? 'desc' : prev === 'desc' ? 'asc' : null
                              )
                            }
                            title="Sắp xếp theo doanh thu: lớn → nhỏ, nhỏ → lớn, mặc định"
                            className={`inline-flex items-center gap-1 rounded-control-inner px-1 py-0.5 transition hover:bg-tr-hover hover:text-tr-primary ${totalSort ? 'text-tr-primary' : ''} ${focusRing}`}
                          >
                            {t.revenue.total}
                            {totalSort === 'desc' ? (
                              <ArrowDown size={14} aria-hidden="true" />
                            ) : totalSort === 'asc' ? (
                              <ArrowUp size={14} aria-hidden="true" />
                            ) : (
                              <ArrowUpDown size={14} aria-hidden="true" className="text-tr-muted" />
                            )}
                          </button>
                        </th>
                        <th scope="col" className="px-3 py-2.5 text-right whitespace-nowrap">
                          {t.revenue.receivable}
                        </th>
                        {MONTHS.map((m) => (
                          <th
                            scope="col"
                            key={m}
                            className="px-2 py-2.5 text-right whitespace-nowrap"
                          >
                            <button
                              onClick={(e) => {
                                setBulkMonth(m);
                                bulkPopover.show(e);
                              }}
                              title={t.revenue.setStageForMonth}
                              aria-label={`${t.revenue.setStageForMonth}: ${t.revenue.month} ${m}`}
                              className={`rounded-control-inner px-1 py-0.5 transition hover:bg-tr-hover hover:text-tr-primary ${focusRing}`}
                            >
                              {t.revenue.month} {m}
                            </button>
                          </th>
                        ))}
                        <th scope="col" className="px-2 py-2.5"></th>
                      </tr>
                    </TableHead>
                    <tbody className="divide-y divide-tr-border">
                      {tableRows
                        .slice(0, renderLimit)
                        .map((row) =>
                          row.kind === 'line'
                            ? renderLine(row.line, row.grouped)
                            : row.kind === 'header'
                              ? renderGroupHeader(row.group)
                              : renderAddRow(row.group)
                        )}
                    </tbody>
                    <tfoot className="sticky bottom-0 z-20 bg-tr-surface text-sm font-semibold shadow-[0_-1px_0_var(--tr-border)]">
                      <tr>
                        <td className="sticky bottom-0 left-0 z-30 border-r border-tr-border bg-tr-surface px-3 py-2 text-tr-subtle">
                          {t.revenue.grandTotal}
                        </td>
                        {/* AM, loại HĐ, thời hạn, dịch vụ, tình trạng */}
                        <td colSpan={5} />
                        <td className="px-3 py-2 text-right tabular-nums text-tr-text">
                          {formatVNDInput(grandTotal) || '0'}
                        </td>
                        <td />
                        {monthTotals.map((value, i) => (
                          <td key={i} className="px-2 py-2 text-right tabular-nums text-tr-text">
                            {formatVNDInput(value) || '—'}
                          </td>
                        ))}
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
                {hiddenRevenueRows > 0 && (
                  <LoadMoreSentinel
                    hasMore
                    loading={false}
                    progress={renderLimit}
                    onLoadMore={renderMoreRows}
                    label={`Hiện thêm ${Math.min(hiddenRevenueRows, REVENUE_RENDER_STEP)} dòng (còn ${hiddenRevenueRows})`}
                  />
                )}
              </div>
            )}
          </>
        )}

        {/* Menu "…" tren dien thoai: thao tac phu cua trang. */}
        <Popover
          open={moreMenu.open}
          anchor={moreMenu.anchor}
          onClose={moreMenu.close}
          title="Thao tác doanh thu"
          width={240}
        >
          <PopoverItem
            icon={<FileSpreadsheet size={16} aria-hidden="true" />}
            onClick={() => {
              moreMenu.close();
              setImportOpen(true);
            }}
          >
            Nhập Excel
          </PopoverItem>
          <PopoverItem
            icon={<Settings2 size={16} aria-hidden="true" />}
            onClick={() => {
              moreMenu.close();
              setCatalogOpen(true);
            }}
          >
            {t.service.manage}
          </PopoverItem>
          <PopoverItem
            icon={<Download size={16} aria-hidden="true" />}
            onClick={() => {
              moreMenu.close();
              window.location.href = '/api/export/revenues.csv';
            }}
          >
            Xuất CSV
          </PopoverItem>
          <PopoverItem
            icon={<CalendarRange size={16} aria-hidden="true" />}
            onClick={() => {
              const anchor = moreMenu.anchor;
              moreMenu.close();
              setBulkMonth(null);
              bulkPopover.showAt(anchor);
            }}
          >
            Chuyển trạng thái theo tháng
          </PopoverItem>
        </Popover>

        {/* Chuyển trạng thái toàn bộ một tháng */}
        <Popover
          open={bulkPopover.open}
          anchor={bulkPopover.anchor}
          onClose={() => {
            bulkPopover.close();
            setBulkMonth(null);
          }}
          title={
            bulkMonth === null
              ? 'Chuyển trạng thái theo tháng'
              : `${t.revenue.setStageForMonth} ${bulkMonth}/${year}`
          }
          onBack={bulkMonth === null ? undefined : () => setBulkMonth(null)}
          width={260}
        >
          {bulkMonth === null ? (
            <div className="grid grid-cols-3 gap-1">
              {MONTHS.map((month) => (
                <button
                  key={month}
                  type="button"
                  onClick={() => setBulkMonth(month)}
                  className={`min-h-11 rounded-control text-sm text-tr-text hover:bg-tr-hover ${focusRing}`}
                >
                  Tháng {month}
                </button>
              ))}
            </div>
          ) : (
            <>
              <p className="mb-2 text-xs text-tr-muted">
                {loadingMore
                  ? 'Bảng đang tải dở, đợi tải xong rồi mới chuyển trạng thái hàng loạt.'
                  : `Áp dụng cho ${lines.length} dòng đang hiển thị, chỉ với tháng đã có số liệu.`}
              </p>
              {!loadingMore &&
                REVENUE_STAGE_ORDER.map((stage) => (
                  <PopoverItem
                    key={stage}
                    icon={
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: REVENUE_STAGE_COLORS[stage] }}
                      />
                    }
                    onClick={() => {
                      bulkStage.mutate({ period: periodOf(year, bulkMonth), stage });
                      bulkPopover.close();
                      setBulkMonth(null);
                    }}
                  >
                    {t.revenueStage[stage]}
                  </PopoverItem>
                ))}
            </>
          )}
        </Popover>

        <Suspense fallback={null}>
          {lineForm.open && (
            <RevenueLineForm
              open
              line={lineForm.line}
              defaultCustomerId={lineForm.customerId}
              year={year}
              onClose={() => setLineForm({ open: false })}
            />
          )}
          {monthsFor !== null && (
            <MonthlyRevenueModal
              open
              line={monthsFor}
              year={year}
              onClose={() => setMonthsFor(null)}
            />
          )}
          {catalogOpen && <ServiceCatalog open onClose={() => setCatalogOpen(false)} />}
          {importOpen && (
            <RevenueImportDialog
              year={year}
              filters={baseFilters}
              onClose={() => setImportOpen(false)}
            />
          )}
          {anchorFor !== null && (
            <RevenueAnchorDialog line={anchorFor} year={year} onClose={() => setAnchorFor(null)} />
          )}
        </Suspense>
        <ConfirmDialog
          open={retroSave !== null}
          title="Nhập bù trước mốc phân nhóm"
          confirmLabel="Vẫn lưu"
          message={
            retroSave
              ? `${formatPeriod(retroSave.period)} nằm trước tháng có doanh thu đầu tiên hiện tại (${formatPeriod(retroSave.line.anchor.first_period)}). Lưu số này sẽ lùi mốc về ${formatPeriod(retroSave.period)}: 12 tháng Mới / Mở rộng bắt đầu sớm hơn và một số tháng sẽ chuyển sang Nền, báo cáo các năm liên quan thay đổi theo.`
              : ''
          }
          onCancel={() => setRetroSave(null)}
          onConfirm={() => {
            if (retroSave)
              saveCell.mutate(
                {
                  lineId: retroSave.line.id,
                  period: retroSave.period,
                  amount_vnd: retroSave.amount_vnd,
                },
                { onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['revenues'] }) }
              );
            setRetroSave(null);
          }}
        />
        <ConfirmDialog
          open={deleteId !== null}
          message="Xóa dòng dịch vụ này? Toàn bộ doanh thu đã nhập của dòng sẽ bị xóa theo."
          onCancel={() => setDeleteId(null)}
          onConfirm={() => {
            if (deleteId) remove.mutate(deleteId);
            setDeleteId(null);
          }}
        />
      </Tabs>
    </PageShell>
  );
}

/**
 * Nhóm của dòng trong năm đang xem — ví dụ "Mới → Nền từ T8/2026". Bấm để sửa
 * mốc phân nhóm; mốc sửa tay có biểu tượng bút chì (chữ ẩn cho trình đọc màn hình).
 */
function GroupBadge({
  line,
  year,
  onEdit,
}: {
  line: RevenueLine;
  year: number;
  onEdit: () => void;
}) {
  if (!line.groups) return null;
  const sequence: RevenueGroup[] = [];
  for (const m of MONTHS) {
    const g = line.groups[periodOf(year, m)];
    if (g && sequence[sequence.length - 1] !== g) sequence.push(g);
  }
  const label =
    sequence.length > 1
      ? `${t.revenueGroup[sequence[0] ?? 'new'] ?? ''} → Nền từ ${formatPeriod(line.anchor.base_from)}`
      : t.revenueGroup[sequence[0] ?? 'new'];
  return (
    <button
      type="button"
      onClick={onEdit}
      title="Mốc phân nhóm — bấm để xem / sửa"
      className={`mt-0.5 flex items-center gap-1 rounded-control-inner text-xs text-tr-subtle hover:text-tr-primary ${focusRing}`}
    >
      {sequence.map((g) => (
        <span
          key={g}
          className="inline-block h-2 w-2 rounded-full"
          style={{ backgroundColor: REVENUE_GROUP_COLORS[g] }}
          aria-hidden="true"
        />
      ))}
      {label}
      {line.anchor.mode !== 'auto' && (
        <>
          <Pencil size={12} className="shrink-0" aria-hidden="true" />
          <span className="sr-only">({t.revenue.manualAnchor})</span>
        </>
      )}
    </button>
  );
}

/** Ô lọc kèm nhãn hiện thật, gắn với control qua `htmlFor` = `id` của control. */
function FilterField({
  id,
  label,
  className = '',
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block truncate text-xs font-medium text-tr-subtle">
        {label}
      </label>
      {children}
    </div>
  );
}

/** Tính lại tổng năm của một dòng sau khi sửa một ô. */
function recomputeTotals(line: RevenueLine): RevenueLine {
  return { ...line, totals: totalsFromCells(Object.values(line.months)) };
}

/** Trang thai dich vu -> tone y nghia cua `Badge` (1.47.0, thay StatusChip tu dung). */
const SERVICE_STATUS_TONE: Record<ServiceStatus, BadgeTone> = {
  using: 'success',
  pending: 'warning',
  paused: 'neutral',
  stopped: 'danger',
};

function RevenueStageGlyph({ stage }: { stage: RevenueStage }) {
  const Glyph =
    stage === 'forecast'
      ? Circle
      : stage === 'reconciled'
        ? CircleDot
        : stage === 'invoiced'
          ? FileText
          : CircleCheck;
  return <Glyph size={14} aria-hidden="true" style={{ color: REVENUE_STAGE_COLORS[stage] }} />;
}

/** Tooltip biểu đồ: liệt kê từng giai đoạn của tháng kèm tổng cộng — dễ đọc ở cả hai theme. */
function RevenueChartTooltip({
  active,
  label,
  payload,
}: {
  active?: boolean;
  label?: string;
  payload?: { dataKey?: string | number; name?: string; value?: number; color?: string }[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const total = payload.reduce((sum, p) => sum + (p.value ?? 0), 0);
  return (
    <div className="min-w-[190px] rounded-control border border-tr-border bg-tr-panel px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 font-semibold text-tr-text">
        Tháng {typeof label === 'string' ? label.replace(/^T/, '') : label}
      </div>
      <div className="space-y-1">
        {payload.map((p) => (
          <div key={p.dataKey} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-tr-subtle">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: p.color }}
                aria-hidden="true"
              />
              {p.name}
            </span>
            <span className="tabular-nums text-tr-text">{formatVND(p.value)}</span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-tr-border pt-1.5 font-semibold text-tr-text">
        <span>Tổng</span>
        <span className="tabular-nums">{formatVND(total)}</span>
      </div>
    </div>
  );
}

/** Ô tháng: số tiền sửa tại chỗ + chấm trạng thái mở menu chuyển giai đoạn. */
function MonthCell({
  cell,
  monthLabel,
  outOfGroup,
  onAmount,
  onStage,
}: {
  cell: RevenueCell | undefined;
  monthLabel: string;
  /** Có giá trị = tháng không thuộc nhóm đang xem; nội dung là lời giải thích. */
  outOfGroup?: string;
  onAmount: (value: number) => void;
  onStage: (stage: RevenueStage) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const popover = usePopover();
  const amount = cell?.amount_vnd ?? 0;
  const stage = cell?.stage ?? 'forecast';
  const shown = text ?? formatVNDInput(amount);
  const variance = cell ? cell.amount_vnd - cell.forecast_vnd : 0;

  if (outOfGroup) {
    return (
      <td
        className="bg-tr-surface px-2 py-1 text-right text-xs tabular-nums text-tr-muted"
        title={outOfGroup}
      >
        {amount ? formatVNDInput(amount) : '·'}
      </td>
    );
  }

  return (
    <td className="px-1 py-1">
      <div className="flex items-center justify-end gap-1">
        <button
          onClick={popover.toggle}
          disabled={amount === 0}
          title={
            amount === 0
              ? 'Nhập số tiền trước khi chọn trạng thái'
              : `${t.revenueStage[stage]} · Bấm để đổi trạng thái${variance !== 0 ? ` · dự kiến ${formatVNDInput(cell!.forecast_vnd)}` : ''}${cell?.note ? ` · ${cell.note}` : ''}`
          }
          aria-label={
            amount === 0
              ? `${monthLabel}: chưa có số tiền`
              : `${monthLabel}: ${t.revenueStage[stage]} — bấm để đổi trạng thái`
          }
          className={`shrink-0 rounded-control-inner p-0.5 transition hover:ring-2 hover:ring-tr-border disabled:opacity-25 ${focusRing}`}
        >
          <RevenueStageGlyph stage={stage} />
        </button>
        <input
          inputMode="numeric"
          value={shown}
          aria-label={`Doanh thu ${monthLabel}`}
          onChange={(e) => setText(formatVNDInput(parseVNDInput(e.target.value)))}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => {
            const next = parseVNDInput(shown);
            if (next !== amount) onAmount(next);
            setText(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              setText(null);
              e.currentTarget.blur();
            }
          }}
          placeholder="—"
          className={`w-24 rounded-control-inner border border-transparent bg-transparent px-1.5 py-1 text-right text-sm tabular-nums outline-none transition hover:border-tr-border focus:border-tr-primary focus:bg-tr-panel ${
            amount ? 'text-tr-text' : 'text-tr-muted'
          }`}
        />
      </div>

      <Popover
        open={popover.open}
        anchor={popover.anchor}
        onClose={popover.close}
        title={t.revenue.stage}
        width={240}
      >
        {variance !== 0 && (
          <p className="mb-2 text-xs text-tr-muted">
            {t.revenue.forecast}: {formatVND(cell!.forecast_vnd)} → thực tế{' '}
            {formatVND(cell!.amount_vnd)} ({variance > 0 ? '+' : ''}
            {formatVNDShort(variance)})
          </p>
        )}
        {REVENUE_STAGE_ORDER.map((option) => (
          <PopoverItem
            key={option}
            icon={
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: REVENUE_STAGE_COLORS[option] }}
              />
            }
            onClick={() => {
              if (option !== stage) onStage(option);
              popover.close();
            }}
          >
            <span className="flex flex-1 items-center justify-between">
              {t.revenueStage[option]}
              {option === stage && <Check size={14} className="text-tr-primary" />}
            </span>
          </PopoverItem>
        ))}
      </Popover>
    </td>
  );
}
