import { useCallback, useState, type KeyboardEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Link2,
  PanelRightOpen,
  Trash2,
} from 'lucide-react';
import { api } from '../../api/client';
import { PRIORITY_ORDER, t } from '../../i18n/vi';
import { copyAppLink } from '../../lib/copyLink';
import { IS_APPLE, shortcutHint } from '../../lib/platform';
import { invalidateCardViews } from '../../lib/queryKeys';
import { undoableDelete } from '../../lib/undo';
import { useUiStore } from '../../stores/uiStore';
import type { TaskRow } from '../../types';
import { ContextMenu, useContextMenu, type ContextMenuEntry } from '../common/ContextMenu';
import {
  duePresetDate,
  matchesDuePreset,
  taskLink,
  taskRowShortcut,
  type DuePreset,
} from './taskRowActions';

/** Goi y phim tat hien trong menu (chi de nhin). */
export const TASK_SHORTCUTS = {
  open: '↵',
  pane: 'Space',
  toggleDone: shortcutHint('↵'),
  copyLink: shortcutHint('L'),
  remove: IS_APPLE ? '⌫' : 'Delete',
} as const;

const DUE_PRESETS: { preset: DuePreset; label: string }[] = [
  { preset: 'today', label: t.tasksInspector.dueToday },
  { preset: 'tomorrow', label: t.tasksInspector.dueTomorrow },
  { preset: 'nextWeek', label: t.tasksInspector.dueNextWeek },
  { preset: 'none', label: t.tasksInspector.dueNone },
];

/**
 * Thao tac dung chung cho dong (Danh sách) va the (Kanban) cong viec: menu chuot
 * phai, phim tat khi dong dang focus, xoa co hoan tac. Mot hook cho ca bang.
 *
 * `inspector`: che do khung chi tiet dang bat (>= 1280px) — them muc "Mở trong
 * khung chi tiết".
 */
export function useTaskRowActions({ inspector }: { inspector: boolean }) {
  const queryClient = useQueryClient();
  const menu = useContextMenu<TaskRow>();
  /* Viec vua xoa an ngay khoi giao dien; API chi goi khi het gio hoan tac. Xoa
     xong thi giu id trong tap (danh sach tai lai se khong con viec do nua). */
  const [pendingDelete, setPendingDelete] = useState<ReadonlySet<number>>(new Set());

  const patchTask = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: Record<string, unknown> }) =>
      api.patch(`/api/cards/${id}`, patch),
    onSuccess: () => invalidateCardViews(queryClient),
  });
  const watchTask = useMutation({
    mutationFn: ({ id, watching }: { id: number; watching: boolean }) =>
      api.put(`/api/cards/${id}/watch`, { watching }),
    onSuccess: () => invalidateCardViews(queryClient),
  });

  const unhide = useCallback(
    (id: number) =>
      setPendingDelete((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      }),
    []
  );

  const open = useCallback((task: TaskRow, where: 'drawer' | 'docked' = 'drawer') => {
    useUiStore.getState().openCard(task.id, where);
  }, []);

  const toggleDone = useCallback(
    (task: TaskRow) => patchTask.mutate({ id: task.id, patch: { is_done: !task.is_done } }),
    [patchTask]
  );

  const copyLink = useCallback((task: TaskRow) => void copyAppLink(taskLink(task.id)), []);

  const remove = useCallback(
    (task: TaskRow) => {
      const ui = useUiStore.getState();
      if (ui.openCardId === task.id) ui.closeCard();
      setPendingDelete((current) => new Set(current).add(task.id));
      undoableDelete({
        message: t.tasksInspector.removed(task.title, task.subtask_total ?? 0),
        /* Goi API truc tiep (khong qua useMutation): trang co the da roi di khi
           het gio hoan tac, mutation cua component da go khi do. */
        commit: () => {
          api
            .del(`/api/cards/${task.id}`)
            .then(() => invalidateCardViews(queryClient))
            .catch((error: unknown) => {
              unhide(task.id);
              useUiStore
                .getState()
                .pushToast(error instanceof Error ? error.message : 'Đã xảy ra lỗi');
            });
        },
        revert: () => unhide(task.id),
      });
    },
    [queryClient, unhide]
  );

  /** Phim tat tren dong/the dang focus. Tra ve true neu da xu ly. */
  const onShortcut = useCallback(
    (event: KeyboardEvent<HTMLElement>, task: TaskRow): boolean => {
      const action = taskRowShortcut(event);
      if (!action) return false;
      event.preventDefault();
      event.stopPropagation();
      if (action === 'copyLink') copyLink(task);
      else if (action === 'toggleDone') toggleDone(task);
      else remove(task);
      return true;
    },
    [copyLink, toggleDone, remove]
  );

  const entries = (task: TaskRow): ContextMenuEntry[] => [
    {
      label: t.tasksInspector.open,
      icon: ArrowUpRight,
      shortcut: TASK_SHORTCUTS.open,
      onSelect: () => open(task, 'drawer'),
    },
    ...(inspector
      ? [
          {
            label: t.tasksInspector.openInPane,
            icon: PanelRightOpen,
            shortcut: TASK_SHORTCUTS.pane,
            onSelect: () => open(task, 'docked'),
          },
        ]
      : []),
    {
      label: task.is_done ? t.tasksInspector.uncomplete : t.tasksInspector.complete,
      icon: task.is_done ? Circle : CheckCircle2,
      shortcut: TASK_SHORTCUTS.toggleDone,
      onSelect: () => toggleDone(task),
    },
    { type: 'separator' },
    {
      type: 'group',
      label: t.tasksInspector.priority,
      items: PRIORITY_ORDER.map((priority) => ({
        label: t.priority[priority],
        checked: task.priority === priority,
        onSelect: () => {
          if (task.priority !== priority) patchTask.mutate({ id: task.id, patch: { priority } });
        },
      })),
    },
    {
      type: 'group',
      label: t.tasksInspector.due,
      items: DUE_PRESETS.map(({ preset, label }) => ({
        label,
        icon: preset === 'none' ? undefined : CalendarDays,
        disabled: preset === 'none' && !task.due_date,
        onSelect: () => {
          if (matchesDuePreset(task.due_date, preset)) return;
          patchTask.mutate({ id: task.id, patch: { due_date: duePresetDate(preset) } });
        },
      })),
    },
    { type: 'separator' },
    {
      label: task.is_watching ? t.tasksWorkspace.unwatch : t.tasksWorkspace.watch,
      icon: task.is_watching ? EyeOff : Eye,
      onSelect: () => watchTask.mutate({ id: task.id, watching: !task.is_watching }),
    },
    {
      label: t.contextMenu.copyLink,
      icon: Link2,
      shortcut: TASK_SHORTCUTS.copyLink,
      onSelect: () => copyLink(task),
    },
    { type: 'separator' },
    {
      label: t.tasksInspector.remove,
      icon: Trash2,
      danger: true,
      shortcut: TASK_SHORTCUTS.remove,
      onSelect: () => remove(task),
    },
  ];

  const contextMenu = (
    <ContextMenu
      state={menu.state}
      onClose={menu.close}
      label={menu.state ? t.contextMenu.actionsFor(menu.state.payload.title) : ''}
      items={entries}
    />
  );

  return {
    menu,
    pendingDelete,
    patchTask,
    watchTask,
    open,
    toggleDone,
    copyLink,
    remove,
    onShortcut,
    contextMenu,
  };
}
