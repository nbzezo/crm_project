Chốt được hợp đồng chưa phải là xong. Bàn giao là bộ hồ sơ phải đủ trước khi chuyển một cơ hội đã
chốt sang đội triển khai — và hệ thống **tự cảnh báo** khi nó quá hạn.

![Cài đặt → Bàn giao với SLA và bộ mẫu checklist](/guide/img/cai-dat-ban-giao.jpg)

## Checklist bàn giao

Mỗi cơ hội **Thành công** có một tab **Bàn giao** với danh sách mục phải hoàn thành. Danh sách lấy
từ **bộ mẫu theo loại giải pháp** mà quản trị khai ở _Cài đặt → Bàn giao_.

Những mục thường gặp trong bộ mẫu mặc định:

- Hợp đồng/PO hoặc phê duyệt triển khai hợp lệ
- Phạm vi bán và các nội dung loại trừ
- Kiến trúc / giải pháp đã chốt
- Sizing, CCU, hạ tầng, tích hợp và yêu cầu an toàn thông tin
- Giá bán, cấu phần chi phí và các cam kết ảnh hưởng triển khai
- Milestone và thời hạn cam kết
- Tiêu chí nghiệm thu

Mỗi mục có cờ **Bắt buộc**. **Chỉ mục bắt buộc mới quyết định** một cơ hội đã đủ hồ sơ bàn giao hay
chưa — mục không bắt buộc là lời nhắc, không phải rào chắn.

> **Mẹo** Nhiều loại giải pháp thì tạo **nhiều bộ mẫu**, đừng nhét hết vào một bộ. Một checklist
> chung cho mọi hợp đồng sẽ đầy mục không liên quan, và người ta sẽ tích bừa cho xong.

## SLA và cảnh báo

**SLA (ngày)** đếm từ **ngày chốt thương mại**.

| Tình trạng               | Hệ thống làm gì                          |
| ------------------------ | ---------------------------------------- |
| Trong hạn                | Không cảnh báo                           |
| Quá SLA mà hồ sơ chưa đủ | Sinh cảnh báo ở Tổng quan và màn Đôn đốc |
| Quá **gấp đôi** SLA      | Cảnh báo nâng lên mức **nghiêm trọng**   |

## Ai sửa được bộ mẫu

Cần quyền cấu hình (_Cài đặt → Bàn giao_). Sửa bộ mẫu **không** làm thay đổi checklist của các cơ
hội đã bàn giao xong trước đó.

## Liên quan

- [Cơ hội bán hàng](/huong-dan?bai=co-hoi) — chốt Thành công
- [Báo giá và hợp đồng](/huong-dan?bai=bao-gia-hop-dong)
- [Danh mục và quy trình](/huong-dan?bai=qt-danh-muc)
