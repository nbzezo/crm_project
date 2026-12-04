/**
 * Cham giu (long-press) de mo menu ngu canh tren man hinh cam ung.
 *
 * iOS Safari khong ban `contextmenu` khi cham giu, nen phai tu dem gio. Android
 * Chrome thi CO ban `contextmenu` — bo dem nay phai nhuong/chan de menu khong mo
 * hai lan. Logic thuan (khong DOM, dong ho tiem vao duoc) de test bang vitest;
 * `useContextMenu` chi noi su kien con tro vao day.
 */

export const LONG_PRESS_DELAY = 500;
/** Ngon tay troi qua nguong nay (px) thi coi la cuon/keo, huy cham giu. */
export const LONG_PRESS_SLOP = 10;
/** Sau khi da mo bang cham giu, `contextmenu` goc den trong khoang nay bi bo qua. */
const NATIVE_GRACE_MS = 1000;

export type Point = { x: number; y: number };

export type LongPressTimer = {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
};

const browserTimer: LongPressTimer = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function movedTooFar(from: Point, to: Point, slop = LONG_PRESS_SLOP): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) > slop;
}

export function createLongPress({
  onLongPress,
  delay = LONG_PRESS_DELAY,
  slop = LONG_PRESS_SLOP,
  timer = browserTimer,
  now = () => Date.now(),
}: {
  onLongPress: (point: Point) => void;
  delay?: number;
  slop?: number;
  timer?: LongPressTimer;
  now?: () => number;
}) {
  let handle: unknown = null;
  let origin: Point | null = null;
  let down = false;
  /* Da mo menu trong lan cham nay -> click khi nhac tay phai bi nuot. */
  let fired = false;
  let firedAt = -Infinity;

  const clearTimer = () => {
    if (handle !== null) timer.clear(handle);
    handle = null;
  };

  return {
    start(point: Point) {
      clearTimer();
      origin = point;
      down = true;
      fired = false;
      handle = timer.set(() => {
        handle = null;
        fired = true;
        firedAt = now();
        onLongPress(point);
      }, delay);
    },
    move(point: Point) {
      if (handle !== null && origin && movedTooFar(origin, point, slop)) clearTimer();
    },
    /** Nhac tay, pointercancel (trinh duyet nhan cu chi cuon) hoac cuon trang. */
    end() {
      clearTimer();
      down = false;
    },
    isPending() {
      return handle !== null;
    },
    /** Goi trong click capture: true = click nay la nhac tay sau cham giu, phai nuot. */
    takeClick(): boolean {
      const swallow = fired;
      fired = false;
      return swallow;
    },
    /**
     * Goi khi `contextmenu` goc den. true = menu da mo bang cham giu, bo qua su
     * kien nay (Android ban ca hai). false = de duong goc mo menu; neu dang dem
     * gio thi huy bo dem (va van nuot click sau do).
     */
    takeContextMenu(): boolean {
      if (fired && (down || now() - firedAt < NATIVE_GRACE_MS)) return true;
      if (handle !== null) {
        clearTimer();
        fired = true;
        firedAt = now();
      }
      return false;
    },
  };
}

export type LongPress = ReturnType<typeof createLongPress>;
