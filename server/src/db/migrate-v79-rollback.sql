/* Quay ve v78: bo Drive ca nhan.

   CHAN neu con tai lieu dang nam tren Drive ca nhan: tep cua chung KHONG con tren may
   chu, bo cot `storage` la mat dau vet. Truoc khi quay lui, dua moi tai lieu ve may chu
   (nguoi dung bam "Đưa về máy chủ", hoac quan tri dung "Khôi phục tài liệu"). */
DROP TABLE IF EXISTS temp.rollback_v79_guard;
CREATE TEMP TABLE rollback_v79_guard (
  personal_documents INTEGER CHECK (personal_documents = 0)
);
INSERT INTO rollback_v79_guard SELECT COUNT(*) FROM documents WHERE storage = 'personal';
DROP TABLE rollback_v79_guard;

DROP INDEX IF EXISTS idx_documents_personal_drive;
ALTER TABLE documents DROP COLUMN personal_drive_missing_at;
ALTER TABLE documents DROP COLUMN personal_drive_link;
ALTER TABLE documents DROP COLUMN personal_drive_file_id;
ALTER TABLE documents DROP COLUMN personal_drive_user_id;
ALTER TABLE documents DROP COLUMN storage;
DROP TABLE IF EXISTS user_drive_folders;
DROP TABLE IF EXISTS user_drive_accounts;
