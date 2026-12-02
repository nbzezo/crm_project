# Runbook vận hành WorkFlow CRM

Tài liệu cho người quản trị máy chủ. Mọi lệnh chạy trên **lxc-crm** (`ssh root@10.10.10.5`), trong
thư mục `/opt/crm`, trừ khi ghi khác. Từ 1.45.0 tiến trình app chạy bằng user `node`, nên lệnh
`docker compose exec` gọi vào app luôn kèm `-u node`.

## 1. Kiểm tra nhanh

| Việc | Lệnh |
| --- | --- |
| Trạng thái | `curl -s http://10.10.10.5/api/health` → `ok`, `schema`, `storage`, `disk_free_mb`, `disk_low` |
| Container | `docker compose ps` (app phải `healthy`) |
| Log gần nhất | `docker compose logs --tail 200 app` |
| Request chậm | `docker compose logs app \| grep '\[slow\]'` |
| Vi phạm CSP | `docker compose logs app \| grep '\[csp\]'` |
| Dung lượng | `df -h` và `docker system df` |

Log Docker tự xoay vòng, tối đa 5 × 10 MB mỗi container (từ 1.44.4).

## 2. Sao lưu

Có ba lớp, từ gần tới xa:

1. **Tự động trước migration** (từ 1.44.4): máy chủ khởi động mà cấu trúc dữ liệu cần nâng cấp thì
   chụp `backups/premigrate-vCU-to-vMOI-<thời gian>.db` trước. Giữ 5 bản. Không chụp được thì
   máy chủ dừng, chưa đụng dữ liệu (xem mục 6).
2. **Trên máy chủ:** nút **Sao lưu ngay** (Cài đặt → Sao lưu), giữ `WORKFLOW_BACKUP_KEEP` bản
   (mặc định 10). Nằm **cùng ổ** với dữ liệu, chỉ chống lỗi thao tác, không chống hỏng ổ.
3. **Ngoài máy chủ** (bắt buộc cho production), chọn ít nhất một:
   - **Google Drive theo lịch**: Cài đặt → Dữ liệu & sao lưu → Sao lưu lên Google Drive. Đề xuất
     mỗi 24 giờ, giữ 14 bản. Đẩy cả CSDL lẫn thư mục `files/`.
   - **`scripts/ops/offsite-backup.sh`** chạy bằng cron trên một máy **khác** LXC (ví dụ máy
     runner). Mỗi ngày tạo `DEST/<ngày>/` gồm `app.db`, `files/`, `.ai-master.key`, kiểm tệp
     đọc được, giữ 30 ngày, lỗi thì báo Telegram. Cài đặt:

     ```bash
     sudo mkdir -p /opt/crm-ops /backup/crm
     sudo cp scripts/ops/offsite-backup.sh /opt/crm-ops/
     # máy này phải ssh được vào root@10.10.10.5 bằng khóa, không hỏi mật khẩu
     sudo crontab -e
     # 15 2 * * * CRM_HOST=root@10.10.10.5 DEST=/backup/crm TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... /opt/crm-ops/offsite-backup.sh >> /var/log/crm-offsite.log 2>&1
     ```

**Ba thứ phải có để khôi phục trọn vẹn:** `app.db`, thư mục `files/` (tệp tải lên) và khóa AI.
Khóa AI là secret `WORKFLOW_AI_MASTER_KEY`. Nếu secret này trống, khóa được tự sinh ở
`/data/.ai-master.key`; hãy chép giá trị đó vào GitHub Secrets **nguyên văn** (sinh khóa mới thì
mọi API key AI đã lưu không giải mã được nữa):

```bash
docker compose exec -u node app cat /data/.ai-master.key
```

## 3. Khôi phục CSDL từ một bản sao lưu

```bash
cd /opt/crm
VOL=$(docker volume inspect -f '{{.Mountpoint}}' crm_crm-data)
docker compose stop app
cp "$VOL/app.db" "$VOL/app.db.truoc-khoi-phuc"          # giữ bản hiện tại phòng khi cần
cp "$VOL/backups/<tep-sao-luu>.db" "$VOL/app.db"         # hoặc tệp app.db lấy từ bản ngoài máy chủ
rm -f "$VOL/app.db-wal" "$VOL/app.db-shm"                # BẮT BUỘC: WAL cũ sẽ ghi đè lên bản vừa chép
chown 1000:1000 "$VOL/app.db"
docker compose up -d app
curl -s http://10.10.10.5/api/health                     # ok=true, schema đúng
```

Khôi phục cả tệp tải lên (từ bản ngoài máy chủ): `rsync -a /backup/crm/<ngày>/files/ root@10.10.10.5:$VOL/files/`.

Nếu bản sao lưu cũ hơn phiên bản đang chạy, máy chủ tự migrate lên khi khởi động (và tự chụp
`premigrate-*` trước). Nếu bản sao lưu **mới hơn** code đang chạy, health trả `503`: phải deploy
code tương ứng.

## 4. Quay lui một bản deploy lỗi

Mỗi lần deploy, ảnh đang chạy được giữ lại thành `crm-app:prev`.

**Bản lỗi không có migration** (ghi chú phát hành / commit không nêu migration):

```bash
cd /opt/crm
docker image tag crm-app:prev crm-app:current
docker compose up -d --no-build app
```

