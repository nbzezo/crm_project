import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { LayoutGrid, List as ListIcon, Plus } from 'lucide-react';
import { api } from '../api/client';
import { DealCardBody, SortableDealCard } from '../components/crm/DealCard';
import { DealInspector } from '../components/crm/DealInspector';
import {
  AddButton,
  ColorBadge,
  EmptyState,
  ErrorState,
  focusRing,
  Segmented,
  Select,
  Skeleton,
} from '../components/common/ui';
import { PageHeader, PageShell } from '../components/common/PageShell';
import { labelsOf, useLabelMap } from '../components/labels/EntityLabels';
import {
  EMPTY_LABEL_FILTER,
  LabelFilter,
  matchLabelFilter,
  type LabelFilterState,
} from '../components/labels/LabelFilter';
import { t } from '../i18n/vi';
import { formatVND, formatVNDShort } from '../lib/format';
import { invalidateCrmViews } from '../lib/queryKeys';
import { applyOptimisticStage, cloneDeals, locateDeal, refreshDealTotals } from '../lib/dnd/deals';
import { appendStagePage } from '../lib/dealPages';
import { buildDndAnnouncements } from '../lib/dnd/announcements';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useDealStageMove } from '../hooks/useDealStageMove';
import { useInspectorMode } from '../lib/inspector';
import { useUiStore } from '../stores/uiStore';
import type { Deal, DealsPagedResponse, DealsResponse, Label, Stage } from '../types';
import {
  closedStageKey,
  isClosedStage,
  stageCategory,
  stageColor,
  stageLabel,
  usePipeline,
} from '../lib/crmConfig';
import { StatTile } from '../components/common/StatTile';

/* Lazy: modal chi tai khi nguoi dung mo. Nhap tinh thi chunk cua no nam
   trong bundle cua trang du phan lon luot xem khong bao gio mo toi. */
const DealForm = lazy(() =>
  import('../components/crm/DealForm').then((module) => ({ default: module.DealForm }))
);

