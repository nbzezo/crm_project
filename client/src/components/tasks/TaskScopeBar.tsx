import { useEffect, useRef } from 'react';
import {
  Activity,
  Archive,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  FolderKanban,
  Plus,
  Save,
  Share2,
  Trash2,
  UserCheck,
  UserRound,
} from 'lucide-react';
import { t } from '../../i18n/vi';
import type { TaskCounts } from '../../hooks/useTaskCounts';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import type { Board } from '../../types';
import { Popover, usePopover } from '../common/Popover';
import { focusRing } from '../common/ui';
import type { SavedTaskView, TaskScope } from './TaskWorkspaceTypes';

const MENU_ITEM = `flex min-h-11 w-full min-w-0 items-center gap-2 rounded-control px-2 text-left text-sm text-tr-text hover:bg-tr-hover fine:min-h-9 ${focusRing}`;
const BAR_BUTTON = `inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-2.5 text-sm font-medium text-tr-subtle hover:bg-tr-hover hover:text-tr-text fine:min-h-8 ${focusRing}`;

/**
 * Thanh pham vi cong viec nam NGANG tren bang (thay cot dieu huong doc cu).
 *
 * Cot doc cu chiem ~224px canh thanh dieu huong chinh, nen o 1440px bang chi con
 * ~950px va cot "Trạng thái" bi cat. Pham vi gio la mot dai nut co so dem (cuon
 * ngang khi chat cho); "Truy cập nhanh" va "Danh sách công việc" doi vao hai menu
 * tha xuong o cuoi dai. Duoi lg, pham vi van chon bang <select> o header nen dai
 * nut an di, chi con hai menu.
 *
 * 1.52.0: o 1440px (nhat la theme Don sac, font hien thi rong hon) tab cuoi bi cat
 * sat hai nut menu trong nhu bi nut de len. Dai tab tu cuon trong hop rieng
 * (`min-w-0 flex-1` + mo dan `tr-scroll-x-fade`), hai nut `shrink-0` sau mot vach
 * ngan; duoi 2xl tab bo icon va bot dem de vua 1440px; tab dang chon luon duoc
 * cuon vao tam nhin.
 */
