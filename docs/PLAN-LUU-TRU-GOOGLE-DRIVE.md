# Phương án: Lưu trữ tài liệu trên Google Drive

Trạng thái: **đã chốt với người dùng ngày 2026-12-02**. Đợt 1 đã triển khai trong **1.48.0**
(migration v78); Đợt 2 đã triển khai trong **1.49.0** (migration v79).
Chia hai đợt, mỗi đợt một bản phát hành.

---

## 1. Hiện trạng (bản 1.47.0)

- Tệp tải lên lưu trên ổ đĩa máy chủ: `<WORKFLOW_DATA_DIR>/files` (`FILES_DIR`), tối đa 25 MB/tệp.
- Tài liệu **chỉ tải về** (`res.download`), không xem trực tiếp. Ngoại lệ: ảnh/video/âm thanh
  ở Bảng tin và link chia sẻ công khai.
- Đã có **Sao lưu Google Drive** (`services/backup/driveBackup.ts`, `driveApi.ts`): quản trị viên
  đăng nhập Google qua trình duyệt (OAuth, quyền `drive.file`, refresh token mã hóa AES trong CSDL),
  chép CSDL và tệp lên Drive **theo lịch** vài giờ một lần.
- Thùng rác: người dùng tự khôi phục hoặc tự xóa vĩnh viễn.

## 2. Quyết định đã chốt

| # | Nội dung | Quyết định |
|---|---|---|
| Q1 | Xem trực tiếp tệp đang ở máy chủ | **Không làm** |
| Q2 | Bản sao lưu mặc định | Mọi tệp tải lên được chép **ngay** vào Drive của quản trị viên; bản gốc vẫn ở máy chủ |
| Q3 | Người dùng có biết bản sao lưu không | **Không**. Chỉ quản trị viên thấy nút mở bản sao lưu trên Drive |
| Q4 | Thư mục trên Drive quản trị viên | `WorkFlow CRM/Tài liệu/<Người tải lên>/<Khách hàng (MST)>/tệp`; không gắn khách hàng → `_Chưa gắn khách hàng`. Không chia cấp theo loại tài liệu |
| Q5 | Thư mục trên Drive cá nhân | `WorkFlow CRM/<Khách hàng (MST)>/tệp` |
| Q6 | Đổi khách hàng / đổi tên khách hàng | Tự chuyển tệp / đổi tên thư mục trên Drive |
| Q7 | Thùng rác | Giữ như cũ: người dùng tự khôi phục |
| Q8 | Đã xóa vĩnh viễn | Trong **30 ngày**, người dùng **gửi yêu cầu khôi phục**; quản trị viên duyệt → CRM lấy từ bản sao lưu về máy chủ. Quá 30 ngày → xóa bản sao lưu |
| Q9 | Ai chuyển tệp lên Drive cá nhân | **Chỉ người tải tệp lên** (thủ công, từng tệp hoặc hàng loạt) |
| Q10 | Sau khi chuyển lên Drive cá nhân | Kiểm tra kích thước + mã băm, khớp thì **xóa bản gốc trên máy chủ** |
| Q11 | Nút "Mở trên Google Drive" | **Chỉ chủ tệp** thấy. Người khác có quyền xem tải về qua CRM |
| Q12 | Tệp trên Drive cá nhân không đọc được | CRM lặng lẽ lấy từ bản sao lưu; chỉ báo quản trị viên |
| Q13 | Chủ tệp ngắt kết nối / bị khóa / xóa tệp trên Drive — tài liệu **đã chia sẻ** | Tự đưa về máy chủ (lấy từ bản sao lưu) |
| Q14 | Như trên — tài liệu **riêng tư** | Không đưa về; bản sao lưu là bản duy nhất. Người có quyền xem (cấp trên, người phụ trách khách hàng/hợp đồng/báo giá) bấm **Khôi phục tài liệu** thì CRM đưa tệp từ Drive về máy chủ |
| Q15 | Khóa tài khoản nhân viên nghỉ việc | **Không** xóa bản trên Drive cá nhân của họ |

### "Đã chia sẻ" nghĩa là

- Có link chia sẻ công khai còn hiệu lực, **hoặc**
- Đăng vào nhóm trên Bảng tin, **hoặc**
- Đính kèm thẻ công việc / ghi chú họp / ghi chú nhanh có người khác cùng tham gia.

**Không** tính: chỉ gắn với khách hàng/hợp đồng/báo giá, hoặc cấp trên thấy do phân quyền.

## 3. Đợt 1 — Sao lưu tức thời, thư mục theo người/khách hàng, yêu cầu khôi phục

- Chép tệp lên Drive quản trị viên ngay sau khi tải lên (hàng đợi chạy nền); lịch cũ quét bù.
- Sắp thư mục theo Q4, Q6; sắp lại tệp đã sao lưu theo cấu trúc cũ một lần.
- Giữ bản sao lưu suốt đời tài liệu + 30 ngày sau khi xóa vĩnh viễn (sửa phần dọn của sao lưu).
- Mục "Tài liệu đã xóa vĩnh viễn" (30 ngày) + nút **Gửi yêu cầu khôi phục**; hàng chờ duyệt cho
  quản trị viên trong Cài đặt; thông báo kết quả cho người yêu cầu.

## 4. Đợt 2 — Drive cá nhân

- Mỗi người dùng kết nối Google riêng trong menu tài khoản → Tài khoản (bảng token mã hóa, khai báo
  `NON_BUSINESS`).
- Nút "Chuyển lên Drive của tôi" / "Đưa về máy chủ"; chuyển hàng loạt trong Thư viện tài liệu.
- Mọi chỗ đọc tệp (tải về, ZIP, link công khai, Bảng tin, chỉ mục AI) qua một hàm chung tự chọn
  máy chủ / Drive cá nhân / bản sao lưu.
- Xử lý Q12–Q14.
