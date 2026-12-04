import { Suspense, lazy, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import {
  ArrowDownUp,
  ArrowUpRight,
  BriefcaseBusiness,
  ChevronRight,
  Clock3,
  Eye,
  Handshake,
  Link2,
  ListTodo,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { api } from '../api/client';
import { LG_QUERY, MD_QUERY, useMediaQuery } from '../lib/useMediaQuery';
import { useInspectorMode } from '../lib/inspector';
import { CustomerDrawer } from '../components/crm/CustomerDrawer';
import {
  ContextMenu,
  useContextMenu,
  type ContextMenuEntry,
} from '../components/common/ContextMenu';
import { copyAppLink } from '../lib/copyLink';
import { Modal } from '../components/common/Modal';
import { PageHeader, PageShell } from '../components/common/PageShell';
import {
  customerInactiveDays,
  formatActionDate,
  formatRelativePast,
  getCustomerHealth,
  getNextCustomerAction,
  isStaleCustomer,
  needsFollowUp,
  type CustomerSmartView,
} from '../components/crm/customerInsights';
import {
  AddButton,
  Button,
  ColorBadge,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Segmented,
  Select,
  Skeleton,
  SkeletonRows,
  focusRing,
} from '../components/common/ui';
import { LabelChips } from '../components/labels/LabelChips';
import { labelsOf, useLabelMap } from '../components/labels/EntityLabels';
import {
  EMPTY_LABEL_FILTER,
  LabelFilter,
  matchLabelFilter,
  type LabelFilterState,
} from '../components/labels/LabelFilter';
import { ACCOUNT_STATUS_COLORS, t } from '../i18n/vi';
import { foldText, formatVND, formatVNDShort } from '../lib/format';
import type { Customer } from '../types';
import { StatTile } from '../components/common/StatTile';
import { CustomerHealthBadge } from '../components/crm/CustomerHealthBadge';

/* Lazy: modal chi tai khi nguoi dung mo. Nhap tinh thi chunk cua no nam
   trong bundle cua trang du phan lon luot xem khong bao gio mo toi. */
const CustomerForm = lazy(() =>
  import('../components/crm/CustomerForm').then((module) => ({ default: module.CustomerForm }))
);
const DealForm = lazy(() =>
  import('../components/crm/DealForm').then((module) => ({ default: module.DealForm }))
);

type SortKey = 'name' | 'attention' | 'last-activity' | 'opportunities' | 'won';

type RowMenu = ReturnType<typeof useContextMenu<Customer>>;

/* Trang thai hop tac loc bang o chon. "Tiềm năng" KHONG nam o day: da co trong
   bo chon che do xem (SMART_VIEWS) — hai noi cung loc mot gia tri la trung lap. */
type RelationFilter = '' | Exclude<Customer['status'], 'prospect'>;
const RELATION_FILTERS: Exclude<RelationFilter, ''>[] = ['customer', 'inactive'];

const SMART_VIEWS: { value: CustomerSmartView; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'prospect', label: 'Tiềm năng' },
  { value: 'opportunity', label: 'Có cơ hội' },
  { value: 'follow-up', label: 'Cần theo dõi' },
  { value: 'stale', label: 'Lâu chưa tương tác' },
];

const SMART_VIEW_COUNT: Record<
  CustomerSmartView,
  (summary: {
    total: number;
    prospects: number;
    opportunities: number;
    followUp: number;
    stale: number;
  }) => number
> = {
  all: (summary) => summary.total,
  prospect: (summary) => summary.prospects,
  opportunity: (summary) => summary.opportunities,
  'follow-up': (summary) => summary.followUp,
  stale: (summary) => summary.stale,
};

export default function CustomersPage() {
  const isWide = useMediaQuery(LG_QUERY);
  const isMdUp = useMediaQuery(MD_QUERY);
  const docked = useInspectorMode();
  const navigate = useNavigate();
  const rowMenu = useContextMenu<Customer>();
  const queryClient = useQueryClient();
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState<RelationFilter>('');
  const [industry, setIndustry] = useState('');
  const [labelFilter, setLabelFilter] = useState<LabelFilterState>(EMPTY_LABEL_FILTER);
  const [smartView, setSmartView] = useState<CustomerSmartView>('all');
  const [sort, setSort] = useState<SortKey>('name');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [dealCustomerId, setDealCustomerId] = useState<number | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(term), 180);
    return () => window.clearTimeout(id);
  }, [term]);

  const {
    data: allCustomers = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['customers'],
    queryFn: () => api.get<Customer[]>('/api/customers'),
  });

  const labelMap = useLabelMap(
    'customer',
    allCustomers.map((customer) => customer.id)
  );

  const { data: deleteImpact } = useQuery({
    queryKey: ['customer', deleteTarget?.id, 'impact'],
    queryFn: () => api.get<Record<string, number>>(`/api/customers/${deleteTarget!.id}/impact`),
    enabled: deleteTarget !== null,
  });

  const removeCustomer = useMutation({
    mutationFn: (id: number) => api.del(`/api/customers/${id}`),
    onSuccess: (_data, id) => {
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      setSelectedCustomer((current) => (current?.id === id ? null : current));
    },
  });

  const industries = useMemo(
    () =>
      Array.from(
        new Set(
          allCustomers
            .map((customer) => customer.industry?.trim())
            .filter((value): value is string => Boolean(value))
        )
      ).sort((a, b) => a.localeCompare(b, 'vi')),
    [allCustomers]
  );

  const summary = useMemo(
    () => ({
      total: allCustomers.length,
      prospects: allCustomers.filter((customer) => customer.status === 'prospect').length,
      opportunities: allCustomers.filter((customer) => (customer.open_deal_count ?? 0) > 0).length,
      followUp: allCustomers.filter(needsFollowUp).length,
      stale: allCustomers.filter(isStaleCustomer).length,
    }),
    [allCustomers]
  );

  const customers = useMemo(() => {
    const query = foldText(debounced.trim());
    return allCustomers
      .filter((customer) => {
        const searchable = foldText(
          [
            customer.name,
            customer.short_name,
            customer.industry,
            customer.phone,
            customer.email,
            customer.tax_code,
            customer.notes,
          ]
            .filter(Boolean)
            .join(' ')
        );
        if (query && !searchable.includes(query)) return false;
        if (status && customer.status !== status) return false;
        if (industry && customer.industry !== industry) return false;
        if (
          !matchLabelFilter(
            labelsOf(labelMap, customer.id).map((label) => label.id),
            labelFilter
          )
        )
          return false;
        if (smartView === 'prospect' && customer.status !== 'prospect') return false;
        if (smartView === 'opportunity' && (customer.open_deal_count ?? 0) === 0) return false;
        if (smartView === 'follow-up' && !needsFollowUp(customer)) return false;
        if (smartView === 'stale' && !isStaleCustomer(customer)) return false;
        return true;
      })
      .sort(customerComparator(sort));
  }, [allCustomers, debounced, industry, labelFilter, labelMap, smartView, sort, status]);

  const hasFilters = Boolean(
    term || status || industry || labelFilter.ids.length || smartView !== 'all'
  );

  const clearFilters = () => {
    setTerm('');
    setStatus('');
    setIndustry('');
    setLabelFilter(EMPTY_LABEL_FILTER);
    setSmartView('all');
  };

  /* MOT nguon trang thai cho ca bo chon che do xem va cac o chi so dau trang: bam
     o "Tiềm năng" hay chon doan "Tiềm năng" la cung mot thao tac. Chi xoa bo loc
     trang thai hop tac khi no mau thuan (Tiềm năng + Khách hàng = rong). */
  const selectView = (view: CustomerSmartView) => {
    setSmartView(view);
    if (view === 'prospect') setStatus('');
  };

  const closeCustomerForm = () => {
    setCreating(false);
    setEditing(null);
  };

  /* Bam lai dong dang xem (Space/Enter tren dong) thi dong khung xem nhanh. */
  const toggleCustomer = (customer: Customer) =>
    setSelectedCustomer((current) => (current?.id === customer.id ? null : customer));

  /* Dong khung inspector: dua focus ve dong vua xem (khung bien mat thi focus dang
     o trong no se roi ve <body>). Ngan keo modal tu tra focus qua useDialog. */
  const closeQuickView = () => {
    if (docked && selectedCustomer) {
      document
        .querySelector<HTMLElement>(`tr[data-customer-id="${selectedCustomer.id}"]`)
        ?.focus({ preventScroll: true });
    }
    setSelectedCustomer(null);
  };

  const customerMenuEntries = (customer: Customer): ContextMenuEntry[] => [
    {
      label: t.contextMenu.quickView,
      icon: Eye,
      shortcut: isWide ? 'Space' : undefined,
      onSelect: () => setSelectedCustomer(customer),
    },
    {
      label: t.contextMenu.openProfile,
      icon: ArrowUpRight,
      onSelect: () => void navigate(`/customers/${customer.id}`),
    },
    {
      label: t.contextMenu.copyLink,
      icon: Link2,
      onSelect: () => void copyAppLink(`/customers/${customer.id}`),
    },
    { type: 'separator' },
    ...(customer.phone
      ? [
          {
            label: t.contextMenu.call,
            icon: Phone,
            onSelect: () => window.location.assign(`tel:${customer.phone}`),
          },
        ]
      : []),
    { label: t.deal.newDeal, icon: Plus, onSelect: () => setDealCustomerId(customer.id) },
    { label: t.contextMenu.edit, icon: Pencil, onSelect: () => setEditing(customer) },
    { type: 'separator' },
    {
      label: t.contextMenu.deleteCustomer,
      icon: Trash2,
      danger: true,
      onSelect: () => setDeleteTarget(customer),
    },
  ];

  const quickView = (
    <CustomerDrawer
      customer={selectedCustomer}
      docked={docked}
      onClose={closeQuickView}
      onEdit={setEditing}
      onCreateDeal={setDealCustomerId}
    />
  );
  const inspectorOpen = docked && selectedCustomer !== null;

  return (
    <PageShell width="wide" spacing="none">
      <PageHeader
        toolbar
        title="Khách hàng"
        description="Các tổ chức loại Khách hàng đang tham gia CRM, cơ hội và hoạt động chăm sóc"
        className="mb-5"
        actions={<AddButton label="Thêm khách hàng" onClick={() => setCreating(true)} />}
      />

      {isLoading ? (
        <CustomerWorkspaceSkeleton />
      ) : error ? (
        <ErrorState onRetry={() => refetch()} />
      ) : (
        <>
          <section
            aria-label="Tổng quan khách hàng"
            className="mb-4 grid grid-cols-2 gap-2 max-md:hidden lg:grid-cols-5"
          >
            <SummaryItem
              icon={Users}
              value={summary.total}
              label="Tổng khách hàng"
              active={smartView === 'all'}
              onClick={() => selectView('all')}
            />
            <SummaryItem
              icon={Handshake}
              value={summary.prospects}
              label="Tiềm năng"
              active={smartView === 'prospect'}
              onClick={() => selectView('prospect')}
            />
            <SummaryItem
              icon={BriefcaseBusiness}
              value={summary.opportunities}
              label="Có cơ hội mở"
              active={smartView === 'opportunity'}
              onClick={() => selectView('opportunity')}
            />
            <SummaryItem
              icon={ListTodo}
              value={summary.followUp}
              label="Cần theo dõi"
              tone="warning"
              active={smartView === 'follow-up'}
              onClick={() => selectView('follow-up')}
            />
            <SummaryItem
              icon={Clock3}
              value={summary.stale}
              label="Không tương tác >30 ngày"
              tone="danger"
              active={smartView === 'stale'}
              onClick={() => selectView('stale')}
              className="col-span-2 lg:col-span-1"
            />
          </section>

          <section
            aria-label="Bộ lọc khách hàng"
            className="mb-3 rounded-panel border border-tr-border bg-tr-panel p-3 shadow-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full md:w-72">
                <Search
                  size={16}
                  aria-hidden="true"
                  className="absolute top-1/2 left-2.5 -translate-y-1/2 text-tr-muted"
                />
                <Input
                  value={term}
                  onChange={(event) => setTerm(event.target.value)}
                  placeholder="Tìm khách hàng…"
                  aria-label="Tìm khách hàng"
                  className="pr-9 pl-8"
                />
                {term && (
                  <button
                    type="button"
                    onClick={() => setTerm('')}
                    aria-label="Xóa nội dung tìm kiếm"
                    className={`absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-control text-tr-muted transition hover:bg-tr-hover hover:text-tr-text ${focusRing}`}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="w-[calc(50%-0.25rem)] sm:w-40">
                <Select
                  value={status}
                  onChange={(event) => {
                    const next = event.target.value as RelationFilter;
                    setStatus(next);
                    if (next && smartView === 'prospect') setSmartView('all');
                  }}
                  aria-label="Lọc theo trạng thái hợp tác"
                >
                  <option value="">Mọi trạng thái</option>
                  {RELATION_FILTERS.map((value) => (
                    <option key={value} value={value}>
                      {t.accountStatus[value]}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="w-[calc(50%-0.25rem)] sm:w-44">
                <Select
                  value={industry}
                  onChange={(event) => setIndustry(event.target.value)}
                  aria-label="Lọc theo ngành nghề"
                >
                  <option value="">Ngành nghề</option>
                  {industries.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </Select>
              </div>

              <LabelFilter scope="customer" value={labelFilter} onChange={setLabelFilter} />

              <div className="flex min-w-0 flex-1 items-center gap-2 sm:ml-auto sm:flex-none">
                <ArrowDownUp size={14} className="shrink-0 text-tr-muted" aria-hidden="true" />
                <Select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as SortKey)}
                  aria-label="Sắp xếp khách hàng"
                  className="min-w-0 sm:min-w-44"
                >
                  <option value="name">Tên khách hàng</option>
                  <option value="attention">Cần chăm sóc trước</option>
                  <option value="last-activity">Tương tác gần nhất</option>
                  <option value="opportunities">Cơ hội nhiều nhất</option>
                  <option value="won">Giá trị đã chốt</option>
                </Select>
              </div>
            </div>

            {/* Bo chon che do xem dung chung Segmented (aria-pressed) nhu cac trang
                khac; cung state voi cac o chi so phia tren. Duoi md luoi o so lieu
                bi an nen so dem dua vao nhan doan. */}
            <Segmented
              label="Chế độ xem nhanh"
              value={smartView}
              onChange={selectView}
              className="mt-3 max-w-full"
              options={SMART_VIEWS.map((view) => ({
                value: view.value,
                label: isMdUp
                  ? view.label
                  : `${view.label} ${SMART_VIEW_COUNT[view.value](summary)}`,
              }))}
            />
          </section>

          {hasFilters && (
            <div
              className="mb-3 flex flex-wrap items-center gap-1.5"
              aria-label="Bộ lọc đang áp dụng"
            >
              <span className="mr-1 text-xs text-tr-muted">Đang lọc:</span>
              {smartView !== 'all' && (
                <FilterChip
                  label={`Chế độ xem: ${SMART_VIEWS.find((view) => view.value === smartView)?.label}`}
                  onRemove={() => setSmartView('all')}
                />
              )}
              {status && (
                <FilterChip
                  label={`Trạng thái hợp tác: ${t.accountStatus[status]}`}
                  onRemove={() => setStatus('')}
                />
              )}
              {industry && (
                <FilterChip label={`Ngành nghề: ${industry}`} onRemove={() => setIndustry('')} />
              )}
              {labelFilter.ids.length > 0 && (
                <FilterChip
                  label={`Nhãn: ${labelFilter.ids.length} đã chọn`}
                  onRemove={() => setLabelFilter(EMPTY_LABEL_FILTER)}
                />
              )}
              <button
                type="button"
                onClick={clearFilters}
                className={`rounded-control px-2 py-1 text-xs font-medium text-tr-primary hover:bg-tr-hover ${focusRing}`}
              >
                Xóa bộ lọc
              </button>
            </div>
          )}

          {/* Khung inspector (>= 1280px) dung canh bang; bang co lai, trang van thao tac duoc. */}
          <div className={inspectorOpen ? 'flex items-start gap-4' : undefined}>
            <div className={inspectorOpen ? 'min-w-0 flex-1' : undefined}>
              {customers.length === 0 ? (
                <EmptyState
                  message={hasFilters ? 'Không tìm thấy khách hàng' : 'Chưa có khách hàng'}
                  hint={
                    hasFilters
                      ? 'Không có khách hàng nào khớp bộ lọc hiện tại.'
                      : 'Thêm khách hàng đầu tiên để bắt đầu quản lý cơ hội và hoạt động.'
                  }
                  action={
                    hasFilters ? (
                      <Button onClick={clearFilters}>Xóa bộ lọc</Button>
                    ) : (
                      <Button variant="primary" onClick={() => setCreating(true)}>
                        <Plus size={16} aria-hidden="true" /> Thêm khách hàng
                      </Button>
                    )
                  }
                />
              ) : (
                <>
                  <div className="mb-2 flex items-center justify-between gap-3 text-xs text-tr-muted">
                    <span>
                      Hiển thị {customers.length} / {allCustomers.length} khách hàng
                    </span>
                    <span id="customer-table-hint" className="hidden sm:inline">
                      {docked
                        ? t.inspector.keyboardHint
                        : 'Chọn tên khách hàng để xem nhanh mà không rời danh sách'}
                    </span>
                  </div>
                  {/* Chi mount MOT bien the. Truoc day ca hai cung render roi mot cai
                  bi `hidden` che di, nen moi khach hang duoc dung hai lan trong
                  DOM — chi phi do tang tuyen tinh theo do dai danh sach. */}
                  {isWide ? (
                    <CustomerTable
                      customers={customers}
                      labelMap={labelMap}
                      selectedId={selectedCustomer?.id ?? null}
                      compact={inspectorOpen}
                      menu={rowMenu}
                      onSelect={setSelectedCustomer}
                      onToggle={toggleCustomer}
                      onClose={closeQuickView}
                      onDelete={setDeleteTarget}
                    />
                  ) : (
                    <CustomerMobileList
                      customers={customers}
                      labelMap={labelMap}
                      menu={rowMenu}
                      onSelect={setSelectedCustomer}
                      onDelete={setDeleteTarget}
                    />
                  )}
                </>
              )}
            </div>
            {docked && quickView}
          </div>
        </>
      )}

      {!docked && quickView}
      <ContextMenu
        state={rowMenu.state}
        onClose={rowMenu.close}
        label={rowMenu.state ? t.contextMenu.actionsFor(rowMenu.state.payload.name) : ''}
        items={customerMenuEntries}
      />
      <Suspense fallback={null}>
        {(creating || Boolean(editing)) && (
          <CustomerForm open onClose={closeCustomerForm} customer={editing ?? undefined} />
        )}
        {dealCustomerId !== null && (
          <DealForm
            open
            onClose={() => setDealCustomerId(null)}
            defaultCustomerId={dealCustomerId}
          />
        )}
      </Suspense>

      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget ? `Xóa khách hàng` : ''}
        width="max-w-md"
        footer={
          <>
            <Button onClick={() => setDeleteTarget(null)}>{t.common.cancel}</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (deleteTarget) removeCustomer.mutate(deleteTarget.id);
                setDeleteTarget(null);
              }}
            >
              {t.common.delete}
            </Button>
          </>
        }
      >
        {deleteTarget && (
          <>
            <p className="text-sm text-tr-subtle">
              Xóa <strong className="text-tr-text">{deleteTarget.name}</strong> sẽ xóa theo:
            </p>
            {deleteImpact && (
              <ul className="mt-2 space-y-0.5 text-sm text-tr-subtle">
                {(
                  [
                    ['contacts', 'người liên hệ'],
                    ['deals', 'cơ hội'],
                    ['contracts', 'hợp đồng'],
                    ['quotations', 'báo giá'],
                    ['documents', 'tài liệu'],
                    ['services', 'dòng dịch vụ & doanh thu'],
                    ['interactions', 'tương tác'],
                  ] as const
                ).map(([key, label]) =>
                  deleteImpact[key] ? (
                    <li key={key}>
                      • {deleteImpact[key]} {label}
                    </li>
                  ) : null
                )}
                {deleteImpact.tasks ? (
                  <li>• {deleteImpact.tasks} công việc sẽ bị gỡ liên kết</li>
                ) : null}
              </ul>
            )}
          </>
        )}
      </Modal>
    </PageShell>
  );
}

