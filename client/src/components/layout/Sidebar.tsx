import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Check,
  ChevronDown,
  GripVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  RotateCcw,
  Star,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { backgroundStyle } from '../../lib/backgrounds';
import { t } from '../../i18n/vi';
import type { Board } from '../../types';
import { useUiStore } from '../../stores/uiStore';
import { useDialog } from '../common/useDialog';
import { focusRing } from '../common/ui';
import { buildDndAnnouncements } from '../../lib/dnd/announcements';
import {
  DEFAULT_NAV_ORDER,
  GUIDE_NAV,
  HOME_NAV,
  NAV_GROUPS,
  NAV_ORDER_STORAGE_KEY,
  SETTINGS_NAV,
  isGroupDefaultOrder,
  loadNavOrder,
  navGroupOf,
  useGroupItems,
  useNavBadges,
  type NavGroupId,
  type NavItem,
  type NavOrder,
} from './navConfig';

const NAV_GROUPS_COLLAPSED_STORAGE_KEY = 'workflow-sidebar-groups-collapsed-v2';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'workflow-sidebar-collapsed-v1';

function loadCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

type CollapsedGroups = Partial<Record<NavGroupId, boolean>>;

function loadCollapsedGroups(): CollapsedGroups {
  if (typeof window === 'undefined') return {};
  try {
    const value = JSON.parse(
      localStorage.getItem(NAV_GROUPS_COLLAPSED_STORAGE_KEY) ?? '{}'
    ) as unknown;
    if (!value || typeof value !== 'object') return {};
    return Object.fromEntries(
      NAV_GROUPS.map((group) => [group.id, (value as Record<string, unknown>)[group.id] === true])
    );
  } catch {
    return {};
  }
}

/* Muc dieu huong cao 44px tren cam ung, thu gon con 32px tu breakpoint sm. */
const ITEM_BASE =
  'flex min-h-[44px] items-center gap-2.5 rounded-control px-3 text-sm transition fine:min-h-7 fine:py-1';

function navItemClass(isActive: boolean, extra = ''): string {
  return `${ITEM_BASE} ${focusRing} min-w-0 ${extra} ${
    isActive
      ? 'tr-nav-active bg-[var(--tr-nav-active-bg)] font-semibold text-[var(--tr-nav-active-text)]'
      : 'text-[var(--tr-nav-text)] hover:bg-[var(--tr-nav-hover)]'
  }`;
}

/* So dem kieu "source list" macOS (1.52.0): mac dinh la chu xam nho, can phai,
   so dong rong; chi `danger` (qua han) con la vien nang mau — o Don sac thanh
   den/trang qua token --tr-danger. Mau chu muted / tren muc chon: .tr-nav-count. */
function NavBadge({ count, tone = 'primary' }: { count: number; tone?: 'primary' | 'danger' }) {
  if (count <= 0) return null;
  const text = count > 99 ? '99+' : count;
  if (tone === 'danger') {
    return (
      <span
        className="tr-nav-count-danger ml-auto flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-tr-danger px-1 text-xs font-semibold text-tr-on-danger tabular-nums"
        aria-hidden="true"
      >
        {text}
      </span>
    );
  }
  return (
    <span
      className="tr-nav-count ml-auto shrink-0 text-right text-xs font-normal tabular-nums"
      aria-hidden="true"
    >
      {text}
    </span>
  );
}

function useBoards() {
  return useQuery({
    queryKey: ['boards', false],
    queryFn: () => api.get<Board[]>('/api/boards'),
    staleTime: 30_000,
  });
}

/* Dung chung queryKey voi ReminderBell ('notifications') va man Cong viec
   ('tasks','counts') de React Query gop request, khong goi API rieng. */
interface NavBadgeProps {
  badge?: number;
  badgeTone?: 'primary' | 'danger';
}

function NavItemLink({
  item,
  onNavigate,
  badge = 0,
  badgeTone,
}: { item: NavItem; onNavigate?: () => void } & NavBadgeProps) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) => navItemClass(isActive)}
    >
      <Icon size={16} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{item.label}</span>
      <NavBadge count={badge} tone={badgeTone} />
    </NavLink>
  );
}

