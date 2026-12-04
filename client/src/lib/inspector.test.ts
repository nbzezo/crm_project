import { describe, expect, it } from 'vitest';
import { isInspectorShortcut } from './inspector';

const base = { code: 'KeyI', altKey: true, metaKey: false, ctrlKey: false, shiftKey: false };

describe('isInspectorShortcut', () => {
  it('nhan ⌥⌘I va Ctrl+Alt+I', () => {
    expect(isInspectorShortcut({ ...base, metaKey: true })).toBe(true);
    expect(isInspectorShortcut({ ...base, ctrlKey: true })).toBe(true);
  });
  it('bo qua khi thieu Alt, co Shift hoac sai phim', () => {
    expect(isInspectorShortcut({ ...base, altKey: false, metaKey: true })).toBe(false);
    expect(isInspectorShortcut({ ...base, metaKey: true, shiftKey: true })).toBe(false);
    expect(isInspectorShortcut({ ...base, code: 'KeyJ', metaKey: true })).toBe(false);
    expect(isInspectorShortcut({ ...base })).toBe(false);
  });
});
