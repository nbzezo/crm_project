import { describe, expect, it } from 'vitest';
import { nextHidden } from './useHideOnScroll';

describe('nextHidden', () => {
  it('an khi cuon xuong du nguong, hien khi cuon len', () => {
    expect(nextHidden(false, 40)).toBe(true);
    expect(nextHidden(true, -40)).toBe(false);
  });
  it('giu nguyen voi rung nhe duoi nguong', () => {
    expect(nextHidden(false, 3)).toBe(false);
    expect(nextHidden(true, -3)).toBe(true);
  });
});
