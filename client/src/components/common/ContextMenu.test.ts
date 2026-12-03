import { describe, expect, it } from 'vitest';
import { isContextMenuKey, nextMenuIndex, placeMenu } from './ContextMenu';

describe('nextMenuIndex', () => {
  const none = [false, false, false];

  it('mui ten xuong/len quay vong o hai dau', () => {
    expect(nextMenuIndex(none, 0, 'next')).toBe(1);
    expect(nextMenuIndex(none, 2, 'next')).toBe(0);
    expect(nextMenuIndex(none, 0, 'prev')).toBe(2);
  });

  it('chua co muc nao focus: xuong ve muc dau, len ve muc cuoi', () => {
    expect(nextMenuIndex(none, -1, 'next')).toBe(0);
    expect(nextMenuIndex(none, -1, 'prev')).toBe(2);
  });

  it('bo qua muc bi tat, ke ca o Home/End', () => {
    const disabled = [true, false, true, false, true];
    expect(nextMenuIndex(disabled, 1, 'next')).toBe(3);
    expect(nextMenuIndex(disabled, 3, 'next')).toBe(1);
    expect(nextMenuIndex(disabled, 1, 'prev')).toBe(3);
    expect(nextMenuIndex(disabled, 3, 'first')).toBe(1);
    expect(nextMenuIndex(disabled, 1, 'last')).toBe(3);
  });

  it('tat ca bi tat thi tra -1', () => {
    expect(nextMenuIndex([true, true], 0, 'next')).toBe(-1);
    expect(nextMenuIndex([true, true], 0, 'first')).toBe(-1);
    expect(nextMenuIndex([], -1, 'last')).toBe(-1);
  });
});

describe('placeMenu', () => {
  const viewport = { width: 1000, height: 800 };
  const size = { width: 200, height: 300 };

  it('du cho thi dat dung tai diem bam', () => {
    expect(placeMenu({ x: 100, y: 100 }, size, viewport)).toEqual({ left: 100, top: 100 });
  });

  it('tran phai/duoi thi lat sang trai/len tren diem bam', () => {
    expect(placeMenu({ x: 900, y: 700 }, size, viewport)).toEqual({ left: 700, top: 400 });
  });

  it('menu lon hon khung nhin thi dinh vao le', () => {
    expect(placeMenu({ x: 50, y: 50 }, { width: 1200, height: 900 }, viewport)).toEqual({
      left: 8,
      top: 8,
    });
  });

  it('lat ra ngoai le trai/tren thi kep lai trong le', () => {
    expect(placeMenu({ x: 150, y: 100 }, { width: 900, height: 750 }, viewport)).toEqual({
      left: 92,
      top: 42,
    });
  });
});

describe('isContextMenuKey', () => {
  it('nhan Shift+F10 va phim ContextMenu', () => {
    expect(isContextMenuKey({ key: 'F10', shiftKey: true })).toBe(true);
    expect(isContextMenuKey({ key: 'ContextMenu', shiftKey: false })).toBe(true);
    expect(isContextMenuKey({ key: 'F10', shiftKey: false })).toBe(false);
    expect(isContextMenuKey({ key: 'Enter', shiftKey: true })).toBe(false);
  });
});
