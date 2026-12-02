import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

/*
 * Sao luu CSDL va tep tai len ra Google Drive (v49).
 *
 * Drive duoc thay bang mot ban gia trong bo nho, du de kiem nhung gi quan trong:
 * thu muc duoc tao dung, tep chi len MOT lan, ban sao CSDL cu bi don, xoa o CRM
 * khong lan sang Drive, thu muc bi xoa tay thi tao lai, va khoi phuc tep thieu.
 * Moi request khac (chinh test goi vao server) di qua fetch that.
 */

const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'workflow-drive-backup-'));
process.env.WORKFLOW_DATA_DIR = fixtureRoot;
process.env.WORKFLOW_DB_PATH = ':memory:';
process.env.WORKFLOW_SESSION_SECRET = 'test-secret-value-at-least-32-characters-long';
process.env.WORKFLOW_ADMIN_USER = 'admin';
process.env.WORKFLOW_ADMIN_PASSWORD = 'admin-password-1';
process.env.WORKFLOW_ADMIN_EMAIL = 'admin@congty.vn';

const { createApp } = await import('../app.ts');
const { db, closeDatabase, FILES_DIR, BACKUP_DIR } = await import('../db/connection.ts');
const { ensureAdminUser } = await import('../services/auth/bootstrapAdmin.ts');
const { setPassword } = await import('../services/auth/users.ts');
const { runDueDriveBackupCheck, runDriveFileSync, fileSyncDelay, cancelDriveFileSync } =
  await import('../services/backup/driveBackup.ts');
const { driveRetry, driveTimeout, DRIVE_FILE_SCOPE } =
  await import('../services/backup/driveApi.ts');

await ensureAdminUser();
driveRetry.baseDelayMs = 0;

let server: Server;
let baseUrl = '';
let cookie = '';

/* ---------- Drive gia ---------- */

interface FakeFile {
  id: string;
  name: string;
  parents: string[];
  folder: boolean;
  content: Buffer;
  description: string;
  createdTime: string;
  trashed: boolean;
}

const drive = {
  files: new Map<string, FakeFile>(),
  sessions: new Map<string, { name: string; parents: string[]; description: string }>(),
  counter: 0,
  calls: [] as string[],
  grantedScope: `openid email ${DRIVE_FILE_SCOPE}`,
  /** Tu choi tai len tep co ten nay (tru ban sao CSDL `app-*`) bang loi dung luong. */
  quotaOnFiles: false,
  quotaOnEverything: false,
  /** So lan PUT dau tien tra 503 truoc khi thanh cong. */
  transientFailures: 0,
  hangNext: false,
};

function reset() {
  drive.files.clear();
  drive.sessions.clear();
  drive.calls = [];
  drive.quotaOnFiles = false;
  drive.quotaOnEverything = false;
  drive.transientFailures = 0;
  drive.hangNext = false;
}

function add(partial: Partial<FakeFile> & { name: string }): FakeFile {
  drive.counter += 1;
  const file: FakeFile = {
    id: `fid-${drive.counter}`,
    parents: [],
    folder: false,
    content: Buffer.alloc(0),
    description: '',
    createdTime: new Date(Date.UTC(2026, 0, 1) + drive.counter * 1000).toISOString(),
    trashed: false,
    ...partial,
  };
  drive.files.set(file.id, file);
  return file;
}

const childrenOf = (id: string) =>
  [...drive.files.values()].filter((f) => f.parents.includes(id) && !f.trashed);
const named = (name: string) =>
  [...drive.files.values()].find((f) => f.name === name && !f.trashed);

const realFetch = globalThis.fetch;
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
const quotaError = () =>
  json(
    {
      error: {
        message: 'The user storage quota has been exceeded.',
        errors: [{ reason: 'storageQuotaExceeded' }],
      },
    },
    403
  );

globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!/googleapis\.com|accounts\.google\.com|upload\.fake/.test(url)) {
    return realFetch(input, init);
  }
  const method = init?.method ?? 'GET';
  drive.calls.push(`${method} ${url}`);
  if (drive.hangNext && url.startsWith('https://www.googleapis.com/')) {
    drive.hangNext = false;
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) return reject(new Error('request thieu AbortSignal'));
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  }
  const parsed = new URL(url);

  /* --- OAuth --- */
  if (url === 'https://oauth2.googleapis.com/token') {
    const form = new URLSearchParams(String(init?.body ?? ''));
    if (form.get('grant_type') === 'authorization_code') {
      if (form.get('code') !== 'ma-tu-google') return json({ error: 'invalid_grant' }, 400);
      return json({
        access_token: 'access-1',
        refresh_token: 'refresh-drive',
        expires_in: 3600,
        scope: drive.grantedScope,
      });
    }
    return json({ access_token: 'access-2', expires_in: 3600 });
  }
  if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
    return json({ email: 'sao.luu@gmail.com', email_verified: true });
  }
  if (url === 'https://oauth2.googleapis.com/revoke') return new Response('', { status: 200 });

  if (drive.quotaOnEverything && method !== 'GET') return quotaError();

  /* --- Tai len (resumable) --- */
  if (parsed.pathname === '/upload/drive/v3/files') {
    const meta = JSON.parse(String(init?.body)) as {
      name: string;
      parents: string[];
      description?: string;
    };
    if (drive.quotaOnFiles && !meta.name.startsWith('app-')) return quotaError();
    drive.counter += 1;
    const id = `session-${drive.counter}`;
    drive.sessions.set(id, {
      name: meta.name,
      parents: meta.parents,
      description: meta.description ?? '',
    });
    return new Response('', { status: 200, headers: { location: `https://upload.fake/${id}` } });
  }
  if (parsed.hostname === 'upload.fake') {
    if (drive.transientFailures > 0) {
      drive.transientFailures -= 1;
      return json({ error: { message: 'backend error' } }, 503);
    }
    const session = drive.sessions.get(parsed.pathname.slice(1));
    assert.ok(session, 'phien tai len khong ton tai');
    const body = Buffer.from(await new Response(init?.body as ReadableStream).arrayBuffer());
    const file = add({ ...session, content: body });
    return json({
      id: file.id,
      name: file.name,
      size: String(body.length),
      md5Checksum: crypto.createHash('md5').update(body).digest('hex'),
      webViewLink: `https://drive.google.com/file/d/${file.id}/view`,
    });
  }

  /* --- Tep va thu muc --- */
  if (parsed.pathname === '/drive/v3/files' && method === 'POST') {
    const meta = JSON.parse(String(init?.body)) as {
      name: string;
      mimeType?: string;
      parents?: string[];
      description?: string;
    };
    const file = add({
      name: meta.name,
      parents: meta.parents ?? [],
      folder: meta.mimeType === 'application/vnd.google-apps.folder',
      description: meta.description ?? '',
    });
    return json({ id: file.id, name: file.name });
  }
  if (parsed.pathname === '/drive/v3/files' && method === 'GET') {
    const parent = /'([^']+)' in parents/.exec(parsed.searchParams.get('q') ?? '')?.[1] ?? '';
    const rows = childrenOf(parent).sort((a, b) => b.createdTime.localeCompare(a.createdTime));
    return json({
      files: rows.map((f) => ({
        id: f.id,
        name: f.name,
        size: String(f.content.length),
        createdTime: f.createdTime,
      })),
    });
  }
  const single = /^\/drive\/v3\/files\/([^/]+)$/.exec(parsed.pathname);
  if (single) {
    const file = drive.files.get(decodeURIComponent(single[1] ?? ''));
    if (method === 'DELETE') {
      if (!file) return json({ error: { message: 'not found' } }, 404);
      drive.files.delete(file.id);
      return new Response(null, { status: 204 });
    }
    if (!file) return json({ error: { message: 'File not found' } }, 404);
    if (method === 'PATCH') {
      const meta = JSON.parse(String(init?.body ?? '{}')) as { name?: string };
      if (meta.name) file.name = meta.name;
      const add = parsed.searchParams.get('addParents');
      const remove = (parsed.searchParams.get('removeParents') ?? '').split(',').filter(Boolean);
      if (add) {
        if (!drive.files.get(add)) return json({ error: { message: 'File not found' } }, 404);
        file.parents = [...file.parents.filter((p) => !remove.includes(p)), add];
      }
      return json({ id: file.id });
    }
    if (parsed.searchParams.get('alt') === 'media') {
      return new Response(new Uint8Array(file.content), { status: 200 });
    }
    return json({ id: file.id, trashed: file.trashed, parents: file.parents });
  }
  return json({ error: { message: `unexpected ${method} ${url}` } }, 404);
};

