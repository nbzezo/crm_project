import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { api } from '../../api/client';
import { focusRing } from '../common/ui';
import { MD_QUERY, useMediaQuery } from '../../lib/useMediaQuery';
import { BottomSheet } from '../common/BottomSheet';
import { DocumentTemplatePicker } from '../crm/meetingNotes/DocumentTemplatePicker';
import {
  createDocumentFromTemplate,
  type DocumentPurpose,
} from '../crm/meetingNotes/documentTemplates';
import { useQuickCreateActions, useQuickCreateDialog } from './quickCreate';
import { QuickCreateButton } from './QuickCreateButton';

/* Lazy: hai bieu mau nay nang, va phan lon phien lam viec khong mo toi chung. */
const DealForm = lazy(() =>
  import('../crm/DealForm').then((module) => ({ default: module.DealForm }))
);
const CustomerForm = lazy(() =>
  import('../crm/CustomerForm').then((module) => ({ default: module.CustomerForm }))
);
import { useUiStore } from '../../stores/uiStore';
import type { MeetingNote } from '../../types';

/**
 * Phan "Tao nhanh" mount mot lan o App.tsx, khong phu thuoc trang dang xem:
 * bottom sheet cua tab "Tạo" tren dien thoai, ba bieu mau nang (Co hoi, Khach
 * hang, chon mau Trang tai lieu) va phim tat Ctrl/⌘+Shift+N.
 *
 * Desktop co nut noi (FAB) 56px o goc phai duoi — 1.51.0 tung bo no, 1.52.0 tra
 * lai theo yeu cau nguoi dung; <main> chua le --tr-fab-clearance de nut khong che
 * dong cuoi. Nut "Tạo" tren thanh tren va nhom "Lệnh" trong Ctrl/⌘+K van giu; ca
 * ba cung doc danh sach hanh dong o quickCreate.ts.
 */
export function QuickCreateFab({ hidden = false }: { hidden?: boolean }) {
  const open = useUiStore((s) => s.quickCreateOpen);
  const setOpen = useUiStore((s) => s.setQuickCreateOpen);
  const dialog = useQuickCreateDialog((s) => s.dialog);
  const setDialog = useQuickCreateDialog((s) => s.setDialog);
  const isDesktop = useMediaQuery(MD_QUERY);
  const navigate = useNavigate();
  const openQuickNotesBoard = useUiStore((s) => s.openQuickNotesBoard);
  const pushToast = useUiStore((s) => s.pushToast);
  const actions = useQuickCreateActions();

  const createNote = useMutation({
    mutationFn: (purpose: DocumentPurpose) =>
      api.post<MeetingNote>('/api/meeting-notes', createDocumentFromTemplate(purpose)),
    onSuccess: (note) => {
      setOpen(false);
      setDialog(null);
      // `created`: trang Tai lieu dat con tro vao trinh soan cua trang vua tao.
      void navigate(`/documents?tab=pages&open=${note.id}`, { state: { created: true } });
    },
    onError: (error) =>
      pushToast(error instanceof Error ? error.message : 'Không tạo được trang tài liệu'),
  });

  /**
   * FR22: mo thang Bang Ghi chu nhanh voi mot ghi chu rong tu bat ky dau,
   * khong phai qua hai lan bam — khop muc tieu UX < 1 giay cua BRD muc 37.
   * Khong dung Ctrl/Cmd+K vi phim do da danh cho Tim kiem (SearchBox.tsx).
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setOpen(false);
        openQuickNotesBoard({ createNew: true });
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openQuickNotesBoard, setOpen]);

  return (
    <>
      {!hidden && <QuickCreateButton variant="fab" />}
      <BottomSheet
        open={open && !isDesktop}
        onClose={() => setOpen(false)}
        title="Tạo nhanh"
        closeLabel="Đóng tạo nhanh"
      >
        <div className="grid grid-cols-3 gap-2">
          {actions.map((action) => (
            <MobileCreateItem
              key={action.id}
              icon={<action.icon size={22} />}
              label={action.mobileLabel}
              onClick={() => {
                setOpen(false);
                action.run();
              }}
            />
          ))}
        </div>
      </BottomSheet>
      <Suspense fallback={null}>
        {dialog === 'deal' && <DealForm open onClose={() => setDialog(null)} />}
        {dialog === 'customer' && <CustomerForm open onClose={() => setDialog(null)} />}
      </Suspense>
      <DocumentTemplatePicker
        open={dialog === 'template'}
        pending={createNote.isPending}
        error={
          createNote.isError
            ? createNote.error instanceof Error
              ? createNote.error.message
              : 'Không tạo được trang'
            : null
        }
        onClose={() => {
          if (!createNote.isPending) {
            setDialog(null);
            createNote.reset();
          }
        }}
        onSelect={(purpose) => createNote.mutate(purpose)}
      />
    </>
  );
}

function MobileCreateItem({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-[76px] flex-col items-center justify-center gap-1.5 rounded-panel border border-tr-border bg-tr-hover text-sm text-tr-text ${focusRing}`}
    >
      <span className="text-tr-primary">{icon}</span>
      {label}
    </button>
  );
}
