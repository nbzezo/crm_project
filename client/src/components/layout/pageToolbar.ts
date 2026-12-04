import { useLayoutEffect } from 'react';
import { create } from 'zustand';
import { useMediaQuery } from '../../lib/useMediaQuery';

/**
 * Thanh cong cu hop nhat kieu macOS (1.52.0): tu `xl` mot so trang dua tieu de,
 * mo ta mot dong va thao tac chinh LEN thanh tren (portal vao o `slot` cua
 * Topbar), bo khoi tieu de lon trong noi dung.
 *
 * `users` dem so trang dang lap o: Topbar dua vao do de thu o tim kiem ve be
 * rong co dinh, nhuong cho cho tieu de.
 */
export const TOOLBAR_QUERY = '(min-width: 1280px)';
/** Moc `2xl`: trang qua nhieu nut thi chi dua nut len thanh tren tu day. */
export const TOOLBAR_WIDE_QUERY = '(min-width: 1536px)';

interface PageToolbarState {
  slot: HTMLElement | null;
  users: number;
  setSlot: (slot: HTMLElement | null) => void;
  acquire: () => void;
  release: () => void;
}

export const usePageToolbarStore = create<PageToolbarState>((set) => ({
  slot: null,
  users: 0,
  setSlot: (slot) => set({ slot }),
  acquire: () => set((state) => ({ users: state.users + 1 })),
  release: () => set((state) => ({ users: Math.max(0, state.users - 1) })),
}));

/**
 * Tra ve phan tu dich de portal vao thanh tren, hoac `null` khi khong dung thanh
 * cong cu (tat, duoi `xl`, hoac Topbar chua gan). useLayoutEffect: Topbar doi bo
 * cuc truoc khi ve, khong chop mot khung hinh o tim kiem con rong.
 */
export function usePageToolbar(enabled = true): HTMLElement | null {
  const wide = useMediaQuery(TOOLBAR_QUERY);
  const slot = usePageToolbarStore((state) => state.slot);
  const target = enabled && wide ? slot : null;
  const active = target !== null;
  useLayoutEffect(() => {
    if (!active) return;
    const { acquire, release } = usePageToolbarStore.getState();
    acquire();
    return release;
  }, [active]);
  return target;
}
