import zlib from 'node:zlib';

/** Tong dung luong toi da khi bung moi muc cua mot tep ZIP tai len (~10 lan gioi han tai len 25 MB). */
export const MAX_UNZIPPED_BYTES = 256 * 1024 * 1024;

function tooLarge(): Error {
  return new Error('Tệp nén bung ra quá lớn, có thể là tệp độc hại');
}

/** Giai nen mot muc, khong cho vuot so byte con lai: `maxOutputLength` dung zlib ngay khi qua han. */
function inflateWithin(raw: Buffer, left: number): Buffer {
  try {
    return zlib.inflateRawSync(raw, { maxOutputLength: left + 1 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE') throw tooLarge();
    throw error;
  }
}

/**
 * Doc cac muc ZIP co ten thoa `wanted`. Moi muc deu tinh vao ngan sach MAX_UNZIPPED_BYTES
 * theo so byte bung ra that (khong tin kich thuoc khai bao trong tep), nen bom ZIP bi chan
 * truoc khi chiem het RAM. `keep = false` chi kiem, khong giu du lieu.
 */
export function readZipEntries(
  buffer: Buffer,
  wanted: (name: string) => boolean,
  keep = true,
  limit = MAX_UNZIPPED_BYTES
): Buffer[] {
  try {
    return scanEntries(buffer, wanted, keep, limit);
  } catch (error) {
    /* Muc luc tro ra ngoai tep (tep cat cut / gia mao) lam Buffer.read* nem RangeError tieng Anh
       ma ERR_OUT_OF_RANGE; trinh xu ly loi coi `code` la loi he thong va chi bao "Loi may chu". */
    if (error instanceof RangeError)
      throw new Error('Tệp hỏng hoặc không đúng định dạng Word/Excel');
    throw error;
  }
}

function scanEntries(
  buffer: Buffer,
  wanted: (name: string) => boolean,
  keep: boolean,
  limit: number
): Buffer[] {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= 0 && i > buffer.length - 22 - 0xffff; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Không đọc được mục lục ZIP');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  let left = limit;
  const found: Buffer[] = [];
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;
    if (!wanted(name)) continue;
    const start =
      localOffset +
      30 +
      buffer.readUInt16LE(localOffset + 26) +
      buffer.readUInt16LE(localOffset + 28);
    const raw = buffer.subarray(start, start + compressedSize);
    const data = method === 0 ? raw : inflateWithin(raw, left);
    if (data.length > left) throw tooLarge();
    left -= data.length;
    if (keep) found.push(data);
  }
  return found;
}

/** Chan bom ZIP truoc khi dua tep cho thu vien doc .docx/.xlsx (mammoth, exceljs tu giai nen khong gioi han). */
export function assertZipWithinLimits(buffer: Buffer, limit = MAX_UNZIPPED_BYTES): void {
  readZipEntries(buffer, () => true, false, limit);
}
