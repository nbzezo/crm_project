import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { useRef, type PointerEvent } from 'react';
import { formatDateShort } from '../../lib/format';
import { t } from '../../i18n/vi';
import { statusKeyOf, useTaskStatuses } from '../../lib/taskStatuses';
import type { TaskRow } from '../../types';
import { focusRing } from '../common/ui';
import type { useContextMenu } from '../common/ContextMenu';
import { TouchMenuButton } from '../common/TouchMenuButton';

type TaskMenu = Pick<
  ReturnType<typeof useContextMenu<TaskRow>>,
  'bind' | 'onContextMenu' | 'onKeyDown' | 'openFrom'
>;

/** Hang the dung chung cho cac dang xem cong viec tren man hinh hep. */
export function TaskCardRow({
  task,
  onOpen,
  selected,
  onSelect,
  onComplete,
  selectionMode = false,
  depth = 0,
  childCount = 0,
  childrenCollapsed = false,
  onToggleChildren,
  menu,
}: {
  task: TaskRow;
  onOpen: () => void;
  selected?: boolean;
  onSelect?: () => void;
  onComplete?: () => void;
  selectionMode?: boolean;
  /** Cấp lồng nhau: 0 = việc cha, ≥1 = việc con. */
  depth?: number;
  childCount?: number;
  childrenCollapsed?: boolean;
  onToggleChildren?: () => void;
  /**
   * Menu ngu canh cua viec (useTaskRowActions().menu): chuot phai, Shift+F10 va
   * nut "…" tren man cam ung. Cham giu: co `onSelect` thi cham giu VAN la chon
   * hang loat (cu chi san co), menu mo bang nut "…"; khong co `onSelect` thi cham
   * giu mo menu (`bind`).
   */
  menu?: TaskMenu;
}) {
  const statuses = useTaskStatuses();
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const lastPointer = useRef<string | null>(null);
  const cancelHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };
  const bound = menu && !onSelect ? menu.bind(task) : null;
  const touchMenu = Boolean(menu || onSelect);
  return (
    <article
      /* Cham giu (chon hoac mo menu): tat boi chu + callout cua iOS (CSS data-touch-menu). */
      data-touch-menu={touchMenu ? '' : undefined}
      onClickCapture={bound?.onClickCapture}
      onContextMenu={(event) => {
        if (!menu) return;
        if (bound) {
          bound.onContextMenu(event);
          return;
        }
        /* Android ban `contextmenu` khi cham giu, ngay sau khi cham giu da chon dong:
           chi chan menu trinh duyet, khong mo them menu cua app. */
        if (lastPointer.current === 'touch') {
          event.preventDefault();
          return;
        }
        menu.onContextMenu(event, task);
      }}
      onKeyDown={menu ? (event) => void menu.onKeyDown(event, task) : undefined}
      className={`flex min-w-0 items-start gap-2 border-b border-tr-border px-3 py-2 ${depth > 0 ? 'bg-[color-mix(in_srgb,var(--tr-panel),var(--tr-text)_9%)] border-l-2 border-l-tr-primary/40' : 'bg-tr-panel'}`}
      style={depth > 0 ? { paddingLeft: 12 + depth * 20 } : undefined}
      onPointerDown={(event: PointerEvent<HTMLElement>) => {
        lastPointer.current = event.pointerType;
        bound?.onPointerDown(event);
        if (!onSelect || event.pointerType === 'mouse') return;
        pointerStart.current = { x: event.clientX, y: event.clientY };
        held.current = false;
        holdTimer.current = setTimeout(() => {
          held.current = true;
          onSelect();
        }, 400);
      }}
      onPointerMove={(event) => {
        bound?.onPointerMove(event);
        if (
          pointerStart.current &&
          Math.hypot(
            event.clientX - pointerStart.current.x,
            event.clientY - pointerStart.current.y
          ) > 8
        )
          cancelHold();
      }}
      onPointerUp={() => {
        bound?.onPointerUp();
        cancelHold();
      }}
      onPointerCancel={() => {
        bound?.onPointerCancel();
        cancelHold();
      }}
    >
      {(onComplete || onSelect) && (
        <button
          type="button"
          onClick={() => {
            if (held.current) {
              held.current = false;
              return;
            }
            if (selectionMode) onSelect?.();
            else onComplete?.();
          }}
          aria-label={
            selectionMode
              ? `${selected ? 'Bỏ chọn' : 'Chọn'} ${task.title}`
              : `${task.is_done ? 'Bỏ hoàn thành' : 'Hoàn thành'} ${task.title}`
          }
          aria-pressed={selectionMode ? selected : Boolean(task.is_done)}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-control ${focusRing}`}
        >
          {/* Tron = hoan thanh, VUONG = chon hang loat — cung quy uoc voi bang tren desktop. */}
          <span
            className={`flex h-5 w-5 items-center justify-center border-2 ${selectionMode ? 'rounded-compact' : 'rounded-full'} ${(selectionMode ? selected : task.is_done) ? 'border-tr-primary bg-tr-primary text-tr-on-primary' : 'border-tr-muted'}`}
          >
            {(selectionMode ? selected : task.is_done) && <Check size={14} aria-hidden="true" />}
          </span>
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          if (held.current) {
            held.current = false;
            return;
          }
          onOpen();
        }}
        className={`min-h-11 min-w-0 flex-1 text-left ${focusRing}`}
      >
        <span
          className={`block ${depth > 0 ? 'text-xs font-medium' : 'text-sm font-semibold'} ${task.is_done ? 'text-tr-muted line-through' : 'text-tr-text'}`}
        >
          {task.title}
        </span>
        <span className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-tr-muted">
          <span>{t.priority[task.priority]}</span>
          {task.due_date && <span>{formatDateShort(task.due_date)}</span>}
          {task.customer_name && <span className="truncate">{task.customer_name}</span>}
          <span>{task.assignee_name ?? 'Chưa giao'}</span>
          <span>{statuses.label(statusKeyOf(task))}</span>
          {(task.subtask_total ?? 0) > 0 && (
            <span>
              {task.subtask_done ?? 0}/{task.subtask_total} việc con
            </span>
          )}
        </span>
      </button>
      {menu && (
        <TouchMenuButton title={task.title} onOpen={(anchor) => menu.openFrom(anchor, task)} />
      )}
      {childCount > 0 && onToggleChildren ? (
        <button
          type="button"
          onClick={onToggleChildren}
          aria-expanded={!childrenCollapsed}
          aria-label={`${childrenCollapsed ? 'Mở' : 'Thu gọn'} ${childCount} việc con của ${task.title}`}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-tr-muted ${focusRing}`}
        >
          {childrenCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
        </button>
      ) : (
        <ChevronRight
          size={16}
          /* Man cam ung da co nut "…" o cuoi dong: bo mui ten trang tri cho do chat. */
          className={`mt-3 shrink-0 text-tr-muted ${menu ? 'pointer-coarse:hidden' : ''}`}
          aria-hidden="true"
        />
      )}
    </article>
  );
}
