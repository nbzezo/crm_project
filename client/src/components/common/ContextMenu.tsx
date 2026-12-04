import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, type LucideIcon } from 'lucide-react';
import { useDialog } from './useDialog';
import { createLongPress } from './longPress';

/**
 * Menu chuot phai dung chung (kieu macOS): mo tai con tro khi `contextmenu`, hoac
 * bang ban phim (Shift+F10 / phim ContextMenu) tai phan tu dang focus.
 *
 * Chia hai phan:
 *  - `useContextMenu()` giu vi tri + du lieu kem theo (vd khach hang cua dong vua
 *    bam), dua ra `onContextMenu`/`onKeyDown` de gan vao phan tu kich hoat. Mot
 *    hook cho ca bang: KHONG can mot menu cho moi dong.
 *  - `<ContextMenu>` ve menu qua portal, tu kep trong khung nhin.
 *
 * Cam ung: `bind(payload)` tra ve them cac handler con tro de CHAM GIU 500ms mo
 * menu (iOS Safari khong ban `contextmenu`), kem `data-touch-menu` de CSS tat
 * boi chu / callout cua iOS tren phan tu do. Gan `{...menu.bind(x)}` thay cho
 * `onContextMenu`; `onKeyDown` van goi rieng vi noi goi thuong tu xu ly phim.
 *
 * Esc + tra focus ve phan tu da mo do `useDialog` lo (cung ngan xep voi Modal,
 * nen Esc chi dong lop tren cung). Mo bang chuot thi phan tu kich hoat duoc focus
 * truoc, de dong menu xong focus quay ve dung cho.
 */

export type ContextMenuItem = {
  type?: 'item';
  label: string;
  icon?: LucideIcon;
  /** Goi y phim tat ben phai — chi de nhin, trinh doc man hinh bo qua. */
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Co gia tri thi muc thanh `menuitemradio` (vd giai doan hien tai trong nhom). */
  checked?: boolean;
  onSelect: () => void;
};

export type ContextMenuEntry =
  | ContextMenuItem
  | { type: 'separator' }
  | { type: 'group'; label: string; items: ContextMenuItem[] };

export type ContextMenuState<T> = {
  x: number;
  y: number;
  payload: T;
  /** Mo tu nut "…": canh mep phai menu theo `x` (mep phai nut) neu du cho. */
  alignEnd?: boolean;
};

const MARGIN = 8;

/**
 * Dat menu tai diem bam; tran phai thi lat sang trai diem bam, tran duoi thi lat
 * len tren (nhu macOS), roi van kep trong le — menu cao/rong hon khung nhin
 * thi dinh vao le tren/trai, phan con lai cuon trong menu.
 */
