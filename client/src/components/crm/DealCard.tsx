import { useDndMonitor } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { STALE_DAYS } from '@workflow/contracts';
import type { KeyboardEvent } from 'react';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  CircleX,
  ExternalLink,
  Link2,
  ListPlus,
  PanelRight,
  RefreshCw,
  User,
} from 'lucide-react';
import { LabelChips } from '../labels/LabelChips';
import { ContextMenu, useContextMenu, type ContextMenuEntry } from '../common/ContextMenu';
import { TouchMenuButton } from '../common/TouchMenuButton';
import { copyAppLink } from '../../lib/copyLink';
import { t } from '../../i18n/vi';
import { QUADRANT_COLORS, QUADRANT_LABELS } from '../../i18n/scoring';
import { formatDateShort, formatVND, isOverdue, todayStr } from '../../lib/format';
import type { Deal, Label, Stage } from '../../types';
import { adjacentId, dealCardKeyAction, DEAL_SHORTCUT_HINTS, nextOpenStage } from './dealCardKeys';
import {
  closedStageKey,
  isClosedStage,
  pickLabel,
  stageCategory,
  stageKeys,
  stageLabel,
  stageMeta,
} from '../../lib/crmConfig';

/**
 * Dưới ngưỡng này thì tuổi giai đoạn chưa nói lên điều gì.
 *
 * Hiện "ở giai đoạn này 2 ngày" trên mọi thẻ chỉ làm loãng thẻ; con số chỉ đáng
 * đọc khi nó bắt đầu bất thường.
 */
const STAGE_AGE_DAYS = 21;

/** Giai doan mo ke tiep cua co hoi theo cau hinh pipeline hien tai (null: khong co). */
export function nextStageOf(stage: Stage): Stage | null {
  const stages = stageKeys({ all: true }).flatMap((key) => {
    const meta = stageMeta(key);
    return meta ? [meta] : [];
  });
  return nextOpenStage(stages, stage);
}

/** Cac thao tac menu/phim tat cua the; thieu muc nao thi muc do khong hien. */
export interface DealCardActions {
  /** Mo trang chi tiet `/deals/:id`. */
  onOpen: () => void;
  /** Mo khung chi tiet neo ben phai (chi khi che do inspector bat). */
  onInspect?: () => void;
  /** Chuyen giai doan qua cung luong voi keo-tha (cong BANT / ly do thua / WonDialog). */
  onMoveStage?: (deal: Deal, stage: Stage) => void;
  /** Mo form tao cong viec da gan san co hoi. */
  onCreateTask?: (deal: Deal) => void;
}

/**
 * Muc menu chuot phai cua the co hoi. Muc chuyen giai doan / danh dau thua chi
 * hien khi noi goi truyen `onMoveStage` (bang Kanban noi vao useDealStageMove).
 */
export function dealMenuEntries(deal: Deal, actions: DealCardActions): ContextMenuEntry[] {
  const { onOpen, onInspect, onMoveStage, onCreateTask } = actions;
  const entries: ContextMenuEntry[] = [];
  if (onInspect)
    entries.push({
      label: t.pipelineInspector.openInPane,
      icon: PanelRight,
      shortcut: DEAL_SHORTCUT_HINTS.inspector,
      onSelect: onInspect,
    });
  entries.push({
    label: t.contextMenu.openDetail,
    icon: ExternalLink,
    onSelect: onOpen,
  });
  if (onMoveStage) {
    const next = nextStageOf(deal.stage);
    entries.push(
      { type: 'separator' },
      {
        label: t.pipelineInspector.nextStage,
        icon: ArrowRight,
        shortcut: DEAL_SHORTCUT_HINTS.nextStage,
        disabled: next === null,
        onSelect: () => {
          if (next) onMoveStage(deal, next);
        },
      },
      {
        type: 'group',
        label: t.contextMenu.moveStage,
        items: stageKeys({ include: deal.stage }).map((stage) => ({
          label: stageLabel(stage),
          checked: stage === deal.stage,
          disabled: stage === deal.stage,
          onSelect: () => onMoveStage(deal, stage),
        })),
      }
    );
  }
  entries.push({ type: 'separator' });
  if (onCreateTask)
    entries.push({
      label: t.pipelineInspector.createNextTask,
      icon: ListPlus,
      shortcut: DEAL_SHORTCUT_HINTS.newTask,
      onSelect: () => onCreateTask(deal),
    });
  entries.push({
    label: t.contextMenu.copyLink,
    icon: Link2,
    shortcut: DEAL_SHORTCUT_HINTS.copyLink,
    onSelect: () => void copyAppLink(`/deals/${deal.id}`),
  });
  if (onMoveStage) {
    const lost = closedStageKey('lost');
    entries.push(
      { type: 'separator' },
      {
        label: t.pipelineInspector.markLost,
        icon: CircleX,
        danger: true,
        disabled: stageCategory(deal.stage) === 'lost',
        onSelect: () => onMoveStage(deal, lost),
      }
    );
  }
  return entries;
}

