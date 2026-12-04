import type { TaskColumnKey } from './TaskWorkspaceTypes';

/**
 * Logic thuan (khong DOM, khong React) cho thao tac tren dong cong viec: menu
 * chuot phai, phim tat khi dong dang focus va che do khung chi tiet neo ben phai.
 */

/** Duong dan mo thang mot cong viec: trang Cong viec doc `?card=` roi mo ngan keo. */
export function taskLink(id: number): string {
  return `/tasks?card=${id}`;
}

/** Doc id the tu chuoi query (`?card=12`); sai dinh dang thi null. */
export function cardIdFromSearch(search: string): number | null {
  const raw = new URLSearchParams(search).get('card');
  if (!raw || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return id > 0 ? id : null;
}

export type DuePreset = 'today' | 'tomorrow' | 'nextWeek' | 'none';

function ymd(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Ngay han theo muc nhanh, dang 'YYYY-MM-DD' theo gio may. "Tuần sau" la thu Hai
 * cua tuan ke tiep (nhu Reminders/Todoist), khong phai +7 ngay.
 */
export function duePresetDate(preset: DuePreset, today: Date = new Date()): string | null {
  if (preset === 'none') return null;
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (preset === 'tomorrow') date.setDate(date.getDate() + 1);
  if (preset === 'nextWeek') {
    // getDay: 0 = Chu nhat. So ngay toi thu Hai ke tiep: 1..7.
    const day = date.getDay();
    date.setDate(date.getDate() + (day === 0 ? 1 : 8 - day));
  }
  return ymd(date);
}

/** Han hien tai cua viec co trung voi muc nhanh khong (de danh dau radio). */
export function matchesDuePreset(
  due: string | null | undefined,
  preset: DuePreset,
  today: Date = new Date()
): boolean {
  const value = due ? due.slice(0, 10) : null;
  return value === duePresetDate(preset, today);
}

export type TaskRowShortcut = 'copyLink' | 'toggleDone' | 'delete';

/**
 * Phim tat khi MOT dong/the cong viec dang focus:
 *  - ⌘L / Ctrl+L: sao chep lien ket. ⌘⇧L da la "Khóa màn hình" toan cuc nen
 *    khong dung; Ctrl+L khong nam trong nhom phim trinh duyet giu rieng, trang
 *    preventDefault duoc.
 *  - ⌘↵ / Ctrl+Enter: hoan thanh / bo hoan thanh.
 *  - Delete / Backspace (khong phim bo tro): xoa (co hoan tac).
 */
export function taskRowShortcut(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): TaskRowShortcut | null {
  const mod = event.metaKey || event.ctrlKey;
  if (mod && !event.shiftKey && !event.altKey) {
    if (event.key.toLowerCase() === 'l') return 'copyLink';
    if (event.key === 'Enter') return 'toggleDone';
    return null;
  }
  if (!mod && !event.shiftKey && !event.altKey && /^(Delete|Backspace)$/.test(event.key))
    return 'delete';
  return null;
}

/**
 * Cot an di khi khung chi tiet dang mo canh bang: thong tin da co trong khung,
 * con bang phai vua phan con lai ma khong cuon ngang.
 */
export const DOCKED_HIDDEN_COLUMNS: ReadonlySet<TaskColumnKey> = new Set<TaskColumnKey>([
  'startDate',
  'customer',
  'project',
  'board',
  'progress',
  'creator',
  'createdAt',
  'source',
]);

/**
 * Man 1280–1439px khi khung chi tiet mo: bang chi con ~640px, an them cot Nguoi phu
 * trach (khung chi tiet da hien nguoi phu trach) de bang khong cuon ngang. Giu Uu
 * tien, Han, Trang thai — ba cot dung de quet nhanh danh sach.
 */
export function visibleTaskColumns(
  columns: TaskColumnKey[],
  docked: boolean,
  narrow = false
): TaskColumnKey[] {
  if (!docked) return columns;
  return columns.filter(
    (column) => !DOCKED_HIDDEN_COLUMNS.has(column) && !(narrow && column === 'assignee')
  );
}

/** Chi so dong dich toi khi bam phim dieu huong; khong phai phim dieu huong thi null. */
export function rowMoveIndex(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  const moves: Record<string, number> = {
    ArrowDown: index + 1,
    ArrowUp: index - 1,
    Home: 0,
    End: count - 1,
  };
  const target = moves[key];
  if (target === undefined) return null;
  return Math.max(0, Math.min(count - 1, target));
}
