import { useEffect } from 'react';
import { create } from 'zustand';
import { storageGet, storageSet } from './safeStorage';
import { INSPECTOR_QUERY, useMediaQuery } from './useMediaQuery';

const STORAGE_KEY = 'workflow-inspector-enabled';

/**
 * Bat/tat che do inspector (khung chi tiet neo ben phai) cho moi trang ho tro:
 * Khach hang, Co hoi, Cong viec. Mot cong tac chung, nho qua lan tai, doi bang
 * ⌥⌘I (Mac) / Ctrl+Alt+I hoac lenh trong ⌘K. Tat thi cac trang quay ve cach mo
 * cu (ngan keo / trang chi tiet).
 */
interface InspectorState {
  enabled: boolean;
  toggle: () => void;
}

export const useInspectorStore = create<InspectorState>((set, get) => ({
  enabled: storageGet(STORAGE_KEY) !== '0',
  toggle: () => {
    const enabled = !get().enabled;
    storageSet(STORAGE_KEY, enabled ? '1' : '0');
    set({ enabled });
  },
}));

/** Trang dung inspector khi man hinh du rong VA nguoi dung chua tat no. */
export function useInspectorMode(): boolean {
  const wide = useMediaQuery(INSPECTOR_QUERY);
  const enabled = useInspectorStore((s) => s.enabled);
  return wide && enabled;
}

/** ⌥⌘I tren Mac, Ctrl+Alt+I noi khac. `code` de khong phu thuoc ky tu do Alt sinh ra. */
export function isInspectorShortcut(event: {
  code: string;
  altKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
}): boolean {
  return (
    event.code === 'KeyI' && event.altKey && !event.shiftKey && (event.metaKey || event.ctrlKey)
  );
}

/** Gan mot lan trong App: phim tat toan cuc bat/tat inspector. */
export function useInspectorShortcut(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isInspectorShortcut(event)) return;
      event.preventDefault();
      useInspectorStore.getState().toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