function SortableNavItem({
  item,
  onNavigate,
  badge = 0,
  badgeTone,
}: { item: NavItem; onNavigate?: () => void } & NavBadgeProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.to,
  });
  const Icon = item.icon;
  const itemExtra = `pr-12 sm:pr-9 ${isDragging ? 'shadow-md ring-1 ring-tr-primary/40' : ''}`;

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`group relative ${isDragging ? 'z-10 opacity-80' : ''}`}
    >
      <NavLink
        to={item.to}
        end={item.end}
        onClick={onNavigate}
        className={({ isActive }) => navItemClass(isActive, itemExtra)}
      >
        <Icon size={16} className="shrink-0" aria-hidden="true" />
        <span className="truncate">{item.label}</span>
        <NavBadge count={badge} tone={badgeTone} />
      </NavLink>
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Sắp xếp ${item.label}`}
        title="Kéo để đổi vị trí · Nhấn Space để sắp xếp bằng bàn phím"
        className={`absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 touch-none cursor-grab items-center justify-center rounded-control text-tr-muted opacity-40 transition hover:bg-[var(--tr-nav-hover)] hover:opacity-100 focus-visible:opacity-100 active:cursor-grabbing sm:right-1 fine:h-7 fine:w-7 hoverable:opacity-0 hoverable:group-hover:opacity-70 ${focusRing}`}
      >
        <GripVertical size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

function StarredBoards({ boards, onNavigate }: { boards: Board[]; onNavigate?: () => void }) {
  if (boards.length === 0) return null;

  return (
    <section aria-label="Đã ghim" className="mt-2 border-l border-tr-border/80 pl-1">
      <h3 className="mb-1 flex items-center gap-1.5 px-3 text-xs font-semibold text-tr-muted">
        <Star size={14} aria-hidden="true" /> Đã ghim
      </h3>
      {boards.map((board) => (
        <NavLink
          key={board.id}
          to={`/boards/${board.id}`}
          onClick={onNavigate}
          className={({ isActive }) => navItemClass(isActive, 'gap-2')}
        >
          <span
            className="h-5 w-6 shrink-0 rounded-control"
            style={backgroundStyle(board.background)}
            aria-hidden="true"
          />
          <span className="truncate">{board.name}</span>
        </NavLink>
      ))}
    </section>
  );
}

interface SidebarNavProps {
  order: NavOrder;
  onOrderChange: (next: NavOrder) => void;
  onNavigate?: () => void;
  allowCustomize?: boolean;
  /** Co thi hien nut thu gon thanh ben o chan thanh (chi thanh co dinh tren desktop). */
  onCollapse?: () => void;
}

const SIDEBAR_TOGGLE_SHORTCUT = 'Ctrl+B';

/** Nut thu gon/mo rong thanh ben: dung bieu tuong thanh ben de khong nham voi nut `<` cua panel phu. */
function SidebarToggleButton({ collapsed, onClick }: { collapsed: boolean; onClick: () => void }) {
  const label = collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng';
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-expanded={!collapsed}
      aria-keyshortcuts="Control+B"
      title={`${collapsed ? 'Mở rộng' : 'Thu gọn'} (${SIDEBAR_TOGGLE_SHORTCUT})`}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-tr-muted transition hover:bg-[var(--tr-nav-hover)] hover:text-[var(--tr-nav-text)] ${focusRing}`}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}

