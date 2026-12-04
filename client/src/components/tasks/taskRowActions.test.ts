import { describe, expect, it } from 'vitest';
import {
  cardIdFromSearch,
  duePresetDate,
  matchesDuePreset,
  rowMoveIndex,
  taskLink,
  taskRowShortcut,
  visibleTaskColumns,
} from './taskRowActions';

const key = (
  k: string,
  mods: Partial<Record<'meta' | 'ctrl' | 'shift' | 'alt', boolean>> = {}
) => ({
  key: k,
  metaKey: Boolean(mods.meta),
  ctrlKey: Boolean(mods.ctrl),
  shiftKey: Boolean(mods.shift),
  altKey: Boolean(mods.alt),
});

describe('taskLink / cardIdFromSearch', () => {
  it('tao va doc lai lien ket', () => {
    expect(taskLink(42)).toBe('/tasks?card=42');
    expect(cardIdFromSearch('?card=42')).toBe(42);
    expect(cardIdFromSearch('?scope=all&card=7')).toBe(7);
  });
  it('bo qua gia tri sai', () => {
    expect(cardIdFromSearch('')).toBeNull();
    expect(cardIdFromSearch('?card=abc')).toBeNull();
    expect(cardIdFromSearch('?card=0')).toBeNull();
    expect(cardIdFromSearch('?card=-3')).toBeNull();
  });
});

describe('duePresetDate', () => {
  // 2026-12-04 la thu Sau.
  const friday = new Date(2026, 11, 4, 15, 30);
  it('hom nay, ngay mai, bo han', () => {
    expect(duePresetDate('today', friday)).toBe('2026-12-04');
    expect(duePresetDate('tomorrow', friday)).toBe('2026-12-05');
    expect(duePresetDate('none', friday)).toBeNull();
  });
  it('tuan sau la thu Hai ke tiep', () => {
    expect(duePresetDate('nextWeek', friday)).toBe('2026-12-07');
    expect(duePresetDate('nextWeek', new Date(2026, 11, 7))).toBe('2026-12-14'); // thu Hai
    expect(duePresetDate('nextWeek', new Date(2026, 11, 6))).toBe('2026-12-07'); // Chu nhat
  });
  it('qua thang/nam', () => {
    expect(duePresetDate('tomorrow', new Date(2026, 11, 31))).toBe('2027-01-01');
  });
  it('matchesDuePreset so theo ngay, bo phan gio', () => {
    expect(matchesDuePreset('2026-12-05 09:00:00', 'tomorrow', friday)).toBe(true);
    expect(matchesDuePreset(null, 'none', friday)).toBe(true);
    expect(matchesDuePreset('2026-12-04', 'none', friday)).toBe(false);
  });
});

describe('taskRowShortcut', () => {
  it('⌘L / Ctrl+L sao chep lien ket', () => {
    expect(taskRowShortcut(key('l', { meta: true }))).toBe('copyLink');
    expect(taskRowShortcut(key('L', { ctrl: true }))).toBe('copyLink');
  });
  it('⌘⇧L la khoa man hinh, khong phai cua dong', () => {
    expect(taskRowShortcut(key('L', { meta: true, shift: true }))).toBeNull();
  });
  it('⌘↵ hoan thanh', () => {
    expect(taskRowShortcut(key('Enter', { meta: true }))).toBe('toggleDone');
    expect(taskRowShortcut(key('Enter', { ctrl: true }))).toBe('toggleDone');
    expect(taskRowShortcut(key('Enter'))).toBeNull();
  });
  it('Delete/Backspace xoa, co phim bo tro thi khong', () => {
    expect(taskRowShortcut(key('Delete'))).toBe('delete');
    expect(taskRowShortcut(key('Backspace'))).toBe('delete');
    expect(taskRowShortcut(key('Backspace', { meta: true }))).toBeNull();
    expect(taskRowShortcut(key('Delete', { shift: true }))).toBeNull();
    expect(taskRowShortcut(key('a'))).toBeNull();
  });
});

describe('visibleTaskColumns', () => {
  const columns = ['priority', 'dueDate', 'assignee', 'status', 'customer', 'progress'] as const;
  it('giu nguyen khi khong neo', () => {
    expect(visibleTaskColumns([...columns], false)).toEqual([...columns]);
  });
  it('an cot phu khi khung chi tiet mo', () => {
    expect(visibleTaskColumns([...columns, 'project'], true)).toEqual([
      'priority',
      'dueDate',
      'assignee',
      'status',
    ]);
  });
  it('man hep (duoi 1440px) an them Nguoi phu trach khi neo', () => {
    expect(visibleTaskColumns([...columns], true, true)).toEqual(['priority', 'dueDate', 'status']);
    expect(visibleTaskColumns([...columns], false, true)).toEqual([...columns]);
  });
});

describe('rowMoveIndex', () => {
  it('di chuyen va kep trong danh sach', () => {
    expect(rowMoveIndex('ArrowDown', 0, 3)).toBe(1);
    expect(rowMoveIndex('ArrowDown', 2, 3)).toBe(2);
    expect(rowMoveIndex('ArrowUp', 0, 3)).toBe(0);
    expect(rowMoveIndex('Home', 2, 3)).toBe(0);
    expect(rowMoveIndex('End', 0, 3)).toBe(2);
  });
  it('phim khac hoac danh sach rong thi null', () => {
    expect(rowMoveIndex('a', 0, 3)).toBeNull();
    expect(rowMoveIndex('ArrowDown', 0, 0)).toBeNull();
  });
});