export function placeMenu(
  point: { x: number; y: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = MARGIN
): { left: number; top: number } {
  const axis = (start: number, length: number, limit: number) => {
    if (start + length <= limit - margin) return start;
    // Lat qua diem bam; lat van tran thi day sat le xa, khong vuot le gan.
    if (start - length >= margin) return start - length;
    return Math.max(margin, Math.min(start, limit - margin - length));
  };
  return {
    left: axis(point.x, size.width, viewport.width),
    top: axis(point.y, size.height, viewport.height),
  };
}

/**
 * Diem bat dau theo truc ngang khi mo tu nut "…" (`alignEnd`): menu canh mep phai
 * voi `x` (mep phai nut) neu khong tran le trai; khong thi giu `x` de placeMenu lo.
 */
export function anchoredStartX(x: number, width: number, alignEnd: boolean, margin = MARGIN) {
  return alignEnd && x - width >= margin ? x - width : x;
}

/**
 * Chi so muc ke tiep khi bam phim dieu huong, bo qua muc bi tat. Mui ten quay
 * vong; Home/End ve muc bat dau/cuoi. Khong con muc nao bat thi tra -1.
 */
export function nextMenuIndex(
  disabled: readonly boolean[],
  current: number,
  move: 'next' | 'prev' | 'first' | 'last'
): number {
  const count = disabled.length;
  if (!disabled.some((off) => !off)) return -1;
  if (move === 'first') return disabled.findIndex((off) => !off);
  if (move === 'last') {
    for (let i = count - 1; i >= 0; i--) if (!disabled[i]) return i;
    return -1;
  }
  const step = move === 'next' ? 1 : -1;
  let index = current < 0 ? (step === 1 ? -1 : count) : current;
  for (let i = 0; i < count; i++) {
    index = (index + step + count) % count;
    if (!disabled[index]) return index;
  }
  return -1;
}

/** Phim mo menu bang ban phim: Shift+F10 hoac phim ContextMenu (phim "menu"). */
export function isContextMenuKey(event: { key: string; shiftKey: boolean }): boolean {
  return event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
}

export function useContextMenu<T>() {
  const [state, setState] = useState<ContextMenuState<T> | null>(null);

  const openFor = useCallback(
    (element: HTMLElement, payload: T, point?: { x: number; y: number }) => {
      /* Focus phan tu truoc khi mo: useDialog ghi nho phan tu dang focus luc mo de
       tra focus ve khi dong. `tabIndex` >= -1 (dong bang, the) moi focus duoc. */
      if (element.matches('a[href],button,input,select,textarea,[tabindex]')) {
        element.focus({ preventScroll: true });
      }
      const rect = element.getBoundingClientRect();
      setState({
        x: point?.x ?? rect.left + Math.min(24, rect.width / 2),
        y: point?.y ?? rect.top + Math.min(rect.height, 32),
        payload,
      });
    },
    []
  );

  /* Phan tu + du lieu cua lan cham dang dem gio; bo dem dung chung cho ca bang. */
  const pressTarget = useRef<{ element: HTMLElement; payload: T } | null>(null);
  const [longPress] = useState(() =>
    createLongPress({
      onLongPress: (point) => {
        const target = pressTarget.current;
        /* Phan tu da bi thay trong luc dem gio (vd the co hoi chuyen sang trang
           thai keo cua dnd-kit) thi khong mo menu giua chung cu chi keo. */
        if (!target?.element.isConnected) return;
        // Bo vung boi chu iOS co the da bat dau truoc khi CSS kip chan.
        window.getSelection()?.removeAllRanges();
        openFor(target.element, target.payload, point);
      },
    })
  );

  const onContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLElement>, payload: T) => {
      /* Android ban `contextmenu` khi cham giu: neu bo dem da mo menu thi chi
         chan menu trinh duyet, khong mo lan hai. */
      if (longPress.takeContextMenu()) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      /* Nhuong menu cua trinh duyet khi bam phai vao lien ket/o nhap (mo tab moi,
         sao chep dia chi, dan…) hoac vao doan chu dang boi den (sao chep). */
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('a[href],input,textarea,[contenteditable="true"]')) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode))
        return;
      event.preventDefault();
      event.stopPropagation();
      /* Shift+F10 tren mot so trinh duyet ban thang su kien contextmenu voi toa do
         0,0 — khi do neo vao phan tu thay vi goc man hinh. */
      const fromKeyboard = event.clientX === 0 && event.clientY === 0;
      openFor(
        event.currentTarget,
        payload,
        fromKeyboard ? undefined : { x: event.clientX, y: event.clientY }
      );
    },
    [openFor, longPress]
  );

  /** Tra ve true neu da mo menu (da preventDefault) — noi goi bo qua xu ly phim con lai. */
  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>, payload: T): boolean => {
      if (!isContextMenuKey(event)) return false;
      event.preventDefault();
      event.stopPropagation();
      openFor(event.currentTarget, payload);
      return true;
    },
    [openFor]
  );

  const close = useCallback(() => setState(null), []);

  /** Cac handler chuot phai + cham giu cho mot phan tu (dong bang, the…). */
  const bind = useCallback(
    (payload: T) => ({
      'data-touch-menu': '',
      onContextMenu: (event: ReactMouseEvent<HTMLElement>) => onContextMenu(event, payload),
      onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
        if (event.pointerType !== 'touch' || !event.isPrimary) return;
        // Cham giu lien ket / o nhap giu hanh vi cua he dieu hanh, nhu chuot phai.
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest('a[href],input,textarea,select,[contenteditable="true"]')) return;
        pressTarget.current = { element: event.currentTarget, payload };
        longPress.start({ x: event.clientX, y: event.clientY });
      },
      onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
        if (event.pointerType === 'touch') longPress.move({ x: event.clientX, y: event.clientY });
      },
      onPointerUp: () => longPress.end(),
      onPointerCancel: () => longPress.end(),
      /* Nhac tay sau cham giu van sinh `click` — chan o pha capture de nut/lien
         ket ben trong (mo chi tiet, goi dien…) khong chay. */
      onClickCapture: (event: ReactMouseEvent<HTMLElement>) => {
        if (!longPress.takeClick()) return;
        event.preventDefault();
        event.stopPropagation();
      },
    }),
    [onContextMenu, longPress]
  );

  /* Cuon trang (vd cuon quan tinh) trong luc dang dem gio thi huy. */
  useEffect(() => {
    const onScroll = () => {
      if (longPress.isPending()) longPress.end();
    };
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [longPress]);

  /** Huy cham giu dang dem gio, vd khi mot cu chi khac (keo-tha) vua bat dau. */
  const cancelLongPress = useCallback(() => longPress.end(), [longPress]);

  /**
   * Mo menu tu mot nut hien (vd nut "…" tren man cam ung): menu nam ngay duoi
   * nut, canh mep phai voi nut. Nut duoc focus truoc de dong menu xong focus ve nut.
   */
  const openFrom = useCallback((anchor: HTMLElement, payload: T) => {
    if (anchor.matches('a[href],button,input,select,textarea,[tabindex]')) {
      anchor.focus({ preventScroll: true });
    }
    const rect = anchor.getBoundingClientRect();
    setState({ x: rect.right, y: rect.bottom, payload, alignEnd: true });
  }, []);

  return { state, onContextMenu, onKeyDown, bind, cancelLongPress, close, openFrom };
}

