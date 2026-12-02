import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { assertZipWithinLimits, readZipEntries, MAX_UNZIPPED_BYTES } from '../lib/zipEntries.ts';
import { extractFile } from '../services/ai/textExtractCore.ts';
import { parseWorkbook } from '../services/revenueImport.ts';

const MB = 1024 * 1024;

/** ZIP nen deflate (method 8); kich thuoc khai bao co the noi doi nhu tep doc hai. */
function deflatedZip(entries: [string, Buffer][], declaredSize?: number): Buffer {
  const locals: Buffer[] = [],
    central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const n = Buffer.from(name),
      data = zlib.deflateRawSync(content),
      size = declaredSize ?? content.length,
      local = Buffer.alloc(30),
      entry = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(n.length, 26);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(size, 24);
    entry.writeUInt16LE(n.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, n, data);
    central.push(Buffer.concat([entry, n]));
    offset += 30 + n.length + data.length;
  }
  const directory = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const zeros = Buffer.alloc(MB);
/** Bom: moi muc 1 MB so 0 chi nen con ~1 KB; du muc de vuot ngan sach mac dinh. Khai bao kich thuoc 1 byte. */
function bombOf(nameOf: (i: number) => string): Buffer {
  const entries = Array.from(
    { length: MAX_UNZIPPED_BYTES / MB + 1 },
    (_, i) => [nameOf(i), zeros] as [string, Buffer]
  );
  return deflatedZip(entries, 1);
}
const bomb = bombOf((i) => `word/part${i}.xml`);
/** Luong doc .xlsx chi bung cac sheet, nen bom phai nam trong sheet moi cham toi. */
const sheetBomb = bombOf((i) => `xl/worksheets/sheet${i}.xml`);

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'workflow-zip-'));
after(() => fs.rm(dir, { recursive: true, force: true }));

test('đọc đúng mục deflate trong ngân sách', () => {
  const zip = deflatedZip([
    ['a.xml', Buffer.from('<a>xin chào</a>')],
    ['b.xml', Buffer.from('<b/>')],
  ]);
  const [a] = readZipEntries(zip, (name) => name === 'a.xml');
  assert.equal(a?.toString('utf8'), '<a>xin chào</a>');
  assert.doesNotThrow(() => assertZipWithinLimits(zip));
});

test('một mục bung vượt ngân sách bị chặn, kể cả khi khai báo kích thước nhỏ', () => {
  const zip = deflatedZip([['big.xml', Buffer.alloc(2 * MB)]], 1);
  assert.throws(() => assertZipWithinLimits(zip, MB), /bung ra quá lớn/);
  assert.doesNotThrow(() => assertZipWithinLimits(zip, 2 * MB));
});

test('tổng nhiều mục vượt ngân sách bị chặn dù từng mục nhỏ', () => {
  const zip = deflatedZip([
    ['a.xml', zeros],
    ['b.xml', zeros],
    ['c.xml', zeros],
  ]);
  assert.throws(() => assertZipWithinLimits(zip, 2 * MB + 1), /bung ra quá lớn/);
  assert.doesNotThrow(() => assertZipWithinLimits(zip, 3 * MB));
});

test('mục không cần đọc vẫn tính vào ngân sách khi kiểm toàn tệp', () => {
  const zip = deflatedZip([['skip.bin', Buffer.alloc(2 * MB)]]);
  assert.deepEqual(
    readZipEntries(zip, () => false, true, MB),
    []
  );
  assert.throws(() => assertZipWithinLimits(zip, MB), /bung ra quá lớn/);
});

test('bom ZIP .docx/.xlsx bị từ chối thay vì bung hết vào RAM', async () => {
  const docx = path.join(dir, 'bomb.docx');
  const xlsx = path.join(dir, 'bomb.xlsx');
  await fs.writeFile(docx, bomb);
  await fs.writeFile(xlsx, sheetBomb);
  for (const [file, ext] of [
    [docx, '.docx'],
    [xlsx, '.xlsx'],
  ] as const) {
    const result = await extractFile(file, ext);
    assert.equal(result.method, 'none');
    assert.match(result.reason ?? '', /bung ra quá lớn/);
  }
  await assert.rejects(parseWorkbook(bomb), /bung ra quá lớn/);
});

test('muc luc ZIP tro ra ngoai tep: bao tep hong bang tieng Viet, khong nem RangeError', () => {
  const zip = deflatedZip([['word/document.xml', Buffer.from('<w:t>x</w:t>')]]);
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const broken = Buffer.from(zip);
  broken.writeUInt32LE(zip.length + 1000, eocd + 16); // offset muc luc vuot cuoi tep
  assert.throws(() => assertZipWithinLimits(broken), {
    message: 'Tệp hỏng hoặc không đúng định dạng Word/Excel',
  });
});
