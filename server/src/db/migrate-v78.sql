/* v78 (1.48.0): sao luu tai lieu len Google Drive tuc thoi, xep thu muc theo nguoi tai
   len / khach hang, va yeu cau khoi phuc tai lieu da xoa vinh vien (30 ngay).

   - drive_backup_files.folder_key: thu muc dich hien tai cua tep tren Drive
     ('u:<contact>/c:<customer>' ...). Lech voi khoa tinh tu `documents` thi doi cho.
     NULL = tep sao luu theo cau truc cu (thu muc `files/`), se duoc xep lai.
   - drive_backup_files.purge_after: tai lieu da bi xoa vinh vien — qua moc nay thi xoa
     ban sao tren Drive. NULL = con dung (giu vo thoi han).
   - drive_backup_folders: thu muc CRM da tao tren Drive, theo khoa, kem ten da dat (doi
     ten khach hang / nguoi dung thi doi ten thu muc).
   - deleted_documents: ban chup dong `documents` luc xoa vinh vien — du de dung lai tai
     lieu khi quan tri duyet yeu cau khoi phuc. Chi giu khi tep co ban sao tren Drive.
   - document_restore_requests: yeu cau khoi phuc va quyet dinh cua quan tri. */

ALTER TABLE drive_backup_files ADD COLUMN folder_key TEXT;
ALTER TABLE drive_backup_files ADD COLUMN purge_after TEXT;
CREATE INDEX idx_drive_backup_files_purge ON drive_backup_files(purge_after)
  WHERE purge_after IS NOT NULL;

CREATE TABLE drive_backup_folders (
  folder_key TEXT PRIMARY KEY,
  drive_folder_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT ''
);

CREATE TABLE deleted_documents (
  id INTEGER PRIMARY KEY,
  document_id INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  stored_name TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  owner_contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  snapshot_json TEXT NOT NULL,
  deleted_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  deleted_by_contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  deleted_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  purge_after TEXT NOT NULL
);
CREATE INDEX idx_deleted_documents_owner ON deleted_documents(owner_contact_id, deleted_at DESC);
CREATE INDEX idx_deleted_documents_purge ON deleted_documents(purge_after);

CREATE TABLE document_restore_requests (
  id INTEGER PRIMARY KEY,
  deleted_document_id INTEGER REFERENCES deleted_documents(id) ON DELETE SET NULL,
  document_name TEXT NOT NULL DEFAULT '',
  requested_by_contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  requested_by_name TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '' CHECK (length(reason) <= 1000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_by_name TEXT NOT NULL DEFAULT '',
  decision_note TEXT NOT NULL DEFAULT '' CHECK (length(decision_note) <= 1000),
  restored_document_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  decided_at TEXT
);
CREATE INDEX idx_document_restore_requests_status ON document_restore_requests(status, created_at);
CREATE INDEX idx_document_restore_requests_requester
  ON document_restore_requests(requested_by_contact_id, created_at DESC);
/* Moi tai lieu da xoa chi co mot yeu cau dang cho. */
CREATE UNIQUE INDEX idx_document_restore_requests_pending
  ON document_restore_requests(deleted_document_id) WHERE status = 'pending';