type FlatItem = { item: ContextMenuItem; index: number };
type Block =
  | { kind: 'separator' }
  | { kind: 'item'; entry: FlatItem }
  | { kind: 'group'; label: string; entries: FlatItem[] };

/** Danh so cac muc theo thu tu hien thi (ke ca muc trong nhom) de dieu huong phim. */
function indexEntries(entries: ContextMenuEntry[]): { blocks: Block[]; flat: FlatItem[] } {
  const flat: FlatItem[] = [];
  const add = (item: ContextMenuItem) => {
    const entry = { item, index: flat.length };
    flat.push(entry);
    return entry;
  };
  const blocks = entries.map((entry): Block => {
    if (entry.type === 'separator') return { kind: 'separator' };
    if (entry.type === 'group')
      return { kind: 'group', label: entry.label, entries: entry.items.map(add) };
    return { kind: 'item', entry: add(entry) };
  });
  return { blocks, flat };
}

export function ContextMenu<T>({
  state,
  onClose,
  label,
  items,
}: {
  state: ContextMenuState<T> | null;
  onClose: () => void;
  /** Ten menu cho trinh doc man hinh, vd "Thao tác cho Công ty A". */
  label: string;
  items: ContextMenuEntry[] | ((payload: T) => ContextMenuEntry[]);
}) {
  if (!state) return null;
  const entries = typeof items === 'function' ? items(state.payload) : items;
  return (
    <OpenMenu
      x={state.x}
      y={state.y}
      alignEnd={state.alignEnd}
      onClose={onClose}
      label={label}
      entries={entries}
    />
  );
}