export function TaskScopeBar({
  scope,
  onScope,
  counts: serverCounts,
  boards,
  savedViews,
  onApplySavedView,
  onDeleteSavedView,
  onSaveCurrentView,
}: {
  scope: TaskScope;
  onScope: (scope: TaskScope) => void;
  counts: TaskCounts | undefined;
  boards: Board[];
  savedViews: SavedTaskView[];
  onApplySavedView: (view: SavedTaskView) => void;
  onDeleteSavedView: (view: SavedTaskView) => void;
  /** Khong co khi dang o pham vi khong luu duoc (vd. Hoạt động). */
  onSaveCurrentView?: () => void;
}) {
  const userId = useAuthStore((state) => state.user?.id);
  const boardId = useUiStore((state) => state.taskFilters.boardId);
  const setFilters = useUiStore((state) => state.setTaskFilters);
  const navRef = useRef<HTMLElement>(null);
  const viewsPopover = usePopover();
  const boardsPopover = usePopover();
  /* So dem tinh o may chu (/tasks/counts) — truoc day tai TOAN BO viec ve de dem. */
  const counts: Partial<TaskCounts> = serverCounts ?? {};
  const items: { key: TaskScope; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'owned', label: 'Đang mở', icon: <UserRound size={16} />, count: counts.owned },
    { key: 'assigned', label: 'Được giao', icon: <UserCheck size={16} />, count: counts.assigned },
    { key: 'created', label: 'Tôi đã tạo', icon: <Plus size={16} />, count: counts.created },
    { key: 'watching', label: 'Đang theo dõi', icon: <Eye size={16} />, count: counts.watching },
    {
      key: 'completed',
      label: 'Hoàn thành',
      icon: <CheckCircle2 size={16} />,
      count: counts.completed,
    },
    { key: 'activity', label: 'Hoạt động', icon: <Activity size={16} /> },
    { key: 'all', label: 'Tất cả công việc', icon: <Archive size={16} /> },
  ];

  /* Doi pham vi (vd tu che do xem da luu) ma tab nam ngoai phan dang hien thi
     thi cuon dai tab toi no — chi cuon trong dai, khong cuon trang. */
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const left = active.offsetLeft - nav.offsetLeft;
    const right = left + active.offsetWidth;
    if (left < nav.scrollLeft) nav.scrollLeft = left;
    else if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth;
  }, [scope]);

  return (
    <div className="flex shrink-0 items-stretch gap-2 border-b border-tr-border bg-tr-panel px-3 lg:px-5">
      <nav
        ref={navRef}
        aria-label={t.tasksWorkspace.scopeNav}
        className="tr-scroll tr-scroll-x-fade relative flex min-w-0 flex-1 flex-nowrap items-stretch gap-0.5 overflow-x-auto max-lg:hidden 2xl:gap-1"
      >
        {items.map((item) => {
          const active = scope === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onScope(item.key)}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-2 text-sm whitespace-nowrap transition 2xl:px-2.5 ${focusRing} ${
                active
                  ? 'border-tr-primary font-medium text-tr-primary'
                  : 'border-transparent text-tr-subtle hover:text-tr-text'
              }`}
            >
              <span className="hidden shrink-0 2xl:inline" aria-hidden="true">
                {item.icon}
              </span>
              {item.label}
              {item.count !== undefined && (
                <>
                  {/* Khoang trang cho ten truy cap ("Đang mở 14"); flex khong ve no. */}{' '}
                  <span
                    className={`rounded-full px-1.5 text-xs tabular-nums ${active ? 'bg-tr-primary/12 text-tr-primary' : 'bg-tr-hover text-tr-text'}`}
                  >
                    {item.count}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-1 py-1 max-lg:min-w-0 max-lg:flex-1 max-lg:flex-wrap max-lg:justify-end lg:shrink-0 lg:border-l lg:border-tr-border lg:pl-2">
        <button
          type="button"
          onClick={viewsPopover.toggle}
          aria-expanded={viewsPopover.open}
          aria-haspopup="dialog"
          className={BAR_BUTTON}
        >
          <Save size={14} aria-hidden="true" />
          {t.tasksWorkspace.savedViews}
          {savedViews.length > 0 && (
            <>
              {' '}
              <span className="rounded-full bg-tr-hover px-1.5 text-xs tabular-nums text-tr-text">
                {savedViews.length}
              </span>
            </>
          )}
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={boardsPopover.toggle}
          aria-expanded={boardsPopover.open}
          aria-haspopup="dialog"
          className={`${BAR_BUTTON} ${boardId !== '' ? 'bg-tr-primary/10 text-tr-primary' : ''}`}
        >
          <FolderKanban size={14} aria-hidden="true" />
          {t.tasksWorkspace.boards}
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </div>

      <Popover
        open={viewsPopover.open}
        anchor={viewsPopover.anchor}
        onClose={viewsPopover.close}
        title={t.tasksWorkspace.savedViews}
        width={300}
      >
        <div className="space-y-0.5">
          {savedViews.length === 0 && (
            <p className="px-2 py-2 text-sm text-tr-muted">{t.tasksWorkspace.noSavedViews}</p>
          )}
          {savedViews.map((view) => (
            <div key={view.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onApplySavedView(view);
                  viewsPopover.close();
                }}
                className={MENU_ITEM}
                title={view.is_shared ? t.tasksWorkspace.sharedView : undefined}
              >
                {view.is_shared ? (
                  <Share2 size={14} className="shrink-0 text-tr-muted" aria-hidden="true" />
                ) : (
                  <Save size={14} className="shrink-0 text-tr-muted" aria-hidden="true" />
                )}
                <span className="truncate">{view.name}</span>
              </button>
              {view.owner_user_id === userId && (
                <button
                  type="button"
                  onClick={() => onDeleteSavedView(view)}
                  aria-label={`${t.tasksWorkspace.deleteSavedView} ${view.name}`}
                  title={t.tasksWorkspace.deleteSavedView}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-tr-muted hover:bg-tr-hover hover:text-tr-danger fine:h-8 fine:w-8 ${focusRing}`}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
        {onSaveCurrentView && (
          <div className="mt-2 border-t border-tr-border pt-2">
            <button
              type="button"
              onClick={() => {
                onSaveCurrentView();
                viewsPopover.close();
              }}
              className={`${MENU_ITEM} text-tr-primary`}
            >
              <Plus size={14} aria-hidden="true" />
              {t.tasksWorkspace.saveCurrentView}
            </button>
          </div>
        )}
      </Popover>

      <Popover
        open={boardsPopover.open}
        anchor={boardsPopover.anchor}
        onClose={boardsPopover.close}
        title={t.tasksWorkspace.boardsTitle}
        width={300}
      >
        <div className="space-y-0.5">
          {boards.length === 0 && (
            <p className="px-2 py-2 text-sm text-tr-muted">{t.tasksWorkspace.noBoards}</p>
          )}
          {boards.map((board) => {
            const current = boardId === board.id;
            return (
              <button
                key={board.id}
                type="button"
                aria-current={current ? 'true' : undefined}
                onClick={() => {
                  setFilters({ boardId: board.id });
                  onScope('all');
                  boardsPopover.close();
                }}
                className={MENU_ITEM}
              >
                <FolderKanban
                  size={14}
                  className="shrink-0"
                  style={{ color: board.color }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate">{board.name}</span>
                {current && (
                  <Check size={14} className="shrink-0 text-tr-primary" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </Popover>
    </div>
  );
}
