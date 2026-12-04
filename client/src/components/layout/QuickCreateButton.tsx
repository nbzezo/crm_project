import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';
import { focusRing } from '../common/ui';
import { MD_QUERY, useMediaQuery } from '../../lib/useMediaQuery';
import { focusFirstMenuItem, handleMenuKeyDown } from '../../lib/menuKeys';
import { useUiStore } from '../../stores/uiStore';
import { t } from '../../i18n/vi';
import { useQuickCreateActions, type QuickCreateAction } from './quickCreate';
import { useHideOnScroll } from '../../lib/useHideOnScroll';

/**
 * Nut "Tạo" (chinh) tren thanh tren, tu md tro len — thay nut noi 56px o goc
 * phai duoi (FAB cu), vi nut do che du lieu cot phai o 1440×900. Mo CUNG menu
 * "Tạo nhanh" nhu truoc: hai nhom, goi y phim tat, role="menu", mui ten/Home/End,
 * Esc dong va tra focus ve nut. Dien thoai giu tab "Tạo" o thanh day
 * (MobileTabBar -> bottom sheet trong QuickCreateFab).
 *
 * Menu portal ra <body> va dinh vi `fixed` theo nut: thanh tren co nen mo
 * (backdrop-filter) nen tao stacking context rieng — menu tuyet doi ben trong
 * se bi <main> ve de len.
 */
type QuickCreateVariant = 'toolbar' | 'fab';

/* Hai loi vao cung mo MOT menu (cung co quickCreateOpen): nho nut nao vua mo de
   menu neo dung cho nut do, khong bat hai menu mot luc. */
const useQuickCreateOpener = create<{
  opener: QuickCreateVariant;
  setOpener: (opener: QuickCreateVariant) => void;
}>((set) => ({ opener: 'toolbar', setOpener: (opener) => set({ opener }) }));

export function QuickCreateButton({ variant = 'toolbar' }: { variant?: QuickCreateVariant }) {
  const open = useUiStore((s) => s.quickCreateOpen);
  const setOpen = useUiStore((s) => s.setQuickCreateOpen);
  const opener = useQuickCreateOpener((s) => s.opener);
  const setOpener = useQuickCreateOpener((s) => s.setOpener);
  const isDesktop = useMediaQuery(MD_QUERY);
  const actions = useQuickCreateActions().filter((action) => !action.mobileOnly);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number }>({
    top: 0,
    right: 0,
  });
  const menuOpen = open && isDesktop && opener === variant;
  const fab = variant === 'fab';
  /* Nut noi tu an khi dang cuon xuong (khong che cot so lieu ben phai), hien lai khi
     cuon len / dung cuon. Menu dang mo hoac nut dang co focus thi luon hien. */
  const [focused, setFocused] = useState(false);
  const scrolledAway = useHideOnScroll(fab && isDesktop);
  const tucked = scrolledAway && !menuOpen && !focused;

  useLayoutEffect(() => {
    if (!menuOpen || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - rect.right);
    // Nut noi o goc duoi: menu bung LEN tren nut; nut tren thanh tren: bung xuong.
    setPos(
      fab ? { bottom: window.innerHeight - rect.top + 8, right } : { top: rect.bottom + 6, right }
    );
  }, [menuOpen, fab]);

  // Mo menu thi dua focus vao muc dau — nguoi dung ban phim khoi phai Tab nguoc lai.
  useEffect(() => {
    if (menuOpen) focusFirstMenuItem(menuRef.current);
  }, [menuOpen]);

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };
  const run = (action: QuickCreateAction) => {
    setOpen(false);
    action.run();
  };
  const sales = actions.filter((action) => action.group === 'sales');
  const work = actions.filter((action) => action.group === 'work');

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setOpener(variant);
          setOpen(!menuOpen);
        }}
        aria-label={t.toolbar.quickCreate}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        title={t.toolbar.quickCreate}
        onFocus={fab ? () => setFocused(true) : undefined}
        onBlur={fab ? () => setFocused(false) : undefined}
        className={
          fab
            ? `fixed right-8 bottom-8 z-nav-overlay hidden h-14 w-14 items-center justify-center rounded-modal bg-gradient-to-br from-tr-primary to-tr-primary-hover text-tr-on-primary shadow-lg shadow-tr-primary/40 transition-all duration-200 hover:scale-105 hover:shadow-xl hover:shadow-tr-primary/50 active:scale-95 md:flex print:hidden motion-reduce:transition-none ${tucked ? 'pointer-events-none translate-y-24 opacity-0' : ''} ${focusRing}`
            : `hidden h-11 shrink-0 items-center gap-1.5 rounded-control bg-tr-primary px-3.5 text-sm font-semibold text-tr-on-primary shadow-sm transition hover:bg-tr-primary-hover active:scale-[0.98] fine:h-8 fine:px-3 md:flex ${focusRing}`
        }
      >
        <Plus
          size={fab ? 26 : 16}
          strokeWidth={fab ? 2.4 : 2}
          aria-hidden="true"
          className={`transition-transform duration-200 ${menuOpen ? 'rotate-45' : ''}`}
        />
        {!fab && <span>{t.toolbar.create}</span>}
      </button>
      {menuOpen &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-nav-overlay"
              onClick={() => close(false)}
              aria-hidden="true"
            />
            {/* MOT the menu: mep thang, chia duoc hai nhom, hien duoc phim tat. */}
            <div
              ref={menuRef}
              role="menu"
              aria-label={t.toolbar.quickCreate}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  close(true);
                  return;
                }
                if (event.key === 'Tab') {
                  close(false);
                  return;
                }
                handleMenuKeyDown(event);
              }}
              style={pos}
              className="tr-popover-shadow tr-anim-pop fixed z-nav-overlay w-60 overflow-hidden rounded-panel border border-tr-border bg-tr-panel py-1.5"
            >
              <MenuGroup label="Bán hàng" />
              {sales.map((action) => (
                <MenuItem key={action.id} action={action} onClick={() => run(action)} />
              ))}
              <MenuGroup label="Việc & ghi chú" divider />
              {work.map((action) => (
                <MenuItem key={action.id} action={action} onClick={() => run(action)} />
              ))}
            </div>
          </>,
          document.body
        )}
    </>
  );
}

/** Tieu de nhom trong menu — thuan trang tri nen an khoi cay a11y. */
function MenuGroup({ label, divider }: { label: string; divider?: boolean }) {
  return (
    <p
      aria-hidden="true"
      className={`px-3 pt-2 pb-1 text-xs font-semibold text-tr-muted ${
        divider ? 'mt-1 border-t border-tr-border' : ''
      }`}
    >
      {label}
    </p>
  );
}

function MenuItem({ action, onClick }: { action: QuickCreateAction; onClick: () => void }) {
  const Icon = action.icon;
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-tr-text transition hover:bg-tr-hover focus-visible:bg-tr-hover ${focusRing}`}
    >
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-tr-primary/10 text-tr-primary">
        <Icon size={16} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{action.label}</span>
      {action.shortcut && (
        <kbd className="hidden shrink-0 rounded-compact border border-tr-border px-1.5 py-0.5 text-xs text-tr-muted fine:inline-block">
          {action.shortcut}
        </kbd>
      )}
    </button>
  );
}
