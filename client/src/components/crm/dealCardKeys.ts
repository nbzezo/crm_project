/**
 * Logic ban phim thuan cua the co hoi tren bang Kanban (khong phu thuoc DOM/React)
 * de test duoc trong moi truong node.
 */
import { IS_APPLE, MOD_KEY } from '../../lib/platform';

export type DealCardKeyAction =
  | 'toggle-inspector'
  | 'close-inspector'
  | 'focus-prev'
  | 'focus-next'
  | 'next-stage'
  | 'new-task'
  | 'copy-link';

export interface KeyLike {
  key: string;
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/**
 * Doi mot lan bam phim tren the (dang focus) thanh hanh dong.
 *
 * - Space chi mo/dong khung chi tiet khi che do inspector bat; con lai tra null
 *   de dnd-kit nhan Space nhu cu (nhac the len de keo). Khi inspector bat, keo
 *   bang ban phim bat dau bang Enter.
 * - ⌘T bi trinh duyet giu (mo tab moi, khong chan duoc) nen "Tạo việc tiếp theo"
 *   dung ⌥T / Alt+T; doc `code` vi tren Mac ⌥T sinh ky tu "†".
 * - ⌘L / Ctrl+L va ⌘→ / Ctrl+→ chan duoc khi trang dang focus.
 */
export function dealCardKeyAction(
  event: KeyLike,
  state: { docked: boolean; inspectorOpen: boolean }
): DealCardKeyAction | null {
  const mod = event.metaKey || event.ctrlKey;
  const plain = !mod && !event.altKey && !event.shiftKey;
  if (plain) {
    if (event.key === ' ' || event.code === 'Space')
      return state.docked ? 'toggle-inspector' : null;
    if (event.key === 'Escape') return state.inspectorOpen ? 'close-inspector' : null;
    if (event.key === 'ArrowUp') return 'focus-prev';
    if (event.key === 'ArrowDown') return 'focus-next';
    return null;
  }
  if (mod && !event.altKey && !event.shiftKey) {
    if (event.key === 'ArrowRight') return 'next-stage';
    if (event.code === 'KeyL') return 'copy-link';
    return null;
  }
  if (event.altKey && !mod && !event.shiftKey && event.code === 'KeyT') return 'new-task';
  return null;
}

/** Goi y phim tat hien trong menu chuot phai. */
export const DEAL_SHORTCUT_HINTS = {
  nextStage: `${MOD_KEY} →`,
  newTask: IS_APPLE ? '⌥ T' : 'Alt T',
  copyLink: `${MOD_KEY} L`,
  inspector: 'Space',
} as const;

/**
 * Giai doan MO ke tiep theo thu tu pipeline. Bo qua giai doan da tat; dang o
 * giai doan dong (thanh cong/that bai), o giai doan mo cuoi cung, hoac giai doan
 * khong con trong cau hinh thi tra null (khong lam gi).
 */
export function nextOpenStage(
  stages: readonly { key: string; category: string; is_active: number }[],
  current: string
): string | null {
  const index = stages.findIndex((stage) => stage.key === current);
  if (index < 0 || stages[index]!.category !== 'open') return null;
  for (const stage of stages.slice(index + 1)) {
    if (stage.category === 'open' && stage.is_active === 1) return stage.key;
  }
  return null;
}

/** Id lien ke trong cung cot (khong quay vong); het danh sach thi tra null. */
export function adjacentId(
  ids: readonly number[],
  current: number,
  direction: 'prev' | 'next'
): number | null {
  const index = ids.indexOf(current);
  if (index < 0) return null;
  return ids[index + (direction === 'next' ? 1 : -1)] ?? null;
}
