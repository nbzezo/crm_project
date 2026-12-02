_Cài đặt → Người dùng_ quản lý **tài khoản đăng nhập**. Nó khác với sổ danh bạ: một người trong danh
bạ không nhất thiết có tài khoản, và ngược lại mỗi tài khoản được gắn vào một người trong danh bạ.

![Cài đặt → Người dùng](/guide/img/cai-dat-nguoi-dung.jpg)

## Tạo tài khoản

1. Bấm thêm người dùng.
2. Nhập **email** và gắn vào một người trong sổ danh bạ.
3. Chọn **vị trí** (bộ quyền) và **đơn vị**.
4. Lưu — hệ thống gửi **thư mời**.

> **Lưu ý** **Không có ô nhập mật khẩu.** Người được tạo tự đặt mật khẩu qua liên kết trong thư
> mời, nên không ai biết mật khẩu của người khác — kể cả bạn.

## Khi chưa cấu hình email

Nếu _Cài đặt → Email_ chưa khai báo SMTP, hệ thống **in liên kết ra log của máy chủ** và màn hình
Người dùng **hiện liên kết** để bạn gửi tay. Chạy local thì không cần SMTP.

## Các thao tác

| Thao tác                        | Khi nào dùng                                       |
| ------------------------------- | -------------------------------------------------- |
| **Gửi lại thư mời**             | Người dùng làm mất thư, hoặc liên kết hết hiệu lực |
| **Khóa**                        | Tạm ngừng truy cập, giữ nguyên dữ liệu             |
| **Mở khóa**                     | Cho vào lại                                        |
| **Đăng xuất khỏi mọi thiết bị** | Nghi ngờ lộ mật khẩu; hủy mọi phiên đang mở        |

## Khi ai đó nghỉ việc

Làm hai việc, đừng xóa:

1. **Khóa tài khoản** — họ không đăng nhập được nữa.
2. Tắt **Đang hoạt động** cho người đó trong sổ danh bạ — họ biến mất khỏi ô giao việc, còn lịch sử
   công việc vẫn còn nguyên.

Sau đó **bàn giao** các hồ sơ họ đang phụ trách bằng cách đổi ô _Người phụ trách_.

## Quyền cần có

Mục này cần quyền **Quản trị người dùng**. Hệ thống không cho bỏ quyền của **người quản trị cuối
cùng** — nếu không còn ai quản trị được, không ai cấp lại quyền cho ai được nữa.

## Liên quan

- [Tổ chức, vị trí và phân quyền](/huong-dan?bai=qt-phan-quyen)
- [Email, Telegram và Google Drive](/huong-dan?bai=qt-ket-noi)
- [Đăng nhập và mật khẩu](/huong-dan?bai=dang-nhap)
