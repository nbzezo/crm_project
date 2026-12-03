import { create } from 'zustand';
import {
  Building2,
  ListTodo,
  Sparkles,
  Target,
  Timer,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useUiStore } from '../../stores/uiStore';
import { shortcutHint } from '../../lib/platform';
import type { PermissionKey } from '../../lib/permissions';
import { ASSISTANT_SHORTCUT, useCanOpenAssistant } from './AssistantLauncher';

/**
 * Nguon duy nhat cho cac hanh dong "Tao nhanh": menu cua nut "Tạo" tren thanh
 * tren (desktop), bottom sheet cua tab "Tạo" (dien thoai) va nhom "Lệnh" trong
 * Ctrl/⌘+K (SearchBox) deu doc tu day — them/bot mot muc chi sua mot cho.
 *
 * Ba bieu mau nang (Co hoi, Khach hang, chon mau Trang tai lieu) mount mot lan o
 * QuickCreateFab (App.tsx); noi khac chi bat chung qua store nho duoi day.
 */
export type QuickCreateDialog = 'deal' | 'customer' | 'template' | null;

export const useQuickCreateDialog = create<{
  dialog: QuickCreateDialog;
  setDialog: (dialog: QuickCreateDialog) => void;
}>((set) => ({
  dialog: null,
  setDialog: (dialog) => set({ dialog }),
}));

export interface QuickCreateAction {
  id: 'deal' | 'customer' | 'quickTask' | 'task' | 'quickNote' | 'assistant' | 'template';
  /** Nhom trong menu desktop. */
  group: 'sales' | 'work';
  /** Nhan trong menu desktop. */
  label: string;
  /** Nhan ngan trong bottom sheet dien thoai (o luoi 3 cot). */
  mobileLabel: string;
  /** Nhan dang dong tu trong bang lenh Ctrl/⌘+K. */
  command: string;
  /** Tu khoa phu de tim trong bang lenh (khong dau van khop). */
  keywords?: string;
  icon: LucideIcon;
  /** Phim tat da ton tai — hien ra de nguoi dung khoi phai tu mo. */
  shortcut?: string;
  /** Chi hien trong bottom sheet dien thoai: desktop da co nut rieng (✨). */
  mobileOnly?: boolean;
  /** Quyen can co de hien muc trong bang lenh. */
  permission?: PermissionKey;
  run: () => void;
}

export function useQuickCreateActions(): QuickCreateAction[] {
  const openTaskComposer = useUiStore((s) => s.openTaskComposer);
  const openQuickNotesBoard = useUiStore((s) => s.openQuickNotesBoard);
  const setQuickAddOpen = useUiStore((s) => s.setQuickAddOpen);
  const setAssistantPanelOpen = useUiStore((s) => s.setAssistantPanelOpen);
  const setDialog = useQuickCreateDialog((s) => s.setDialog);
  const canOpenAssistant = useCanOpenAssistant();

  const actions: QuickCreateAction[] = [
    {
      id: 'deal',
      group: 'sales',
      label: 'Cơ hội',
      mobileLabel: 'Cơ hội',
      command: 'Tạo cơ hội',
      keywords: 'bán hàng',
      icon: Target,
      run: () => setDialog('deal'),
    },
    {
      id: 'customer',
      group: 'sales',
      label: 'Khách hàng',
      mobileLabel: 'Khách hàng',
      command: 'Tạo khách hàng',
      keywords: 'customer',
      icon: Building2,
      run: () => setDialog('customer'),
    },
    {
      id: 'quickTask',
      group: 'work',
      label: 'Thêm việc nhanh',
      mobileLabel: 'Việc nhanh',
      command: 'Thêm việc nhanh',
      keywords: 'công việc task',
      icon: Timer,
      shortcut: shortcutHint('J'),
      run: () => setQuickAddOpen(true),
    },
    {
      id: 'task',
      group: 'work',
      label: 'Công việc',
      mobileLabel: 'Công việc',
      command: 'Tạo công việc',
      keywords: 'task việc',
      icon: ListTodo,
      run: () => openTaskComposer(),
    },
    /* `Zap` chu khong phai hinh quyen so: o 16px, NotebookPen va NotebookText gan
       nhu khong phan biet noi — hai muc ghi chu phai khac nhau o CA nhan lan hinh. */
    {
      id: 'quickNote',
      group: 'work',
      label: 'Ghi chú nhanh',
      mobileLabel: 'Ghi nhanh',
      command: 'Ghi chú nhanh',
      keywords: 'note sticky',
      icon: Zap,
      shortcut: shortcutHint('⇧', 'N'),
      permission: 'notes:read',
      run: () => openQuickNotesBoard({ createNew: true }),
    },
  ];
  /* Dien thoai khong co nut ✨ tren thanh tren — loi vao Tro ly nam o day. */
  if (canOpenAssistant) {
    actions.push({
      id: 'assistant',
      group: 'work',
      label: 'Trợ lý AI',
      mobileLabel: 'Trợ lý AI',
      command: 'Hỏi trợ lý AI',
      keywords: 'ai chat assistant',
      icon: Sparkles,
      shortcut: ASSISTANT_SHORTCUT,
      mobileOnly: true,
      run: () => setAssistantPanelOpen(true),
    });
  }
  actions.push({
    id: 'template',
    group: 'work',
    label: 'Trang tài liệu',
    mobileLabel: 'Trang tài liệu',
    command: 'Tạo trang tài liệu',
    keywords: 'ghi chú họp document',
    icon: Users,
    run: () => setDialog('template'),
  });
  return actions;
}
