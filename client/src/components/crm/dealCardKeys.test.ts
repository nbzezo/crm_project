import { describe, expect, it } from 'vitest';
import { adjacentId, dealCardKeyAction, nextOpenStage, type KeyLike } from './dealCardKeys';

function key(patch: Partial<KeyLike>): KeyLike {
  return {
    key: '',
    code: '',
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...patch,
  };
}

const docked = { docked: true, inspectorOpen: false };
const plainBoard = { docked: false, inspectorOpen: false };

describe('dealCardKeyAction', () => {
  it('Space mo/dong khung chi khi inspector bat, con lai de dnd-kit', () => {
    expect(dealCardKeyAction(key({ key: ' ', code: 'Space' }), docked)).toBe('toggle-inspector');
    expect(dealCardKeyAction(key({ key: ' ', code: 'Space' }), plainBoard)).toBeNull();
  });

  it('Enter khong bao gio bi chan (dnd-kit nhac the)', () => {
    expect(dealCardKeyAction(key({ key: 'Enter', code: 'Enter' }), docked)).toBeNull();
  });

  it('Esc chi dong khi khung dang mo', () => {
    expect(dealCardKeyAction(key({ key: 'Escape' }), docked)).toBeNull();
    expect(dealCardKeyAction(key({ key: 'Escape' }), { ...docked, inspectorOpen: true })).toBe(
      'close-inspector'
    );
  });

  it('mui ten len/xuong chuyen the; co phim bo tro thi bo qua', () => {
    expect(dealCardKeyAction(key({ key: 'ArrowUp' }), plainBoard)).toBe('focus-prev');
    expect(dealCardKeyAction(key({ key: 'ArrowDown' }), plainBoard)).toBe('focus-next');
    expect(dealCardKeyAction(key({ key: 'ArrowDown', shiftKey: true }), plainBoard)).toBeNull();
  });

  it('⌘→ / Ctrl+→ chuyen giai doan ke tiep', () => {
    expect(dealCardKeyAction(key({ key: 'ArrowRight', metaKey: true }), plainBoard)).toBe(
      'next-stage'
    );
    expect(dealCardKeyAction(key({ key: 'ArrowRight', ctrlKey: true }), plainBoard)).toBe(
      'next-stage'
    );
    expect(dealCardKeyAction(key({ key: 'ArrowRight' }), plainBoard)).toBeNull();
  });

  it('⌘L sao chep lien ket, khong nhan khi co Alt (AltGr) hoac Shift', () => {
    expect(dealCardKeyAction(key({ key: 'l', code: 'KeyL', metaKey: true }), plainBoard)).toBe(
      'copy-link'
    );
    expect(
      dealCardKeyAction(key({ key: 'l', code: 'KeyL', ctrlKey: true, altKey: true }), plainBoard)
    ).toBeNull();
    expect(
      dealCardKeyAction(key({ key: 'L', code: 'KeyL', ctrlKey: true, shiftKey: true }), plainBoard)
    ).toBeNull();
  });

  it('⌥T / Alt+T tao viec, doc theo code (⌥T tren Mac sinh "†")', () => {
    expect(dealCardKeyAction(key({ key: '†', code: 'KeyT', altKey: true }), plainBoard)).toBe(
      'new-task'
    );
    expect(
      dealCardKeyAction(key({ key: 't', code: 'KeyT', metaKey: true }), plainBoard)
    ).toBeNull();
  });
});

describe('nextOpenStage', () => {
  const stages = [
    { key: 'lead', category: 'open', is_active: 1 },
    { key: 'poc', category: 'open', is_active: 0 },
    { key: 'quoted', category: 'open', is_active: 1 },
    { key: 'won', category: 'won', is_active: 1 },
    { key: 'lost', category: 'lost', is_active: 1 },
  ];

  it('bo qua giai doan da tat', () => {
    expect(nextOpenStage(stages, 'lead')).toBe('quoted');
  });

  it('giai doan da tat van co giai doan ke tiep', () => {
    expect(nextOpenStage(stages, 'poc')).toBe('quoted');
  });

  it('giai doan mo cuoi cung, da dong hoac khong ton tai thi khong lam gi', () => {
    expect(nextOpenStage(stages, 'quoted')).toBeNull();
    expect(nextOpenStage(stages, 'won')).toBeNull();
    expect(nextOpenStage(stages, 'lost')).toBeNull();
    expect(nextOpenStage(stages, 'missing')).toBeNull();
  });
});

describe('adjacentId', () => {
  it('lay the lien ke, khong quay vong', () => {
    expect(adjacentId([1, 2, 3], 2, 'next')).toBe(3);
    expect(adjacentId([1, 2, 3], 2, 'prev')).toBe(1);
    expect(adjacentId([1, 2, 3], 3, 'next')).toBeNull();
    expect(adjacentId([1, 2, 3], 1, 'prev')).toBeNull();
    expect(adjacentId([1, 2, 3], 9, 'next')).toBeNull();
  });
});