export default function PipelinePage() {
  const pipeline = usePipeline();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  /* Che do inspector (>= 1280px, chua tat bang ⌥⌘I): bam the mo khung chi tiet
     neo ben phai thay vi chuyen sang /deals/:id. */
  const docked = useInspectorMode();
  const openTaskComposer = useUiStore((s) => s.openTaskComposer);
  /* Giu id + ban chup: the doi cot/doi so lieu thi doc ban moi tu `data`; the
     bi loc khoi bang van hien ban chup cho toi khi dong khung. */
  const [inspected, setInspected] = useState<Deal | null>(null);
  /* Sau ⌘→ the doi sang cot khac (mount lai) nen mat focus: dua focus ve the khi
     du lieu moi ve. */
  const refocusDealId = useRef<number | null>(null);
  const [activeDeal, setActiveDeal] = useState<Deal | null>(null);
  /* Cot da cham toi trong luot keo hien tai (cot nguon + moi cot ma the di qua).
     Cot trong binh thuong thu thanh dai hep; neu thu lai ngay khi the vua roi di
     thi ca hang cot nhay sang trai duoi con tro va dich tha bi lech. Giu cac cot
     nay du rong cho toi khi tha. */
  const [dragStages, setDragStages] = useState<ReadonlySet<Stage>>(() => new Set());
  const dragSnapshot = useRef<DealsResponse | DealsPagedResponse | null>(null);
  const [loadingStage, setLoadingStage] = useState<Stage | null>(null);
  const [form, setForm] = useState<{ open: boolean; deal?: Deal | null; stage?: Stage }>({
    open: false,
  });
  /** FR-TAG-21/22: lọc pipeline theo nhãn, mặc định không lọc gì. */
  const [labelFilter, setLabelFilter] = useState<LabelFilterState>(EMPTY_LABEL_FILTER);
  /** v23: chỉ hiện cơ hội đã chốt thành công nhưng hồ sơ bàn giao chưa đủ. */
  const [pendingHandoverOnly, setPendingHandoverOnly] = useState(false);
  const [view, setView] = useState<'board' | 'list'>(() => {
    try {
      const saved = localStorage.getItem('workflow-pipeline-view-v1');
      if (saved === 'board' || saved === 'list') return saved;
    } catch {
      // Storage bị chặn: vẫn dùng mặc định phù hợp kích thước màn hình.
    }
    return window.matchMedia('(max-width: 639px)').matches ? 'list' : 'board';
  });
  const [stageFilter, setStageFilter] = useState<Stage | 'all'>('all');
  const changeView = (next: 'board' | 'list') => {
    setView(next);
    try {
      localStorage.setItem('workflow-pipeline-view-v1', next);
    } catch {
      // Không để lỗi storage chặn thao tác đổi dạng xem.
    }
  };

  const pagedBoard = view === 'board' && labelFilter.ids.length === 0 && !pendingHandoverOnly;
  const dealsQueryKey = pagedBoard ? (['deals'] as const) : (['deals', 'all'] as const);
  const { data, isLoading, error, refetch } = useQuery<DealsResponse | DealsPagedResponse>({
    queryKey: dealsQueryKey,
    queryFn: () =>
      api.get<DealsResponse | DealsPagedResponse>(
        pagedBoard ? '/api/deals?per_stage=100' : '/api/deals'
      ),
  });
  const visibleDealIds = useMemo(
    () =>
      data
        ? Object.values(data.stages)
            .flat()
            .map((deal) => deal.id)
        : [],
    [data]
  );
  const labelMap = useLabelMap('deal', visibleDealIds);

  /* Doi id ky thuat (`stage-quoted`, id so cua co hoi) sang ten doc duoc, de
     trinh doc man hinh phat ra "Da tha Hop dong ACME vao Bao gia" thay vi
     "Da tha 42 vao stage-quoted". */
  const announcements = useMemo(
    () =>
      buildDndAnnouncements({
        itemNoun: 'cơ hội',
        resolve: (id) => {
          if (id.startsWith('stage-')) {
            const stage = id.slice('stage-'.length);
            return `cột ${stageLabel(stage)}`;
          }
          if (!data) return null;
          for (const stage of Object.keys(data.stages)) {
            const deal = data.stages[stage]?.find((d) => String(d.id) === id);
            if (deal) return `cơ hội ${deal.title}`;
          }
          return null;
        },
      }),
    [data]
  );

  /* Cung bo sensor voi bang Kanban: chuot, cam ung va ban phim. */
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const setData = (next: DealsResponse | DealsPagedResponse) =>
    queryClient.setQueryData(dealsQueryKey, next);
  const restoreDragSnapshot = () => {
    if (dragSnapshot.current) setData(dragSnapshot.current);
    dragSnapshot.current = null;
  };
  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['deals'] });
    invalidateCrmViews(queryClient);
  };

  const loadMore = async (stage: Stage) => {
    if (!data || !pagedBoard || loadingStage) return;
    const current = data as DealsPagedResponse;
    setLoadingStage(stage);
    try {
      const page = await api.get<Deal[]>(
        `/api/deals?stage=${encodeURIComponent(stage)}&offset=${current.stages[stage]?.length ?? 0}&limit=100`
      );
      queryClient.setQueryData<DealsPagedResponse>(['deals'], (previous) =>
        previous ? appendStagePage(previous, stage, page) : previous
      );
    } finally {
      setLoadingStage(null);
    }
  };

  const { move, dialogs: stageMoveDialogs } = useDealStageMove({
    invalidate: refreshAll,
    onMoveSuccess: () => {
      dragSnapshot.current = null;
    },
    onMoveError: () => {
      restoreDragSnapshot();
      void queryClient.invalidateQueries({ queryKey: ['deals'] });
    },
  });

  /* Tim ban moi nhat cua co hoi dang xem trong du lieu bang. */
  const inspectedDeal = useMemo(() => {
    if (!inspected) return null;
    if (data)
      for (const list of Object.values(data.stages)) {
        const found = list.find((deal) => deal.id === inspected.id);
        if (found) return found;
      }
    return inspected;
  }, [data, inspected]);
  const inspectorOpen = docked && inspectedDeal !== null;

  useEffect(() => {
    const id = refocusDealId.current;
    if (id === null || !data) return;
    const active = document.activeElement;
    // Focus da sang hop thoai (ly do thua, cong BANT) thi khong gianh lai.
    if (active && active !== document.body) return;
    const card = document.querySelector<HTMLElement>(`[data-deal-id="${id}"]`);
    if (!card) return;
    refocusDealId.current = null;
    card.focus({ preventScroll: false });
  }, [data]);

  const focusCard = (id: number) =>
    document.querySelector<HTMLElement>(`[data-deal-id="${id}"]`)?.focus({ preventScroll: true });

  /* Dong khung: tra focus ve the vua xem (khung bien mat thi focus trong no roi ve body). */
  const closeInspector = () => {
    if (inspectedDeal) focusCard(inspectedDeal.id);
    setInspected(null);
  };
  const toggleInspector = (deal: Deal) =>
    setInspected((current) => (current?.id === deal.id ? null : deal));
  const findDeal = (id: number) => {
    if (!data) return null;
    for (const list of Object.values(data.stages)) {
      const found = list.find((deal) => deal.id === id);
      if (found) return found;
    }
    return null;
  };
  const openDealPage = (deal: Deal) => void navigate(`/deals/${deal.id}`);
  const createTask = (deal: Deal) => openTaskComposer({ context: { deal_id: deal.id } });
  const moveToStage = (deal: Deal, target: Stage) => {
    if (target === deal.stage) return;
    refocusDealId.current = document.activeElement?.closest?.('[data-deal-id]') ? deal.id : null;
    move({
      dealId: deal.id,
      stage: target,
      beforeId: null,
      afterId: null,
      prevStage: deal.stage,
    });
  };

  function handleDragStart(event: DragStartEvent) {
    const dealId = event.active.data.current?.dealId as number | undefined;
    if (!dealId || !data) return;
    dragSnapshot.current = cloneDeals(data);
    const found = locateDeal(data, dealId);
    if (found) {
      setActiveDeal(data.stages[found.stage]?.[found.index] ?? null);
      setDragStages(new Set([found.stage]));
    }
  }

  function targetStageOf(overData: Record<string, unknown> | undefined): Stage | null {
    if (!overData) return null;
    if (overData.type === 'deal' || overData.type === 'stage') return overData.stage as Stage;
    return null;
  }

  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over || !data || active.data.current?.type !== 'deal') return;
    const dealId = active.data.current.dealId as number;
    const targetStage = targetStageOf(over.data.current);
    if (!targetStage) return;
    if (!dragStages.has(targetStage)) setDragStages((prev) => new Set(prev).add(targetStage));

    const next = cloneDeals(data);
    const from = locateDeal(next, dealId);
    if (!from || from.stage === targetStage) return;

    /* Giai doan la du lieu cau hinh (Stage = string, xem packages/contracts): neu
       cau hinh pipeline doi giua hai lan tai thi cot co the khong con trong phan
       hoi. Bo qua thao tac thay vi keo `undefined` vao state. */
    const fromList = next.stages[from.stage];
    const targetList = next.stages[targetStage];
    if (!fromList || !targetList) return;

    const [moved] = fromList.splice(from.index, 1);
    if (!moved) return;
    const previousProbability = moved.probability;
    applyOptimisticStage(moved, targetStage);
    const overIdx =
      over.data.current?.type === 'deal'
        ? targetList.findIndex((d) => d.id === over.data.current!.dealId)
        : -1;
    targetList.splice(overIdx >= 0 ? overIdx : targetList.length, 0, moved);
    refreshDealTotals(next, {
      fromStage: from.stage,
      toStage: targetStage,
      value_vnd: moved.value_vnd,
      fromProbability: previousProbability,
      toProbability: moved.probability,
    });
    setData(next);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveDeal(null);
    setDragStages(new Set());
    if (!over || !data || active.data.current?.type !== 'deal') {
      restoreDragSnapshot();
      return;
    }

    const dealId = active.data.current.dealId as number;
    const targetStage = targetStageOf(over.data.current);
    if (!targetStage) {
      restoreDragSnapshot();
      return;
    }

    const next = cloneDeals(data);
    const from = locateDeal(next, dealId);
    if (!from) {
      restoreDragSnapshot();
      return;
    }

    /* Chup vi tri cu TRUOC khi splice — toast "Hoàn tác" can no de tra thẻ ve
       dung cot va dung cho trong cot. Sap xep lai trong cung mot cot thi
       prevStage trung targetStage nen hook tu bo qua toast. */
    const fromList = next.stages[from.stage];
    const targetList = next.stages[targetStage];
    if (!fromList || !targetList) {
      restoreDragSnapshot();
      return;
    }
    const previous = {
      prevStage: from.stage,
      prevBeforeId: from.index > 0 ? (fromList[from.index - 1]?.id ?? null) : null,
      prevAfterId: from.index < fromList.length - 1 ? (fromList[from.index + 1]?.id ?? null) : null,
    };

    if (from.stage === targetStage) {
      const overIdx =
        over.data.current?.type === 'deal'
          ? targetList.findIndex((d) => d.id === over.data.current!.dealId)
          : targetList.length - 1;
      if (overIdx >= 0 && overIdx !== from.index)
        next.stages[targetStage] = arrayMove(targetList, from.index, overIdx);
    } else {
      const [moved] = fromList.splice(from.index, 1);
      if (!moved) {
        restoreDragSnapshot();
        return;
      }
      const previousProbability = moved.probability;
      applyOptimisticStage(moved, targetStage);
      const overIdx =
        over.data.current?.type === 'deal'
          ? targetList.findIndex((d) => d.id === over.data.current!.dealId)
          : -1;
      targetList.splice(overIdx >= 0 ? overIdx : targetList.length, 0, moved);
      refreshDealTotals(next, {
        fromStage: from.stage,
        toStage: targetStage,
        value_vnd: moved.value_vnd,
        fromProbability: previousProbability,
        toProbability: moved.probability,
      });
    }
    setData(next);

    /* Doc lai vi nhanh cung-cot o tren co the da thay the ca mang. */
    const finalList = next.stages[targetStage] ?? [];
    const idx = finalList.findIndex((d) => d.id === dealId);
    move({
      dealId,
      stage: targetStage,
      beforeId: idx > 0 ? (finalList[idx - 1]?.id ?? null) : null,
      afterId: idx < finalList.length - 1 ? (finalList[idx + 1]?.id ?? null) : null,
      ...previous,
    });
  }

  if (error)
    return (
      <div className="p-6">
        <ErrorState onRetry={() => refetch()} />
      </div>
    );
  if (isLoading || !data)
    return (
      <div role="status" aria-label={t.common.loading} className="flex gap-3 p-6">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="w-64 shrink-0 space-y-2">
            <Skeleton className="h-8 w-full rounded-panel" />
            {Array.from({ length: 2 + (i % 3) }).map((_, j) => (
              <Skeleton key={j} className="h-24 w-full rounded-panel" />
            ))}
          </div>
        ))}
      </div>
    );

  /* Cột Kanban: giai đoạn đang dùng, cộng giai đoạn đã ẩn mà vẫn còn cơ hội (không
     để cơ hội nào biến mất khỏi màn hình). */
  const columns = pipeline.stages
    .filter((stage) => stage.is_active === 1 || (data.stages[stage.key]?.length ?? 0) > 0)
    .map((stage) => stage.key);
  const openTotal = columns
    .filter((s) => !isClosedStage(s))
    .reduce(
      (acc, s) => {
        acc.sum += data.totals[s]?.sum_vnd ?? 0;
        acc.weighted += data.totals[s]?.weighted_vnd ?? 0;
        acc.count += data.totals[s]?.count ?? 0;
        return acc;
      },
      { sum: 0, weighted: 0, count: 0 }
    );

  /* Mục §12 của đặc tả: "Won đang chờ bàn giao" là một chỉ số quản trị riêng,
     không phải một trạng thái ẩn bên trong cột Won. */
  const pendingHandover = (data.stages[closedStageKey('won')] ?? []).filter(
    (deal) => !deal.handover_ready
  );
  const visibleDeals = (stage: Stage) =>
    (data.stages[stage] ?? []).filter(
      (deal) =>
        matchLabelFilter(
          labelsOf(labelMap, deal.id).map((label) => label.id),
          labelFilter
        ) &&
        (!pendingHandoverOnly || (stageCategory(deal.stage) === 'won' && !deal.handover_ready))
    );

  return (
    /* Dang danh sach tren dien thoai: ca trang cuon tu nhien. Khoa h-full thi phan dau
       (~370px) dung yen va danh sach chi cuon trong khung con ~300px. */
    <PageShell
      width="wide"
      spacing="sm"
      className={`flex flex-col pb-4 ${view === 'board' ? 'h-full' : 'md:h-full'}`}
    >
      <PageHeader
        toolbar
        title={t.nav.pipeline}
        description="Theo dõi cơ hội bán hàng theo từng giai đoạn."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Cung du lieu, khac cach xem -> Segmented trong PageHeader (1.47.0). */}
            <Segmented
              label="Kiểu hiển thị cơ hội"
              value={view}
              onChange={changeView}
              options={[
                {
                  value: 'board',
                  label: 'Kanban',
                  icon: <LayoutGrid size={14} aria-hidden="true" />,
                },
                {
                  value: 'list',
                  label: 'Danh sách',
                  icon: <ListIcon size={14} aria-hidden="true" />,
                },
              ]}
            />
            <AddButton label={t.deal.newDeal} onClick={() => setForm({ open: true, deal: null })} />
          </div>
        }
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 pt-4 xl:pt-0">
        <div className="flex flex-wrap items-stretch gap-2 max-md:w-full">
          <Metric label="Cơ hội đang mở" value={String(openTotal.count)} />
          {/* Dang RUT GON, khong phai day du: chan moi cot Kanban ngay ben duoi cung
            la dang rut gon, de hai kieu canh nhau trong mot khung nhin thi cung
            mot so tien doc ra hai ve khac han. Con so chinh xac nam o `title`. */}
          <Metric
            label="Tổng pipeline"
            value={formatVNDShort(openTotal.sum)}
            title={formatVND(openTotal.sum)}
          />
          <Metric
            label="Pipeline có trọng số"
            value={formatVNDShort(Math.round(openTotal.weighted))}
            title={formatVND(Math.round(openTotal.weighted))}
          />
          {(pendingHandover.length > 0 || pendingHandoverOnly) && (
            <FilterMetric
              label="Chờ bàn giao"
              value={String(pendingHandover.length)}
              active={pendingHandoverOnly}
              tone={pendingHandover.length > 0 ? 'warning' : 'muted'}
              onClick={() => setPendingHandoverOnly((on) => !on)}
            />
          )}
        </div>
        <div className="flex items-center gap-2 max-md:w-full md:contents">
          <LabelFilter scope="deal" value={labelFilter} onChange={setLabelFilter} />
          {view === 'list' && (
            <Select
              aria-label="Lọc theo giai đoạn"
              value={stageFilter}
              onChange={(event) => setStageFilter(event.target.value)}
              className="min-w-0 max-md:flex-1 md:w-auto"
            >
              <option value="all">Giai đoạn</option>
              {columns.map((stage) => (
                <option key={stage} value={stage}>
                  {stageLabel(stage)}
                </option>
              ))}
            </Select>
          )}
        </div>
      </div>

      {view === 'board' ? (
        <DndContext
          sensors={sensors}
          accessibility={{ announcements }}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={() => {
            setActiveDeal(null);
            setDragStages(new Set());
            restoreDragSnapshot();
          }}
        >
          {/* Khung chi tiet mo thi bang co lai ben trai; cot khong co duoi 240px nen
              khong du cho thi cuon ngang TRONG bang, trang khong tran. */}
          <div className="flex min-h-0 flex-1">
            <div className="tr-scroll flex min-w-0 snap-x snap-mandatory flex-1 items-start gap-3 overflow-x-auto p-4">
              {columns.map((stage) => (
                <StageColumn
                  key={stage}
                  stage={stage}
                  keepOpen={dragStages.has(stage)}
                  deals={visibleDeals(stage)}
                  totals={data.totals[stage] ?? { count: 0, sum_vnd: 0, weighted_vnd: 0 }}
                  more={pagedBoard ? ((data as DealsPagedResponse).more[stage] ?? 0) : 0}
                  loadingMore={loadingStage === stage}
                  onLoadMore={() => loadMore(stage)}
                  labelMap={labelMap}
                  onAdd={() => setForm({ open: true, deal: null, stage })}
                  onOpen={(deal) => (docked ? setInspected(deal) : openDealPage(deal))}
                  onOpenPage={openDealPage}
                  onInspect={docked ? toggleInspector : undefined}
                  selectedId={docked ? (inspectedDeal?.id ?? null) : null}
                  inspectorOpen={inspectorOpen}
                  onCloseInspector={closeInspector}
                  onFocusSibling={(id) => {
                    if (!inspectorOpen) return;
                    const next = findDeal(id);
                    if (next) setInspected(next);
                  }}
                  onCreateTask={createTask}
                  onMoveStage={moveToStage}
                />
              ))}
            </div>
            {docked && (
              <DealInspector
                deal={inspectedDeal}
                labels={inspectedDeal ? labelsOf(labelMap, inspectedDeal.id) : undefined}
                onClose={closeInspector}
                onOpenPage={openDealPage}
                onCreateTask={createTask}
              />
            )}
          </div>

          <DragOverlay>
            {activeDeal && (
              <DealCardBody
                deal={activeDeal}
                labels={labelsOf(labelMap, activeDeal.id)}
                onClick={() => {}}
                dragging
              />
            )}
          </DragOverlay>
        </DndContext>
      ) : (
        <PipelineList
          deals={(stageFilter === 'all' ? columns : [stageFilter]).flatMap(visibleDeals)}
          onOpen={(deal) => navigate(`/deals/${deal.id}`)}
        />
      )}

      <Suspense fallback={null}>
        {form.open && (
          <DealForm
            open
            deal={form.deal}
            defaultStage={form.stage}
            onClose={() => setForm({ open: false })}
          />
        )}
      </Suspense>

      {stageMoveDialogs}
    </PageShell>
  );
}

