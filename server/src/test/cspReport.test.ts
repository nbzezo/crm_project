import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-csp-'));
process.env.WORKFLOW_DATA_DIR = fixtureRoot;
process.env.WORKFLOW_DB_PATH = ':memory:';
process.env.WORKFLOW_SESSION_SECRET = 'test-secret-value-at-least-32-characters-long';

const { createApp } = await import('../app.ts');
const { closeDatabase } = await import('../db/connection.ts');
const { normalize } = await import('../routes/cspReport.ts');

let server: Server;
let baseUrl = '';

before(async () => {
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Khong khoi dong duoc test server');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  );
  closeDatabase();
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
});

test('normalize: dinh dang report-uri cu, bo query string cua trang', () => {
  assert.deepEqual(
    normalize({
      'csp-report': {
        'document-uri': 'http://crm.local/customers?q=Khach%20bi%20mat',
        'effective-directive': 'script-src-elem',
        'blocked-uri': 'https://cdn.example.com/x.js?token=abc',
      },
    }),
    [
      {
        directive: 'script-src-elem',
        blocked: 'https://cdn.example.com/x.js',
        page: '/customers',
      },
    ]
  );
});

test('normalize: Reporting API (mang), tu khoa inline/data giu dang ngan, bo muc rac', () => {
  assert.deepEqual(
    normalize([
      {
        type: 'csp-violation',
        body: {
          documentURL: 'http://crm.local/',
          effectiveDirective: 'style-src-attr',
          blockedURL: 'inline',
        },
      },
      {
        body: {
          documentURL: 'http://crm.local/a',
          effectiveDirective: 'img-src',
          blockedURL: 'data:image/png;base64,AAAA',
        },
      },
      { body: { documentURL: 'http://crm.local/' } },
      'rac',
      null,
    ]),
    [
      { directive: 'style-src-attr', blocked: 'inline', page: '/' },
      { directive: 'img-src', blocked: 'data:', page: '/a' },
    ]
  );
});

test('POST /api/csp-report khong can dang nhap, tra 204, moi loai vi pham chi ghi log mot lan', async () => {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => void warnings.push(args.map(String).join(' '));
  try {
    const body = JSON.stringify({
      'csp-report': {
        'document-uri': 'http://crm.local/deals?q=bi-mat',
        'effective-directive': 'connect-src',
        'blocked-uri': 'https://tracker.example.com/collect',
      },
    });
    for (let i = 0; i < 3; i += 1) {
      const response = await fetch(`${baseUrl}/api/csp-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/csp-report' },
        body,
      });
      assert.equal(response.status, 204);
    }
    const csp = warnings.filter((line) => line.startsWith('[csp]'));
    assert.equal(csp.length, 1);
    assert.match(
      csp[0]!,
      /connect-src chan "https:\/\/tracker\.example\.com\/collect" tai \/deals$/
    );
    assert.doesNotMatch(csp[0]!, /bi-mat/);
  } finally {
    console.warn = original;
  }
});

test('health bao dung luong o con trong', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  const data = (await response.json()) as { disk_free_mb: unknown; disk_low: unknown };
  assert.equal(typeof data.disk_free_mb, 'number');
  assert.equal(typeof data.disk_low, 'boolean');
});
