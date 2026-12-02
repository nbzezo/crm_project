import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { migrate } from '../db/migrate.ts';
import { EXPORT_TABLES } from '../routes/system.ts';

/*
 * EXPORT_TABLES (routes/system.ts) la mang viet tay dung cho GET /api/export — no
 * tung dung lai o schema v10/v11 va bo sot 21 bang them tu v13-v26 ma khong ai
 * canh bao. Test nay khong the ngan lan dau tien, nhung ngan lan TAI DIEN: bat ky
 * bang du lieu that nao ton tai o schema moi nhat ma khong nam trong EXPORT_TABLES
 * se lam test fail, buoc nguoi them migration moi phai cap nhat danh sach xuat.
 */
test('EXPORT_TABLES phu het moi bang du lieu that o schema moi nhat', () => {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  migrate(db);

  const tables = db
    .prepare(
      `SELECT name FROM sqlite_master
        WHERE type = 'table'
          AND name NOT LIKE 'sqlite_%'
          -- Bang bong cua chi muc FTS5 (vd ai_document_chunks_fts, _data/_idx/_docsize/_config)
          -- la du lieu suy ra duoc tu bang goc, khong phai nguon that can sao luu.
          AND name NOT LIKE '%\\_fts' ESCAPE '\\'
          AND name NOT LIKE '%\\_fts\\_%' ESCAPE '\\'`
    )
    .all() as { name: string }[];

  /* Du lieu DANG NHAP / PHIEN, khong phai du lieu nghiep vu — co y khong nam
     trong ban xuat JSON. Mot ban xuat bi lo khong duoc phep tro thanh mot bo
     mat khau bam san, mot phien con song hay mot lien ket dat lai mat khau con
     hieu luc. `email_settings` chua mat khau SMTP (da ma hoa) nen cung o ngoai.

     Them bang vao day la mot QUYET DINH, khong phai cach lam cho test xanh:
     mac dinh moi bang moi deu phai vao EXPORT_TABLES. */
  const NON_BUSINESS = new Set([
    'users',
    'sessions',
    'password_reset_tokens',
    'email_settings',
    // Refresh token Google (da ma hoa) va trang thai "tep nao da len Drive" —
    // khong phai du lieu nghiep vu, va khong the khoi phuc tu ban xuat JSON.
    'drive_backup_settings',
    'drive_backup_files',
    // v78: thu muc CRM da tao tren Drive, ban chup tai lieu da xoa vinh vien va yeu cau
    // khoi phuc. Ca ba chi co nghia cung ban sao tren Drive (khong nam trong ban xuat):
    // khoi phuc tu JSON ma khong co tep tren Drive thi khong dung lai duoc tai lieu nao.
    'drive_backup_folders',
    'deleted_documents',
    'document_restore_requests',
    // v79: refresh token Google Drive CA NHAN cua tung nhan vien va thu muc CRM trong Drive
    // cua ho — bi mat rieng tung nguoi, khong phai du lieu nghiep vu.
    'user_drive_accounts',
    'user_drive_folders',
    // Danh ba dien thoai/Gmail RIENG cua tung nhan vien (v50) va refresh token Google
    // cua ho. Dua vao ban xuat se mo no cho nguoi co quyen `data.export` — pha vo
    // dung ranh gioi rieng tu. Phan da dua vao CRM nam o `contacts`, van duoc xuat.
    'personal_contacts',
    'personal_contact_keys',
    'google_contact_accounts',
    // Cau hinh giao dien theo tai khoan; khong the khoi phuc doc lap vi `users`
    // co y nam ngoai goi sao luu nghiep vu.
    'task_saved_views',
    // Ten cu truoc dot chuan hoa v50 — chi de rollback v50, khong phai du lieu nghiep vu.
    'customer_names_before_v50',
    // Lien ket chia se cong khai (v51): chua ban bam token va mat khau cua link. Mot ban
    // xuat JSON bi lo khong duoc phep thanh danh sach link con hieu luc; link va nhat ky
    // luot mo la du lieu van hanh, khong khoi phuc tu ban xuat (tao lai link moi).
    'share_links',
    'share_link_views',
    // Ket qua AI phan tich cua man Trong tam (v55): sinh lai duoc bang mot lan bam,
    // gan voi tung tai khoan (`users` nam ngoai goi sao luu) — khong phai du lieu nghiep vu.
    'focus_ai_plans',
    // Ma khoa man hinh cho (v58), ma hoa bang khoa cua may chu: rieng tung tai khoan,
    // khong phai du lieu nghiep vu, va xuat ra la lo ma cua moi nguoi.
    'user_lock_pins',
    // So lieu tinh truoc (v74, lop A): suy hoan toan tu deals/cards/contracts/... va tu dung
    // lai sau khi khoi phuc (moi khach "ban" thi lan doc dau tinh lai) — khong xuat.
    'customer_stats',
    'stats_dirty',
    // Link nhac yeu thich (v59): so thich ca nhan cua tung tai khoan (`users` nam ngoai
    // goi sao luu), khong phai du lieu nghiep vu.
    'user_music_links',
    // Bang tin nhom (v68): lan xem cuoi va muc thong bao cua tung nguoi voi tung nhom —
    // trang thai giao dien ca nhan (dem bai chua doc), khong phai du lieu nghiep vu.
    'feed_visits',
    // Trang thai popup nhac (v76): nguoi nay da tat / hoan nhac cua su kien lich nao. Chi
    // co nghia trong mot ngay quanh moc nhac; mat di thi nhac cu bat lai mot lan — khong
    // phai du lieu nghiep vu.
    'reminder_popup_states',
  ]);
  const exportSet = new Set<string>(EXPORT_TABLES);
  const missing = tables
    .map((row) => row.name)
    .filter((name) => !exportSet.has(name) && !NON_BUSINESS.has(name));

  assert.deepEqual(missing, [], `Bang chua co trong EXPORT_TABLES: ${missing.join(', ')}`);
});