before(async () => {
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Khong khoi dong duoc test server');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  cancelDriveFileSync();
  globalThis.fetch = realFetch;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  );
  closeDatabase();
  if (fixtureRoot.startsWith(os.tmpdir())) fs.rmSync(fixtureRoot, { recursive: true, force: true });
});

async function call(method: string, pathname: string, body?: unknown) {
  const res = await realFetch(`${baseUrl}${pathname}`, {
    method,
    redirect: 'manual',
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.getSetCookie();
  if (setCookie.length > 0) cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    /* redirect khong co JSON */
  }
  return { status: res.status, location: res.headers.get('location') ?? '', data };
}

async function signIn(login: string, password: string) {
  cookie = '';
  const res = await call('POST', '/api/auth/login', { username: login, password });
  assert.equal(res.status, 200);
}
const signInAdmin = () => signIn('admin@congty.vn', 'admin-password-1');

type Config = Record<string, unknown> & {
  running: boolean;
  last_error: string | null;
  last_files_uploaded: number | null;
  last_files_failed: number | null;
  tracked_files: number;
  pending_files: number;
};

async function config(): Promise<Config> {
  return (await call('GET', '/api/drive-backup/config')).data as Config;
}

async function waitIdle(): Promise<Config> {
  for (let i = 0; i < 200; i++) {
    const current = await config();
    if (!current.running) return current;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('Sao luu khong ket thuc');
}

async function runBackup(): Promise<Config> {
  const started = await call('POST', '/api/drive-backup/run');
  assert.equal(started.status, 202);
  return waitIdle();
}

function addLocalFile(storedName: string, content: string, originalName?: string): void {
  fs.writeFileSync(path.join(FILES_DIR, storedName), content);
  if (originalName) {
    db.prepare(
      `INSERT INTO documents (name, file_name, stored_name, mime, size) VALUES (?, ?, ?, 'text/plain', ?)`
    ).run(originalName, originalName, storedName, content.length);
  }
}

const dbBackups = () => {
  const root = named('WorkFlow CRM — Sao lưu');
  const folder = root && childrenOf(root.id).find((f) => f.name === 'database');
  return folder ? childrenOf(folder.id) : [];
};
/** Moi tep tai len da sao luu, o bat ky thu muc nao ngoai `database/`. */
const driveFiles = (): FakeFile[] => {
  const root = named('WorkFlow CRM — Sao lưu');
  if (!root) return [];
  const walk = (id: string): FakeFile[] =>
    childrenOf(id).flatMap((f) => (f.folder ? walk(f.id) : [f]));
  return childrenOf(root.id)
    .filter((f) => f.folder && f.name !== 'database')
    .flatMap((f) => walk(f.id));
};
/** Duong dan thu muc cua mot tep tren Drive gia, tinh tu thu muc goc sao luu. */
const folderPath = (file: FakeFile | undefined): string => {
  const names: string[] = [];
  let parent = file?.parents[0];
  while (parent) {
    const folder = drive.files.get(parent);
    if (!folder || folder.name === 'WorkFlow CRM — Sao lưu') break;
    names.unshift(folder.name);
    parent = folder.parents[0];
  }
  return names.join('/');
};

/* ---------- Test ---------- */

test('cau hinh: Client Secret khong lo ra ngoai, redirect URI do may chu tinh', async () => {
  await signInAdmin();
  const res = await call('PUT', '/api/drive-backup/config', {
    google_client_id: 'client-drive.apps.googleusercontent.com',
    google_client_secret: 'bi-mat-drive',
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.has_google_client_secret, true);
  assert.equal(JSON.stringify(res.data).includes('bi-mat-drive'), false);
  assert.match(String(res.data.google_redirect_uri), /\/api\/drive-backup\/oauth\/callback$/);
  assert.equal(res.data.app_base_url_set, false);
  await call('PUT', '/api/email/config', { app_base_url: 'https://crm.congty.vn' });
  const withBase = await call('GET', '/api/drive-backup/config');
  assert.equal(withBase.data.app_base_url_set, true);
  assert.equal(
    withBase.data.google_redirect_uri,
    'https://crm.congty.vn/api/drive-backup/oauth/callback'
  );
  await call('PUT', '/api/email/config', { app_base_url: '' });

  const bad = await call('PUT', '/api/drive-backup/config', { keep_db_count: 0 });
  assert.equal(bad.status, 400);
});

test('dung lai Client cua Email: chep nguyen khoi da ma hoa, chua co thi bao ro', async () => {
  await signInAdmin();
  const none = await call('PUT', '/api/drive-backup/config', { copy_client_from_email: true });
  assert.equal(none.status, 400);

  await call('PUT', '/api/email/config', {
    google_client_id: 'client-email.apps.googleusercontent.com',
    google_client_secret: 'bi-mat-email',
  });
  assert.equal((await config()).email_client_available, true);
  const copied = await call('PUT', '/api/drive-backup/config', { copy_client_from_email: true });
  assert.equal(copied.status, 200);
  assert.equal(copied.data.google_client_id, 'client-email.apps.googleusercontent.com');
  assert.equal(JSON.stringify(copied.data).includes('bi-mat-email'), false);

  /* Tra lai Client rieng cho cac test sau. */
  await call('PUT', '/api/drive-backup/config', {
    google_client_id: 'client-drive.apps.googleusercontent.com',
    google_client_secret: 'bi-mat-drive',
  });
});

test('chua dang nhap Google thi khong chay duoc', async () => {
  await signInAdmin();
  assert.equal((await call('POST', '/api/drive-backup/run')).status, 400);
  assert.equal((await call('POST', '/api/drive-backup/restore-missing')).status, 400);
  assert.equal((await call('POST', '/api/drive-backup/disconnect')).status, 400);
});

async function connect(): Promise<void> {
  const start = await call('GET', '/api/drive-backup/oauth/start');
  assert.equal(start.status, 302);
  const state = new URL(start.location).searchParams.get('state');
  const back = await call(
    'GET',
    `/api/drive-backup/oauth/callback?code=ma-tu-google&state=${state}`
  );
  assert.equal(new URL(back.location).searchParams.get('drive'), 'connected');
}

test('trang dong y xin dung quyen tao tep cua CRM, khong xin doc ca Drive', async () => {
  await signInAdmin();
  const start = await call('GET', '/api/drive-backup/oauth/start');
  const url = new URL(start.location);
  const scopes = (url.searchParams.get('scope') ?? '').split(' ');
  assert.ok(scopes.includes(DRIVE_FILE_SCOPE));
  assert.equal(scopes.includes('https://www.googleapis.com/auth/drive'), false);
  assert.equal(
    scopes.some((s) => s.includes('gmail')),
    false
  );
  assert.equal(url.searchParams.get('access_type'), 'offline');
});

test('state sai, bo tick quyen, huy o Google deu khong ket noi', async () => {
  await signInAdmin();
  const start = await call('GET', '/api/drive-backup/oauth/start');
  const state = new URL(start.location).searchParams.get('state');

  const forged = await call('GET', '/api/drive-backup/oauth/callback?code=ma-tu-google&state=gia');
  assert.match(new URL(forged.location).searchParams.get('drive_error') ?? '', /không hợp lệ/);

  /* state vua dung (gia) da bi huy — callback that voi state cu cung phai that bai. */
  const replay = await call(
    'GET',
    `/api/drive-backup/oauth/callback?code=ma-tu-google&state=${state}`
  );
  assert.match(new URL(replay.location).searchParams.get('drive_error') ?? '', /không hợp lệ/);

  drive.grantedScope = 'openid email';
  try {
    const s2 = new URL(
      (await call('GET', '/api/drive-backup/oauth/start')).location
    ).searchParams.get('state');
    const res = await call('GET', `/api/drive-backup/oauth/callback?code=ma-tu-google&state=${s2}`);
    assert.match(new URL(res.location).searchParams.get('drive_error') ?? '', /Google Drive/);
  } finally {
    drive.grantedScope = `openid email ${DRIVE_FILE_SCOPE}`;
  }

  const s3 = new URL(
    (await call('GET', '/api/drive-backup/oauth/start')).location
  ).searchParams.get('state');
  const cancelled = await call(
    'GET',
    `/api/drive-backup/oauth/callback?error=access_denied&state=${s3}`
  );
  assert.match(new URL(cancelled.location).searchParams.get('drive_error') ?? '', /huỷ/);
  assert.equal((await config()).connected, false);
});

test('dang nhap thanh cong: luu tai khoan, tu bat sao luu, ban dau tien den han ngay', async () => {
  await signInAdmin();
  await connect();
  const current = await config();
  assert.equal(current.connected, true);
  assert.equal(current.google_account, 'sao.luu@gmail.com');
  assert.equal(current.enabled, true);
  assert.equal(current.next_run_at, null, 'chua tung chay thi den han ngay');
  assert.equal(JSON.stringify(current).includes('refresh-drive'), false);
});

test('lan dau: tao thu muc, day ban sao CSDL da nen va moi tep, kem ten goc', async () => {
  await signInAdmin();
  reset();
  addLocalFile('1700000000000-111.pdf', 'noi dung hop dong', 'Hợp đồng ABC.pdf');
  addLocalFile('1700000000001-222.txt', 'bao gia', 'Báo giá.txt');
  addLocalFile('1700000000002-333.bin', 'khong co ban ghi');
  fs.writeFileSync(path.join(FILES_DIR, '.hidden'), 'bo qua');
  const backupsBefore = fs.readdirSync(BACKUP_DIR).length;

  const result = await runBackup();
  assert.equal(result.last_error, null);
  assert.equal(result.last_files_uploaded, 3);
  assert.equal(result.last_files_failed, 0);
  assert.equal(result.tracked_files, 3);
  assert.equal(result.pending_files, 0);
  assert.match(String(result.folder_url), /drive\.google\.com\/drive\/folders\//);

  const root = named('WorkFlow CRM — Sao lưu');
  assert.ok(root);
  assert.deepEqual(
    childrenOf(root.id)
      .map((f) => f.name)
      .sort(),
    ['Tài liệu', 'database', 'files']
  );

  const backups = dbBackups();
  assert.equal(backups.length, 1);
  const [firstBackup] = backups;
  if (!firstBackup) throw new Error('thieu ban sao luu');
  assert.match(firstBackup.name, /^app-\d{8}-\d{6}\.db\.gz$/);
  const raw = zlib.gunzipSync(firstBackup.content);
  assert.equal(raw.subarray(0, 15).toString(), 'SQLite format 3');

  const files = driveFiles();
  assert.deepEqual(files.map((f) => f.name).sort(), [
    '1700000000000-111.pdf',
    '1700000000001-222.txt',
    '1700000000002-333.bin',
  ]);
  const contract = files.find((f) => f.name === '1700000000000-111.pdf');
  assert.equal(contract?.content.toString(), 'noi dung hop dong');
  assert.equal(contract?.description, 'Tên gốc: Hợp đồng ABC.pdf');
  assert.equal(
    files.some((f) => f.name === '.hidden'),
    false
  );

  assert.equal(fs.readdirSync(BACKUP_DIR).length, backupsBefore, 'khong de lai ban chup tam');
});

test('Drive treo bi timeout va luon nha khoa running cho lan sau', async () => {
  await signInAdmin();
  const attempts = driveRetry.attempts;
  const timeout = driveTimeout.metadataMs;
  try {
    driveRetry.attempts = 1;
    driveTimeout.metadataMs = 10;
    drive.hangNext = true;
    const failed = await runBackup();
    assert.equal(failed.running, false);
    assert.match(String(failed.last_error), /Timeout|aborted|quá lâu/i);

    const recovered = await runBackup();
    assert.equal(recovered.running, false);
    assert.equal(recovered.last_error, null);
  } finally {
    driveRetry.attempts = attempts;
    driveTimeout.metadataMs = timeout;
    drive.hangNext = false;
  }
});

test('lan sau chi day tep MOI, khong tai lai tep cu', async () => {
  await signInAdmin();
  addLocalFile('1700000000003-444.txt', 'tep moi', 'Tệp mới.txt');
  drive.calls = [];
  const result = await runBackup();
  assert.equal(result.last_files_uploaded, 1);
  assert.equal(result.tracked_files, 4);
  assert.equal(driveFiles().length, 4, 'khong tao ban trung');
  const fileUploads = drive.calls.filter((c) => c.startsWith('POST') && c.includes('/upload/'));
  assert.equal(fileUploads.length, 2, 'mot ban sao CSDL + mot tep moi');
});

test('chi giu so ban sao CSDL da dat, ban cu hon bi don', async () => {
  await signInAdmin();
  await call('PUT', '/api/drive-backup/config', { keep_db_count: 2 });
  for (let i = 0; i < 3; i++) await runBackup();
  assert.equal(dbBackups().length, 2);
  assert.equal(driveFiles().length, 4, 'tep tai len khong bao gio bi don');
});

test('xoa tep o CRM KHONG xoa ban sao tren Drive', async () => {
  await signInAdmin();
  fs.rmSync(path.join(FILES_DIR, '1700000000002-333.bin'));
  await runBackup();
  assert.ok(driveFiles().some((f) => f.name === '1700000000002-333.bin'));
});

test('tep mat khoi dia: khoi phuc duoc tep da len Drive, bao ro tep chua tung sao luu', async () => {
  await signInAdmin();
  fs.rmSync(path.join(FILES_DIR, '1700000000000-111.pdf'));
  addLocalFile('1700000000009-999.txt', 'chua kip sao luu', 'Chưa sao lưu.txt');
  fs.rmSync(path.join(FILES_DIR, '1700000000009-999.txt'));

  const before = await config();
  assert.equal(before.missing_on_disk, 2);
  assert.equal(before.missing_restorable, 1);

  assert.equal((await call('POST', '/api/drive-backup/restore-missing')).status, 202);
  const after = await waitIdle();
  assert.deepEqual(after.last_restore, {
    ...(after.last_restore as object),
    restored: 1,
    failed: 0,
    notBackedUp: 1,
  });
  assert.equal(
    fs.readFileSync(path.join(FILES_DIR, '1700000000000-111.pdf'), 'utf8'),
    'noi dung hop dong'
  );
  assert.equal(after.missing_on_disk, 1);
  assert.equal(
    fs.existsSync(path.join(FILES_DIR, '1700000000000-111.pdf.part')),
    false,
    'khong de lai tep nua chung'
  );
});

test('khoi phuc khong bao gio ghi de tep dang co', async () => {
  await signInAdmin();
  fs.writeFileSync(path.join(FILES_DIR, '1700000000000-111.pdf'), 'da sua tren dia');
  await call('POST', '/api/drive-backup/restore-missing');
  await waitIdle();
  assert.equal(
    fs.readFileSync(path.join(FILES_DIR, '1700000000000-111.pdf'), 'utf8'),
    'da sua tren dia'
  );
});

test('thu muc bi xoa tay tren Drive thi tao lai va tai len lai tu dau', async () => {
  await signInAdmin();
  const root = named('WorkFlow CRM — Sao lưu');
  assert.ok(root);
  for (const f of [...drive.files.values()]) {
    if (f.id === root.id || f.parents.length) drive.files.delete(f.id);
  }
  const result = await runBackup();
  assert.equal(result.last_error, null);
  const recreated = named('WorkFlow CRM — Sao lưu');
  assert.ok(recreated);
  assert.notEqual(recreated.id, root.id);
  assert.equal(dbBackups().length, 1);
  const names = driveFiles()
    .map((f) => f.name)
    .sort();
  assert.ok(names.includes('1700000000000-111.pdf'), 'tep da len truoc do duoc tai len lai');
  assert.equal(result.tracked_files, names.length);
});

test('loi tam thoi cua Google (503) duoc thu lai', async () => {
  await signInAdmin();
  addLocalFile('1700000000010-010.txt', 'tep sau loi tam', 'Sau lỗi.txt');
  drive.transientFailures = 1;
  const result = await runBackup();
  assert.equal(result.last_error, null);
  assert.ok(driveFiles().some((f) => f.name === '1700000000010-010.txt'));
});

test('day dung luong: ban sao CSDL van len, tep loi duoc gom lai va dung som', async () => {
  await signInAdmin();
  for (let i = 0; i < 5; i++) addLocalFile(`17000000001${i}0-q${i}.txt`, `q${i}`);
  drive.quotaOnFiles = true;
  const result = await runBackup();
  assert.equal(result.last_files_uploaded, 0);
  assert.equal(result.last_files_failed, 5);
  assert.match(String(result.last_error), /5 tệp chưa sao lưu được/);
  assert.match(String(result.last_error), /đầy dung lượng/);
  assert.match(String(result.last_error), /Dừng sớm/);
  assert.ok(result.last_success_at, 'ban sao CSDL van thanh cong');
  assert.equal(result.pending_files, 5, 'tep loi duoc thu lai o lan sau');

  drive.quotaOnFiles = false;
  const retry = await runBackup();
  assert.equal(retry.last_files_uploaded, 5);
  assert.equal(retry.last_error, null);
});

test('day dung luong ngay ca ban sao CSDL thi lan chay that bai, noi ro ly do', async () => {
  await signInAdmin();
  drive.quotaOnEverything = true;
  const result = await runBackup();
  assert.match(String(result.last_error), /đầy dung lượng/);
  drive.quotaOnEverything = false;
});

test('lich: chua den han thi khong chay, den han thi chay', async () => {
  await signInAdmin();
  db.prepare(
    `UPDATE drive_backup_settings SET next_run_at = datetime('now','localtime','+5 hours')`
  ).run();
  drive.calls = [];
  await runDueDriveBackupCheck(db);
  assert.equal(drive.calls.length, 0);

  db.prepare(
    `UPDATE drive_backup_settings SET next_run_at = datetime('now','localtime','-1 minutes')`
  ).run();
  await runDueDriveBackupCheck(db);
  assert.ok(drive.calls.some((c) => c.includes('/upload/')));
  const after = await config();
  assert.ok(after.next_run_at && String(after.next_run_at) > String(after.last_run_at));

  db.prepare(`UPDATE drive_backup_settings SET enabled = 0, next_run_at = NULL`).run();
  drive.calls = [];
  await runDueDriveBackupCheck(db);
  assert.equal(drive.calls.length, 0, 'tat thi khong tu chay');
  db.prepare(`UPDATE drive_backup_settings SET enabled = 1`).run();
});

/* ---------- v78: thu muc theo nguoi / khach hang, yeu cau khoi phuc ---------- */

let staffCount = 0;
async function staffUser(fullName: string): Promise<{ login: string; contactId: number }> {
  staffCount += 1;
  const login = `nv${staffCount}@congty.vn`;
  const own = Number(
    db.prepare(`INSERT INTO customers (name, org_kind) VALUES ('Nội bộ', 'own')`).run()
      .lastInsertRowid
  );
  const contactId = Number(
    db
      .prepare(`INSERT INTO contacts (customer_id, full_name, is_active) VALUES (?, ?, 1)`)
      .run(own, fullName).lastInsertRowid
  );
  const userId = Number(
    db
      .prepare(
        `INSERT INTO users (username, password_hash, password_salt, email, full_name, contact_id)
         VALUES (?, '', '', ?, ?, ?)`
      )
      .run(login, login, fullName, contactId).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO user_positions (user_id, position_id, is_primary)
     VALUES (?, (SELECT id FROM positions WHERE code = 'staff'), 1)`
  ).run(userId);
  await setPassword(userId, 'mat-khau-test-1');
  return { login, contactId };
}

const fileByName = (name: string) => driveFiles().find((f) => f.name === name);

test('v78: tep tai lieu xep theo nguoi tai len / khach hang; doi khach hang thi doi thu muc', async () => {
  await signInAdmin();
  const { contactId } = await staffUser('Nguyễn Văn An');
  const customer = Number(
    db.prepare(`INSERT INTO customers (name, tax_code) VALUES ('Công ty ABC', '0101234567')`).run()
      .lastInsertRowid
  );
  fs.writeFileSync(path.join(FILES_DIR, '1700000000020-020.pdf'), 'hop dong ABC');
  db.prepare(
    `INSERT INTO documents (name, file_name, stored_name, mime, size, owner_contact_id, customer_id)
     VALUES ('HĐ ABC', 'HĐ ABC.pdf', '1700000000020-020.pdf', 'application/pdf', 12, ?, ?)`
  ).run(contactId, customer);
  fs.writeFileSync(path.join(FILES_DIR, '1700000000021-021.bin'), 'khong thuoc tai lieu nao');

  await runDriveFileSync(db);
  const file = fileByName('1700000000020-020.pdf');
  assert.equal(folderPath(file), 'Tài liệu/Nguyễn Văn An/Công ty ABC (0101234567)');
  /* Tep cu (cau truc `files/`) cua tai lieu khong ro nguoi tai len duoc xep lai; tep khong
     thuoc tai lieu nao o yen trong `files/`. */
  assert.equal(
    folderPath(fileByName('1700000000000-111.pdf')),
    'Tài liệu/_Không rõ người tải lên/_Chưa gắn khách hàng'
  );
  assert.equal(folderPath(fileByName('1700000000021-021.bin')), 'files');

  db.prepare(`UPDATE documents SET customer_id = NULL WHERE stored_name = ?`).run(
    '1700000000020-020.pdf'
  );
  await runDriveFileSync(db);
  const moved = fileByName('1700000000020-020.pdf');
  assert.equal(moved?.id, file?.id, 'chuyen thu muc, khong tai len lai');
  assert.equal(folderPath(moved), 'Tài liệu/Nguyễn Văn An/_Chưa gắn khách hàng');

  db.prepare(`UPDATE documents SET customer_id = ? WHERE stored_name = ?`).run(
    customer,
    '1700000000020-020.pdf'
  );
  await runDriveFileSync(db);
  db.prepare(`UPDATE customers SET name = 'Công ty ABC Mới' WHERE id = ?`).run(customer);
  drive.calls = [];
  await runDriveFileSync(db);
  assert.equal(
    folderPath(fileByName('1700000000020-020.pdf')),
    'Tài liệu/Nguyễn Văn An/Công ty ABC Mới (0101234567)'
  );
  assert.equal(drive.calls.filter((c) => c.includes('/upload/')).length, 0, 'chi doi ten');

  drive.calls = [];
  assert.equal(await runDriveFileSync(db), null, 'khong co viec thi khong goi Drive');
  assert.equal(drive.calls.length, 0);
});

async function uploadDocument(name: string, content: string): Promise<number> {
  const form = new FormData();
  form.append('file', new Blob([content], { type: 'text/plain' }), name);
  const res = await realFetch(`${baseUrl}/api/documents`, {
    method: 'POST',
    headers: { cookie },
    body: form,
  });
  assert.equal(res.status, 201);
  return Number(((await res.json()) as { id: number }).id);
}

async function waitFor(check: () => boolean, message: string): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(message);
}

const storedNameOf = (id: number) =>
  (db.prepare(`SELECT stored_name FROM documents WHERE id = ?`).get(id) as { stored_name: string })
    .stored_name;

const notifications = async () =>
  (await call('GET', '/api/notifications')).data.items as {
    key: string;
    title: string;
    body: string;
    kind: string;
    link: string | null;
  }[];

test('v78: xoa vinh vien -> nguoi dung gui yeu cau -> quan tri duyet -> tai lieu tro lai', async () => {
  const delay = fileSyncDelay.ms;
  fileSyncDelay.ms = 0;
  try {
    const staff = await staffUser('Trần Thị Bình');
    await signIn(staff.login, 'mat-khau-test-1');
    const id = await uploadDocument('bien-ban.txt', 'noi dung bien ban');
    const stored = storedNameOf(id);
    await waitFor(() => Boolean(fileByName(stored)), 'tai len xong phai len Drive ngay');
    assert.equal(folderPath(fileByName(stored)), 'Tài liệu/Trần Thị Bình/_Chưa gắn khách hàng');
    await waitIdle().catch(() => undefined);

    assert.equal((await call('DELETE', `/api/documents/${id}`)).status, 200);
    assert.equal((await call('DELETE', `/api/documents/${id}/permanent`)).status, 200);
    assert.equal(fs.existsSync(path.join(FILES_DIR, stored)), false);

    const listed = await call('GET', '/api/documents/deleted');
    const items = listed.data as unknown as { id: number; name: string; request: unknown }[];
    assert.equal(items.length, 1);
    assert.equal(items[0]?.name, 'bien-ban.txt');
    assert.equal(items[0]?.request, null);
    assert.doesNotMatch(JSON.stringify(items), /drive/i, 'nguoi dung khong biet co ban sao Drive');
    const deletedId = Number(items[0]?.id);

    const requested = await call('POST', `/api/documents/deleted/${deletedId}/restore-request`, {
      reason: 'Xóa nhầm',
    });
    assert.equal(requested.status, 201);
    assert.equal(
      (await call('POST', `/api/documents/deleted/${deletedId}/restore-request`, {})).status,
      409,
      'mot yeu cau dang cho la du'
    );
    assert.equal((await call('GET', '/api/drive-backup/restore-requests')).status, 403);

    await signInAdmin();
    const pending = (await notifications()).find((n) => n.key.startsWith('docreq-'));
    assert.equal(pending?.title, 'Yêu cầu khôi phục tài liệu');
    assert.match(String(pending?.body), /Trần Thị Bình muốn khôi phục “bien-ban\.txt”/);
    assert.equal(pending?.link, '/settings?tab=backup');
    assert.equal((await config()).pending_restore_requests, 1);

    const queue = (await call('GET', '/api/drive-backup/restore-requests')).data as unknown as {
      id: number;
      status: string;
      reason: string;
      owner_name: string;
    }[];
    assert.equal(queue[0]?.status, 'pending');
    assert.equal(queue[0]?.reason, 'Xóa nhầm');
    assert.equal(queue[0]?.owner_name, 'Trần Thị Bình');

    const approved = await call(
      'POST',
      `/api/drive-backup/restore-requests/${queue[0]?.id}/approve`
    );
    assert.equal(approved.status, 200);
    const restoredId = Number(approved.data.document_id);
    assert.equal(
      fs.readFileSync(path.join(FILES_DIR, stored), 'utf8'),
      'noi dung bien ban',
      'tep lay tu Drive ve'
    );
    const row = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(restoredId) as {
      stored_name: string;
      owner_contact_id: number;
      deleted_at: string | null;
    };
    assert.equal(row.stored_name, stored);
    assert.equal(row.owner_contact_id, staff.contactId);
    assert.equal(row.deleted_at, null);
    assert.equal(
      (
        db
          .prepare(`SELECT purge_after FROM drive_backup_files WHERE stored_name = ?`)
          .get(stored) as {
          purge_after: string | null;
        }
      ).purge_after,
      null,
      'ban sao khong con bi hen xoa'
    );
    assert.equal(
      (await call('POST', `/api/drive-backup/restore-requests/${queue[0]?.id}/approve`)).status,
      409
    );

    await signIn(staff.login, 'mat-khau-test-1');
    assert.equal(((await call('GET', '/api/documents/deleted')).data as unknown as []).length, 0);
    const done = (await notifications()).find((n) => n.key.startsWith('docreq-'));
    assert.equal(done?.title, 'Tài liệu đã được khôi phục');
    assert.equal(done?.link, `/documents?tab=files&focus=${restoredId}`);
  } finally {
    fileSyncDelay.ms = delay;
  }
});

test('v78: tu choi yeu cau; qua 30 ngay thi xoa ban sao tren Drive', async () => {
  const staff = await staffUser('Lê Văn Cường');
  await signIn(staff.login, 'mat-khau-test-1');
  const id = await uploadDocument('bao-cao.txt', 'bao cao');
  const stored = storedNameOf(id);
  await signInAdmin();
  await waitIdle();
  await runDriveFileSync(db);
  assert.ok(fileByName(stored));

  await signIn(staff.login, 'mat-khau-test-1');
  await call('DELETE', `/api/documents/${id}/permanent`).catch(() => undefined);
  await call('DELETE', `/api/documents/${id}`);
  assert.equal((await call('DELETE', `/api/documents/${id}/permanent`)).status, 200);
  const deletedId = Number(
    ((await call('GET', '/api/documents/deleted')).data as unknown as { id: number }[])[0]?.id
  );
  await call('POST', `/api/documents/deleted/${deletedId}/restore-request`, {});

  /* Nhan vien khac khong thay, khong gui yeu cau duoc cho tai lieu cua nguoi khac. */
  const other = await staffUser('Đỗ Văn Em');
  await signIn(other.login, 'mat-khau-test-1');
  assert.equal(((await call('GET', '/api/documents/deleted')).data as unknown as []).length, 0);
  assert.equal(
    (await call('POST', `/api/documents/deleted/${deletedId}/restore-request`, {})).status,
    404
  );

  await signInAdmin();
  const requestId = (
    (await call('GET', '/api/drive-backup/restore-requests')).data as unknown as {
      id: number;
      status: string;
    }[]
  ).find((r) => r.status === 'pending')?.id;
  const rejected = await call('POST', `/api/drive-backup/restore-requests/${requestId}/reject`, {
    note: 'Tài liệu đã lỗi thời',
  });
  assert.equal(rejected.status, 200);

  await signIn(staff.login, 'mat-khau-test-1');
  const listed = (await call('GET', '/api/documents/deleted')).data as unknown as {
    request: { status: string; decision_note: string };
  }[];
  assert.equal(listed[0]?.request.status, 'rejected');
  assert.equal(listed[0]?.request.decision_note, 'Tài liệu đã lỗi thời');
  const note = (await notifications()).find((n) => n.key.startsWith('docreq-'));
  assert.equal(note?.title, 'Yêu cầu khôi phục bị từ chối');
  /* Gui lai sau khi bi tu choi van duoc. */
  assert.equal(
    (await call('POST', `/api/documents/deleted/${deletedId}/restore-request`, {})).status,
    201
  );

  await signInAdmin();
  db.prepare(
    `UPDATE deleted_documents SET purge_after = datetime('now','localtime','-1 minutes') WHERE id = ?`
  ).run(deletedId);
  db.prepare(
    `UPDATE drive_backup_files SET purge_after = datetime('now','localtime','-1 minutes')
      WHERE stored_name = ?`
  ).run(stored);
  await runDueDriveBackupCheck(db);
  await runDriveFileSync(db);
  assert.equal(fileByName(stored), undefined, 'ban sao tren Drive da bi xoa');
  assert.equal(
    db.prepare(`SELECT 1 FROM deleted_documents WHERE id = ?`).get(deletedId),
    undefined
  );
  const last = db
    .prepare(`SELECT status, decision_note FROM document_restore_requests ORDER BY id DESC LIMIT 1`)
    .get() as { status: string; decision_note: string };
  assert.equal(last.status, 'rejected');
  assert.match(last.decision_note, /quá thời hạn/);
});

test('v78: quan tri mo duoc ban sao tren Drive, nguoi dung thi khong', async () => {
  await signInAdmin();
  const doc = db
    .prepare(`SELECT id FROM documents WHERE stored_name = '1700000000020-020.pdf'`)
    .get() as { id: number };
  const opened = await call('GET', `/api/drive-backup/documents/${doc.id}/open`);
  assert.equal(opened.status, 302);
  assert.match(opened.location, /^https:\/\/drive\.google\.com\/file\/d\/fid-\d+\/view$/);

  const staff = await staffUser('Phạm Thị Dung');
  await signIn(staff.login, 'mat-khau-test-1');
  assert.equal((await call('GET', `/api/drive-backup/documents/${doc.id}/open`)).status, 403);
  await signInAdmin();
});

/* ---------- v79: Drive ca nhan cua nguoi tai len ---------- */

async function connectPersonal(): Promise<void> {
  const start = await call('GET', '/api/personal-drive/oauth/start');
  assert.equal(start.status, 302);
  const state = new URL(start.location).searchParams.get('state');
  assert.ok(state, 'phai sang trang dang nhap Google');
  const back = await call(
    'GET',
    `/api/personal-drive/oauth/callback?code=ma-tu-google&state=${state}`
  );
  assert.equal(new URL(back.location).searchParams.get('drive'), 'connected');
}

const documentRow = (id: number) =>
  db.prepare(`SELECT * FROM documents WHERE id = ?`).get(id) as {
    storage: string;
    stored_name: string;
    personal_drive_file_id: string | null;
    personal_drive_link: string | null;
    personal_drive_missing_at: string | null;
  };

async function downloadText(id: number): Promise<{ status: number; text: string }> {
  const res = await realFetch(`${baseUrl}/api/documents/${id}/download`, { headers: { cookie } });
  return { status: res.status, text: await res.text() };
}

/** Nhan vien moi, tai mot tep len va cho ban sao luu len Drive quan tri. */
async function staffWithBackedUpDocument(name: string, fileName: string, content: string) {
  const staff = await staffUser(name);
  await signIn(staff.login, 'mat-khau-test-1');
  const id = await uploadDocument(fileName, content);
  await runDriveFileSync(db);
  assert.ok(fileByName(storedNameOf(id)), 'tep da co ban sao luu');
  return { staff, id };
}

test('v79: chuyen tep cua minh len Drive ca nhan, tai ve van duoc, dua ve may chu', async () => {
  const { staff, id } = await staffWithBackedUpDocument('Vũ Thị Giang', 'hop-dong.txt', 'HD 2026');
  const status = (await call('GET', '/api/personal-drive/status')).data;
  assert.equal(status.available, true);
  assert.equal(status.connected, false);
  assert.equal((await call('POST', `/api/documents/${id}/personal-drive`)).status, 400);

  await connectPersonal();
  await signInAdmin();
  const missingBefore = (await config()).missing_on_disk;
  await signIn(staff.login, 'mat-khau-test-1');
  const moved = await call('POST', `/api/documents/${id}/personal-drive`);
  assert.equal(moved.status, 200);
  assert.equal(moved.data.storage, 'personal');
  assert.equal(moved.data.personal_drive_link, null, 'link Drive ca nhan khong lo qua API');
  const row = documentRow(id);
  const open = await call('GET', `/api/documents/${id}/personal-drive/open`);
  assert.equal(open.location, row.personal_drive_link, 'chu tep mo duoc tren Drive');
  assert.equal(row.storage, 'personal');
  assert.match(String(row.personal_drive_link), /drive\.google\.com/);
  assert.equal(fs.existsSync(path.join(FILES_DIR, row.stored_name)), false, 'xoa ban may chu');
  const personal = drive.files.get(String(row.personal_drive_file_id));
  assert.equal(personal?.content.toString(), 'HD 2026');
  assert.equal(folderPath(personal), 'WorkFlow CRM/_Chưa gắn khách hàng');
  assert.ok(fileByName(row.stored_name), 'ban sao luu cua quan tri van con');

  assert.deepEqual(await downloadText(id), { status: 200, text: 'HD 2026' });
  assert.equal(
    fs.readdirSync(path.join(FILES_DIR, '.tmp')).filter((f) => f.startsWith('open-')).length,
    0,
    'khong de lai tep tam'
  );
  /* Ban sao tren may chu da xoa nhung KHONG tinh la "tep mat" can khoi phuc. */
  await signInAdmin();
  assert.equal(
    (await call('POST', `/api/documents/${id}/personal-drive`)).status,
    403,
    'chi nguoi tai len moi chuyen duoc'
  );
  assert.equal(
    (await call('POST', `/api/documents/${id}/return-to-server`)).status,
    403,
    'chu tep con doc duoc Drive thi nguoi khac khong keo ve'
  );
  assert.equal(
    (await call('GET', `/api/documents/${id}/personal-drive/open`)).status,
    403,
    'chi chu tep mo duoc tren Drive'
  );
  assert.equal((await config()).missing_on_disk, missingBefore);

  await signIn(staff.login, 'mat-khau-test-1');
  const back = await call('POST', `/api/documents/${id}/return-to-server`);
  assert.equal(back.status, 200);
  assert.equal(documentRow(id).storage, 'server');
  assert.equal(fs.readFileSync(path.join(FILES_DIR, row.stored_name), 'utf8'), 'HD 2026');
  assert.equal(drive.files.has(String(row.personal_drive_file_id)), false, 'xoa ban Drive ca nhan');
});

test('v79: tep tren Drive ca nhan mat: rieng tu dung ban sao luu, da chia se ve may chu', async () => {
  const { staff, id: privateId } = await staffWithBackedUpDocument(
    'Hoàng Văn Hải',
    'rieng-tu.txt',
    'noi dung rieng'
  );
  const sharedId = await uploadDocument('chia-se.txt', 'noi dung chia se');
  await runDriveFileSync(db);
  await connectPersonal();
  assert.equal((await call('POST', `/api/documents/${privateId}/personal-drive`)).status, 200);
  assert.equal((await call('POST', `/api/documents/${sharedId}/personal-drive`)).status, 200);
  db.prepare(
    `INSERT INTO share_links (token_hash, entity_type, entity_id) VALUES ('h-v79', 'document', ?)`
  ).run(sharedId);

  /* Nguoi dung tu xoa tep tren Drive cua ho. */
  drive.files.delete(String(documentRow(privateId).personal_drive_file_id));
  drive.files.delete(String(documentRow(sharedId).personal_drive_file_id));

  assert.deepEqual(await downloadText(privateId), { status: 200, text: 'noi dung rieng' });
  assert.equal(documentRow(privateId).storage, 'personal');
  assert.ok(documentRow(privateId).personal_drive_missing_at);

  assert.deepEqual(await downloadText(sharedId), { status: 200, text: 'noi dung chia se' });
  assert.equal(documentRow(sharedId).storage, 'server', 'tai lieu da chia se ve may chu');

  await signInAdmin();
  const warning = (await notifications()).find((n) => n.key === `docdrive-${privateId}`);
  assert.equal(warning?.title, 'Tài liệu trên Drive cá nhân không đọc được');
  assert.match(String(warning?.body), /Hoàng Văn Hải/);
  assert.equal((await config()).personal_drive_unreadable, 1);

  /* Nguoi co quyen xem dua tai lieu rieng tu ve may chu. */
  const listed = (await call('GET', `/api/documents?id=${privateId}`)).data as unknown as {
    personal_unavailable: number;
  }[];
  assert.equal(listed[0]?.personal_unavailable, 1);
  assert.equal((await call('POST', `/api/documents/${privateId}/return-to-server`)).status, 200);
  assert.equal(documentRow(privateId).storage, 'server');
  assert.equal(
    (await notifications()).some((n) => n.key === `docdrive-${privateId}`),
    false,
    'het canh bao'
  );
  await signIn(staff.login, 'mat-khau-test-1');
});

test('v79: ngat ket noi hoac bi khoa: tai lieu da chia se ve may chu, rieng tu de nguyen', async () => {
  const { staff, id: privateId } = await staffWithBackedUpDocument(
    'Ngô Thị Lan',
    'ke-hoach.txt',
    'ke hoach'
  );
  const sharedId = await uploadDocument('bao-gia.txt', 'bao gia');
  await runDriveFileSync(db);
  await connectPersonal();
  for (const id of [privateId, sharedId]) {
    assert.equal((await call('POST', `/api/documents/${id}/personal-drive`)).status, 200);
  }
  db.prepare(
    `INSERT INTO share_links (token_hash, entity_type, entity_id) VALUES ('h-v79-2', 'document', ?)`
  ).run(sharedId);
  const personalFile = String(documentRow(privateId).personal_drive_file_id);

  const res = await call('POST', '/api/personal-drive/disconnect');
  assert.equal(res.status, 200);
  assert.equal(res.data.connected, false);
  assert.equal(res.data.returned, 1);
  assert.equal(documentRow(sharedId).storage, 'server');
  assert.equal(
    fs.readFileSync(path.join(FILES_DIR, documentRow(sharedId).stored_name), 'utf8'),
    'bao gia'
  );
  assert.equal(documentRow(privateId).storage, 'personal');
  assert.ok(drive.files.has(personalFile), 'khong xoa tep trong Drive cua nguoi dung');
  assert.deepEqual(await downloadText(privateId), { status: 200, text: 'ke hoach' });

  /* Ket noi lai, roi bi khoa tai khoan: tai lieu rieng tu nam yen, xem van duoc. */
  await connectPersonal();
  assert.equal(documentRow(privateId).personal_drive_missing_at, null);
  await signInAdmin();
  const userId = (
    db.prepare(`SELECT id FROM users WHERE username = ?`).get(staff.login) as { id: number }
  ).id;
  assert.equal((await call('PATCH', `/api/users/${userId}`, { is_active: false })).status, 200);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(documentRow(privateId).storage, 'personal');
  assert.ok(documentRow(privateId).personal_drive_missing_at, 'chu tep bi khoa');
  assert.deepEqual(await downloadText(privateId), { status: 200, text: 'ke hoach' });
});

test('ngat ket noi: xoa token, thu hoi phia Google, giu thu muc de noi lai', async () => {
  await signInAdmin();
  const before = await config();
  drive.calls = [];
  const res = await call('POST', '/api/drive-backup/disconnect');
  assert.equal(res.status, 200);
  assert.equal(res.data.connected, false);
  assert.equal(res.data.enabled, false);
  assert.equal(res.data.folder_url, before.folder_url, 'giu thu muc');
  assert.ok(drive.calls.some((c) => c.includes('/revoke')));

  await connect();
  const again = await config();
  assert.equal(again.tracked_files, before.tracked_files, 'cung tai khoan: khong tai lai tu dau');
});

test('doi Client ID thi mat quyen voi tep cu: bo thu muc va theo doi', async () => {
  await signInAdmin();
  assert.ok((await config()).tracked_files > 0);
  const res = await call('PUT', '/api/drive-backup/config', { google_client_id: 'client-moi' });
  assert.equal(res.data.connected, false);
  assert.equal(res.data.folder_url, null);
  assert.equal(res.data.tracked_files, 0);
});

test('chi nguoi co quyen xuat du lieu moi cau hinh duoc sao luu Drive', async () => {
  await signInAdmin();
  const contactId = Number(
    db.prepare(`INSERT INTO customers (name, org_kind) VALUES ('Cty', 'own')`).run().lastInsertRowid
  );
  const contact = Number(
    db
      .prepare(`INSERT INTO contacts (customer_id, full_name, is_active) VALUES (?, 'NV', 1)`)
      .run(contactId).lastInsertRowid
  );
  const userId = Number(
    db
      .prepare(
        `INSERT INTO users (username, password_hash, password_salt, email, full_name, contact_id)
         VALUES ('nv@congty.vn', '', '', 'nv@congty.vn', 'NV', ?)`
      )
      .run(contact).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO user_positions (user_id, position_id, is_primary)
     VALUES (?, (SELECT id FROM positions WHERE code = 'staff'), 1)`
  ).run(userId);
  await setPassword(userId, 'mat-khau-test-1');
  await signIn('nv@congty.vn', 'mat-khau-test-1');

  for (const [method, url] of [
    ['GET', '/api/drive-backup/config'],
    ['PUT', '/api/drive-backup/config'],
    ['POST', '/api/drive-backup/run'],
    ['GET', '/api/drive-backup/oauth/start'],
  ] as const) {
    assert.equal((await call(method, url, method === 'PUT' ? {} : undefined)).status, 403, url);
  }
});
