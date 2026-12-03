import { useEffect, useRef, type ReactNode } from 'react';
import { CircleHelp, Headphones, Lock, MoreHorizontal, NotebookPen, Settings } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { Popover, PopoverItem, usePopover } from '../common/Popover';
import { t } from '../../i18n/vi';
import { usePermissionCheck } from '../../lib/permissions';
import { articleForRoute } from '../../lib/guideNav';
import { focusFirstMenuItem, handleMenuKeyDown } from '../../lib/menuKeys';
import { shortcutHint } from '../../lib/platform';
import { useLockStore } from '../../stores/lockStore';
import { useMusicStore } from '../../stores/musicStore';
import { useUiStore } from '../../stores/uiStore';
import { GUIDE_NAV, SETTINGS_NAV, useCanOpenSettings } from './navConfig';
import { topbarIconActive, topbarIconBase, topbarIconIdle } from './topbarStyles';

/**
 * Nut "…" Thêm công cụ tren thanh tren (tu md). Gom nam nut bieu tuong it dung
 * (Nhac, Ghi nhanh, Huong dan theo ngu canh, Cai dat, Khoa man hinh) de thanh
 * tren chi con tim kiem, Tro ly AI, Tạo, chuong va tai khoan.
 *
 * Moi muc co icon + chu + phim tat (neu co) — nut chi-icon cu phai di chuot vao
 * moi biet la gi. Dien thoai khong co nut nay: cac muc do nam o menu tai khoan
 * (Nhac, Khoa ngay), nut Ghi nhanh tren thanh tren va sheet "Thêm" (Huong dan,
 * Cai dat).
 */
export function TopbarMoreMenu({
  anchorRef,
}: {
  /** Nhan nut "…" — bang Nhac neo vao day khi mo tu menu nay. */
  anchorRef?: (element: HTMLButtonElement | null) => void;
}) {
  const pop = usePopover();
  const menuRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const canReadNotes = usePermissionCheck()('notes:read');
  const canOpenSettings = useCanOpenSettings();
  const openQuickNotesBoard = useUiStore((s) => s.openQuickNotesBoard);
  const openMusic = useMusicStore((s) => s.setPanelOpen);
  const lock = useLockStore((s) => s.lock);

  /* Popover dua focus vao nut Dong o tieu de; menu thi focus phai o muc dau.
     Effect cua con (Popover) chay truoc cha nen o day ghi de duoc. */
  useEffect(() => {
    if (pop.open) focusFirstMenuItem(menuRef.current);
  }, [pop.open]);

  const helpTo = `${GUIDE_NAV.to}?bai=${articleForRoute(pathname)}`;
  const onHelp = pathname === GUIDE_NAV.to;
  const onSettings = pathname === SETTINGS_NAV.to || pathname.startsWith(`${SETTINGS_NAV.to}/`);

  const pick = (action: () => void) => () => {
    pop.close();
    action();
  };

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        onClick={pop.toggle}
        aria-label={t.toolbar.more}
        aria-haspopup="menu"
        aria-expanded={pop.open}
        title={t.toolbar.more}
        className={`hidden md:flex ${topbarIconBase} ${
          pop.open || onHelp || onSettings ? topbarIconActive : topbarIconIdle
        }`}
      >
        <MoreHorizontal size={20} aria-hidden="true" />
      </button>
      <Popover
        open={pop.open}
        anchor={pop.anchor}
        onClose={pop.close}
        title={t.toolbar.moreTitle}
        width={260}
        presentation="anchored"
      >
        <div
          ref={menuRef}
          role="menu"
          aria-label={t.toolbar.more}
          onKeyDown={handleMenuKeyDown}
          className="-my-1.5"
        >
          <PopoverItem
            role="menuitem"
            icon={<Headphones size={16} />}
            onClick={pick(() => openMusic(true))}
          >
            <ItemLabel label={t.toolbar.music} />
          </PopoverItem>
          {canReadNotes && (
            <PopoverItem
              role="menuitem"
              icon={<NotebookPen size={16} />}
              onClick={pick(() => openQuickNotesBoard())}
            >
              <ItemLabel label={t.nav.quickNotes} shortcut={shortcutHint('⇧', 'N')} />
            </PopoverItem>
          )}
          <Separator />
          {/* Tro giup theo ngo canh: mo dung bai huong dan cua man hinh dang xem,
              chu khong phai muc luc. */}
          <PopoverItem
            role="menuitem"
            icon={<CircleHelp size={16} />}
            onClick={pick(() => void navigate(helpTo))}
          >
            <ItemLabel label={t.guide.openHelp} />
          </PopoverItem>
          {canOpenSettings && (
            <PopoverItem
              role="menuitem"
              icon={<Settings size={16} />}
              onClick={pick(() => void navigate(SETTINGS_NAV.to))}
            >
              <ItemLabel label={SETTINGS_NAV.label} />
            </PopoverItem>
          )}
          <PopoverItem role="menuitem" icon={<Lock size={16} />} onClick={pick(lock)}>
            <ItemLabel label={t.toolbar.lock} shortcut={shortcutHint('⇧', 'L')} />
          </PopoverItem>
        </div>
      </Popover>
    </>
  );
}

function ItemLabel({ label, shortcut }: { label: string; shortcut?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {shortcut && (
        <kbd className="hidden shrink-0 rounded-compact border border-tr-border px-1.5 py-0.5 text-xs text-tr-muted fine:inline-block">
          {shortcut}
        </kbd>
      )}
    </span>
  );
}

function Separator() {
  return <div role="separator" className="-mx-3 my-1 border-t border-tr-border" />;
}
