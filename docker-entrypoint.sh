#!/bin/sh
# Copy client build ra volume chia sẻ với nginx (volume mount /public), rồi chạy app
# bằng user `node` (1.45.0) thay vì root.
set -e

DATA_DIR="${WORKFLOW_DATA_DIR:-/data}"
mkdir -p /public "$DATA_DIR"

# Dọn asset cũ: tệp mang mã băm trong tên nên mỗi lần deploy để lại một bộ cũ trong volume.
# Giữ 30 ngày cho tab trình duyệt đang mở bản cũ còn tải được chunk; cp -r bên dưới ghi lại
# tệp hiện hành với mtime mới nên không bao giờ bị xóa nhầm.
if [ -d /public/assets ]; then
  find /public/assets -type f -mtime +30 -delete 2>/dev/null || true
fi
cp -r /app/client/dist/. /public/ 2>/dev/null || true

if [ "$(id -u)" = "0" ]; then
  NODE_UID="$(id -u node)"
  # Volume tạo từ bản cũ (app chạy root) thuộc root: chown MỘT lần. Chỉ quét các đường dẫn
  # chính chứ không `chown -R` mỗi lần khởi động — files/ lớn thì rất chậm.
  needs_chown=0
  for p in "$DATA_DIR" "$DATA_DIR/app.db" "$DATA_DIR/app.db-wal" "$DATA_DIR/app.db-shm" \
    "$DATA_DIR/backups" "$DATA_DIR/files" "$DATA_DIR/.ai-master.key"; do
    if [ -e "$p" ] && [ "$(stat -c %u "$p")" != "$NODE_UID" ]; then
      needs_chown=1
      break
    fi
  done
  if [ "$needs_chown" = "1" ]; then
    echo "[entrypoint] Chuyen quyen $DATA_DIR sang user node (mot lan)..."
    chown -R node:node "$DATA_DIR"
  fi

  if command -v setpriv >/dev/null 2>&1; then
    exec setpriv --reuid=node --regid=node --init-groups "$@"
  fi
  echo "[entrypoint] CANH BAO: khong co setpriv, app van chay bang root." >&2
fi
exec "$@"
