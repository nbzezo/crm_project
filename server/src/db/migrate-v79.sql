/* v79 (1.49.0): luu tai lieu tren Google Drive CA NHAN cua nguoi tai len.

   - user_drive_accounts: moi nguoi dung tu ket noi Google Drive cua minh (quyen
     `drive.file`, dung chung OAuth client voi sao luu Drive cua quan tri). Refresh token
     ma hoa nhu moi token khac.
   - user_drive_folders: thu muc CRM da tao trong Drive cua tung nguoi (`WorkFlow CRM/` va
     moi khach hang mot thu muc con).
   - documents.storage: 'server' (tep o may chu, nhu truoc) hoac 'personal' (tep chi con
     tren Drive ca nhan cua nguoi tai len — ban tren may chu da xoa). Ban sao tren Drive
     cua quan tri (drive_backup_files) van giu nguyen o ca hai truong hop.
   - documents.personal_drive_missing_at: CRM khong doc duoc ban tren Drive ca nhan (nguoi
     do ngat ket noi, bi khoa, xoa tep...) — dang phuc vu tu ban sao luu. */

CREATE TABLE user_drive_accounts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  google_account TEXT NOT NULL,
  refresh_token_ciphertext TEXT NOT NULL,
  refresh_token_iv TEXT NOT NULL,
  refresh_token_tag TEXT NOT NULL,
  root_folder_id TEXT NOT NULL DEFAULT '',
  connected_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE user_drive_folders (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  folder_key TEXT NOT NULL,
  drive_folder_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, folder_key)
);

ALTER TABLE documents ADD COLUMN storage TEXT NOT NULL DEFAULT 'server'
  CHECK (storage IN ('server','personal'));
ALTER TABLE documents ADD COLUMN personal_drive_user_id INTEGER;
ALTER TABLE documents ADD COLUMN personal_drive_file_id TEXT;
ALTER TABLE documents ADD COLUMN personal_drive_link TEXT;
ALTER TABLE documents ADD COLUMN personal_drive_missing_at TEXT;
CREATE INDEX idx_documents_personal_drive ON documents(personal_drive_user_id)
  WHERE storage = 'personal';
