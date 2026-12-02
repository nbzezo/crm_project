/* Quay ve v77: bo yeu cau khoi phuc, danh sach tai lieu da xoa vinh vien va theo doi thu
   muc Drive. MAT DU LIEU: cac yeu cau khoi phuc va ban chup tai lieu da xoa vinh vien.
   Tep tren Drive giu nguyen; sao luu ban cu se coi moi tep la "da len" nhu truoc. */
DROP TABLE IF EXISTS document_restore_requests;
DROP TABLE IF EXISTS deleted_documents;
DROP TABLE IF EXISTS drive_backup_folders;
DROP INDEX IF EXISTS idx_drive_backup_files_purge;
ALTER TABLE drive_backup_files DROP COLUMN purge_after;
ALTER TABLE drive_backup_files DROP COLUMN folder_key;