export function SortableDealCard({
  deal,
  labels,
  onClick,
  onOpen = onClick,
  onInspect,
  onMoveStage,
  onCreateTask,
  selected = false,
  inspectorOpen = false,
  onCloseInspector,
  onFocusSibling,
}: {
  deal: Deal;
  labels?: Label[];
  /** Bam chuot / Enter: mo trang chi tiet, hoac chon the khi inspector bat. */
  onClick: () => void;
  /** Muc "Mở chi tiết" trong menu; mac dinh trung `onClick`. */
  onOpen?: () => void;
  /** Co thi Space mo/dong khung chi tiet va menu co muc "Mở trong khung chi tiết". */
  onInspect?: () => void;
  /** Tuy chon: bat muc "Chuyển giai đoạn" / "Đánh dấu thua" va ⌘→. */
  onMoveStage?: (deal: Deal, stage: Stage) => void;
  onCreateTask?: (deal: Deal) => void;
  /** The dang hien trong khung chi tiet. */
  selected?: boolean;
  /** Khung chi tiet dang mo (cho bat ky the nao): Esc dong, mui ten keo khung theo. */
  inspectorOpen?: boolean;
  onCloseInspector?: () => void;
  /** Mui ten len/xuong vua chuyen focus sang the khac trong cung cot. */
  onFocusSibling?: (dealId: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `deal-${deal.id}`,
    data: { type: 'deal', dealId: deal.id, stage: deal.stage },
  });
  const menu = useContextMenu<Deal>();
  /* Cam ung: TouchSensor bat keo sau 200ms, som hon cham giu 500ms mo menu. Keo da
     bat dau thi huy cham giu de menu khong bat len giua luc dang keo. Android van mo
     menu qua su kien contextmenu goc; iOS mo menu bang nut "…" (TouchMenuButton). */
  useDndMonitor({ onDragStart: () => menu.cancelLongPress() });

  if (isDragging) {
    return (
      <div
        ref={setNodeRef}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className="rounded-panel bg-tr-hover-strong"
      >
        <div className="invisible">
          <DealCardBody deal={deal} labels={labels} onClick={() => {}} />
        </div>
      </div>
    );
  }

  const actions: DealCardActions = { onOpen, onInspect, onMoveStage, onCreateTask };

  const handleKey = (event: KeyboardEvent<HTMLDivElement>): boolean => {
    if (event.target !== event.currentTarget) return false;
    const action = dealCardKeyAction(event, {
      docked: Boolean(onInspect),
      inspectorOpen,
    });
    switch (action) {
      case 'toggle-inspector':
        onInspect?.();
        return true;
      case 'close-inspector':
        onCloseInspector?.();
        return true;
      case 'focus-prev':
      case 'focus-next': {
        const column = event.currentTarget.closest('[data-deal-column]');
        const cards = Array.from(column?.querySelectorAll<HTMLElement>('[data-deal-id]') ?? []);
        const target = adjacentId(
          cards.map((card) => Number(card.dataset.dealId)),
          deal.id,
          action === 'focus-next' ? 'next' : 'prev'
        );
        if (target === null) return true;
        cards.find((card) => Number(card.dataset.dealId) === target)?.focus();
        onFocusSibling?.(target);
        return true;
      }
      case 'next-stage': {
        if (!onMoveStage) return false;
        const next = nextStageOf(deal.stage);
        if (next) onMoveStage(deal, next);
        return true;
      }
      case 'new-task':
        if (!onCreateTask) return false;
        onCreateTask(deal);
        return true;
      case 'copy-link':
        void copyAppLink(`/deals/${deal.id}`);
        return true;
      default:
        return false;
    }
  };

  return (
    <>
      {/* Nut "…" la anh em cua the (khong long trong the role=button cua dnd-kit) va
          dinh o goc tren phai; the giu nguyen keo-tha + bam mo chi tiet. */}
      <div className="relative">
        <div
          ref={setNodeRef}
          style={{ transform: CSS.Translate.toString(transform), transition }}
          {...attributes}
          {...listeners}
          data-deal-id={deal.id}
          aria-current={selected ? 'true' : undefined}
          onClick={onClick}
          {...menu.bind(deal)}
          onKeyDown={(event) => {
            // Shift+F10 / phim ContextMenu mo menu truoc khi dnd-kit doc phim.
            if (menu.onKeyDown(event, deal)) return;
            /* Phim cua the (Space khi inspector bat, mui ten, phim tat) xu ly truoc
             dnd-kit; da xu ly thi KHONG chuyen cho dnd-kit nua. */
            if (handleKey(event)) {
              event.preventDefault();
              return;
            }
            listeners?.onKeyDown?.(event);
            if (!event.defaultPrevented && event.key === 'Enter') onClick();
          }}
          aria-label={`${deal.title}, ${deal.customer_name ?? 'chưa gán khách hàng'}, ${formatVND(deal.value_vnd)}`}
          className="scroll-my-2 rounded-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tr-primary"
        >
          <DealCardBody deal={deal} labels={labels} onClick={onClick} selected={selected} />
        </div>
        <TouchMenuButton
          title={deal.title}
          onOpen={(anchor) => menu.openFrom(anchor, deal)}
          className="absolute top-0 right-0"
        />
      </div>
      <ContextMenu
        state={menu.state}
        onClose={menu.close}
        label={t.contextMenu.actionsFor(deal.title)}
        items={(target) => dealMenuEntries(target, actions)}
      />
    </>
  );
}

