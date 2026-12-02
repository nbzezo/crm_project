import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Columns3,
  CornerDownRight,
  Plus,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { Combobox } from '../common/Combobox';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyState, InlineDate, focusRing } from '../common/ui';
import { t } from '../../i18n/vi';
import { invalidateCardViews } from '../../lib/queryKeys';
import { undoableDelete } from '../../lib/undo';
import { MD_QUERY, useMediaQuery } from '../../lib/useMediaQuery';
import { useUiStore } from '../../stores/uiStore';
import type { Customer, Label, TaskRow } from '../../types';
import {
  LabelTags,
  PrioritySelect,
  SmartDeadline,
  StatusSelect,
  TaskRowActions,
  useTaskBoardLists,
} from './TaskPresentation';
import { AssigneeSelect } from './AssigneePicker';
import { CardStatusSelect } from './CardStatusControl';
import { statusKeyOf } from '../../lib/taskStatuses';
import { TaskCardRow } from './TaskCardRow';

interface TaskColumns {
  priority?: boolean;
  startDate?: boolean;
  dueDate?: boolean;
  assignee?: boolean;
  customer?: boolean;
  board?: boolean;
  labels?: boolean;
}

const ALL_COLUMNS: Required<TaskColumns> = {
  priority: true,
  startDate: true,
  dueDate: true,
  assignee: true,
  customer: true,
  board: true,
  labels: true,
};

/** Header va row bat buoc dung chung template nay de khong lech cot khi doi breakpoint. */
const TASK_TREE_DETAIL_GRID =
  'grid-cols-[auto_auto_minmax(180px,1fr)_100px_110px_132px_140px_130px_140px_80px] lg:grid-cols-[auto_auto_minmax(200px,1fr)_100px_110px_132px_140px_150px_150px_130px_180px_80px]';
const TASK_TREE_COMPACT_GRID =
  'grid-cols-[auto_auto_minmax(220px,1fr)_100px_132px_140px_130px_80px]';

/** Gom danh sách phẳng thành cây cha – con (tối đa 1 cấp). */
export function buildTree(tasks: TaskRow[]): { task: TaskRow; children: TaskRow[] }[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const childrenOf = new Map<number, TaskRow[]>();
  const roots: TaskRow[] = [];

  for (const task of tasks) {
    // Việc con có cha nằm ngoài bộ lọc thì hiển thị như việc gốc để không bị mất
    if (task.parent_id && byId.has(task.parent_id)) {
      const list = childrenOf.get(task.parent_id) ?? [];
      list.push(task);
      childrenOf.set(task.parent_id, list);
    } else {
      roots.push(task);
    }
  }
  return roots.map((task) => ({ task, children: childrenOf.get(task.id) ?? [] }));
}

