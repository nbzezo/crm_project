import fs from 'node:fs';
import path from 'node:path';
import type { Database } from 'better-sqlite3';

/** So ban chup truoc migration giu lai (tach rieng khoi retention cua `app-*.db`). */
export const PREMIGRATE_KEEP = 5;

const PREFIX = 'premigrate-';

function stamp(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
}

/**
 * Chup CSDL ngay TRUOC khi migrate() nang schema (1.44.4).
 *
 * Day `main` la deploy thang production va migration tu chay khi khoi dong; truoc ban nay
 * khong co ban sao luu nao duoc tao tu dong truoc buoc do, nen mot migration hong du lieu chi
 * con trong vao ban sao luu bam tay gan nhat. Ban chup nam trong `backups/` voi tien to rieng
 * `premigrate-` (khong bi `pruneBackups()` xoa nham, van hien va tai duoc o Cai dat → Sao luu).
 *
 * `VACUUM INTO` dong bo, cho ban sao nhat quan ke ca khi dang bat WAL, va khong can ket noi thu
 * hai. That bai (vd. het o dia) thi NEM LOI: tha khong khoi dong con hon nang cap du lieu that ma
 * khong co duong lui. Trong truong hop bat dac di, dat WORKFLOW_SKIP_PREMIGRATE_BACKUP=1.
 *
 * Tra ve duong dan ban chup, hoac null khi khong can chup (CSDL moi, da moi nhat, :memory:).
 */
export function backupBeforeMigrate(
  database: Database,
  dbPath: string,
  backupDir: string,
  targetVersion: number,
  now = new Date()
): string | null {
  if (dbPath === ':memory:') return null;
  const current = database.pragma('user_version', { simple: true }) as number;
  /* user_version 0 = CSDL vua tao, chua co gi de mat. */
  if (current === 0 || current >= targetVersion) return null;
  if (process.env.WORKFLOW_SKIP_PREMIGRATE_BACKUP === '1') {
    console.warn('[db] BO QUA sao luu truoc migration theo WORKFLOW_SKIP_PREMIGRATE_BACKUP=1');
    return null;
  }

  const base = `${PREFIX}v${current}-to-v${targetVersion}-${stamp(now)}`;
  let file = path.join(backupDir, `${base}.db`);
  for (let n = 2; fs.existsSync(file); n += 1) file = path.join(backupDir, `${base}-${n}.db`);
  const started = Date.now();
  try {
    fs.mkdirSync(backupDir, { recursive: true });
    database.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  } catch (error) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      /* Thu muc dich hong (vd. khong phai thu muc) thi cung khong co tep do dang de xoa. */
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `[db] Khong sao luu duoc truoc khi nang schema v${current} -> v${targetVersion} (${reason}). ` +
        'Da DUNG, chua cham vao du lieu. Kiem tra dung luong o dia cua thu muc du lieu; ' +
        'chi khi chap nhan rui ro moi dat WORKFLOW_SKIP_PREMIGRATE_BACKUP=1.',
      { cause: error }
    );
  }
  console.log(
    `[db] Da sao luu truoc migration: ${path.basename(file)} (${Date.now() - started} ms)`
  );
  prunePremigrateBackups(backupDir);
  return file;
}

/** Chi giu PREMIGRATE_KEEP ban chup moi nhat (ten co dau thoi gian nen sap theo ten la du). */
export function prunePremigrateBackups(backupDir: string, keep = PREMIGRATE_KEEP): string[] {
  const removed = fs
    .readdirSync(backupDir)
    .filter((name) => name.startsWith(PREFIX) && name.endsWith('.db'))
    .map((name) => ({ name, mtime: fs.statSync(path.join(backupDir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime || b.name.localeCompare(a.name))
    .slice(keep)
    .map((file) => file.name);
  for (const name of removed) fs.rmSync(path.join(backupDir, name), { force: true });
  return removed;
}
