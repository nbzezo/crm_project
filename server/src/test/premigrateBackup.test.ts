import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { LATEST_VERSION, migrate } from '../db/migrate.ts';
import {
  backupBeforeMigrate,
  PREMIGRATE_KEEP,
  prunePremigrateBackups,
} from '../db/premigrateBackup.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'premigrate-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function freshDir(name: string): string {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** CSDL tep o phien ban `version`, co mot dong du lieu de kiem ban chup. */
function fileDbAt(dir: string, version: number): { db: Database.Database; file: string } {
  const file = path.join(dir, 'app.db');
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  migrate(db, version);
  db.prepare(`INSERT INTO customers (name, search_text) VALUES (?, ?)`).run('Khach A', 'khach a');
  return { db, file };
}

test('CSDL o phien ban cu: chup dung mot ban, mo duoc, giu nguyen phien ban va du lieu', () => {
  const dir = freshDir('old');
  const backups = path.join(dir, 'backups');
  const { db, file } = fileDbAt(dir, LATEST_VERSION - 1);
  try {
    const snapshot = backupBeforeMigrate(db, file, backups, LATEST_VERSION, new Date(2026, 11, 2));
    assert.ok(snapshot);
    assert.match(
      path.basename(snapshot),
      new RegExp(`^premigrate-v${LATEST_VERSION - 1}-to-v${LATEST_VERSION}-20261202-\\d{6}\\.db$`)
    );
    assert.deepEqual(fs.readdirSync(backups), [path.basename(snapshot)]);

    const copy = new Database(snapshot, { readonly: true });
    try {
      assert.equal(copy.pragma('user_version', { simple: true }), LATEST_VERSION - 1);
      const row = copy.prepare(`SELECT name FROM customers`).get() as { name: string };
      assert.equal(row.name, 'Khach A');
    } finally {
      copy.close();
    }
    /* Ban goc chua bi dong vao: migrate van chay binh thuong sau do. */
    migrate(db);
    assert.equal(db.pragma('user_version', { simple: true }), LATEST_VERSION);
  } finally {
    db.close();
  }
});

test('CSDL da moi nhat: khong chup', () => {
  const dir = freshDir('latest');
  const backups = path.join(dir, 'backups');
  const { db, file } = fileDbAt(dir, LATEST_VERSION);
  try {
    assert.equal(backupBeforeMigrate(db, file, backups, LATEST_VERSION), null);
    assert.equal(fs.existsSync(backups), false);
  } finally {
    db.close();
  }
});

test('CSDL moi tinh (user_version 0) va :memory: khong chup', () => {
  const dir = freshDir('fresh');
  const backups = path.join(dir, 'backups');
  const empty = new Database(path.join(dir, 'empty.db'));
  const memory = new Database(':memory:');
  try {
    assert.equal(
      backupBeforeMigrate(empty, path.join(dir, 'empty.db'), backups, LATEST_VERSION),
      null
    );
    migrate(memory, LATEST_VERSION - 1);
    assert.equal(backupBeforeMigrate(memory, ':memory:', backups, LATEST_VERSION), null);
    assert.equal(fs.existsSync(backups), false);
  } finally {
    empty.close();
    memory.close();
  }
});

test('WORKFLOW_SKIP_PREMIGRATE_BACKUP=1 bo qua ban chup', () => {
  const dir = freshDir('skip');
  const backups = path.join(dir, 'backups');
  const { db, file } = fileDbAt(dir, LATEST_VERSION - 1);
  process.env.WORKFLOW_SKIP_PREMIGRATE_BACKUP = '1';
  try {
    assert.equal(backupBeforeMigrate(db, file, backups, LATEST_VERSION), null);
    assert.equal(fs.existsSync(backups), false);
  } finally {
    delete process.env.WORKFLOW_SKIP_PREMIGRATE_BACKUP;
    db.close();
  }
});

test('khong chup duoc thi nem loi va khong de lai tep do dang', () => {
  const dir = freshDir('fail');
  const { db, file } = fileDbAt(dir, LATEST_VERSION - 1);
  /* backups la mot TEP chu khong phai thu muc: mkdir/VACUUM INTO deu that bai. */
  const backups = path.join(dir, 'not-a-dir');
  fs.writeFileSync(backups, 'x');
  try {
    assert.throws(
      () => backupBeforeMigrate(db, file, backups, LATEST_VERSION),
      /Khong sao luu duoc truoc khi nang schema/
    );
    assert.equal(db.pragma('user_version', { simple: true }), LATEST_VERSION - 1);
  } finally {
    db.close();
  }
});

test(`chi giu ${PREMIGRATE_KEEP} ban chup moi nhat, khong dung toi app-*.db`, () => {
  const dir = freshDir('prune');
  const names = Array.from({ length: PREMIGRATE_KEEP + 2 }, (_, i) => {
    const name = `premigrate-v70-to-v71-2026120${i}-000000.db`;
    const full = path.join(dir, name);
    fs.writeFileSync(full, '');
    const time = new Date(2026, 11, 1, 0, i);
    fs.utimesSync(full, time, time);
    return name;
  });
  fs.writeFileSync(path.join(dir, 'app-20200101-000000.db'), '');

  const removed = prunePremigrateBackups(dir);
  assert.deepEqual(removed.sort(), names.slice(0, 2).sort());
  const left = fs.readdirSync(dir).sort();
  assert.deepEqual(left, ['app-20200101-000000.db', ...names.slice(2)].sort());
});