function OpenMenu({
  x,
  y,
  alignEnd = false,
  onClose,
  label,
  entries,
}: {
  x: number;
  y: number;
  alignEnd?: boolean;
  onClose: () => void;
  label: string;
  entries: ContextMenuEntry[];
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const idBase = useId();
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const closeRef = useRef(onClose);
  /* Cham giu mo menu ngay duoi ngon tay: nhac tay co the sinh `click` trung vao muc
     dang nam duoi ngon tay (vd "Trung bình") va chay thao tac ngoai y muon. Chi
     nhan click tu con tro khi da co mot lan nhan (pointerdown) BEN TRONG menu tu luc
     mo; click tu ban phim (detail 0: Enter/Space) luon duoc nhan. */
  const pressedInside = useRef(false);
  closeRef.current = onClose;

  /* Esc dong + tra focus ve phan tu da mo; khong bay focus/khoa cuon vi day la
     lop phu nhe. focusOnOpen=false: muc dau tien tu focus ben duoi (bo qua muc tat). */
  useDialog({ open: true, onClose, containerRef: menuRef, trapFocus: false, focusOnOpen: false });

  const { blocks, flat } = indexEntries(entries);
  const disabled = flat.map(({ item }) => Boolean(item.disabled));

  useLayoutEffect(() => {
    const node = menuRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    // Canh phai theo nut khi du cho; khong thi de placeMenu tu dat nhu binh thuong.
    const startX = anchoredStartX(x, rect.width, alignEnd);
    setPos(
      placeMenu(
        { x: startX, y },
        { width: rect.width, height: rect.height },
        { width: window.innerWidth, height: window.innerHeight }
      )
    );
  }, [x, y, alignEnd]);

  useEffect(() => {
    const target = menuRef.current?.querySelector<HTMLElement>(
      '[role^="menuitem"]:not([aria-disabled="true"])'
    );
    (target ?? menuRef.current)?.focus({ preventScroll: true });
  }, []);

  /* Dong khi bam ra ngoai, cuon (tru cuon ben trong menu), doi kich thuoc cua so
     hoac cua so mat focus — menu dinh toa do co dinh nen khong duoc troi lech. */
  useEffect(() => {
    const inside = (target: EventTarget | null) =>
      target instanceof Node && Boolean(menuRef.current?.contains(target));
    const onPointerDown = (event: PointerEvent) => {
      if (!inside(event.target)) closeRef.current();
    };
    /* Bam phai lam the nhan focus; trinh duyet cuon cot vai px de lo the (scroll-margin)
       NGAY SAU khi menu mo — cu cuon do khong phai nguoi dung, bo qua trong 400ms dau. */
    const openedAt = performance.now();
    const onScroll = (event: Event) => {
      if (performance.now() - openedAt < 400) return;
      if (!inside(event.target)) closeRef.current();
    };
    const onDismiss = () => closeRef.current();
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('blur', onDismiss);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('blur', onDismiss);
    };
  }, []);

  const focusAt = (index: number) => {
    if (index >= 0) itemRefs.current[index]?.focus({ preventScroll: false });
  };

  const currentIndex = () =>
    itemRefs.current.findIndex((el) => el !== null && el === document.activeElement);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, 'next' | 'prev' | 'first' | 'last'> = {
      ArrowDown: 'next',
      ArrowUp: 'prev',
      Home: 'first',
      End: 'last',
      PageUp: 'first',
      PageDown: 'last',
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      focusAt(nextMenuIndex(disabled, currentIndex(), move));
      return;
    }
    if (event.key === 'Tab') {
      // Tab roi menu: dong lai va tra focus ve phan tu da mo (theo APG menu).
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key.length === 1 && /\S/.test(event.key) && !event.ctrlKey && !event.metaKey) {
      // Go chu cai dau: nhay toi muc ke tiep bat dau bang chu do.
      const char = event.key.toLocaleLowerCase('vi');
      const start = currentIndex();
      for (let step = 1; step <= flat.length; step++) {
        const index = (start + step + flat.length) % flat.length;
        const entry = flat[index];
        if (
          entry &&
          !entry.item.disabled &&
          entry.item.label.toLocaleLowerCase('vi').startsWith(char)
        ) {
          event.preventDefault();
          focusAt(index);
          return;
        }
      }
    }
  };

  const select = (item: ContextMenuItem) => {
    if (item.disabled) return;
    /* Dong truoc (focus ve phan tu kich hoat) roi moi chay thao tac: hop thoai mo
       ra se ghi nho dung phan tu do de tra focus khi dong. */
    onClose();
    item.onSelect();
  };

  const renderItem = ({ item, index }: FlatItem) => {
    const Icon = item.icon;
    const radio = item.checked !== undefined;
    return (
      <button
        key={`${index}-${item.label}`}
        ref={(el) => {
          itemRefs.current[index] = el;
        }}
        type="button"
        role={radio ? 'menuitemradio' : 'menuitem'}
        aria-checked={radio ? item.checked : undefined}
        aria-disabled={item.disabled || undefined}
        tabIndex={-1}
        onClick={(event) => {
          if (event.detail !== 0 && !pressedInside.current) return;
          select(item);
        }}
        onMouseEnter={(event) => {
          if (!item.disabled) event.currentTarget.focus({ preventScroll: true });
        }}
        className={`flex min-h-11 w-full items-center gap-2.5 rounded-control px-2.5 text-left text-sm outline-none fine:min-h-8 ${
          item.disabled
            ? 'cursor-default text-tr-muted opacity-60'
            : item.danger
              ? 'text-tr-danger hover:bg-tr-danger/10 focus:bg-tr-danger/10'
              : 'text-tr-text hover:bg-tr-hover focus:bg-tr-hover'
        }`}
      >
        <span className="flex w-4 shrink-0 justify-center" aria-hidden="true">
          {radio ? item.checked ? <Check size={16} /> : null : Icon ? <Icon size={16} /> : null}
        </span>
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        {item.shortcut && (
          <kbd aria-hidden="true" className="shrink-0 font-sans text-xs text-tr-muted">
            {item.shortcut}
          </kbd>
        )}
      </button>
    );
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={(event) => {
        event.stopPropagation();
        onKeyDown(event);
      }}
      /* Portal van noi bot su kien React len cay cha (vd the co hoi co onClick mo
         chi tiet) — chan lai o day. */
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        pressedInside.current = true;
        event.stopPropagation();
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{
        left: pos?.left ?? x,
        top: pos?.top ?? y,
        // opacity chu khong phai visibility: muc dau phai focus duoc ngay lan ve dau.
        opacity: pos ? 1 : 0,
        maxHeight: `calc(100dvh - ${MARGIN * 2}px)`,
      }}
      className="tr-popover-shadow tr-scroll fixed z-popover max-w-[20rem] min-w-[13rem] overflow-y-auto rounded-panel border border-tr-border bg-tr-panel p-1 outline-none"
    >
      {blocks.map((block, blockIndex) => {
        if (block.kind === 'separator')
          return (
            <div
              key={`sep-${blockIndex}`}
              role="separator"
              className="mx-1 my-1 h-px bg-tr-border"
            />
          );
        if (block.kind === 'group') {
          const headingId = `${idBase}-g${blockIndex}`;
          return (
            <div key={`group-${blockIndex}`} role="group" aria-labelledby={headingId}>
              <div
                id={headingId}
                className="px-2.5 pt-1.5 pb-1 text-xs font-semibold text-tr-muted"
              >
                {block.label}
              </div>
              {block.entries.map(renderItem)}
            </div>
          );
        }
        return renderItem(block.entry);
      })}
    </div>,
    document.body
  );
}
