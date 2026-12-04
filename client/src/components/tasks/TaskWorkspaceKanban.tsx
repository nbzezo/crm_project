import { useMemo, useState, type KeyboardEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { CalendarDays, GripVertical, ListOrdered, Plus, UserRound } from 'lucide-react';
import { statusKeyOf, useTaskStatuses, type StatusIndex } from '../../lib/taskStatuses';
import { api } from '../../api/client';
import { t } from '../../i18n/vi';
import { useInspectorMode } from '../../lib/inspector';
import { invalidateCardViews } from '../../lib/queryKeys';
import { useUiStore } from '../../stores/uiStore';
import type { Priority, TaskRow } from '../../types';
import { Button, focusRing } from '../common/ui';
import { TouchMenuButton } from '../common/TouchMenuButton';
import { CARD_STATUS_TONE } from './CardStatusControl';
import { getDeadlinePresentation } from './TaskPresentation';
import { splitByParent } from './taskHierarchy';
import type { TaskGroup } from './TaskWorkspaceTypes';
import { useTaskRowActions } from './useTaskRowActions';

interface Lane {
  key: string;
  label: string;
  tasks: TaskRow[];
  patch?: Record<string, unknown>;
  /** Tông màu tiêu đề cột — chỉ có khi cột là một trạng thái. */
  tone?: string;
}

function lanesFor(tasks: TaskRow[], group: TaskGroup, statuses: StatusIndex): Lane[] {
  if (group === 'status' || group === 'none' || group === 'due') {
    /* Mỗi trạng thái đang dùng một cột (v67: danh sách cấu hình được). Trạng thái
       đã ẩn mà vẫn còn việc thì thêm cột cuối, để không việc nào biến mất. */
    const used = new Set(tasks.map(statusKeyOf));
    const lanes = statuses.all.filter((status) => status.is_active || used.has(status.key));
    return lanes.map((status) => ({
      key: status.key,
      label: status.label,
      tasks: tasks.filter((task) => statusKeyOf(task) === status.key),
      patch: { status: status.key },
      tone: CARD_STATUS_TONE[status.kind],
    }));
  }
  if (group === 'priority') {
    return (['urgent', 'high', 'medium', 'low'] as Priority[]).map((priority) => ({
      key: priority,
      label: t.priority[priority],
      tasks: tasks.filter((task) => task.priority === priority),
      patch: { priority },
    }));
  }

  const keyOf = (task: TaskRow) => {
    if (group === 'assignee')
      return task.assignee_contact_id == null ? 'none' : String(task.assignee_contact_id);
    if (group === 'board') return String(task.board_id);
    return task.customer_id == null ? 'none' : String(task.customer_id);
  };
  const labelOf = (task: TaskRow) => {
    if (group === 'assignee') return task.assignee_name ?? 'Chưa giao';
    if (group === 'board') return task.board_name;
    return task.customer_name ?? 'Không gắn khách hàng';
  };
  const map = new Map<string, Lane>();
  for (const task of tasks) {
    const key = keyOf(task);
    const current = map.get(key) ?? { key, label: labelOf(task), tasks: [] };
    current.tasks.push(task);
    if (group === 'assignee')
      current.patch = { assignee_contact_id: key === 'none' ? null : Number(key) };
    if (group === 'board') current.patch = { list_id: task.list_id };
    if (group === 'customer') current.patch = { customer_id: key === 'none' ? null : Number(key) };
    map.set(key, current);
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, 'vi'));
}

/** Tên trạng thái của việc con (v67: danh sách cấu hình được). */
function ChildStatus({ task }: { task: TaskRow }) {
  return <>{useTaskStatuses().label(statusKeyOf(task))}</>;
}

/** Menu chuot phai / cham giu / nut "…" + phim tat cua the (bo trong ban keo — DragOverlay). */
interface CardHandlers {
  /** `useContextMenu().bind`: chuot phai + cham giu 500ms (chi tay cam keo, than the thi khong). */
  bind: ReturnType<typeof useTaskRowActions>['menu']['bind'];
  openFrom: (anchor: HTMLElement, task: TaskRow) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>, task: TaskRow) => void;
}

