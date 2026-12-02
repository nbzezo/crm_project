#!/usr/bin/env bash
# Canh WorkFlow CRM tu BEN NGOAI (1.45.0): healthcheck cua Docker chi khoi dong lai container,
# khong bao cho ai. Script nay goi /api/health va nhan Telegram khi:
#   - trang khong tra loi / tra ok=false (sai schema, thu muc du lieu chi doc);
#   - o dia sap day (disk_low=true, nguong WORKFLOW_DISK_WARN_MB trong app, mac dinh 2048 MB).
# Chi bao khi TRANG THAI DOI (hong -> bao mot lan, hoi phuc -> bao mot lan), khong spam.
#
# Cron moi 5 phut tren may khac lxc-crm:
#   */5 * * * *  CRM_URL=http://10.10.10.5 TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... /opt/crm-ops/healthwatch.sh
set -uo pipefail

CRM_URL="${CRM_URL:-http://10.10.10.5}"
STATE_FILE="${STATE_FILE:-/var/tmp/crm-healthwatch.state}"
FAILS_BEFORE_ALERT="${FAILS_BEFORE_ALERT:-2}" # 2 lan lien tiep (~10 phut) moi bao: bo qua lan deploy

notify() {
  if [ -z "${TELEGRAM_BOT_TOKEN:-}" ] || [ -z "${TELEGRAM_CHAT_ID:-}" ]; then
    echo "$1"
    return 0
  fi
  curl -s --max-time 15 "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
    --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" --data-urlencode "text=$1" >/dev/null || true
}

BODY="$(curl -s --max-time 10 "$CRM_URL/api/health" || true)"
if printf '%s' "$BODY" | grep -q '"ok":true'; then
  STATUS="up"
else
  STATUS="down"
fi
DISK="ok"
printf '%s' "$BODY" | grep -q '"disk_low":true' && DISK="low"
FREE="$(printf '%s' "$BODY" | grep -o '"disk_free_mb":[0-9]*' | cut -d: -f2)"

# Trang thai truoc: "<status> <so lan hong lien tiep> <disk>"
read -r PREV_STATUS PREV_FAILS PREV_DISK 2>/dev/null < "$STATE_FILE" || true
PREV_STATUS="${PREV_STATUS:-up}"
PREV_FAILS="${PREV_FAILS:-0}"
PREV_DISK="${PREV_DISK:-ok}"

FAILS=0
[ "$STATUS" = "down" ] && FAILS=$((PREV_FAILS + 1))

if [ "$STATUS" = "down" ] && [ "$FAILS" -eq "$FAILS_BEFORE_ALERT" ]; then
  notify "WorkFlow CRM KHONG HOAT DONG ($CRM_URL). Phan hoi: ${BODY:-khong tra loi}. Xem: docker compose logs --tail 200 app"
elif [ "$STATUS" = "up" ] && [ "$PREV_FAILS" -ge "$FAILS_BEFORE_ALERT" ]; then
  notify "WorkFlow CRM da hoat dong tro lai ($CRM_URL)."
fi

if [ "$DISK" = "low" ] && [ "$PREV_DISK" != "low" ]; then
  notify "WorkFlow CRM: O DIA SAP DAY, con ${FREE:-?} MB. Don backups/ cu hoac mo rong o; day o thi SQLite ngung ghi."
elif [ "$DISK" = "ok" ] && [ "$PREV_DISK" = "low" ] && [ "$STATUS" = "up" ]; then
  notify "WorkFlow CRM: o dia da du cho (con ${FREE:-?} MB)."
fi

# Trang khong tra loi thi khong biet o dia: giu trang thai o dia cu.
[ "$STATUS" = "down" ] && DISK="$PREV_DISK"
echo "$STATUS $FAILS $DISK" > "$STATE_FILE"
