import { describe, expect, it } from 'vitest';
import { anchoredStartX, placeMenu } from './ContextMenu';

describe('anchoredStartX (mo tu nut "…")', () => {
  it('canh mep phai menu voi mep phai nut khi du cho', () => {
    expect(anchoredStartX(380, 208, true)).toBe(172);
  });

  it('khong du cho ben trai thi giu x, de placeMenu tu dat', () => {
    expect(anchoredStartX(150, 208, true)).toBe(150);
  });

  it('khong canh phai (chuot phai, cham giu) thi giu nguyen diem bam', () => {
    expect(anchoredStartX(380, 208, false)).toBe(380);
  });

  it('ket hop placeMenu: nut o goc phai man 390px, menu nam trong khung nhin', () => {
    const start = anchoredStartX(386, 208, true);
    const pos = placeMenu(
      { x: start, y: 100 },
      { width: 208, height: 300 },
      { width: 390, height: 844 }
    );
    // Nut sat mep: 178 + 208 lan vao le 8px nen placeMenu day vao con 174.
    expect(pos.left).toBe(174);
    expect(pos.left + 208).toBeLessThanOrEqual(390 - 8);
  });
});
