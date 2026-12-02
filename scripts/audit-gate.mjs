/**
 * Cong kiem lo hong dependency production cho CI (Quality).
 *
 * Truot khi:
 *  - co lo hong muc moderate tro len o goi KHONG nam trong audit-allowlist.json;
 *  - allowlist da qua ngay `expires` (bat buoc ra soat lai, khong de no song mai);
 *  - `npm audit` khong chay duoc (mat mang, registry loi): khong biet thi khong cho qua.
 *
 * Muc `low` chi in ra, khong chan.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const allowlist = JSON.parse(fs.readFileSync(path.join(root, 'audit-allowlist.json'), 'utf8'));
const allowed = new Set(allowlist.packages);
const today = new Date().toISOString().slice(0, 10);
const BLOCKING = new Set(['moderate', 'high', 'critical']);

let raw;
try {
  raw = execFileSync('npm', ['audit', '--omit=dev', '--json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === 'win32',
  });
} catch (error) {
  /* npm audit thoat ma 1 khi CO lo hong — van la JSON hop le tren stdout. */
  raw = error.stdout;
}

let report;
try {
  report = JSON.parse(raw);
} catch {
  console.error('[audit] Khong doc duoc ket qua npm audit:\n' + String(raw).slice(0, 2000));
  process.exit(1);
}
if (report.error) {
  console.error('[audit] npm audit loi:', report.error.summary ?? report.error);
  process.exit(1);
}

const failures = [];
const accepted = [];
for (const [name, vuln] of Object.entries(report.vulnerabilities ?? {})) {
  const line = `${name} (${vuln.severity}, ${vuln.range})`;
  if (!BLOCKING.has(vuln.severity)) accepted.push(`${line} [low]`);
  else if (allowed.has(name)) accepted.push(`${line} [allowlist]`);
  else failures.push(line);
}

if (accepted.length > 0) console.log('[audit] Chap nhan tam:\n  ' + accepted.join('\n  '));
let failed = false;
if (allowlist.expires < today) {
  console.error(
    `[audit] audit-allowlist.json het han tu ${allowlist.expires}. Ra soat lai theo ` +
      'docs/DEPENDENCY-AUDIT-ALLOWLIST.md roi gia han hoac go goi da va.'
  );
  failed = true;
}
if (failures.length > 0) {
  console.error(
    '[audit] Lo hong moi chua duoc ra soat:\n  ' +
      failures.join('\n  ') +
      '\nVa bang `npm audit fix` (khong --force), hoac ghi ly do vao ' +
      'docs/DEPENDENCY-AUDIT-ALLOWLIST.md va audit-allowlist.json.'
  );
  failed = true;
}
if (failed) process.exit(1);
console.log('[audit] Dat: khong co lo hong moderate+ ngoai allowlist.');