export function DealCardBody({
  deal,
  labels = [],
  dragging,
  selected,
}: {
  deal: Deal;
  labels?: Label[];
  onClick: () => void;
  dragging?: boolean;
  /** Dang hien trong khung chi tiet: vien mau chu dao. Dung outline vi `ring-*` (box-shadow)
   *  bi `.tr-card-shadow` (CSS ngoai layer) de mat. */
  selected?: boolean;
}) {
  const closed = isClosedStage(deal.stage);
  const closeOverdue = isOverdue(deal.expected_close_date, closed);
  /* V1/V2 luôn chặn forecast nên viền đỏ ở mọi vị trí trong ma trận (F-02). */
  const vetoed = !closed && Boolean(deal.v1_no_event || deal.v2_no_economic);
  const signal = pickDealSignal(deal);

  return (
    <div
      className={`tr-card-shadow w-full cursor-pointer rounded-panel bg-tr-card p-2.5 text-left transition hover:ring-2 hover:ring-tr-primary ${
        dragging ? 'rotate-3 shadow-lg' : ''
      } ${vetoed ? 'ring-1 ring-tr-danger' : ''} ${selected ? 'outline-2 -outline-offset-2 outline-tr-primary' : ''}`}
    >
      {/* Chua cho nut "…" (TouchMenuButton) o goc tren phai tren man cam ung. */}
      <div className="flex items-start gap-1.5 pointer-coarse:pr-7">
        <span className="flex-1 text-sm leading-snug font-medium text-tr-text">{deal.title}</span>
        {!!deal.is_renewal && (
          <span title="Cơ hội gia hạn" className="mt-0.5 shrink-0 text-tr-muted">
            <RefreshCw size={14} />
          </span>
        )}
      </div>

      <div className="mt-1 flex flex-wrap items-baseline gap-2">
        <span className="text-sm font-semibold text-tr-text">{formatVND(deal.value_vnd)}</span>
        <span className="text-xs text-tr-muted">{deal.probability}%</span>
        {/* Điểm chất lượng đứng cạnh xác suất theo giai đoạn — hai chỉ số độc lập,
            chênh lệch giữa chúng chính là mức thổi phồng pipeline (F-08). */}
        {deal.quadrant && (deal.bant_total || deal.p4_total) ? (
          <span
            title={`Có thật ${deal.bant_total}/12 · Lợi thế ${deal.p4_total}/12 — ${QUADRANT_LABELS[deal.quadrant]}`}
            className="inline-flex items-center gap-1 text-xs tabular-nums"
            style={{ color: QUADRANT_COLORS[deal.quadrant] }}
          >
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: 'currentColor' }}
            />
            {deal.bant_total}/{deal.p4_total}
          </span>
        ) : null}
      </div>

      {/* FR-TAG-26: card cơ hội chỉ hiện vài nhãn đầu, phần còn lại gom "+N" */}
      <LabelChips labels={labels} max={3} small className="mt-1.5" />

      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-tr-muted">
        {deal.customer_name && (
          <span className="inline-flex max-w-[11rem] items-center gap-1 truncate">
            <Building2 size={14} />
            {deal.customer_name}
          </span>
        )}
        {deal.contact_name && (
          <span className="inline-flex max-w-[8rem] items-center gap-1 truncate">
            <User size={14} />
            {deal.contact_name}
          </span>
        )}
        {deal.expected_close_date && (
          <span
            className={`inline-flex items-center gap-1 rounded-compact px-1 py-0.5 ${
              closeOverdue ? 'tr-badge-overdue' : ''
            }`}
            title={t.deal.expectedClose}
          >
            <CalendarClock size={14} />
            {formatDateShort(deal.expected_close_date)}
          </span>
        )}
      </div>

      {signal && (
        <div
          className={`mt-2 rounded-compact px-1.5 py-1 text-xs ${signal.kind === 'veto' ? 'tr-badge-overdue' : 'bg-tr-hover text-tr-subtle'}`}
          title={signal.others.length ? [signal.text, ...signal.others].join(' · ') : signal.text}
        >
          {signal.text}
          {signal.others.length > 0 && (
            <span className={`ml-1 ${signal.kind === 'veto' ? 'font-normal' : 'text-tr-muted'}`}>
              +{signal.others.length} cảnh báo
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export type DealSignal = { kind: string; text: string; tone: string; others: string[] };

export function pickDealSignal(deal: Deal): DealSignal | null {
  const closed = isClosedStage(deal.stage);
  const signals: DealSignal[] = [];
  if (!closed && (deal.v1_no_event || deal.v2_no_economic))
    signals.push({ kind: 'veto', text: 'Loại khỏi dự báo doanh thu', tone: 'danger', others: [] });
  if (deal.on_hold) signals.push({ kind: 'hold', text: 'Tạm dừng', tone: 'muted', others: [] });
  if (deal.next_action && deal.next_action_date && deal.next_action_date < todayStr())
    signals.push({
      kind: 'next-overdue',
      text: `Việc kế tiếp quá hạn: ${deal.next_action}`,
      tone: 'danger',
      others: [],
    });
  else if (deal.next_action)
    signals.push({
      kind: 'next',
      text: `Việc kế tiếp: ${deal.next_action}`,
      tone: 'muted',
      others: [],
    });
  else if (!closed)
    signals.push({
      kind: 'missing-next',
      text: 'Chưa có việc kế tiếp',
      tone: 'warning',
      others: [],
    });
  if (!closed && (deal.days_idle ?? 0) >= STALE_DAYS)
    signals.push({
      kind: 'idle',
      text: `Không có tương tác ${deal.days_idle} ngày`,
      tone: 'warning',
      others: [],
    });
  /* Giai đoạn có đặt "số ngày tối đa" (Cài đặt → Giai đoạn bán hàng) thì vượt mức đó
     là cảnh báo thật; không đặt thì giữ mốc nhắc nhẹ 21 ngày như trước. */
  const maxDays = stageMeta(deal.stage)?.max_days_in_stage ?? null;
  if (!closed && (deal.days_in_stage ?? 0) >= (maxDays ?? STAGE_AGE_DAYS))
    signals.push({
      kind: 'stage-age',
      text:
        maxDays === null
          ? `Ở giai đoạn này ${deal.days_in_stage} ngày`
          : `Ở giai đoạn này ${deal.days_in_stage} ngày (tối đa ${maxDays})`,
      tone: maxDays === null ? 'muted' : 'warning',
      others: [],
    });
  if (stageCategory(deal.stage) === 'won' && !deal.handover_ready)
    signals.push({ kind: 'handover', text: 'Chờ bàn giao', tone: 'warning', others: [] });
  if (deal.lost_reason)
    signals.push({
      kind: 'lost',
      text: `Lý do: ${pickLabel('lost_reason', deal.lost_reason)}`,
      tone: 'danger',
      others: [],
    });
  const [first, ...rest] = signals;
  return first ? { ...first, others: rest.map((item) => item.text) } : null;
}
