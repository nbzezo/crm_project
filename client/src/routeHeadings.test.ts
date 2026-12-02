// The client tsconfig intentionally omits Node types; Vitest runs this file in Node.
// @ts-expect-error Node types are not part of the browser application bundle.
import fs from 'node:fs';
// @ts-expect-error Node types are not part of the browser application bundle.
import path from 'node:path';
import { describe, expect, it } from 'vitest';

declare const process: { cwd(): string };

/*
 * App.tsx chen <h1 class="sr-only"> khi route KHONG khai `visibleHeading`. Trang nao
 * tu render h1 (PageHeader...) ma quen khai co nay se co HAI h1 (loi L1, ban 1.46.1).
 * Bat moi route co trang that phai khai tuong minh `true` hoac `false`.
 */
const REDIRECTS = new Set(['App', 'Navigate', 'NotesRedirect']);

describe('khai báo tiêu đề route', () => {
  it('mọi route con trong main.tsx khai visibleHeading tường minh', () => {
    const source: string = fs.readFileSync(path.resolve(process.cwd(), 'src', 'main.tsx'), 'utf8');
    const routerStart = source.indexOf('createBrowserRouter(');
    expect(routerStart).toBeGreaterThan(-1);
    const router = source.slice(routerStart);
    const elements = [...router.matchAll(/element:\s*<(\w+)/g)];
    expect(elements.length).toBeGreaterThan(20);

    const missing = elements.flatMap((match, index) => {
      const name = match[1] ?? '';
      if (REDIRECTS.has(name)) return [];
      const end = elements[index + 1]?.index ?? router.length;
      const block = router.slice(match.index, end);
      return /visibleHeading:\s*(true|false)\b/.test(block) ? [] : [name];
    });

    expect(missing).toEqual([]);
  });
});
