import { describe, expect, it } from 'vitest';
import {
  assistantPrefillFor,
  contextCommandsFor,
  inspectorCommandLabel,
  matchContextShortcut,
  paletteKeyHints,
  taskComposerFor,
  topResultEntity,
  type PaletteEntity,
} from './paletteContext';

const customer: PaletteEntity = { kind: 'customer', id: 7, name: 'Vĩnh Phát' };
const deal: PaletteEntity = { kind: 'deal', id: 12, name: 'Gia hạn bảo trì' };

const key = (overrides: Partial<Parameters<typeof matchContextShortcut>[0]>) => ({
  key: 'Enter',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...overrides,
});

describe('contextCommandsFor', () => {
  it('khong co ket qua khach hang/co hoi thi khong co lenh', () => {
    expect(contextCommandsFor(null, { createTask: true, askAssistant: true })).toEqual([]);
  });

  it('du quyen thi co ca hai lenh, tao viec dung truoc', () => {
    expect(contextCommandsFor(customer, { createTask: true, askAssistant: true })).toEqual([
      'createTask',
      'askAssistant',
    ]);
    expect(contextCommandsFor(deal, { createTask: true, askAssistant: true })).toEqual([
      'createTask',
      'askAssistant',
    ]);
  });

  it('khong mo duoc Tro ly thi an lenh hoi AI', () => {
    expect(contextCommandsFor(customer, { createTask: true, askAssistant: false })).toEqual([
      'createTask',
    ]);
  });

  it('khong co quyen tao viec thi an lenh tao viec', () => {
    expect(contextCommandsFor(deal, { createTask: false, askAssistant: true })).toEqual([
      'askAssistant',
    ]);
  });
});

describe('matchContextShortcut', () => {
  it('Enter tron giu nguyen viec mo ket qua', () => {
    expect(matchContextShortcut(key({}))).toBeNull();
  });

  it('⌘↵ va Ctrl+↵ deu la tao viec', () => {
    expect(matchContextShortcut(key({ metaKey: true }))).toBe('createTask');
    expect(matchContextShortcut(key({ ctrlKey: true }))).toBe('createTask');
  });

  it('⌥↵ / Alt+↵ la hoi AI', () => {
    expect(matchContextShortcut(key({ altKey: true }))).toBe('askAssistant');
  });

  it('to hop la hoac phim khac thi bo qua', () => {
    expect(matchContextShortcut(key({ ctrlKey: true, altKey: true }))).toBeNull();
    expect(matchContextShortcut(key({ metaKey: true, shiftKey: true }))).toBeNull();
    expect(matchContextShortcut(key({ key: 'k', ctrlKey: true }))).toBeNull();
  });

  it('dang go bang bo go tieng Viet thi khong bat', () => {
    expect(matchContextShortcut(key({ ctrlKey: true, isComposing: true }))).toBeNull();
  });
});

describe('topResultEntity', () => {
  it('lay dong dau cua nhom dau tien co ket qua', () => {
    expect(
      topResultEntity([{ count: 0 }, { count: 2, first: customer }, { count: 1, first: deal }])
    ).toBe(customer);
  });

  it('dong dau khong phai khach hang/co hoi thi khong co ket qua dang chon', () => {
    expect(topResultEntity([{ count: 1 }, { count: 2, first: customer }])).toBeNull();
    expect(topResultEntity([])).toBeNull();
  });
});

describe('taskComposerFor', () => {
  it('khach hang gan customer_id', () => {
    expect(taskComposerFor(customer)).toEqual({ context: { customer_id: 7 } });
  });

  it('co hoi gan deal_id (may chu suy ra khach hang)', () => {
    expect(taskComposerFor(deal)).toEqual({ context: { deal_id: 12 } });
  });
});

describe('assistantPrefillFor', () => {
  it('cau hoi neu ten va ngu canh dung ban ghi', () => {
    const customerPrefill = assistantPrefillFor(customer);
    expect(customerPrefill.prompt).toContain('«Vĩnh Phát»');
    expect(customerPrefill.context).toEqual({ type: 'customer', id: 7 });
    const dealPrefill = assistantPrefillFor(deal);
    expect(dealPrefill.prompt).toContain('«Gia hạn bảo trì»');
    expect(dealPrefill.context).toEqual({ type: 'deal', id: 12 });
  });
});

describe('inspector', () => {
  it('nhan theo trang thai', () => {
    expect(inspectorCommandLabel(true)).toBe('Ẩn khung chi tiết');
    expect(inspectorCommandLabel(false)).toBe('Hiện khung chi tiết');
  });

  it('goi y phim theo he dieu hanh', () => {
    expect(paletteKeyHints(true)).toEqual({
      createTask: '⌘ ↵',
      askAssistant: '⌥ ↵',
      inspector: '⌥ ⌘ I',
    });
    expect(paletteKeyHints(false).inspector).toBe('Ctrl Alt I');
  });
});
