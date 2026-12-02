// The client tsconfig intentionally omits Node types; Vitest runs this file in Node.
// @ts-expect-error Node types are not part of the browser application bundle.
import fs from 'node:fs';
// @ts-expect-error Node types are not part of the browser application bundle.
import path from 'node:path';
import { describe, expect, it } from 'vitest';

declare const process: { cwd(): string };

/*
 * App.tsx chen mot <h1 class="sr-only"> cho moi route KHONG khai `visibleHeading`.
 * Route nao tu render h1 (qua PageHeader) ma quen co nay thi trang co HAI h1 —
 * loi da gap tren 10 route o ban 1.46.0. Bai nay buoc moi route khai co do tuong
 * minh, va doi chieu voi chinh file trang: khai `true` thi trang phai co h1,
 * khai `false` thi trang khong duoc tu render h1.
 *
 * Doc ma nguon main.tsx thay vi import: main.tsx goi createRoot ngay khi nap.
 */
const srcRoot = path.resolve(process.cwd(), 'src');
const mainSource: string = fs.readFileSync(path.join(srcRoot, 'main.tsx'), 'utf8');

/** Lay doan `{ ... }` can bang bat dau tu vi tri `open` (ky tu `{`). */
function balancedBlock(source: string, open: number): string {
  let depth = 0;
  for (let index = open; index < source.length; index++) {
    if (source[index] === '{') depth++;
    else if (source[index] === '}') {
      depth--;
      if (depth === 0) return source.slice(open, index + 1);
    }
  }
  throw new Error('Khối handle không đóng ngoặc');
}

/** Ten component -> duong dan module (tu `lazy(() => import(...))` va import thuong). */
function componentModules(): Map<string, string> {
  const modules = new Map<string, string>();
  for (const match of mainSource.matchAll(/const (\w+) = lazy\(\(\) => import\('([^']+)'\)\)/g)) {
    modules.set(match[1]!, match[2]!);
  }
  for (const match of mainSource.matchAll(/import \{([^}]+)\} from '([^']+)'/g)) {
    for (const name of match[1]!.split(',').map((part) => part.trim())) {
      if (name) modules.set(name, match[2]!);
    }
  }
  return modules;
}

function readModule(fromDir: string, specifier: string): { file: string; source: string } {
  const base = path.resolve(fromDir, specifier);
  const file = [`${base}.tsx`, `${base}.ts`].find((candidate) => fs.existsSync(candidate));
  if (!file) throw new Error(`Không tìm thấy module ${specifier}`);
  const source: string = fs.readFileSync(file, 'utf8');
  /* TasksPage chi la `export { TasksWorkspace as default } from '...'`: di theo mot buoc. */
  const reexport = /^export \{ \w+ as default \} from '([^']+)';?\s*$/m.exec(source.trim());
  return reexport ? readModule(path.dirname(file), reexport[1]!) : { file, source };
}

/** Ma cua component: voi file nhieu export (RouteError) chi lay than ham do. */
function componentSource(name: string, source: string): string {
  const declaration = new RegExp(`export function ${name}\\b`).exec(source);
  if (!declaration) return source;
  const next = source.indexOf('\nexport ', declaration.index + 1);
  return source.slice(declaration.index, next === -1 ? source.length : next);
}

const RENDERS_H1 = /<h1[\s>]|<PageHeader[\s>/]/;

type RouteEntry = { element: string; handle: string };

function routeEntries(): RouteEntry[] {
  const entries: RouteEntry[] = [];
  for (const match of mainSource.matchAll(/handle:\s*\{/g)) {
    const open = match.index! + match[0].length - 1;
    const handle = balancedBlock(mainSource, open);
    /* Phan tu `element:` gan nhat phia truoc `handle:` la cua cung route. */
    const before = mainSource.slice(0, match.index);
    const elements = [...before.matchAll(/element:\s*<(\w+)/g)];
    entries.push({ element: elements.at(-1)![1]!, handle });
  }
  return entries;
}

describe('tiêu đề h1 của route', () => {
  const entries = routeEntries();
  const modules = componentModules();

  it('đọc được danh sách route', () => {
    expect(entries.length).toBeGreaterThan(20);
  });

  it('route nào có trang cũng khai handle (chỉ route chuyển hướng được bỏ qua)', () => {
    const pageElements = [...mainSource.matchAll(/element:\s*<(\w+)/g)]
      .map((match) => match[1]!)
      .filter((name) => !['App', 'Navigate', 'NotesRedirect'].includes(name));
    expect(entries.length).toBe(pageElements.length);
  });

  it('mọi route khai visibleHeading tường minh (true hoặc false)', () => {
    const missing = entries
      .filter((entry) => !/\bvisibleHeading:\s*(?:true|false)\b/.test(entry.handle))
      .map((entry) => entry.element);
    expect(missing).toEqual([]);
  });

  it('visibleHeading khớp với việc trang có tự render h1 hay không', () => {
    const mismatched = entries.flatMap((entry) => {
      const specifier = modules.get(entry.element);
      if (!specifier) return [`${entry.element}: không tìm thấy import`];
      const { file, source } = readModule(srcRoot, specifier);
      const rendersH1 = RENDERS_H1.test(componentSource(entry.element, source));
      const declared = /\bvisibleHeading:\s*true\b/.test(entry.handle);
      return rendersH1 === declared
        ? []
        : [
            `${entry.element} (${path.relative(srcRoot, file)}): visibleHeading ${declared} nhưng trang ${rendersH1 ? 'có' : 'không có'} h1`,
          ];
    });
    expect(mismatched).toEqual([]);
  });
});
