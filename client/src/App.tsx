import { Suspense, lazy, useEffect, useRef } from 'react';
import { Outlet, useMatches } from 'react-router';
import { useRouteViewport } from './lib/useRouteViewport';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { QuickCreateFab } from './components/layout/QuickCreateFab';
import { AssistantLauncher } from './components/layout/AssistantLauncher';
import { LockScreen } from './components/lock/LockScreen';
import { MusicHost } from './components/music/MusicHost';
import { DueReminderPopup } from './components/layout/DueReminderPopup';
import { TaskFlowDialogs } from './components/taskFlow/TaskFlowDialogs';
import { QuickAddTask } from './components/layout/QuickAddTask';
import { useLockTriggers } from './components/lock/useLockTriggers';
import { MobileTabBar } from './components/layout/MobileTabBar';
import { Toasts } from './components/common/Toasts';
import { usePermissionCheck, type PermissionKey } from './lib/permissions';
import { EmptyState } from './components/common/ui';
import { t } from './i18n/vi';
import { useViewportInsets } from './lib/useViewportInsets';
import { useCrmConfigLoader } from './lib/crmConfig';
import { useInspectorShortcut } from './lib/inspector';

const CardModal = lazy(() =>
  import('./components/kanban/CardModal').then((module) => ({ default: module.CardModal }))
);
const TaskFormDialog = lazy(() =>
  import('./components/tasks/TaskFormDialog').then((module) => ({
    default: module.TaskFormDialog,
  }))
);
const QuickNotesBoard = lazy(() =>
  import('./components/quickNotes/QuickNotesBoard').then((module) => ({
    default: module.QuickNotesBoard,
  }))
);

export default function App() {
  const mainRef = useRef<HTMLElement>(null);
  useRouteViewport(mainRef);
  useViewportInsets();
  useLockTriggers();
  useInspectorShortcut();
  /* Danh muc va pipeline la du lieu cau hinh (1.24.0): cho nap xong roi moi ve trang,
     de nhan hien thi o moi noi la ban moi nhat ngay lan ve dau. */
  const configReady = useCrmConfigLoader();
  const matches = useMatches();
  const pageHandle = [...matches]
    .reverse()
    .map(
      (match) =>
        match.handle as
          | {
              title?: string;
              visibleHeading?: boolean;
              permission?: PermissionKey;
              /** Trang tu co o nhap ghim day man hinh: khong dem cuoi cho nut "Tạo nhanh" cu. */
              hideQuickCreate?: boolean;
              /** Trang cao dung bang khung nhin va tu cuon ben trong (Lich, Bang, Cong
                  viec…): <main> khong them khoang dem cho nut "Tạo nhanh" tren desktop,
                  trang tu chua cho no trong vung cuon cua minh. */
              fullHeight?: boolean;
              mobileChrome?: 'full' | 'no-topbar';
            }
          | undefined
    )
    .find((handle) => handle?.title);
  const pageTitle = pageHandle?.title ?? 'WorkFlow';

  /* Chan route theo quyen. Day chi la lop giao dien — may chu van chan that o
     requireResource(); muc dich o day la hien mot cau giai thich doc duoc thay
     vi de trang tu goi API roi bao 403 rai rac khap noi.

     Doc tu chinh `handle` cua route dang khop, nen them mot route moi la khai
     bao quyen ngay tai cho do, khong phai nho cap nhat mot danh sach o noi khac. */
  const allowed = usePermissionCheck();
  const blocked = !allowed(pageHandle?.permission);

  /* Tieu de tab trinh duyet lay cung mot nguon voi sidebar va tieu de trang
     (handle.title -> t.nav.*), nen ba cho khong the goi mot man hinh bang ba
     ten khac nhau nua. */
  useEffect(() => {
    document.title = pageTitle === 'WorkFlow' ? 'WorkFlow' : `${pageTitle} · WorkFlow`;
  }, [pageTitle]);

  return (
    <div className="tr-app-stage">
      <a
        href="#main-content"
        className="sr-only z-skip-link rounded-control bg-tr-primary px-4 py-2 text-tr-on-primary focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Bỏ qua đến nội dung chính
      </a>
      <div className="tr-app-shell flex flex-col">
        <div
          className={`print:hidden ${pageHandle?.mobileChrome === 'no-topbar' ? 'max-md:hidden' : ''}`}
        >
          <Topbar title={pageTitle} />
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="contents print:hidden">
            <Sidebar />
          </div>
          {/* `relative`: lam main thanh containing block cho con `position:absolute`
              (vd sr-only), neu khong chung se lay viewport lam containing block va
              lam <html> phinh ra qua chieu cao thuc, gay khoang trong khi cuon trang. */}
          <main
            ref={mainRef}
            id="main-content"
            /* tabIndex 0 chu khong phai -1: day la vung CUON that (overflow-auto),
               nen WCAG 2.1.1 doi no phai cuon duoc bang ban phim. Voi -1 thi chi
               focus bang code duoc, va khi trang chua co phan tu nao focus duoc
               ben trong — vd mot bang Kanban con rong — nguoi dung ban phim khong
               cach nao cuon noi dung. Skip-link van hoat dong y nguyen. */
            tabIndex={0}
            /* Desktop: dem cuoi bang --tr-fab-clearance. Tu khi nut noi "Tạo nhanh"
               tung len thanh tren (1.51.0) roi tra lai (1.52.0), bien nay lai > 0 o md+;
               giu lop o day de mot cho doi duy nhat (index.css) ap cho ca cac trang
               tu dung bien (Cong viec, Lich, Bang). Trang cao bang khung nhin
               (`fullHeight`) thi khong dem. */
            className={`relative min-w-0 flex-1 overflow-auto bg-transparent pb-[var(--tr-tabbar-h)] outline-none ${
              pageHandle?.fullHeight || pageHandle?.hideQuickCreate
                ? 'md:pb-0'
                : 'md:pb-[var(--tr-fab-clearance)]'
            }`}
          >
            {!pageHandle?.visibleHeading && <h1 className="sr-only">{pageTitle}</h1>}
            {blocked ? (
              <NoPermission />
            ) : !configReady ? (
              <div role="status" className="p-6 text-sm text-tr-muted">
                Đang tải trang…
              </div>
            ) : (
              <Suspense
                fallback={
                  <div role="status" className="p-6 text-sm text-tr-muted">
                    Đang tải trang…
                  </div>
                }
              >
                <Outlet />
              </Suspense>
            )}
          </main>
        </div>
      </div>
      <Suspense fallback={null}>
        <CardModal />
        <TaskFormDialog />
        <QuickNotesBoard />
      </Suspense>
      <AssistantLauncher />
      <QuickAddTask />
      <DueReminderPopup />
      <TaskFlowDialogs />
      <LockScreen />
      <MusicHost />
      <div className="contents print:hidden">
        <QuickCreateFab hidden={pageHandle?.hideQuickCreate} />
        <MobileTabBar />
      </div>
      <Toasts />
    </div>
  );
}

/** Man hinh thay the khi nguoi dung mo mot trang ho khong co quyen. */
function NoPermission() {
  return (
    <div className="p-6">
      <EmptyState message={t.permissions.noAccessTitle} hint={t.permissions.noAccessHint} />
    </div>
  );
}
