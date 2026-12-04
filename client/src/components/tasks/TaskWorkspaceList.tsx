import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronRight, Eye, Pencil, Trash2, X } from 'lucide-react';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';
import { api, bulkFlowBlockedTitles } from '../../api/client';
import { PRIORITY_ORDER, t } from '../../i18n/vi';
import { useInspectorMode } from '../../lib/inspector';
import { invalidateCardViews } from '../../lib/queryKeys';
import { MD_QUERY, useMediaQuery } from '../../lib/useMediaQuery';
import { useUiStore } from '../../stores/uiStore';
import type { Priority, TaskRow } from '../../types';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { LoadMoreSentinel } from '../common/LoadMoreSentinel';
import { EmptyState, InlineDate, focusRing } from '../common/ui';
import { AssigneeSelect, useAssignees } from './AssigneePicker';
import { CardStatusSelect } from './CardStatusControl';
import { statusKeyOf, useTaskStatuses, type StatusIndex } from '../../lib/taskStatuses';
import { TaskCardRow } from './TaskCardRow';
import { PrioritySelect, SmartDeadline } from './TaskPresentation';
import type { TaskColumnKey, TaskGroup, TaskSort } from './TaskWorkspaceTypes';
import { rowMoveIndex, visibleTaskColumns } from './taskRowActions';
import { useTaskRowActions } from './useTaskRowActions';

interface TaskGroupRows {
  key: string;
  label: string;
  tasks: TaskRow[];
}

const PRIORITY_RANK: Record<Priority, number> = { urgent: 4, high: 3, medium: 2, low: 1 };

function dateLabel(value: string): string {
  try {
    return format(new Date(value.replace(' ', 'T')), 'dd/MM/yyyy HH:mm', { locale: vi });
  } catch {
    return value;
  }
}