function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Phan noi dung dung chung cho ca thanh ben co dinh lan ngan keo tren mobile. */
function SidebarNav({
  order,
  onOrderChange,
  onNavigate,
  allowCustomize = false,
  onCollapse,
}: SidebarNavProps) {
  const groupItems = useGroupItems(order);
  const { data: boards = [] } = useBoards();
  const starred = boards.filter((board) => board.is_starred).slice(0, 5);
  const badges = useNavBadges();
  const { pathname } = useLocation();
  const [editMode, setEditMode] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<CollapsedGroups>(loadCollapsedGroups);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  /* Khi den mot trang bang link sau hoac nut Back, luon mo nhom chua trang do. */
  useEffect(() => {
    const activeGroup = navGroupOf(pathname);
    if (!activeGroup) return;
    setCollapsedGroups((current) =>
      current[activeGroup] ? { ...current, [activeGroup]: false } : current
    );
  }, [pathname]);

  const toggleGroup = (groupId: NavGroupId) => {
    setCollapsedGroups((current) => {
      const next = { ...current, [groupId]: !current[groupId] };
      try {
        localStorage.setItem(NAV_GROUPS_COLLAPSED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Trinh duyet chan storage van khong duoc lam hong thao tac thu gon nhom.
      }
      return next;
    });
  };

  /* Id cua muc dieu huong chinh la duong dan (`/tasks`), doc len nghe nhu duong
     dan ky thuat — doi sang dung nhan hien tren man hinh. */
  const announcements = useMemo(() => {
    const labels = new Map(
      [HOME_NAV, GUIDE_NAV, SETTINGS_NAV, ...NAV_GROUPS.flatMap((g) => g.items)].map((item) => [
        item.to,
        item.label,
      ])
    );
    return buildDndAnnouncements({
      itemNoun: 'mục điều hướng',
      resolve: (id) => {
        const label = labels.get(id);
        return label ? `mục ${label}` : null;
      },
    });
  }, []);

  const onDragEnd = (groupId: NavGroupId, event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const current = order[groupId];
    const from = current.indexOf(String(active.id));
    const to = current.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onOrderChange({ ...order, [groupId]: arrayMove(current, from, to) });
  };

  return (
    <>
      <nav aria-label={t.app.name} className="px-2.5 py-3">
        <NavItemLink item={HOME_NAV} onNavigate={onNavigate} />
        <StarredBoards boards={starred} onNavigate={onNavigate} />

        {NAV_GROUPS.map((group) => {
          const items = groupItems(group);
          if (items.length === 0) return null;
          const isCollapsed = collapsedGroups[group.id] === true;

          return (
            <section key={group.id} aria-label={group.label} className="mt-3">
              <div className="mb-1 flex min-h-5 items-center px-3">
                <h3 className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={!isCollapsed}
                    className={`flex min-h-6 w-full items-center gap-1.5 rounded-control text-left text-xs font-semibold text-tr-muted transition hover:text-[var(--tr-nav-text)] ${focusRing}`}
                  >
                    <ChevronDown
                      size={14}
                      className={`shrink-0 transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
                      aria-hidden="true"
                    />
                    <span className="tr-eyebrow truncate">{group.label}</span>
                  </button>
                </h3>
                {editMode && !isGroupDefaultOrder(group.id, order) && (
                  <button
                    type="button"
                    onClick={() =>
                      onOrderChange({ ...order, [group.id]: DEFAULT_NAV_ORDER[group.id] })
                    }
                    aria-label="Khôi phục thứ tự mặc định"
                    title="Khôi phục thứ tự mặc định"
                    className={`ml-auto -mr-2 flex h-11 w-11 items-center justify-center rounded-control text-tr-muted transition hover:bg-[var(--tr-nav-hover)] hover:text-[var(--tr-nav-text)] sm:-mr-1 fine:h-7 fine:w-7 ${focusRing}`}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
              {!isCollapsed &&
                (editMode ? (
                  <DndContext
                    sensors={sensors}
                    accessibility={{ announcements }}
                    collisionDetection={closestCenter}
                    onDragEnd={(event) => onDragEnd(group.id, event)}
                  >
                    <SortableContext items={order[group.id]} strategy={verticalListSortingStrategy}>
                      <div className="space-y-0.5">
                        {items.map((item) => (
                          <SortableNavItem
                            key={item.to}
                            item={item}
                            onNavigate={onNavigate}
                            badge={badges[item.to]}
                            badgeTone="primary"
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                ) : (
                  <div className="space-y-0.5">
                    {items.map((item) => (
                      <NavItemLink
                        key={item.to}
                        item={item}
                        onNavigate={onNavigate}
                        badge={badges[item.to]}
                        badgeTone="primary"
                      />
                    ))}
                  </div>
                ))}
            </section>
          );
        })}

        {/* Huong dan dung ngoai ba nhom va ngoai thu tu keo-tha: no khong thuoc
            mang viec nao, va luon o mot cho de con tim duoc khi dang bi ket. */}
        <div className="mt-3 border-t border-[var(--tr-nav-border)] pt-2">
          <NavItemLink item={GUIDE_NAV} onNavigate={onNavigate} />
        </div>
      </nav>

      {/* Chan thanh ben dinh o day khung (sticky) de khong bi cat khi menu dai hon
          man hinh. Dong goi y "Nhấn Ctrl+K để tìm…" da bo: o tim kiem tren thanh
          tren da hien phim tat, lap lai o day chi lam chan bi xen o cua so thap. */}
      <div className="sticky bottom-0 mt-auto flex items-center justify-end gap-2 border-t border-[var(--tr-nav-border)] bg-[var(--tr-nav-panel)] px-3 pt-2 pb-3 backdrop-blur-xl">
        {allowCustomize && (
          <button
            type="button"
            onClick={() => setEditMode((current) => !current)}
            aria-pressed={editMode}
            aria-label={editMode ? 'Xong' : 'Tùy chỉnh menu'}
            title={editMode ? 'Xong' : 'Tùy chỉnh menu'}
            className={`ml-auto flex min-h-9 shrink-0 items-center gap-1.5 rounded-control px-2 text-xs font-medium transition hover:bg-[var(--tr-nav-hover)] hover:text-[var(--tr-nav-text)] ${editMode ? 'bg-[var(--tr-nav-hover)] text-[var(--tr-nav-text)]' : 'text-tr-muted'} ${focusRing}`}
          >
            {editMode ? (
              <Check size={14} aria-hidden="true" />
            ) : (
              <Pencil size={14} aria-hidden="true" />
            )}
            {editMode && 'Xong'}
          </button>
        )}
        {onCollapse && <SidebarToggleButton collapsed={false} onClick={onCollapse} />}
      </div>
    </>
  );
}

function CollapsedNavLink({ item, badge = 0, badgeTone }: { item: NavItem } & NavBadgeProps) {
  const Icon = item.icon;
  /* Thu gon khong du cho cho so: cham nho — xam cho so dem thuong (cung tinh than
     so xam ben mo rong), do (Don sac: den) cho qua han. */
  const badgeDot = badge > 0 && (
    <span
      className={`absolute top-1 right-1 h-2 w-2 rounded-full ${
        badgeTone === 'danger' ? 'bg-tr-danger' : 'tr-nav-count bg-current'
      }`}
      aria-hidden="true"
    />
  );

  return (
    <NavLink
      to={item.to}
      end={item.end}
      title={item.label}
      aria-label={item.label}
      className={({ isActive }) =>
        `relative flex h-11 w-11 items-center justify-center rounded-control transition fine:h-9 fine:w-9 ${focusRing} ${
          isActive
            ? 'tr-nav-active bg-[var(--tr-nav-active-bg)] text-[var(--tr-nav-active-text)]'
            : 'text-[var(--tr-nav-text)] hover:bg-[var(--tr-nav-hover)]'
        }`
      }
    >
      <Icon size={20} aria-hidden="true" />
      {badgeDot}
    </NavLink>
  );
}

/** Dai thu gon: chi hien icon, bo qua bang gan sao va keo-tha de giu don gian. */
function CollapsedNav({ order }: { order: NavOrder }) {
  const groupItems = useGroupItems(order);
  const badges = useNavBadges();

  return (
    <nav aria-label={t.app.name} className="flex flex-col items-center gap-1 py-3">
      <CollapsedNavLink item={HOME_NAV} />
      {NAV_GROUPS.map((group) => {
        const items = groupItems(group);
        if (items.length === 0) return null;
        return (
          <div
            key={group.id}
            role="group"
            aria-label={group.label}
            className="flex flex-col items-center gap-1 border-t border-[var(--tr-nav-border)] pt-1"
          >
            {items.map((item) => (
              <CollapsedNavLink
                key={item.to}
                item={item}
                badge={badges[item.to]}
                badgeTone="primary"
              />
            ))}
          </div>
        );
      })}
      <div className="flex flex-col items-center gap-1 border-t border-[var(--tr-nav-border)] pt-1">
        <CollapsedNavLink item={GUIDE_NAV} />
      </div>
    </nav>
  );
}

/** Ngan keo dieu huong cho man hinh hep (< md). */
function NavDrawer({ order, onOrderChange }: Omit<SidebarNavProps, 'onNavigate'>) {
  const open = useUiStore((s) => s.navOpen);
  const setOpen = useUiStore((s) => s.setNavOpen);
  const panelRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  // Doi trang bang cach khac (nut Back, lien ket trong noi dung) cung dong ngan keo.
  useEffect(() => {
    setOpen(false);
  }, [pathname, setOpen]);

  useDialog({ open, onClose: () => setOpen(false), containerRef: panelRef });

  if (!open) return null;

  return (
    <div
      className="tr-anim-fade fixed inset-0 z-nav-overlay bg-tr-overlay md:hidden"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t.nav.dashboard}
        className="tr-anim-slide-left tr-scroll tr-nav-scroll flex h-full w-[min(17rem,85vw)] flex-col overflow-y-auto border-r border-[var(--tr-nav-border)] bg-tr-panel text-[var(--tr-nav-text)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--tr-nav-border)] px-4 py-2">
          <span className="text-sm font-semibold">{t.app.name}</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t.common.closeMenu}
            className={`-mr-1.5 flex h-11 w-11 items-center justify-center rounded-panel text-tr-muted transition hover:bg-[var(--tr-nav-hover)] ${focusRing}`}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <SidebarNav order={order} onOrderChange={onOrderChange} onNavigate={() => setOpen(false)} />
      </div>
    </div>
  );
}

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const [navOrder, setNavOrder] = useState<NavOrder>(loadNavOrder);

  const updateNavOrder = (next: NavOrder) => {
    setNavOrder(next);
    try {
      localStorage.setItem(NAV_ORDER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Trinh duyet chan storage van khong duoc lam hong thao tac sap xep trong phien.
    }
  };

  const updateCollapsed = (next: boolean) => {
    setCollapsed(next);
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Trinh duyet chan storage van khong duoc lam hong thao tac thu gon trong phien.
    }
  };

  /* Ctrl+B thu gon/mo rong; bo qua khi dang go chu de khong cuop phim in dam cua o soan thao. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== 'b' || event.defaultPrevented) return;
      if (isEditableTarget(event.target)) return;
      if (!window.matchMedia('(min-width: 768px)').matches) return;
      event.preventDefault();
      setCollapsed((current) => {
        const next = !current;
        try {
          localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? '1' : '0');
        } catch {
          // Trinh duyet chan storage van khong duoc lam hong thao tac thu gon trong phien.
        }
        return next;
      });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <NavDrawer order={navOrder} onOrderChange={updateNavOrder} />

      {collapsed ? (
        <aside className="tr-scroll tr-nav-scroll hidden w-14 shrink-0 flex-col overflow-y-auto border-r border-[var(--tr-nav-border)] bg-[var(--tr-nav-panel)] text-[var(--tr-nav-text)] tr-vibrancy md:flex">
          <CollapsedNav order={navOrder} />
          <div className="mt-auto flex justify-center border-t border-[var(--tr-nav-border)] pt-2 pb-3">
            <SidebarToggleButton collapsed onClick={() => updateCollapsed(false)} />
          </div>
        </aside>
      ) : (
        <aside className="tr-scroll tr-nav-scroll hidden w-56 shrink-0 flex-col overflow-y-auto border-r border-[var(--tr-nav-border)] bg-[var(--tr-nav-panel)] text-[var(--tr-nav-text)] tr-vibrancy md:flex">
          <SidebarNav
            order={navOrder}
            onOrderChange={updateNavOrder}
            allowCustomize
            onCollapse={() => updateCollapsed(true)}
          />
        </aside>
      )}
    </>
  );
}