**Bản lỗi có migration:** code cũ gặp schema mới thì health báo 503 (nó so `schema` với
`LATEST_VERSION` của chính nó). Phải lùi cả dữ liệu:

1. Khôi phục tệp `premigrate-v<cũ>-to-v<mới>-*.db` mới nhất theo mục 3 (mất dữ liệu nhập sau lúc
   deploy, nên báo người dùng trước), **hoặc** chạy script rollback để giữ dữ liệu:
   `docker compose exec -u node app node server/dist/db/rollback.js <phiên-bản-đích>` (tự sao lưu
   trước khi chạy).
2. Lùi ảnh như trên.
3. Sửa lỗi trên `main` rồi deploy lại bình thường. Nếu `crm-app:prev` đã bị ghi đè, chạy lại
   workflow **Deploy to lxc-crm** bằng *Run workflow* trên commit cũ.

## 5. Giám sát và cảnh báo

- **`scripts/ops/healthwatch.sh`** chạy cron mỗi 5 phút trên máy khác LXC. Báo Telegram khi máy chủ
  không trả lời 2 lần liên tiếp (khoảng 10 phút, bỏ qua lúc deploy), khi hồi phục, và khi ổ đĩa
  còn dưới `WORKFLOW_DISK_WARN_MB` (mặc định 2048 MB). Chỉ báo khi trạng thái đổi.

  ```bash
  sudo cp scripts/ops/healthwatch.sh /opt/crm-ops/
  # */5 * * * * CRM_URL=http://10.10.10.5 TELEGRAM_BOT_TOKEN=... TELEGRAM_CHAT_ID=... /opt/crm-ops/healthwatch.sh
  ```

- **Deploy hỏng**: đặt repo secrets `TELEGRAM_BOT_TOKEN` và `TELEGRAM_CHAT_ID` thì `deploy.yml`
  báo Telegram ngay khi deploy thất bại.
- Lấy `TELEGRAM_CHAT_ID`: nhắn một tin cho bot, rồi mở
  `https://api.telegram.org/bot<token>/getUpdates` và đọc `chat.id`.

## 6. Sự cố thường gặp

| Triệu chứng | Nguyên nhân thường gặp | Xử lý |
| --- | --- | --- |
| App không lên, log `Khong sao luu duoc truoc khi nang schema` | Ổ đầy, không chụp được CSDL trước migration | Giải phóng ổ (xóa `backups/app-*.db` cũ, `docker system prune`), khởi động lại. Chỉ khi bất khả kháng mới đặt `WORKFLOW_SKIP_PREMIGRATE_BACKUP=1` |
| Health `storage: read-only` | Volume chỉ đọc / sai quyền | `docker compose logs app`; quyền phải thuộc uid 1000: `chown -R 1000:1000 $VOL` |
| `disk_low: true` | Ổ sắp đầy | Như dòng đầu; kiểm `docker system df` |
| Container bị giết, log không có lỗi Node | Hết RAM container (`docker inspect -f '{{.State.OOMKilled}}' $(docker compose ps -q app)` trả `true`) | Tăng `WORKFLOW_MEM_LIMIT` hoặc giảm `WORKFLOW_NODE_HEAP_MB`; mem_limit phải lớn hơn heap + 2 × 512 MB |
| Quên mật khẩu quản trị | | `docker compose exec -u node app node server/dist/db/resetPassword.js "<mật-khẩu-mới>"` |
| Log `[auth] WORKFLOW_SESSION_SECRET chi dai ...` | Secret yếu | Sinh `openssl rand -base64 48`, cập nhật GitHub Secret, deploy lại (mọi người phải đăng nhập lại) |

## 7. Bật CSP thật (sau khi theo dõi)

nginx đang gửi `Content-Security-Policy-Report-Only`: trình duyệt không chặn gì, chỉ báo vi phạm về
`/api/csp-report`, máy chủ ghi `[csp]` (mỗi loại một lần cho mỗi lần khởi động). Quy trình:

1. Dùng hệ thống bình thường 1–2 tuần, gom `docker compose logs app | grep '\[csp\]'`.
2. Nguồn hợp lệ (ví dụ ảnh/nhúng từ dịch vụ ngoài) → thêm vào chính sách trong `nginx.conf`.
3. Khi một tuần không còn vi phạm mới: đổi tên header thành `Content-Security-Policy`, phát hành
   bản vá, chạy e2e, kiểm tra thủ công Sơ đồ (Excalidraw), soạn thảo ghi chú (BlockNote), ghi âm.

## 8. Việc định kỳ

| Tần suất | Việc |
| --- | --- |
| Hằng ngày (tự động) | Sao lưu ngoài máy chủ; healthwatch |
| Hằng tháng | Rà `audit-allowlist.json` trước hạn (`expires`), hết hạn là CI trượt và không deploy được |
| Hằng quý | **Diễn tập khôi phục**: lấy bản ngoài máy chủ, dựng trên máy tạm theo mục 3, đăng nhập, mở một hợp đồng có tệp đính kèm |
| Khi đổi dòng Node / nginx | Sửa cả hai dòng `FROM` trong `Dockerfile` (cùng tag), `image:` của nginx trong `docker-compose.yml` |