function CustomerTable({
  customers,
  labelMap,
  selectedId,
  compact,
  menu,
  onSelect,
  onToggle,
  onClose,
  onDelete,
}: {
  customers: Customer[];
  labelMap: ReturnType<typeof useLabelMap>;
  /** Khach hang dang mo o khung xem nhanh — dong do duoc to dam + aria-selected. */
  selectedId: number | null;
  /** Khung inspector dang mo canh bang: an cac cot da co trong khung cho bang vua cho. */
  compact: boolean;
  menu: RowMenu;
  onSelect: (customer: Customer) => void;
  onToggle: (customer: Customer) => void;
  onClose: () => void;
  onDelete: (customer: Customer) => void;
}) {
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  /* Roving tabindex: chi MOT dong vao thu tu Tab (dong dang chon, hoac dong dau),
     mui ten len/xuong di giua cac dong — khong bat Tab qua tung dong. */
  const tabRowId = customers.some((customer) => customer.id === selectedId)
    ? selectedId
    : (customers[0]?.id ?? null);

  const onRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, index: number) => {
    const customer = customers[index];
    if (!customer) return;
    if (menu.onKeyDown(event, customer)) return;
    // Phim tren nut/lien ket ben trong dong giu hanh vi rieng cua chung.
    if (event.target !== event.currentTarget) return;
    const moves: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: customers.length - 1,
    };
    const target = moves[event.key];
    if (target !== undefined) {
      event.preventDefault();
      const next = Math.max(0, Math.min(customers.length - 1, target));
      const rows = bodyRef.current?.querySelectorAll<HTMLElement>('tr[data-customer-id]');
      rows?.[next]?.focus();
      // Khung xem nhanh dang mo thi di theo dong duoc chon.
      const nextCustomer = customers[next];
      if (selectedId !== null && nextCustomer) onSelect(nextCustomer);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      onToggle(customer);
      return;
    }
    if (event.key === 'Escape' && selectedId === customer.id) {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <div className="tr-scroll overflow-x-auto rounded-modal border border-tr-border bg-tr-panel shadow-sm">
      <table
        aria-describedby="customer-table-hint"
        className={`w-full table-fixed text-sm ${compact ? 'min-w-[36rem]' : 'min-w-[62rem]'}`}
      >
        <caption className="sr-only">Danh sách khách hàng và các tín hiệu cần chăm sóc</caption>
        <thead className="sticky top-0 z-10 bg-tr-surface text-left text-xs text-tr-subtle shadow-[0_1px_0_var(--tr-border)]">
          <tr>
            {/* Cot ten khong dat % — no nhan phan rong con lai sau cot thao tac co
                dinh (de nguyen thi phan du do roi vao cot thao tac). */}
            <th scope="col" className="px-4 py-3">
              Khách hàng
            </th>
            <th scope="col" className={`${compact ? 'w-[14%]' : 'w-[11%]'} px-3 py-3`}>
              Trạng thái
            </th>
            {!compact && (
              <th scope="col" className="w-[11%] px-3 py-3">
                Sức khỏe
              </th>
            )}
            <th scope="col" className={`${compact ? 'w-[15%]' : 'w-[10%]'} px-3 py-3 text-right`}>
              Cơ hội
            </th>
            <th scope="col" className={`${compact ? 'w-[12%]' : 'w-[8%]'} px-3 py-3 text-right`}>
              Công việc
            </th>
            {!compact && (
              <th scope="col" className="w-[10%] px-3 py-3">
                Tương tác cuối
              </th>
            )}
            {!compact && (
              <th scope="col" className="w-[14%] px-3 py-3">
                Việc tiếp theo
              </th>
            )}
            <th scope="col" className={`${compact ? 'w-[12%]' : 'w-[9%]'} px-3 py-3 text-right`}>
              Đã chốt
            </th>
            {/* Rong co dinh: ba nut 32px. Theo % (4%) cot bi ep, nut chi con ~14px. */}
            <th scope="col" className="w-30 px-2 py-3">
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        {/* tr-zebra (index.css): dong xen ke + dong chon to dac mau nhan, kieu
            NSTableView; hover/focus dong chua chon dung --tr-hover-strong. */}
        <tbody ref={bodyRef} className="tr-zebra">
          {customers.map((customer, index) => {
            const health = getCustomerHealth(customer);
            const nextAction = getNextCustomerAction(customer);
            const stale = isStaleCustomer(customer);
            const labels = labelsOf(labelMap, customer.id);
            const selected = customer.id === selectedId;
            return (
              <tr
                key={customer.id}
                data-customer-id={customer.id}
                tabIndex={customer.id === tabRowId ? 0 : -1}
                aria-selected={selected}
                {...menu.bind(customer)}
                onKeyDown={(event) => onRowKeyDown(event, index)}
                className="group transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tr-primary"
              >
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  <button
                    type="button"
                    onClick={() => onSelect(customer)}
                    title={customer.name}
                    className={`block min-h-6 max-w-full truncate text-left font-semibold text-tr-text hover:text-tr-primary hover:underline ${focusRing}`}
                  >
                    {customer.name}
                  </button>
                  <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-tr-muted">
                    <span className="truncate">{customer.industry || 'Chưa có ngành nghề'}</span>
                    {customer.phone && (
                      <>
                        <span aria-hidden="true">·</span>
                        <a
                          href={`tel:${customer.phone}`}
                          onClick={(event) => event.stopPropagation()}
                          className="inline-flex min-h-6 shrink-0 items-center hover:text-tr-primary hover:underline"
                        >
                          {customer.phone}
                        </a>
                      </>
                    )}
                  </div>
                  {labels.length > 0 && (
                    <div className="mt-1.5">
                      <LabelChips labels={labels} max={2} small />
                    </div>
                  )}
                </th>
                <td className="px-3 py-3 align-top">
                  <ColorBadge color={ACCOUNT_STATUS_COLORS[customer.status]} small>
                    {t.accountStatus[customer.status]}
                  </ColorBadge>
                </td>
                {!compact && (
                  <td className="px-3 py-3 align-top">
                    <CustomerHealthBadge health={health} showReason />
                  </td>
                )}
                <td className="px-3 py-3 text-right align-top">
                  <button
                    type="button"
                    onClick={() => onSelect(customer)}
                    className={`min-h-6 rounded-control px-1 text-right hover:bg-tr-hover-strong ${focusRing}`}
                    aria-label={`Xem ${customer.open_deal_count ?? 0} cơ hội của ${customer.name}`}
                  >
                    <span className="block font-semibold text-tr-text">
                      {customer.open_deal_count ?? 0} cơ hội
                    </span>
                    <span
                      className="block text-xs text-tr-muted"
                      title={formatVND(customer.open_pipeline_vnd)}
                    >
                      {formatVNDShort(customer.open_pipeline_vnd)}
                    </span>
                  </button>
                </td>
                <td className="px-3 py-3 text-right align-top">
                  <button
                    type="button"
                    onClick={() => onSelect(customer)}
                    className={`min-h-6 rounded-control px-1 text-right hover:bg-tr-hover-strong ${focusRing}`}
                    aria-label={`Xem công việc của ${customer.name}`}
                  >
                    <span className="block font-semibold text-tr-text">
                      {customer.open_task_count ?? 0} mở
                    </span>
                    {(customer.overdue_task_count ?? 0) > 0 && (
                      <span className="block text-xs font-medium text-tr-danger">
                        {customer.overdue_task_count} quá hạn
                      </span>
                    )}
                  </button>
                </td>
                {!compact && (
                  <td className="px-3 py-3 align-top">
                    <span
                      className={`text-sm ${stale ? 'font-medium text-tr-warning' : 'text-tr-subtle'}`}
                    >
                      {formatRelativePast(customer.last_activity_at)}
                    </span>
                    {!customer.last_activity_at && (
                      <span className="mt-0.5 block text-xs text-tr-muted">
                        Tạo {formatRelativePast(customer.created_at).toLowerCase()}
                      </span>
                    )}
                  </td>
                )}
                {!compact && (
                  <td className="px-3 py-3 align-top">
                    <NextActionCell
                      action={nextAction}
                      hasOpenDeals={(customer.open_deal_count ?? 0) > 0}
                    />
                  </td>
                )}
                <td
                  className="px-3 py-3 text-right align-top font-semibold text-tr-success"
                  title={formatVND(customer.total_won_vnd)}
                >
                  {formatVNDShort(customer.total_won_vnd)}
                </td>
                <td className="px-2 py-3 align-top">
                  <div className="flex justify-end gap-0.5 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                    {customer.phone && (
                      <a
                        href={`tel:${customer.phone}`}
                        aria-label={`Gọi ${customer.name}`}
                        title={`Gọi ${customer.phone}`}
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-tr-muted hover:bg-tr-hover-strong hover:text-tr-primary ${focusRing}`}
                      >
                        <Phone size={14} aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelect(customer)}
                      aria-label={`Xem nhanh ${customer.name}`}
                      title="Xem nhanh"
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-tr-muted hover:bg-tr-hover-strong hover:text-tr-primary ${focusRing}`}
                    >
                      <Eye size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(customer)}
                      aria-label={`Xóa ${customer.name}`}
                      title="Xóa khách hàng"
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-tr-muted hover:bg-tr-danger/10 hover:text-tr-danger ${focusRing}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CustomerMobileList({
  customers,
  labelMap,
  menu,
  onSelect,
  onDelete,
}: {
  customers: Customer[];
  labelMap: ReturnType<typeof useLabelMap>;
  /* Cham giu mo cung menu (Android qua `contextmenu`, iOS qua bo dem cua
     useContextMenu().bind); cac nut tren the van du. */
  menu: RowMenu;
  onSelect: (customer: Customer) => void;
  onDelete: (customer: Customer) => void;
}) {
  return (
    <div className="space-y-2">
      {customers.map((customer) => {
        const health = getCustomerHealth(customer);
        const nextAction = getNextCustomerAction(customer);
        const labels = labelsOf(labelMap, customer.id);
        return (
          <article
            key={customer.id}
            {...menu.bind(customer)}
            className="rounded-panel border border-tr-border bg-tr-panel p-3 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onSelect(customer)}
                  title={customer.name}
                  className={`block min-h-6 max-w-full truncate text-left font-semibold text-tr-text hover:text-tr-primary ${focusRing}`}
                >
                  {customer.name}
                </button>
                <p className="mt-0.5 truncate text-xs text-tr-muted">
                  {[customer.industry, customer.phone].filter(Boolean).join(' · ') ||
                    'Chưa có thông tin liên hệ'}
                </p>
              </div>
              <ColorBadge color={ACCOUNT_STATUS_COLORS[customer.status]} small>
                {t.accountStatus[customer.status]}
              </ColorBadge>
            </div>
            {labels.length > 0 && (
              <div className="mt-2">
                <LabelChips labels={labels} max={2} small />
              </div>
            )}
            <div className="mt-3 grid grid-cols-3 gap-2 border-y border-tr-border py-2.5">
              <MobileMetric
                label="Cơ hội"
                value={String(customer.open_deal_count ?? 0)}
                detail={formatVNDShort(customer.open_pipeline_vnd)}
              />
              <MobileMetric
                label="Công việc"
                value={String(customer.open_task_count ?? 0)}
                detail={
                  (customer.overdue_task_count ?? 0) > 0
                    ? `${customer.overdue_task_count} quá hạn`
                    : undefined
                }
                danger={(customer.overdue_task_count ?? 0) > 0}
              />
              <MobileMetric label="Đã chốt" value={formatVNDShort(customer.total_won_vnd)} />
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold text-tr-muted">Sức khỏe</p>
                <div className="mt-1">
                  <CustomerHealthBadge health={health} showReason />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-tr-muted">Việc tiếp theo</p>
                <div className="mt-1">
                  <NextActionCell
                    action={nextAction}
                    hasOpenDeals={(customer.open_deal_count ?? 0) > 0}
                  />
                </div>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span
                className={
                  isStaleCustomer(customer)
                    ? 'text-xs font-medium text-tr-warning'
                    : 'text-xs text-tr-muted'
                }
              >
                {formatRelativePast(customer.last_activity_at)}
              </span>
              <div className="flex items-center gap-1">
                <IconButton
                  label={`Xóa ${customer.name}`}
                  title="Xóa khách hàng"
                  tone="danger"
                  onClick={() => onDelete(customer)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </IconButton>
                <Button size="sm" variant="ghost" onClick={() => onSelect(customer)}>
                  Xem nhanh <ChevronRight size={14} aria-hidden="true" />
                </Button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

/* O chi so dau trang = StatTile dung chung (1.47.0). Tone canh bao chi bat khi co so
   lieu that, de o "0" khong do ruc. Bam de loc nhanh (aria-pressed khi dang loc). */
function SummaryItem({
  icon,
  value,
  label,
  active,
  tone = 'neutral',
  onClick,
  className = '',
}: {
  icon: LucideIcon;
  value: number;
  label: string;
  active: boolean;
  tone?: 'neutral' | 'warning' | 'danger';
  onClick: () => void;
  className?: string;
}) {
  return (
    <StatTile
      size="sm"
      icon={icon}
      label={label}
      value={value}
      tone={value > 0 ? tone : 'neutral'}
      active={active}
      onClick={onClick}
      className={className}
    />
  );
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-tr-border bg-tr-panel py-0.5 pr-0.5 pl-2.5 text-xs text-tr-subtle">
      <span className="max-w-64 truncate">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Xóa ${label}`}
        className={`flex h-6 w-6 items-center justify-center rounded-full text-tr-muted hover:bg-tr-hover-strong hover:text-tr-text ${focusRing}`}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </span>
  );
}

function NextActionCell({
  action,
  hasOpenDeals,
}: {
  action: ReturnType<typeof getNextCustomerAction>;
  hasOpenDeals: boolean;
}) {
  if (!action)
    return (
      <span
        className={hasOpenDeals ? 'text-xs font-medium text-tr-warning' : 'text-xs text-tr-muted'}
      >
        {hasOpenDeals ? 'Thiếu việc tiếp theo' : 'Chưa có việc tiếp theo'}
      </span>
    );
  return (
    <div className="min-w-0" title={action.title}>
      <p className="truncate text-sm font-medium text-tr-text">{action.title}</p>
      <p
        className={
          action.overdue
            ? 'mt-0.5 text-xs font-semibold text-tr-danger'
            : 'mt-0.5 text-xs text-tr-muted'
        }
      >
        {formatActionDate(action.date)} ·{' '}
        {action.kind === 'deal' ? 'Cơ hội' : action.kind === 'task' ? 'Công việc' : 'Nhắc hẹn'}
      </p>
    </div>
  );
}

function MobileMetric({
  label,
  value,
  detail,
  danger,
}: {
  label: string;
  value: string;
  detail?: string;
  danger?: boolean;
}) {
  return (
    <div className="min-w-0 text-center">
      <p
        className={`truncate text-sm font-semibold tabular-nums ${danger ? 'text-tr-danger' : 'text-tr-text'}`}
      >
        {value}
      </p>
      <p className="truncate text-xs text-tr-muted">{detail ? `${label} · ${detail}` : label}</p>
    </div>
  );
}

function CustomerWorkspaceSkeleton() {
  return (
    <div role="status" aria-label="Đang tải danh sách khách hàng">
      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton
            key={index}
            className={`h-20 rounded-panel ${index === 4 ? 'col-span-2 lg:col-span-1' : ''}`}
          />
        ))}
      </div>
      <Skeleton className="mb-3 h-24 rounded-panel" />
      <div className="rounded-modal border border-tr-border bg-tr-panel shadow-sm">
        <SkeletonRows rows={8} cols={7} />
      </div>
    </div>
  );
}

function customerComparator(sort: SortKey): (a: Customer, b: Customer) => number {
  if (sort === 'attention')
    return (a, b) => attentionScore(b) - attentionScore(a) || a.name.localeCompare(b.name, 'vi');
  if (sort === 'last-activity')
    return (a, b) =>
      (b.last_activity_at ?? '').localeCompare(a.last_activity_at ?? '') ||
      a.name.localeCompare(b.name, 'vi');
  if (sort === 'opportunities')
    return (a, b) =>
      (b.open_deal_count ?? 0) - (a.open_deal_count ?? 0) ||
      (b.open_pipeline_vnd ?? 0) - (a.open_pipeline_vnd ?? 0) ||
      a.name.localeCompare(b.name, 'vi');
  if (sort === 'won')
    return (a, b) =>
      (b.total_won_vnd ?? 0) - (a.total_won_vnd ?? 0) || a.name.localeCompare(b.name, 'vi');
  return (a, b) => a.name.localeCompare(b.name, 'vi');
}

function attentionScore(customer: Customer): number {
  const health = getCustomerHealth(customer);
  return (
    (health.level === 'risk' ? 1_000 : health.level === 'attention' ? 500 : 0) +
    (customer.overdue_task_count ?? 0) * 25 +
    (customer.deals_without_next_action_count ?? 0) * 10 +
    Math.min(customerInactiveDays(customer), 100)
  );
}