function TaskCardContent({
  task,
  onOpen,
  dragHandle,
  subtasks = [],
  onOpenTask,
  handlers,
}: {
  task: TaskRow;
  onOpen: () => void;
  handlers?: CardHandlers;
  /** Việc con hiển thị lồng bên trong thẻ cha. */
  subtasks?: TaskRow[];
  onOpenTask?: (id: number) => void;
  dragHandle?: React.ButtonHTMLAttributes<HTMLButtonElement>;
}) {
  const deadline = getDeadlinePresentation(task.due_date, Boolean(task.is_done));
  return (
    <article
      {...handlers?.bind(task)}
      className="rounded-panel border border-tr-border bg-tr-panel p-3 shadow-sm transition hover:border-tr-primary/30 hover:shadow-md"
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          {...dragHandle}
          /* Tay cam la noi keo (TouchSensor): khong dem gio cham giu mo menu o day. */
          onPointerDown={(event) => event.stopPropagation()}
          className={`mt-0.5 cursor-grab rounded-control p-1 text-tr-muted hover:bg-tr-hover ${focusRing}`}
          aria-label={`Di chuyển ${task.title}`}
        >
          <GripVertical size={16} />
        </button>
        <button
          type="button"
          onClick={onOpen}
          onKeyDown={handlers ? (event) => handlers.onKeyDown(event, task) : undefined}
          className={`min-w-0 flex-1 text-left ${focusRing}`}
        >
          <span
            className={`block text-sm font-semibold ${task.is_done ? 'text-tr-muted line-through' : 'text-tr-text'}`}
          >
            {task.title}
          </span>
          <span className="mt-1 block truncate text-xs text-tr-muted">
            {task.customer_name ?? task.project_name ?? task.board_name}
          </span>
        </button>
        {handlers && (
          <TouchMenuButton
            title={task.title}
            onOpen={(anchor) => handlers.openFrom(anchor, task)}
            className="-mt-2.5 -mr-2.5"
          />
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        {task.due_date && (
          <span
            className={`inline-flex items-center gap-1 ${deadline.tone === 'danger' ? 'text-tr-danger' : 'text-tr-subtle'}`}
          >
            <CalendarDays size={14} /> {deadline.primary}
          </span>
        )}
        <span className="inline-flex items-center gap-1 text-tr-subtle">
          <UserRound size={14} /> {task.assignee_name ?? 'Chưa giao'}
        </span>
        {(task.flow_total ?? 0) > 0 && (
          <span
            className="inline-flex items-center gap-1 text-tr-subtle"
            title={`Quy trình: bước ${task.flow_done ?? 0}/${task.flow_total}`}
          >
            <ListOrdered size={14} aria-hidden="true" /> {task.flow_done ?? 0}/{task.flow_total}
          </span>
        )}
        {(task.subtask_total ?? 0) > 0 && (
          <span className="ml-auto text-tr-muted">
            {task.subtask_done ?? 0}/{task.subtask_total}
          </span>
        )}
      </div>
      {subtasks.length > 0 && (
        <ul
          className="mt-3 space-y-1 border-t border-tr-border pt-2"
          aria-label={`Việc con của ${task.title}`}
        >
          {subtasks.map((child) => (
            <li key={child.id}>
              <button
                type="button"
                onClick={() => onOpenTask?.(child.id)}
                className={`flex w-full min-w-0 items-center gap-2 rounded-control border-l-2 border-tr-primary/40 bg-tr-surface px-2 py-1 text-left text-xs hover:bg-tr-hover ${focusRing}`}
                title={child.title}
              >
                <span
                  className={`min-w-0 flex-1 truncate ${child.is_done ? 'text-tr-muted line-through' : 'text-tr-text'}`}
                >
                  {child.title}
                </span>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 ${CARD_STATUS_TONE[child.status ?? 'todo']}`}
                >
                  <ChildStatus task={child} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function DraggableTaskCard({
  task,
  subtasks,
  onOpen,
  onOpenTask,
  handlers,
}: {
  task: TaskRow;
  subtasks: TaskRow[];
  onOpen: () => void;
  onOpenTask: (id: number) => void;
  handlers: CardHandlers;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `task-${task.id}`,
    data: { taskId: task.id },
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform) }}
      className={isDragging ? 'opacity-30' : ''}
    >
      <TaskCardContent
        task={task}
        onOpen={onOpen}
        dragHandle={{ ...listeners, ...attributes }}
        subtasks={subtasks}
        onOpenTask={onOpenTask}
        handlers={handlers}
      />
    </div>
  );
}

/** So the ve them moi lan bam "Hiện thêm" trong mot cot. */
const LANE_STEP = 50;

function KanbanLane({
  lane,
  childrenOf,
  onOpen,
  handlers,
}: {
  lane: Lane;
  childrenOf: Map<number, TaskRow[]>;
  onOpen: (id: number) => void;
  handlers: CardHandlers;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `lane-${lane.key}`, data: { lane } });
  /* Ve dan tung cot (1.23.0): vai nghin the keo-tha trong mot cot lam treo trinh duyet. */
  const [limit, setLimit] = useState(LANE_STEP);
  const hidden = lane.tasks.length - limit;
  const statusTone = lane.tone ?? 'bg-tr-hover text-tr-subtle';
  return (
    <section
      ref={setNodeRef}
      className={`w-[min(calc(100vw-3rem),340px)] shrink-0 snap-start rounded-panel border p-2 transition md:w-[292px] ${isOver ? 'border-tr-primary bg-tr-primary/5' : 'border-tr-border bg-tr-surface'}`}
    >
      <header className="flex h-9 items-center justify-between px-1">
        <span
          className={`tr-list-title rounded-full px-2 py-0.5 text-xs font-semibold ${statusTone}`}
        >
          {lane.label}
        </span>
        <span className="text-xs tabular-nums text-tr-muted">{lane.tasks.length}</span>
      </header>
      <div className="mt-1 min-h-24 space-y-2">
        {lane.tasks.slice(0, limit).map((task) => (
          <DraggableTaskCard
            key={task.id}
            task={task}
            subtasks={childrenOf.get(task.id) ?? []}
            onOpen={() => onOpen(task.id)}
            onOpenTask={onOpen}
            handlers={handlers}
          />
        ))}
      </div>
      {hidden > 0 && (
        <Button
          variant="ghost"
          className="mt-2 w-full justify-center text-xs"
          onClick={() => setLimit((current) => current + LANE_STEP)}
        >
          Hiện thêm {Math.min(hidden, LANE_STEP)} thẻ (còn {hidden})
        </Button>
      )}
      <Button variant="ghost" className="mt-2 w-full justify-start text-xs" disabled>
        <Plus size={14} /> Thêm vào nhóm
      </Button>
    </section>
  );
}

export function TaskWorkspaceKanban({
  tasks: sourceTasks,
  group,
}: {
  tasks: TaskRow[];
  group: TaskGroup;
}) {
  const queryClient = useQueryClient();
  const openCard = useUiStore((state) => state.openCard);
  const [active, setActive] = useState<TaskRow | null>(null);
  const actions = useTaskRowActions({ inspector: useInspectorMode() });
  const { pendingDelete } = actions;
  // Viec vua xoa (dang cho het gio hoan tac) an ngay khoi cot.
  const tasks = useMemo(
    () =>
      pendingDelete.size > 0
        ? sourceTasks.filter((task) => !pendingDelete.has(task.id))
        : sourceTasks,
    [sourceTasks, pendingDelete]
  );
  const handlers: CardHandlers = {
    bind: actions.menu.bind,
    openFrom: actions.menu.openFrom,
    onKeyDown: (event, task) => {
      if (actions.menu.onKeyDown(event, task)) return;
      actions.onShortcut(event, task);
    },
  };
  // Việc con nằm trong thẻ của việc cha, nên cột chỉ chứa việc cấp trên cùng.
  const { roots, childrenOf } = useMemo(() => splitByParent(tasks), [tasks]);
  const statuses = useTaskStatuses();
  const lanes = useMemo(() => lanesFor(roots, group, statuses), [roots, group, statuses]);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor)
  );
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: Record<string, unknown> }) =>
      api.patch(`/api/cards/${id}`, patch),
    onSuccess: () => invalidateCardViews(queryClient),
  });

  const handleEnd = (event: DragEndEvent) => {
    setActive(null);
    if (!event.over) return;
    const id = Number(String(event.active.id).replace('task-', ''));
    const lane = event.over.data.current?.lane as Lane | undefined;
    if (lane?.patch) update.mutate({ id, patch: lane.patch });
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={(event) => {
        actions.menu.cancelLongPress();
        setActive(tasks.find((task) => `task-${task.id}` === event.active.id) ?? null);
      }}
      onDragEnd={handleEnd}
      onDragCancel={() => setActive(null)}
    >
      <div
        className={`tr-scroll flex min-h-[520px] snap-x snap-mandatory items-start gap-3 overflow-x-auto pb-3 md:snap-none ${active ? 'snap-none' : ''}`}
      >
        {lanes.map((lane) => (
          <KanbanLane
            key={lane.key}
            lane={lane}
            childrenOf={childrenOf}
            onOpen={(id) => openCard(id, 'drawer')}
            handlers={handlers}
          />
        ))}
      </div>
      <DragOverlay>
        {active ? (
          <div className="w-[276px]">
            <TaskCardContent
              task={active}
              onOpen={() => {}}
              subtasks={childrenOf.get(active.id) ?? []}
            />
          </div>
        ) : null}
      </DragOverlay>
      {actions.contextMenu}
    </DndContext>
  );
}