export function TaskTree({
  tasks,
  columns = ALL_COLUMNS,
  emptyMessage = 'Không có công việc nào.',
  emptyHint,
  emptyAction,
  onChanged,
}: {
  tasks: TaskRow[];
  columns?: TaskColumns;
  emptyMessage?: string;
  emptyHint?: string;
  emptyAction?: React.ReactNode;
  onChanged?: () => void;
}) {
  const isWide = useMediaQuery(MD_QUERY);
  const queryClient = useQueryClient();
  const openCard = useUiStore((s) => s.openCard);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [addingUnder, setAddingUnder] = useState<number | null>(null);
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [deleteTask, setDeleteTask] = useState<TaskRow | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  /** Dong dang cho het gio hoan tac — an khoi cay nhung chua goi API xoa. */
  const [pendingDelete, setPendingDelete] = useState<Set<number>>(new Set());

  const cols = { ...ALL_COLUMNS, ...columns };
  const visibleCols = {
    ...cols,
    startDate: cols.startDate && showDetails,
    customer: cols.customer && showDetails,
    board: cols.board && showDetails,
    labels: cols.labels && showDetails,
  };
  const gridTemplate = showDetails ? TASK_TREE_DETAIL_GRID : TASK_TREE_COMPACT_GRID;
  const visibleTasks = useMemo(
    () => (pendingDelete.size === 0 ? tasks : tasks.filter((task) => !pendingDelete.has(task.id))),
    [tasks, pendingDelete]
  );
  const tree = useMemo(() => buildTree(visibleTasks), [visibleTasks]);
  const listsByBoard = useTaskBoardLists(visibleTasks);

  const { data: customers = [] } = useQuery({
    queryKey: ['customers', 'select'],
    queryFn: () => api.get<Customer[]>('/api/customers?fields=basic'),
    staleTime: 60_000,
    enabled: visibleCols.customer,
  });
  const { data: labels = [] } = useQuery({
    queryKey: ['labels'],
    queryFn: () => api.get<Label[]>('/api/labels'),
    staleTime: 5 * 60_000,
    enabled: visibleCols.labels,
  });

  const refresh = () => {
    invalidateCardViews(queryClient);
    void queryClient.invalidateQueries({ queryKey: ['customer'] });
    onChanged?.();
  };

  const update = useMutation({
    mutationFn: (vars: { id: number; patch: Record<string, unknown> }) =>
      api.patch(`/api/cards/${vars.id}`, vars.patch),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.del(`/api/cards/${id}`),
    onSuccess: refresh,
  });

  const addSubtask = useMutation({
    mutationFn: (vars: { parentId: number; title: string }) =>
      api.post('/api/cards', { parent_id: vars.parentId, title: vars.title }),
    onSuccess: (_data, vars) => {
      refresh();
      setExpanded((prev) => new Set(prev).add(vars.parentId));
      setSubtaskDraft('');
    },
  });

  const toggleExpand = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const commitTitle = (task: TaskRow) => {
    const value = titleDraft.trim();
    if (value && value !== task.title) update.mutate({ id: task.id, patch: { title: value } });
    setEditingId(null);
  };

  const startTitleEdit = (task: TaskRow) => {
    setEditingId(task.id);
    setTitleDraft(task.title);
  };

  const startAddingSubtask = (taskId: number) => {
    setAddingUnder(taskId);
    setSubtaskDraft('');
    setExpanded((previous) => new Set(previous).add(taskId));
  };

  if (visibleTasks.length === 0) {
    return <EmptyState message={emptyMessage} hint={emptyHint} action={emptyAction} />;
  }

  const renderRow = (task: TaskRow, isChild: boolean, childCount: number) => {
    const isOpen = expanded.has(task.id);
    return (
      <div
        key={task.id}
        className={`group grid min-h-12 ${gridTemplate} items-center gap-2 px-3 py-1.5 transition hover:bg-tr-hover ${
          isChild ? 'bg-tr-hover/40' : ''
        }`}
      >
        {/* Nút mở / thu việc con */}
        <span className={isChild ? 'pl-4' : ''}>
          {!isChild ? (
            childCount > 0 ? (
              <button
                type="button"
                onClick={() => toggleExpand(task.id)}
                className="shrink-0 rounded-control p-0.5 text-tr-muted transition hover:bg-tr-hover-strong hover:text-tr-text focus-visible:outline-2 focus-visible:outline-tr-primary"
                title={isOpen ? 'Thu gọn việc con' : 'Xem việc con'}
                aria-expanded={isOpen}
              >
                {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
            ) : (
              <span className="block w-5" />
            )
          ) : (
            <CornerDownRight size={14} className="shrink-0 text-tr-muted" />
          )}
        </span>

        <label
          className="-mx-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-control transition hover:bg-tr-hover-strong"
          title={task.is_done ? 'Đánh dấu chưa hoàn thành' : 'Đánh dấu hoàn thành'}
        >
          <input
            type="checkbox"
            checked={!!task.is_done}
            onChange={(e) => update.mutate({ id: task.id, patch: { is_done: e.target.checked } })}
            aria-label={`${task.is_done ? 'Đánh dấu chưa hoàn thành' : 'Đánh dấu hoàn thành'}: ${task.title}`}
            className={`h-4 w-4 shrink-0 cursor-pointer rounded-compact border-tr-border accent-tr-primary ${focusRing}`}
          />
        </label>

        {/* Tiêu đề — bấm để sửa tại chỗ */}
        <div className="min-w-0">
          {editingId === task.id ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => commitTitle(task)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') setEditingId(null);
              }}
              className="w-full rounded-control border-2 border-tr-primary bg-tr-panel px-1.5 py-0.5 text-sm text-tr-text outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => openCard(task.id, 'drawer')}
              className={`block w-full truncate rounded-control px-1.5 py-0.5 text-left text-sm font-semibold ${
                task.is_done ? 'text-tr-muted line-through' : 'text-tr-text'
              } hover:text-tr-primary hover:underline focus-visible:outline-2 focus-visible:outline-tr-primary`}
              title={task.title}
            >
              {task.title}
              {childCount > 0 && (
                <span className="ml-2 rounded-compact bg-tr-hover-strong px-1.5 py-0.5 text-xs text-tr-subtle">
                  {task.subtask_done ?? 0}/{childCount}
                </span>
              )}
            </button>
          )}
          <span
            className="block truncate px-1.5 text-xs text-tr-subtle"
            title={`Khách hàng: ${task.customer_name ?? 'Chưa gắn'} · Luồng việc: ${task.board_name} · Cột: ${task.list_name}`}
          >
            Khách hàng: {task.customer_name ?? 'Chưa gắn'} · Luồng việc: {task.board_name}
          </span>
        </div>

        {visibleCols.priority && (
          <PrioritySelect
            value={task.priority}
            taskTitle={task.title}
            onChange={(priority) => update.mutate({ id: task.id, patch: { priority } })}
          />
        )}

        {visibleCols.startDate && (
          <div className="w-24 shrink-0">
            <InlineDate
              value={task.start_date}
              onChange={(v) => update.mutate({ id: task.id, patch: { start_date: v } })}
            />
          </div>
        )}

        {visibleCols.dueDate && (
          <div>
            <SmartDeadline
              value={task.due_date}
              isDone={Boolean(task.is_done)}
              taskTitle={task.title}
              onChange={(dueDate) => update.mutate({ id: task.id, patch: { due_date: dueDate } })}
            />
          </div>
        )}

        {visibleCols.assignee && (
          <AssigneeSelect
            value={task.assignee_contact_id ?? null}
            taskTitle={task.title}
            onChange={(assigneeContactId) =>
              update.mutate({ id: task.id, patch: { assignee_contact_id: assigneeContactId } })
            }
          />
        )}

        {showDetails && (
          <div className="hidden w-36 lg:block">
            {cols.customer && (
              <Combobox
                value={task.customer_id ?? ''}
                onChange={(v) =>
                  update.mutate({
                    id: task.id,
                    patch: { customer_id: v === '' ? null : v },
                  })
                }
                options={customers.map((c) => ({ id: c.id, label: c.name }))}
                placeholder="— khách hàng —"
                searchPlaceholder="Tìm khách hàng…"
                emptyText="Không tìm thấy khách hàng."
                ariaLabel={`Khách hàng: ${task.title}`}
                triggerClassName="flex w-full items-center justify-between gap-1 truncate rounded-control border border-transparent bg-transparent px-1 py-0.5 text-xs text-tr-subtle outline-none transition hover:border-tr-border focus-visible:border-tr-primary"
              />
            )}
          </div>
        )}

        {showDetails && (
          <span className="hidden truncate text-xs text-tr-muted lg:block" title={task.board_name}>
            {cols.board ? task.board_name : ''}
          </span>
        )}

        <CardStatusSelect
          value={statusKeyOf(task)}
          taskTitle={task.title}
          onChange={(status) => update.mutate({ id: task.id, patch: { status } })}
        />

        {showDetails && (
          <span className="flex min-w-0 items-center gap-1.5">
            <StatusSelect
              task={task}
              lists={listsByBoard.get(task.board_id) ?? []}
              onChange={(listId) => update.mutate({ id: task.id, patch: { list_id: listId } })}
            />
            {visibleCols.labels && (
              <span className="hidden min-w-0 lg:block">
                <LabelTags
                  labels={(task.label_ids ?? [])
                    .map((labelId) => labels.find((label) => label.id === labelId))
                    .filter((label): label is Label => Boolean(label))}
                  limit={1}
                />
              </span>
            )}
          </span>
        )}

        <div className="opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          <TaskRowActions
            task={task}
            onOpen={() => openCard(task.id, 'drawer')}
            onToggleDone={() => update.mutate({ id: task.id, patch: { is_done: !task.is_done } })}
            onDelete={() => setDeleteTask(task)}
            onEditTitle={() => startTitleEdit(task)}
            onAddSubtask={isChild ? undefined : () => startAddingSubtask(task.id)}
          />
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="mb-2 flex min-h-9 flex-wrap items-center justify-between gap-2">
        {tree.some((item) => item.children.length > 0) ? (
          <span className="text-xs text-tr-muted">Dùng mũi tên để mở hoặc thu gọn việc con.</span>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => setShowDetails((value) => !value)}
          aria-pressed={showDetails}
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-control border border-tr-border bg-tr-panel px-2.5 py-1.5 text-xs font-medium text-tr-subtle shadow-sm transition hover:bg-tr-hover hover:text-tr-text ${focusRing}`}
        >
          <Columns3 size={14} aria-hidden="true" />
          {showDetails ? 'Ẩn cột chi tiết' : 'Cột chi tiết'}
        </button>
      </div>
      {!isWide ? (
        <div className="rounded-panel border border-tr-border bg-tr-panel shadow-sm">
          {tree.map(({ task, children }) => (
            <div key={task.id}>
              <div className="flex items-center">
                {children.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpanded((current) => {
                        const next = new Set(current);
                        if (next.has(task.id)) next.delete(task.id);
                        else next.add(task.id);
                        return next;
                      })
                    }
                    aria-label={`${expanded.has(task.id) ? 'Thu gọn' : 'Mở'} việc con của ${task.title}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center text-tr-muted"
                  >
                    {expanded.has(task.id) ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </button>
                )}
                <div className="min-w-0 flex-1">
                  <TaskCardRow task={task} onOpen={() => openCard(task.id, 'drawer')} />
                </div>
              </div>
              {expanded.has(task.id) &&
                children.map((child) => (
                  <div key={child.id} className="pl-4">
                    <TaskCardRow task={child} onOpen={() => openCard(child.id, 'drawer')} />
                  </div>
                ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="tr-scroll overflow-x-auto rounded-panel border border-tr-border bg-tr-panel shadow-sm">
          <div className={showDetails ? 'min-w-[1000px] lg:min-w-[1390px]' : 'min-w-[900px]'}>
            <div
              className={`sticky top-0 z-10 grid ${gridTemplate} items-center gap-2 border-b border-tr-border bg-tr-surface px-3 py-2 text-xs font-semibold text-tr-subtle`}
            >
              <span className="w-5" />
              {/* Khong dat `sr-only` truc tiep tren grid item: class nay dung position:absolute,
                lam mat cot checkbox va day toan bo header sang trai. */}
              <span
                className="flex w-4 items-center justify-center text-tr-muted"
                title="Đánh dấu hoàn thành"
              >
                <CheckCircle2 size={14} aria-hidden="true" />
                <span className="sr-only">Hoàn thành</span>
              </span>
              <span>Công việc</span>
              {visibleCols.priority && <span>Ưu tiên</span>}
              {visibleCols.startDate && <span>Bắt đầu</span>}
              {visibleCols.dueDate && <span>Hạn hoàn thành</span>}
              {visibleCols.assignee && <span>Người phụ trách</span>}
              {showDetails && (
                <span className="hidden lg:block">{cols.customer ? 'Khách hàng' : ''}</span>
              )}
              {showDetails && (
                <span className="hidden lg:block">{cols.board ? 'Luồng việc' : ''}</span>
              )}
              <span>Trạng thái</span>
              {showDetails && <span>Danh sách / Nhãn</span>}
              <span className="text-right">Thao tác</span>
            </div>
            <div className="divide-y divide-tr-border">
              {tree.map(({ task, children }) => (
                <div key={task.id}>
                  {renderRow(task, false, children.length)}

                  {expanded.has(task.id) && (
                    <div className="border-t border-tr-border">
                      {children.map((child) => renderRow(child, true, 0))}

                      {addingUnder === task.id ? (
                        <div className="flex items-center gap-2 py-2 pr-3 pl-12">
                          <CornerDownRight size={14} className="shrink-0 text-tr-muted" />
                          <input
                            autoFocus
                            value={subtaskDraft}
                            placeholder="Tên việc con…"
                            onChange={(e) => setSubtaskDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && subtaskDraft.trim())
                                addSubtask.mutate({
                                  parentId: task.id,
                                  title: subtaskDraft.trim(),
                                });
                              if (e.key === 'Escape') setAddingUnder(null);
                            }}
                            className="flex-1 rounded-control border-2 border-tr-primary bg-tr-panel px-2 py-1 text-sm text-tr-text outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              subtaskDraft.trim() &&
                              addSubtask.mutate({ parentId: task.id, title: subtaskDraft.trim() })
                            }
                            className="rounded-control bg-tr-primary px-2.5 py-1 text-xs font-medium text-tr-on-primary"
                          >
                            {t.common.add}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddingUnder(null)}
                            className="rounded-control p-1 text-tr-muted hover:bg-tr-hover"
                            aria-label={t.common.cancel}
                          >
                            <X size={16} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startAddingSubtask(task.id)}
                          className="flex w-full items-center gap-1.5 py-1.5 pl-12 text-xs text-tr-muted transition hover:bg-tr-hover hover:text-tr-text"
                        >
                          <Plus size={14} /> Thêm việc con
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteTask !== null}
        message={
          (deleteTask?.subtask_total ?? 0) > 0
            ? `Xóa "${deleteTask?.title}" sẽ xóa cả ${deleteTask?.subtask_total} việc con bên trong.`
            : `Xóa công việc "${deleteTask?.title}"?`
        }
        onCancel={() => setDeleteTask(null)}
        onConfirm={() => {
          const target = deleteTask;
          setDeleteTask(null);
          if (!target) return;
          // An dong ngay, chi goi DELETE khi het gio hoan tac.
          setPendingDelete((prev) => new Set(prev).add(target.id));
          undoableDelete({
            message: `Đã xóa “${target.title}”`,
            commit: () => remove.mutate(target.id),
            revert: () =>
              setPendingDelete((prev) => {
                const next = new Set(prev);
                next.delete(target.id);
                return next;
              }),
          });
        }}
      />
    </>
  );
}
