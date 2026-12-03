import type { KeyboardEvent } from 'react';

/**
 * Dieu huong ban phim trong mot `role="menu"` (mau WAI-ARIA menu): mui ten
 * len/xuong vong qua cac `menuitem`, Home/End nhay dau/cuoi. Gan vao
 * `onKeyDown` cua phan tu menu.
 */
export function handleMenuKeyDown(event: KeyboardEvent<HTMLElement>): void {
  const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not([disabled]), [role="menuitemradio"]:not([disabled])'
    )
  );
  if (items.length === 0) return;
  event.preventDefault();
  const at = items.indexOf(document.activeElement as HTMLElement);
  let next = 0;
  if (event.key === 'End') next = items.length - 1;
  else if (event.key === 'ArrowDown') next = at < 0 ? 0 : (at + 1) % items.length;
  else if (event.key === 'ArrowUp')
    next = at < 0 ? items.length - 1 : (at - 1 + items.length) % items.length;
  items[next]?.focus();
}

/** Dua focus vao muc dau tien cua menu (goi khi menu vua mo). */
export function focusFirstMenuItem(menu: HTMLElement | null): void {
  menu?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();
}
