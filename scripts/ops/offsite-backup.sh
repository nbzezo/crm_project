#!/usr/bin/env bash
# Sao luu WorkFlow CRM ra NGOAI may chu (1.45.0). Chay bang cron tren mot may KHAC lxc-crm
# (vd. may self-hosted runner), de hong o / mat LXC van con du lieu:
#
#   15 2 * * *  CRM_HOST=root@10.10.10.5 DEST=/backup/crm /opt/crm-ops/offsite-backup.sh >> /var/log/crm-offsite.log 2>&1
#
# Moi lan tao DEST/<YYYY-MM-DD>/ gom DU BA thu can de khoi phuc tron ven:
#   app.db           ban chup nhat quan (VACUUM INTO, dung ca khi WAL dang bat)
#   files/           tep tai len (hop dong, ghi am...) — hard-link voi ngay truoc, chi ton cho tep moi
#   .ai-master.key   khoa giai ma API key AI (thieu no thi khoi phuc xong phai nhap lai moi API key)
# Giu KEEP_DAYS ngay (mac dinh 30). Tuy chon TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID: bao khi loi.
set -euo pipefail

CRM_HOST="${CRM_HOST:-root@10.10.10.5}"
CRM_DIR="${CRM_DIR:-/opt/crm}"
DEST="${DEST:-/backup/crm}"
KEEP_DAYS="${KEEP_DAYS:-30}"
TODAY="$(date +%F)"
TARGET="$DEST/$TODAY"

notify() {
  [ -n "${TELEGRAM_BOT_TOKEN:-}" ] && [ -n "${TELEGRAM_CHAT_ID:-}" ] || return 0
  curl -s --max-time 15 "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
    --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" --data-urlencode "text=$1" >/dev/null || true
}
trap 'notify "WorkFlow CRM: SAO LUU NGOAI MAY CHU THAT BAI ($TODAY, dong $LINENO). Xem log tren $(hostname)."' ERR

echo "[$(date '+%F %T')] Bat dau sao luu tu $CRM_HOST vao $TARGET"
mkdir -p "$TARGET"

# 1) Chup CSDL ngay trong container (user node), ghi vao volume roi keo ve.
ssh "$CRM_HOST" "cd $CRM_DIR && docker compose exec -T -u node app node -e '
  const fs = require(\"node:fs\");
  const Database = require(\"better-sqlite3\");
  const out = \"/data/backups/offsite-latest.db\";
  fs.rmSync(out, { force: true });
  const db = new Database(\"/data/app.db\", { readonly: true, fileMustExist: true });
  db.exec(\"VACUUM INTO \x27\" + out + \"\x27\");
  db.close();
'"
# Volume Docker cua du an: <ten thu muc compose>_crm-data (mac dinh crm_crm-data).
VOLUME_NAME="${VOLUME_NAME:-$(basename "$CRM_DIR")_crm-data}"
VOLUME="$(ssh "$CRM_HOST" "docker volume inspect -f '{{.Mountpoint}}' $VOLUME_NAME")"
test -n "$VOLUME"

rsync -a "$CRM_HOST:$VOLUME/backups/offsite-latest.db" "$TARGET/app.db"
rsync -a "$CRM_HOST:$VOLUME/.ai-master.key" "$TARGET/" 2>/dev/null \
  || echo "  (khong co .ai-master.key — khoa dang cap qua WORKFLOW_AI_MASTER_KEY, giu no trong GitHub Secrets)"

PREV="$(find "$DEST" -mindepth 1 -maxdepth 1 -type d ! -name "$TODAY" | sort | tail -n 1)"
LINK=()
[ -n "$PREV" ] && [ -d "$PREV/files" ] && LINK=(--link-dest "$PREV/files")
rsync -a --delete "${LINK[@]}" "$CRM_HOST:$VOLUME/files/" "$TARGET/files/"

# 2) Kiem ban sao doc duoc: khong co sqlite3 tren may nay thi it nhat kiem header tep SQLite.
if command -v sqlite3 >/dev/null 2>&1; then
  test "$(sqlite3 "$TARGET/app.db" 'PRAGMA quick_check;')" = "ok"
else
  head -c 15 "$TARGET/app.db" | grep -q "SQLite format 3"
fi

# 3) Xoa ban cu hon KEEP_DAYS ngay.
find "$DEST" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +

echo "[$(date '+%F %T')] Xong: $(du -sh "$TARGET" | cut -f1) tai $TARGET"