function PipelineList({ deals, onOpen }: { deals: Deal[]; onOpen: (deal: Deal) => void }) {
  /* Chi mount mot bien the: truoc day ca danh sach the lan bang cung render,
     mot cai bi `hidden` che di, nen moi co hoi ton hai lan node DOM. */
  const isWide = useMediaQuery('(min-width: 640px)');

  if (deals.length === 0) {
    return (
      <div className="m-4">
        <EmptyState
          message="Không có cơ hội nào khớp bộ lọc."
          hint="Thử nới bộ lọc nhãn hoặc giai đoạn ở thanh trên."
        />
      </div>
    );
  }

  return (
    <div className="tr-scroll flex-1 p-4 md:overflow-auto">
      {!isWide && (
        <ul className="space-y-2" aria-label="Danh sách cơ hội">
          {deals.map((deal) => (
            <li key={deal.id}>
              <button
                type="button"
                onClick={() => onOpen(deal)}
                className={`w-full rounded-panel border border-tr-border bg-tr-panel p-3 text-left shadow-sm transition hover:border-tr-primary/40 hover:bg-tr-hover ${focusRing}`}
              >
                <span className="flex items-start gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-tr-text">
                      {deal.title}
                    </span>
                    <span className="block truncate text-xs text-tr-muted">
                      {deal.customer_name}
                    </span>
                  </span>
                  <ColorBadge color={stageColor(deal.stage)} small>
                    {stageLabel(deal.stage)}
                  </ColorBadge>
                </span>
                <span className="mt-2 flex items-end justify-between gap-3 text-xs">
                  <span className="min-w-0 truncate text-tr-subtle">
                    {deal.next_action || 'Chưa có hành động tiếp theo'}
                  </span>
                  <strong className="shrink-0 text-tr-text">
                    {formatVNDShort(deal.value_vnd)}
                  </strong>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {isWide && (
        <div className="overflow-hidden rounded-panel border border-tr-border bg-tr-panel shadow-sm">
          <table className="w-full min-w-[760px] text-sm">
            <caption className="sr-only">Danh sách cơ hội bán hàng</caption>
            <thead className="bg-tr-surface text-left text-xs text-tr-subtle">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Cơ hội
                </th>
                <th scope="col" className="px-3 py-2">
                  Khách hàng
                </th>
                <th scope="col" className="px-3 py-2">
                  Giai đoạn
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Giá trị
                </th>
                <th scope="col" className="px-3 py-2">
                  Việc kế tiếp
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-tr-border">
              {deals.map((deal) => (
                <tr key={deal.id} className="hover:bg-tr-hover">
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => onOpen(deal)}
                      className={`max-w-64 truncate text-left font-semibold text-tr-text hover:text-tr-primary hover:underline ${focusRing}`}
                    >
                      {deal.title}
                    </button>
                  </td>
                  <td className="max-w-48 truncate px-3 py-2 text-tr-subtle">
                    {deal.customer_name}
                  </td>
                  <td className="px-3 py-2">
                    <ColorBadge color={stageColor(deal.stage)} small>
                      {stageLabel(deal.stage)}
                    </ColorBadge>
                  </td>
                  <td className="px-3 py-2 text-right font-medium whitespace-nowrap text-tr-text">
                    {formatVNDShort(deal.value_vnd)}
                  </td>
                  <td className="max-w-64 truncate px-3 py-2 text-tr-subtle">
                    {deal.next_action || 'Chưa đặt'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* Chi so dau trang = StatTile dung chung (1.47.0), truoc la so tron. */
function Metric({ label, value, title }: { label: string; value: string; title?: string }) {
  return <StatTile size="sm" label={label} value={value} title={title} />;
}

/**
 * Chi so bam duoc de loc bang — dung cho "Chờ bàn giao". La nut that (StatTile co
 * onClick) voi `aria-pressed` noi ra bo loc dang bat.
 */
function FilterMetric({
  label,
  value,
  active,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  active: boolean;
  tone: 'warning' | 'muted';
  onClick: () => void;
}) {
  return (
    <StatTile
      size="sm"
      label={label}
      value={value}
      tone={tone === 'warning' ? 'warning' : 'neutral'}
      active={active}
      onClick={onClick}
      title={active ? 'Xóa bộ lọc, hiện lại toàn bộ pipeline' : 'Chỉ hiện cơ hội đang chờ bàn giao'}
    />
  );
}

function StageColumn({
  stage,
  keepOpen,
  deals,
  totals,
  more,
  loadingMore,
  onLoadMore,
  labelMap,
  onAdd,
  onOpen,
  onOpenPage,
  onInspect,
  selectedId,
  inspectorOpen,
  onCloseInspector,
  onFocusSibling,
  onCreateTask,
  onMoveStage,
}: {
  stage: Stage;
  /** Cot dang tham gia luot keo: khong thu thanh dai hep du tam thoi trong. */
  keepOpen: boolean;
  deals: Deal[];
  totals: { count: number; sum_vnd: number; weighted_vnd: number };
  more: number;
  loadingMore: boolean;
  onLoadMore: () => void;
  labelMap: Record<string, Label[]>;
  onAdd: () => void;
  onOpen: (deal: Deal) => void;
  /** Muc "Mở chi tiết": luon sang trang /deals/:id. */
  onOpenPage: (deal: Deal) => void;
  /** Chi co khi che do inspector bat: Space / muc menu mo khung chi tiet. */
  onInspect?: (deal: Deal) => void;
  selectedId: number | null;
  inspectorOpen: boolean;
  onCloseInspector: () => void;
  onFocusSibling: (dealId: number) => void;
  onCreateTask: (deal: Deal) => void;
  /** Menu chuot phai tren the: chuyen giai doan qua cung luong voi stepper. */
  onMoveStage: (deal: Deal, stage: Stage) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `stage-${stage}`,
    data: { type: 'stage', stage },
  });
  const closed = isClosedStage(stage);
  const [expanded, setExpanded] = useState(() => {
    try {
      return localStorage.getItem(`workflow-pipeline-closed-expanded-v1:${stage}`) === '1';
    } catch {
      return false;
    }
  });
  const total = totals.sum_vnd;
  const weighted = totals.weighted_vnd;

  if (closed && !expanded) {
    return (
      <button
        ref={setNodeRef}
        type="button"
        onClick={() => {
          setExpanded(true);
          try {
            localStorage.setItem(`workflow-pipeline-closed-expanded-v1:${stage}`, '1');
          } catch {
            // Khong de storage loi chan mo cot da dong.
          }
        }}
        className="flex h-full min-h-[12rem] w-14 shrink-0 flex-col items-center justify-between rounded-panel border-t-4 bg-tr-list py-3 text-tr-text hover:bg-tr-hover"
        style={{ borderTopColor: stageColor(stage) }}
        aria-label={`Mở cột ${stageLabel(stage)}`}
        title={`Trọng số ${formatVNDShort(Math.round(weighted))}`}
      >
        <span className="text-xs font-semibold [writing-mode:vertical-rl]">
          {stageLabel(stage)}
        </span>
        <span className="text-xs text-tr-muted">{totals.count}</span>
        <span className="text-xs text-tr-muted">{formatVNDShort(total)}</span>
      </button>
    );
  }

  /* Cot trong (sau bo loc nhan) thu thanh dai doc hep: cot rong 270px chi de noi
     "0" lam 1440px chi vua 4,5 cot. Van la vung tha (cung setNodeRef): khi keo the
     vao, handleDragOver chuyen the sang day nen cot tu mo rong du khung. */
  if (deals.length === 0 && more === 0 && !keepOpen && !isOver) {
    const name = stageLabel(stage);
    return (
      <div
        ref={setNodeRef}
        role="group"
        aria-label={`Cột ${name}, chưa có cơ hội`}
        title={name}
        className="flex h-full min-h-[12rem] w-12 shrink-0 flex-col items-center gap-2 rounded-panel bg-tr-list py-2"
      >
        <button
          type="button"
          onClick={onAdd}
          aria-label={`${t.deal.newDeal} vào ${name}`}
          title={`${t.deal.newDeal} vào ${name}`}
          className={`flex size-11 items-center justify-center rounded-control text-tr-subtle transition hover:bg-tr-hover-strong hover:text-tr-text fine:size-8 ${focusRing}`}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: stageColor(stage) }}
          aria-hidden="true"
        />
        <span className="text-xs text-tr-muted" aria-hidden="true">
          0
        </span>
        <span
          className="min-h-0 truncate text-xs font-semibold text-tr-text [writing-mode:vertical-rl]"
          aria-hidden="true"
        >
          {name}
        </span>
      </div>
    );
  }

  return (
    /* Cot co the: rong co gian (240–320px) de man rong xep duoc nhieu giai doan
       hon; khong du cho thi khung ngoai van cuon ngang. */
    <div
      ref={setNodeRef}
      className="flex max-h-full max-w-80 flex-[1_0_240px] snap-start flex-col rounded-panel bg-tr-list"
    >
      <header className="flex items-center gap-2 px-3 pt-2.5 pb-1.5">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stageColor(stage) }} />
        <span className="tr-list-title flex-1 text-sm font-semibold text-tr-text">
          {stageLabel(stage)}
        </span>
        <span className="text-xs text-tr-muted">{totals.count}</span>
      </header>

      <div
        data-deal-column={stage}
        className="tr-scroll min-h-[4rem] flex-1 space-y-2 overflow-y-auto px-2"
      >
        <SortableContext
          items={deals.map((d) => `deal-${d.id}`)}
          strategy={verticalListSortingStrategy}
        >
          {deals.map((deal) => (
            <SortableDealCard
              key={deal.id}
              deal={deal}
              labels={labelsOf(labelMap, deal.id)}
              onClick={() => onOpen(deal)}
              onOpen={() => onOpenPage(deal)}
              onInspect={onInspect ? () => onInspect(deal) : undefined}
              selected={deal.id === selectedId}
              inspectorOpen={inspectorOpen}
              onCloseInspector={onCloseInspector}
              onFocusSibling={onFocusSibling}
              onCreateTask={onCreateTask}
              onMoveStage={onMoveStage}
            />
          ))}
        </SortableContext>
      </div>

      <footer className="space-y-1 px-3 py-2">
        <div className="flex items-center justify-between border-t border-tr-border pt-2 text-xs">
          <span className="text-tr-muted">Tổng</span>
          <span className="font-semibold text-tr-text">{formatVNDShort(total)}</span>
        </div>
        {!closed && (
          <div className="flex items-center justify-between text-xs">
            <span className="text-tr-muted">Trọng số</span>
            <span className="text-tr-subtle">{formatVNDShort(Math.round(weighted))}</span>
          </div>
        )}
        {more > 0 && (
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="w-full rounded-control px-1 py-1 text-xs text-tr-primary transition hover:bg-tr-hover-strong disabled:cursor-wait disabled:opacity-60"
          >
            {loadingMore ? 'Đang tải…' : `Tải thêm (còn ${more})`}
          </button>
        )}
        <button
          onClick={onAdd}
          className="flex w-full items-center gap-1.5 rounded-control px-1 py-1 text-xs text-tr-subtle transition hover:bg-tr-hover-strong"
        >
          <Plus size={14} /> {t.deal.newDeal}
        </button>
      </footer>
    </div>
  );
}