function dueGroup(task: TaskRow): { key: string; label: string; order: number } {
  if (task.is_done) return { key: 'done', label: 'Hoàn thành', order: 5 };
  if (!task.due_date) return { key: 'none', label: 'Không có hạn', order: 4 };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${task.due_date.slice(0, 10)}T00:00:00`);
  const days = Math.round((due.getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return { key: 'overdue', label: 'Quá hạn', order: 0 };
  if (days === 0) return { key: 'today', label: 'Hôm nay', order: 1 };
  if (days <= 7) return { key: 'soon', label: 'Sắp tới', order: 2 };
  return { key: 'later', label: 'Sau 7 ngày', order: 3 };
}

function sortTasks(tasks: TaskRow[], sort: TaskSort): TaskRow[] {
  const copy = [...tasks];
  copy.sort((a, b) => {
    if (sort === 'title_asc') return a.title.localeCompare(b.title, 'vi');
    if (sort === 'priority_desc') return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    if (sort === 'created_desc') return b.created_at.localeCompare(a.created_at);
    const av = a.due_date ?? (sort === 'due_asc' ? '9999-12-31' : '0000-00-00');
    const bv = b.due_date ?? (sort === 'due_asc' ? '9999-12-31' : '0000-00-00');
    return sort === 'due_asc' ? av.localeCompare(bv) : bv.localeCompare(av);
  });
  return copy;
}

export function groupWorkspaceTasks(
  tasks: TaskRow[],
  group: TaskGroup,
  sort: TaskSort,
  statuses?: StatusIndex
): TaskGroupRows[] {
  const sorted = sortTasks(tasks, sort);
  if (group === 'none') return [{ key: 'all', label: 'Tất cả công việc', tasks: sorted }];

  /* Nhóm theo trạng thái: theo THỨ TỰ cấu hình của danh sách trạng thái (v67), không
     theo vần — "Tiếp nhận" phải đứng trước "Triển khai" dù vần ngược lại. */
  if (group === 'status' && statuses) {
    const order = new Map(statuses.all.map((status, index) => [status.key, index]));
    const map = new Map<string, TaskRow[]>();
    for (const task of sorted) {
      const key = statusKeyOf(task);
      map.set(key, [...(map.get(key) ?? []), task]);
    }
    return [...map.entries()]
      .sort(([a], [b]) => (order.get(a) ?? 999) - (order.get(b) ?? 999))
      .map(([key, groupTasks]) => ({ key, label: statuses.label(key), tasks: groupTasks }));
  }

  if (group === 'due') {
    const map = new Map<string, TaskGroupRows & { order: number }>();
    for (const task of sorted) {
      const bucket = dueGroup(task);
      const current = map.get(bucket.key) ?? { ...bucket, tasks: [] };
      current.tasks.push(task);
      map.set(bucket.key, current);
    }
    return [...map.values()].sort((a, b) => a.order - b.order);
  }

  const labelOf = (task: TaskRow): string => {
    if (group === 'status') return task.status;
    if (group === 'priority') return t.priority[task.priority];
    if (group === 'assignee') return task.assignee_name ?? 'Chưa giao';
    if (group === 'board') return task.board_name;
    return task.customer_name ?? 'Không gắn khách hàng';
  };
  const map = new Map<string, TaskRow[]>();
  for (const task of sorted) map.set(labelOf(task), [...(map.get(labelOf(task)) ?? []), task]);
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'vi'))
    .map(([label, groupTasks]) => ({ key: label, label, tasks: groupTasks }));
}

interface TaskRowNode {
  task: TaskRow;
  depth: number;
  childCount: number;
}

/** Gom việc con vào nhóm của việc cha và trả về danh sách phẳng theo thứ tự cha → con. */
function nestTasks(
  tasks: TaskRow[],
  group: TaskGroup,
  sort: TaskSort,
  collapsedParents: Set<number>,
  statuses?: StatusIndex
): Array<TaskGroupRows & { rows: TaskRowNode[]; total: number }> {
  const sorted = sortTasks(tasks, sort);
  const ids = new Set(sorted.map((task) => task.id));
  const childrenOf = new Map<number, TaskRow[]>();
  const roots: TaskRow[] = [];
  for (const task of sorted) {
    if (task.parent_id && ids.has(task.parent_id)) {
      childrenOf.set(task.parent_id, [...(childrenOf.get(task.parent_id) ?? []), task]);
    } else {
      roots.push(task);
    }
  }
  return groupWorkspaceTasks(roots, group, sort, statuses).map((taskGroup) => {
    const rows: TaskRowNode[] = [];
    const walk = (task: TaskRow, depth: number) => {
      const children = childrenOf.get(task.id) ?? [];
      rows.push({ task, depth, childCount: children.length });
      if (!collapsedParents.has(task.id)) for (const child of children) walk(child, depth + 1);
    };
    for (const task of taskGroup.tasks) walk(task, 0);
    const count = (task: TaskRow): number =>
      1 + (childrenOf.get(task.id) ?? []).reduce((sum, child) => sum + count(child), 0);
    return {
      ...taskGroup,
      rows,
      total: taskGroup.tasks.reduce((sum, root) => sum + count(root), 0),
    };
  });
}

function ProgressCell({ task }: { task: TaskRow }) {
  /* Quy trình đang chạy (v66) nói đúng tiến độ của trạng thái hiện tại hơn việc
     con, nên ưu tiên; không có thì lấy việc con như trước. */
  const byFlow = (task.flow_total ?? 0) > 0;
  const total = byFlow ? (task.flow_total ?? 0) : (task.subtask_total ?? 0);
  const done = byFlow ? (task.flow_done ?? 0) : (task.subtask_done ?? 0);
  if (total === 0) return <span className="text-tr-muted">—</span>;
  const percent = Math.round((done / total) * 100);
  return (
    <span
      className="flex min-w-24 items-center gap-2 text-xs text-tr-subtle"
      title={byFlow ? `Quy trình: bước ${done}/${total}` : `Việc con: ${done}/${total}`}
    >
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-tr-hover-strong">
        <span
          className="block h-full rounded-full bg-tr-success"
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className="tabular-nums">
        {done}/{total}
      </span>
    </span>
  );
}

/**
 * An di cho toi khi re chuot hoac focus vao dong (`group` tren <tr>). Chi ap dung
 * khi thiet bi CO hover: tren man cam ung khong co cach nao lam no hien ra, nen
 * phai hien thuong truc. Dung opacity thay `invisible` vi phan tu `visibility:
 * hidden` bi loai khoi thu tu Tab — ban phim se khong bao gio toi duoc.
 */
const revealOnRowHover =
  'hoverable:opacity-0 hoverable:group-hover:opacity-100 hoverable:group-focus-within:opacity-100 focus-visible:opacity-100';

/**
 * O "hoan thanh" TRON kieu Reminders — khac han o chon hang loat VUONG ben trai.
 * Van la <input type="checkbox"> that (ten truy cap, phim Space, trang thai checked).
 */
function CompleteCheck({
  done,
  title,
  onChange,
}: {
  done: boolean;
  title: string;
  onChange: (done: boolean) => void;
}) {
  const label = done ? t.tasksWorkspace.markUndone : t.tasksWorkspace.markDone;
  return (
    <label
      className="relative flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center fine:h-8 fine:w-8"
      title={label}
    >
      <input
        type="checkbox"
        checked={done}
        onChange={(event) => onChange(event.target.checked)}
        aria-label={`${label}: ${title}`}
        className={`peer h-[18px] w-[18px] cursor-pointer appearance-none rounded-full border-2 border-tr-muted bg-tr-panel transition hover:border-tr-primary checked:border-tr-primary checked:bg-tr-primary ${focusRing}`}
      />
      <Check
        size={12}
        strokeWidth={3}
        aria-hidden="true"
        className="pointer-events-none absolute text-tr-on-primary opacity-0 peer-checked:opacity-100"
      />
    </label>
  );
}

function BulkBar({
  selected,
  tasks,
  onDone,
  onClear,
}: {
  selected: Set<number>;
  tasks: TaskRow[];
  onDone: () => void;
  onClear: () => void;
}) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { data: assignees = [] } = useAssignees();
  const mutation = useMutation({
    mutationFn: (patch: Record<string, unknown>) =>
      api.patch('/api/cards/bulk', { ids: [...selected], patch }),
    onSuccess: () => {
      invalidateCardViews(queryClient);
      onDone();
    },
    onError: (error) => {
      const titles = bulkFlowBlockedTitles(error);
      if (titles.length > 0) pushToast(`Chưa thể đổi trạng thái: ${titles.join(', ')}`, 'error');
    },
  });
  const remove = useMutation({
    mutationFn: () => api.del('/api/cards/bulk', { ids: [...selected] }),
    onSuccess: () => {
      invalidateCardViews(queryClient);
      setDeleteOpen(false);
      onDone();
    },
  });
  const selectedTasks = tasks.filter((task) => selected.has(task.id));

  return (
    <>
      <div className="sticky bottom-[calc(var(--tr-tabbar-h)+0.75rem)] z-30 mx-auto mb-3 flex w-fit max-w-[calc(100%-1rem)] flex-wrap items-center gap-2 rounded-panel border border-tr-primary/25 bg-tr-panel px-3 py-2 shadow-xl md:bottom-3">
        <span className="text-sm font-semibold text-tr-text">Đã chọn {selected.size}</span>
        <span className="h-5 w-px bg-tr-border" />
        <button
          type="button"
          onClick={() => mutation.mutate({ is_done: true })}
          className={`inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-xs font-medium text-tr-success hover:bg-tr-hover fine:min-h-0 ${focusRing}`}
        >
          <Check size={14} /> Hoàn thành
        </button>
        <select
          aria-label="Đổi ưu tiên hàng loạt"
          defaultValue=""
          onChange={(event) => {
            if (event.target.value) mutation.mutate({ priority: event.target.value });
            event.target.value = '';
          }}
          className="min-h-11 rounded-control border border-tr-border bg-tr-panel px-2 text-xs text-tr-text fine:min-h-0"
        >
          <option value="">Đổi ưu tiên…</option>
          {PRIORITY_ORDER.map((priority) => (
            <option key={priority} value={priority}>
              {t.priority[priority]}
            </option>
          ))}
        </select>
        <select
          aria-label="Đổi người phụ trách hàng loạt"
          defaultValue=""
          onChange={(event) => {
            if (event.target.value)
              mutation.mutate({ assignee_contact_id: Number(event.target.value) });
            event.target.value = '';
          }}
          className="min-h-11 rounded-control border border-tr-border bg-tr-panel px-2 text-xs text-tr-text fine:min-h-0"
        >
          <option value="">Giao cho…</option>
          {assignees.map((person) => (
            <option key={person.id} value={person.id}>
              {person.full_name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setDeleteOpen(true)}
          className={`inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-xs font-medium text-tr-danger hover:bg-tr-danger/10 fine:min-h-0 ${focusRing}`}
        >
          <Trash2 size={14} /> Xóa
        </button>
        <button
          type="button"
          onClick={onClear}
          aria-label="Bỏ chọn"
          className={`flex h-11 w-11 items-center justify-center rounded-control text-tr-muted hover:bg-tr-hover fine:h-8 fine:w-8 ${focusRing}`}
        >
          <X size={16} />
        </button>
      </div>
      <ConfirmDialog
        open={deleteOpen}
        message={`Xóa ${selectedTasks.length} công việc đã chọn?`}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

/* `max-width` dat thang tren <td> bi bang bo qua o che do auto layout, nen ten
   khach hang dai van day cot rong ra va lam bang tran ngang. Cat chu o lop ben trong. */
const CELL_TRUNCATE = 'block max-w-40 truncate';

/** So dong ve them moi lan cuon toi cuoi danh sach. */
const RENDER_STEP = 300;

/* Nen dong dang mo o khung chi tiet: phai DUC (o dinh `sticky` che chu cuon ngang
   ben duoi), nen tron mau thay vi bg-tr-primary/10 trong suot. */
const SELECTED_CELL = 'bg-[color-mix(in_srgb,var(--tr-panel),var(--tr-primary)_10%)]';

export function TaskWorkspaceList({
  tasks: sourceTasks,
  columns,
  group,
  sort,
  emptyAction,
  footer,
}: {
  tasks: TaskRow[];
  columns: TaskColumnKey[];
  group: TaskGroup;
  sort: TaskSort;
  emptyAction?: React.ReactNode;
  /** Hien duoi danh sach khi da ve het cac dong dang co (vd moc tai viec cu hon). */
  footer?: React.ReactNode;
}) {
  const isWide = useMediaQuery(MD_QUERY);
  const openCard = useUiStore((state) => state.openCard);
  const closeCard = useUiStore((state) => state.closeCard);
  const openCardId = useUiStore((state) => state.openCardId);
  const presentation = useUiStore((state) => state.cardPresentation);
  /* Che do inspector (>= 1280px, chua tat): bam ten viec mo khung chi tiet neo
     ben phai (CardModal `docked`, mount o TasksWorkspace) thay vi ngan keo. */
  const inspector = useInspectorMode();
  const paneId = inspector && presentation === 'docked' ? openCardId : null;
  /* Tu 1440px bang du cho de giu ca cot Nguoi phu trach canh khung chi tiet. */
  const wideForDock = useMediaQuery('(min-width: 1440px)');
  const actions = useTaskRowActions({ inspector });
  const { pendingDelete, patchTask, watchTask } = actions;
  const tasks = useMemo(
    () =>
      pendingDelete.size > 0
        ? sourceTasks.filter((task) => !pendingDelete.has(task.id))
        : sourceTasks,
    [sourceTasks, pendingDelete]
  );
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set(['done']));
  const [editingId, setEditingId] = useState<number | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [collapsedParents, setCollapsedParents] = useState<Set<number>>(new Set());
  const statuses = useTaskStatuses();
  const allGroups = useMemo(
    () => nestTasks(tasks, group, sort, collapsedParents, statuses),
    [tasks, group, sort, collapsedParents, statuses]
  );
  /* Ve dan (1.21.0): moi lan RENDER_STEP dong, cuon toi cuoi thi ve tiep. Ve mot
     luc vai chuc nghin dong lam treo trinh duyet hang chuc giay. Tieu de nhom van
     hien tong day du; chi phan dong ben trong bi cat. */
  const [renderLimit, setRenderLimit] = useState(RENDER_STEP);
  const { groups, hiddenRows, shownRows } = useMemo(() => {
    let budget = renderLimit;
    let hidden = 0;
    let shown = 0;
    const visible = allGroups.map((taskGroup) => {
      if (collapsed.has(taskGroup.key)) return taskGroup;
      const rows = taskGroup.rows.slice(0, Math.max(0, budget));
      budget -= rows.length;
      shown += rows.length;
      hidden += taskGroup.rows.length - rows.length;
      return { ...taskGroup, rows };
    });
    return { groups: visible, hiddenRows: hidden, shownRows: shown };
  }, [allGroups, collapsed, renderLimit]);
  const renderMore = useCallback(() => setRenderLimit((limit) => limit + RENDER_STEP), []);
  const toggleParent = (id: number) =>
    setCollapsedParents((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /* Thu tu cac dong DANG HIEN (bo nhom thu gon) cho roving tabindex + mui ten. */
  const flatTasks = useMemo(
    () =>
      groups.flatMap((taskGroup) =>
        collapsed.has(taskGroup.key) ? [] : taskGroup.rows.map((row) => row.task)
      ),
    [groups, collapsed]
  );
  const focusRow = useCallback((id: number) => {
    bodyRef.current?.querySelector<HTMLElement>(`tr[data-task-id="${id}"]`)?.focus();
  }, []);

  /* Dong khung chi tiet: dua focus ve dong vua xem (khung bien mat thi focus dang
     o trong no roi ve <body>). Chuyen dong bang mui ten khong dong khung nen bo qua. */
  const lastPaneId = useRef<number | null>(null);
  useEffect(() => {
    const previous = lastPaneId.current;
    lastPaneId.current = paneId;
    if (previous === null || paneId !== null) return;
    const active = document.activeElement;
    if (!active || active === document.body) focusRow(previous);
  }, [paneId, focusRow]);

  if (tasks.length === 0) {
    return (
      <EmptyState
        message="Không có công việc nào trong chế độ xem này."
        hint="Thử đổi bộ lọc, chọn một mục khác hoặc tạo công việc mới."
        action={emptyAction}
      />
    );
  }

  /* Khung chi tiet dang mo: an cot phu de bang vua phan con lai, khong cuon ngang. */
  const shownColumns = visibleTaskColumns(columns, paneId !== null, !wideForDock);
  const has = (column: TaskColumnKey) => shownColumns.includes(column);
  const tabRowId =
    paneId !== null && flatTasks.some((task) => task.id === paneId)
      ? paneId
      : (flatTasks[0]?.id ?? null);

  const onRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, task: TaskRow) => {
    if (actions.menu.onKeyDown(event, task)) return;
    // Phim tren nut/o nhap ben trong dong giu hanh vi rieng cua chung.
    if (event.target !== event.currentTarget) return;
    const index = flatTasks.findIndex((item) => item.id === task.id);
    if (actions.onShortcut(event, task)) {
      // Xoa: dong bien mat, focus sang dong ke (hoac dong truoc neu la dong cuoi).
      const neighbor = flatTasks[index + 1] ?? flatTasks[index - 1];
      if (neighbor && /^(Delete|Backspace)$/.test(event.key))
        requestAnimationFrame(() => focusRow(neighbor.id));
      return;
    }
    const next = rowMoveIndex(event.key, index, flatTasks.length);
    if (next !== null) {
      event.preventDefault();
      const nextTask = flatTasks[next];
      if (!nextTask) return;
      focusRow(nextTask.id);
      // Khung chi tiet dang mo thi di theo dong duoc chon.
      if (paneId !== null) openCard(nextTask.id, 'docked');
      return;
    }
    if (event.key === ' ') {
      event.preventDefault();
      if (!inspector) openCard(task.id, 'drawer');
      else if (paneId === task.id) closeCard();
      else openCard(task.id, 'docked');
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      openCard(task.id, 'drawer');
      return;
    }
    if (event.key === 'Escape' && paneId === task.id) {
      event.preventDefault();
      closeCard();
    }
  };
  const selectionActive = selected.size > 0;
  const toggleOne = (id: number) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const startEdit = (task: TaskRow) => {
    setEditingId(task.id);
    setTitleDraft(task.title);
  };
  const commitEdit = (task: TaskRow) => {
    const title = titleDraft.trim();
    if (title && title !== task.title) patchTask.mutate({ id: task.id, patch: { title } });
    setEditingId(null);
  };

  return (
    <div>
      {selected.size > 0 && (
        <BulkBar
          selected={selected}
          tasks={tasks}
          onDone={() => setSelected(new Set())}
          onClear={() => setSelected(new Set())}
        />
      )}
      <div className="tr-scroll overflow-auto rounded-panel border border-tr-border bg-tr-panel shadow-sm">
        {!isWide ? (
          <div className="divide-y divide-tr-border">
            {groups.map((taskGroup) => (
              <section key={taskGroup.key}>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsed((current) => {
                      const next = new Set(current);
                      if (next.has(taskGroup.key)) next.delete(taskGroup.key);
                      else next.add(taskGroup.key);
                      return next;
                    })
                  }
                  className="sticky top-0 z-10 flex min-h-11 w-full items-center gap-2 bg-tr-surface px-3 py-2 text-left text-sm font-semibold text-tr-text"
                >
                  {collapsed.has(taskGroup.key) ? (
                    <ChevronRight size={16} />
                  ) : (
                    <ChevronDown size={16} />
                  )}
                  <span className="tr-eyebrow flex-1">{taskGroup.label}</span>
                  <span className="text-xs text-tr-muted">{taskGroup.total}</span>
                </button>
                {!collapsed.has(taskGroup.key) && (
                  <div className="divide-y divide-tr-border">
                    {taskGroup.rows.map(({ task, depth, childCount }) => (
                      <TaskCardRow
                        key={task.id}
                        task={task}
                        depth={depth}
                        childCount={childCount}
                        childrenCollapsed={collapsedParents.has(task.id)}
                        onToggleChildren={() => toggleParent(task.id)}
                        onOpen={() =>
                          selected.size > 0 ? toggleOne(task.id) : openCard(task.id, 'drawer')
                        }
                        selected={selected.has(task.id)}
                        onSelect={() => toggleOne(task.id)}
                        onComplete={() => actions.toggleDone(task)}
                        selectionMode={selected.size > 0}
                        menu={actions.menu}
                      />
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        ) : (
          <table
            aria-describedby="task-table-hint"
            className="min-w-full border-separate border-spacing-0 text-left text-sm"
          >
            <thead className="sticky top-0 z-20 bg-tr-surface">
              <tr className="text-xs font-semibold text-tr-subtle">
                <th
                  scope="col"
                  className="sticky left-0 z-30 w-11 border-b border-tr-border bg-tr-surface p-0"
                >
                  <label className="flex h-11 w-11 cursor-pointer items-center justify-center fine:h-9">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả công việc"
                      checked={selected.size === tasks.length && tasks.length > 0}
                      onChange={(event) =>
                        setSelected(
                          event.target.checked ? new Set(tasks.map((task) => task.id)) : new Set()
                        )
                      }
                      className={`h-4 w-4 cursor-pointer accent-tr-primary ${focusRing}`}
                    />
                  </label>
                </th>
                <th
                  scope="col"
                  className={`sticky left-11 z-30 w-full border-b border-tr-border bg-tr-surface px-2 py-2 ${paneId !== null ? 'min-w-44' : 'min-w-64'}`}
                >
                  Công việc
                </th>
                {has('priority') && (
                  <th scope="col" className="min-w-24 border-b border-tr-border px-2 py-2">
                    Ưu tiên
                  </th>
                )}
                {has('startDate') && (
                  <th scope="col" className="min-w-32 border-b border-tr-border px-2 py-2">
                    Bắt đầu
                  </th>
                )}
                {has('dueDate') && (
                  <th scope="col" className="min-w-32 border-b border-tr-border px-2 py-2">
                    Hạn
                  </th>
                )}
                {has('assignee') && (
                  <th
                    scope="col"
                    className={`border-b border-tr-border px-2 py-2 ${paneId !== null ? 'min-w-32' : 'min-w-40'}`}
                  >
                    Người phụ trách
                  </th>
                )}
                {has('status') && (
                  <th
                    scope="col"
                    className={`border-b border-tr-border px-2 py-2 ${paneId !== null ? 'min-w-28' : 'min-w-36'}`}
                  >
                    Trạng thái
                  </th>
                )}
                {has('customer') && (
                  <th scope="col" className="min-w-32 border-b border-tr-border px-2 py-2">
                    Khách hàng
                  </th>
                )}
                {has('project') && (
                  <th scope="col" className="min-w-40 border-b border-tr-border px-2 py-2">
                    Dự án
                  </th>
                )}
                {has('board') && (
                  <th scope="col" className="min-w-40 border-b border-tr-border px-2 py-2">
                    Luồng việc
                  </th>
                )}
                {has('progress') && (
                  <th scope="col" className="min-w-28 border-b border-tr-border px-2 py-2">
                    Tiến độ
                  </th>
                )}
                {has('creator') && (
                  <th scope="col" className="min-w-36 border-b border-tr-border px-2 py-2">
                    Người tạo
                  </th>
                )}
                {has('createdAt') && (
                  <th scope="col" className="min-w-40 border-b border-tr-border px-2 py-2">
                    Ngày tạo
                  </th>
                )}
                {has('source') && (
                  <th scope="col" className="min-w-44 border-b border-tr-border px-2 py-2">
                    Nguồn
                  </th>
                )}
              </tr>
            </thead>
            <tbody ref={bodyRef}>
              {groups.map((taskGroup) => (
                <Fragment key={taskGroup.key}>
                  <tr>
                    <td
                      colSpan={shownColumns.length + 2}
                      className="border-b border-tr-border bg-tr-surface/95 px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsed((current) => {
                            const next = new Set(current);
                            if (next.has(taskGroup.key)) next.delete(taskGroup.key);
                            else next.add(taskGroup.key);
                            return next;
                          })
                        }
                        className={`tr-eyebrow inline-flex min-h-7 items-center gap-1.5 rounded-control text-xs font-semibold text-tr-text ${focusRing}`}
                        aria-expanded={!collapsed.has(taskGroup.key)}
                      >
                        {collapsed.has(taskGroup.key) ? (
                          <ChevronRight size={14} />
                        ) : (
                          <ChevronDown size={14} />
                        )}
                        {taskGroup.label}
                        <span className="font-normal text-tr-muted">{taskGroup.total}</span>
                      </button>
                    </td>
                  </tr>
                  {!collapsed.has(taskGroup.key) &&
                    taskGroup.rows.map(({ task, depth, childCount }) => {
                      const rowSelected = task.id === paneId;
                      const stickyBg = rowSelected
                        ? SELECTED_CELL
                        : `${depth > 0 ? 'bg-[color-mix(in_srgb,var(--tr-panel),var(--tr-text)_9%)]' : 'bg-tr-panel'} group-hover:bg-tr-hover`;
                      return (
                        <tr
                          key={task.id}
                          data-task-id={task.id}
                          tabIndex={task.id === tabRowId ? 0 : -1}
                          aria-selected={rowSelected}
                          onKeyDown={(event) => onRowKeyDown(event, task)}
                          onContextMenu={(event) => actions.menu.onContextMenu(event, task)}
                          className={`group h-11 outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--tr-primary)] ${
                            rowSelected
                              ? 'bg-tr-primary/10'
                              : `hover:bg-tr-hover ${depth > 0 ? 'bg-[color-mix(in_srgb,var(--tr-panel),var(--tr-text)_9%)]' : ''}`
                          }`}
                        >
                          {/* Vach chinh ben trai (dong dang xem) + vong focus cua DONG ve tren o
                            dau: o dinh `sticky` co nen duc nen che outline cua <tr>. */}
                          <td
                            className={`sticky left-0 z-10 border-b border-tr-border ${stickyBg} p-0 ${rowSelected ? 'shadow-[inset_3px_0_0_var(--tr-primary)]' : ''} group-focus-visible:shadow-[inset_3px_0_0_var(--tr-primary),inset_0_2px_0_var(--tr-primary),inset_0_-2px_0_var(--tr-primary)]`}
                          >
                            {/* O chon hang loat (VUONG) chi hien khi re chuot/focus vao dong hoac
                              khi da chon it nhat mot dong — truoc day no nam sat o "hoan
                              thanh" va hai o trong y het nhau. `hoverable:`: thiet bi cam ung
                              khong co hover nen o van hien thuong truc. Dung opacity (khong
                              `invisible`) de van Tab toi duoc. */}
                            <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
                              <input
                                type="checkbox"
                                checked={selected.has(task.id)}
                                onChange={() => toggleOne(task.id)}
                                aria-label={`${t.tasksWorkspace.selectTask} ${task.title}`}
                                className={`h-4 w-4 cursor-pointer accent-tr-primary ${focusRing} ${selectionActive ? '' : revealOnRowHover}`}
                              />
                            </label>
                          </td>
                          <td
                            className={`sticky left-11 z-10 border-b border-tr-border ${depth > 0 ? 'border-l-2 border-l-tr-primary/40' : ''} ${stickyBg} pr-1 pl-0 group-focus-visible:shadow-[inset_0_2px_0_var(--tr-primary),inset_0_-2px_0_var(--tr-primary)]`}
                          >
                            {/* w-0 + min-w-full: o tieu de khong day be rong toi thieu cua bang
                              theo do dai chu (truncate van giu min-content = ca dong), nen cot
                              chi chiem phan con lai va bang khong tran ngang o 1440px. */}
                            <div
                              className="flex w-0 min-w-full items-center gap-0.5"
                              style={{ paddingLeft: depth * 24 }}
                            >
                              {childCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => toggleParent(task.id)}
                                  aria-expanded={!collapsedParents.has(task.id)}
                                  aria-label={`${collapsedParents.has(task.id) ? 'Mở' : 'Thu gọn'} việc con của ${task.title}`}
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-tr-muted hover:bg-tr-hover-strong ${focusRing}`}
                                >
                                  {collapsedParents.has(task.id) ? (
                                    <ChevronRight size={14} />
                                  ) : (
                                    <ChevronDown size={14} />
                                  )}
                                </button>
                              ) : (
                                <span className="w-6 shrink-0" aria-hidden="true" />
                              )}
                              <CompleteCheck
                                done={Boolean(task.is_done)}
                                title={task.title}
                                onChange={(is_done) =>
                                  patchTask.mutate({ id: task.id, patch: { is_done } })
                                }
                              />
                              {editingId === task.id ? (
                                <input
                                  autoFocus
                                  value={titleDraft}
                                  onChange={(event) => setTitleDraft(event.target.value)}
                                  onBlur={() => commitEdit(task)}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter') event.currentTarget.blur();
                                    if (event.key === 'Escape') setEditingId(null);
                                  }}
                                  className="h-8 min-w-0 flex-1 rounded-control border-2 border-tr-primary bg-tr-panel px-2 outline-none"
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openCard(task.id, inspector ? 'docked' : 'drawer')}
                                  aria-expanded={inspector ? rowSelected : undefined}
                                  className={`line-clamp-2 min-w-0 flex-1 rounded-control px-1 py-1 text-left break-words ${depth > 0 ? 'text-xs' : 'font-medium'} ${task.is_done ? 'text-tr-muted line-through' : 'text-tr-text'} hover:text-tr-primary ${focusRing}`}
                                  title={task.title}
                                >
                                  {task.parent_id ? (
                                    <span className="mr-2 text-tr-muted">↳</span>
                                  ) : null}
                                  {task.title}
                                  {childCount > 0 && (
                                    <span className="ml-2 text-xs font-normal text-tr-muted">
                                      ({childCount} việc con)
                                    </span>
                                  )}
                                </button>
                              )}
                              {/* Con mat la nut THEO DOI (nhan thong bao khi viec doi), khong phai
                                "an/rieng tu". Truoc day moi dong deu hien con mat gach cheo
                                (= chua theo doi) ma khong giai thich. Gio: dang theo doi thi
                                hien con mat mau chinh thuong truc; chua thi chi hien khi re
                                chuot/focus vao dong. */}
                              <button
                                type="button"
                                onClick={() =>
                                  watchTask.mutate({ id: task.id, watching: !task.is_watching })
                                }
                                className={`flex h-11 w-9 shrink-0 items-center justify-center rounded-control hover:bg-tr-hover-strong fine:h-7 fine:w-7 ${focusRing} ${task.is_watching ? 'text-tr-primary' : `text-tr-muted hover:text-tr-primary ${revealOnRowHover}`}`}
                                aria-label={`${task.is_watching ? t.tasksWorkspace.unwatch : t.tasksWorkspace.watch} ${task.title}`}
                                title={
                                  task.is_watching
                                    ? t.tasksWorkspace.watchingHint
                                    : t.tasksWorkspace.watchHint
                                }
                              >
                                <Eye size={16} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(task)}
                                aria-label={`Đổi tên ${task.title}`}
                                title="Đổi tên"
                                className={`flex h-11 w-9 shrink-0 items-center justify-center rounded-control text-tr-muted hover:bg-tr-hover-strong fine:h-7 fine:w-7 ${focusRing} ${revealOnRowHover}`}
                              >
                                <Pencil size={14} aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                          {has('priority') && (
                            <td className="border-b border-tr-border px-2">
                              <PrioritySelect
                                value={task.priority}
                                taskTitle={task.title}
                                onChange={(priority) =>
                                  patchTask.mutate({ id: task.id, patch: { priority } })
                                }
                              />
                            </td>
                          )}
                          {has('startDate') && (
                            <td className="border-b border-tr-border px-2">
                              <InlineDate
                                value={task.start_date}
                                onChange={(start_date) =>
                                  patchTask.mutate({ id: task.id, patch: { start_date } })
                                }
                              />
                            </td>
                          )}
                          {has('dueDate') && (
                            <td className="border-b border-tr-border px-2">
                              <SmartDeadline
                                value={task.due_date}
                                isDone={Boolean(task.is_done)}
                                taskTitle={task.title}
                                onChange={(due_date) =>
                                  patchTask.mutate({ id: task.id, patch: { due_date } })
                                }
                              />
                            </td>
                          )}
                          {has('assignee') && (
                            <td className="border-b border-tr-border px-2">
                              <AssigneeSelect
                                value={task.assignee_contact_id}
                                taskTitle={task.title}
                                onChange={(assignee_contact_id) =>
                                  patchTask.mutate({ id: task.id, patch: { assignee_contact_id } })
                                }
                              />
                            </td>
                          )}
                          {has('status') && (
                            <td className="border-b border-tr-border px-2">
                              <CardStatusSelect
                                value={statusKeyOf(task)}
                                taskTitle={task.title}
                                onChange={(status) =>
                                  patchTask.mutate({ id: task.id, patch: { status } })
                                }
                              />
                            </td>
                          )}
                          {has('customer') && (
                            <td
                              className="border-b border-tr-border px-2 text-xs text-tr-subtle"
                              title={task.customer_name ?? ''}
                            >
                              <span className={CELL_TRUNCATE}>{task.customer_name ?? '—'}</span>
                            </td>
                          )}
                          {has('project') && (
                            <td className="border-b border-tr-border px-2 text-xs text-tr-subtle">
                              <span className={CELL_TRUNCATE}>{task.project_name ?? '—'}</span>
                            </td>
                          )}
                          {has('board') && (
                            <td className="border-b border-tr-border px-2 text-xs text-tr-subtle">
                              <span className={CELL_TRUNCATE}>{task.board_name}</span>
                            </td>
                          )}
                          {has('progress') && (
                            <td className="border-b border-tr-border px-2">
                              <ProgressCell task={task} />
                            </td>
                          )}
                          {has('creator') && (
                            <td className="border-b border-tr-border px-2 text-xs text-tr-subtle">
                              {task.creator_name ?? '—'}
                            </td>
                          )}
                          {has('createdAt') && (
                            <td className="border-b border-tr-border px-2 text-xs text-tr-subtle">
                              {dateLabel(task.created_at)}
                            </td>
                          )}
                          {has('source') && (
                            <td className="border-b border-tr-border px-2 text-xs text-tr-subtle">
                              <span className={CELL_TRUNCATE}>
                                {task.project_name
                                  ? `Dự án · ${task.project_name}`
                                  : `Luồng việc · ${task.board_name}`}
                              </span>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <span id="task-table-hint" className="sr-only">
        {t.tasksInspector.keyboardHint}
      </span>
      {actions.contextMenu}
      {hiddenRows > 0 ? (
        <LoadMoreSentinel
          hasMore
          loading={false}
          progress={renderLimit}
          onLoadMore={renderMore}
          label={`Hiện thêm ${Math.min(hiddenRows, RENDER_STEP)} việc (còn ${hiddenRows})`}
        />
      ) : shownRows > 0 ? (
        /* Moi nhom deu dang thu gon thi chua can tai them gi. */
        footer
      ) : null}
    </div>
  );
}
