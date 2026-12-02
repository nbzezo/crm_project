Màn hình này đặt **hai con số forecast cạnh nhau**, và khoảng chênh giữa chúng là mức pipeline đang
bị thổi phồng.

![Trang Sức khỏe pipeline với ma trận phân tán và hai con số forecast](/guide/img/suc-khoe-pipeline.jpg)

## Hai con số forecast

| Con số             | Tính thế nào                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| **Theo giai đoạn** | Cộng giá trị × xác suất của giai đoạn — cách tính quen thuộc                                                         |
| **Đã lọc**         | Bỏ các cơ hội bị [quy tắc phủ quyết](/huong-dan?bai=danh-gia-co-hoi) loại, và các cơ hội có điểm đánh giá đã quá hạn |

Con số thứ hai luôn nhỏ hơn hoặc bằng con số thứ nhất. **Chênh lệch chính là phép đo**: pipeline
càng nhiều cơ hội chưa được xác thực thì khoảng cách càng lớn.

> **Mẹo** Đừng cố làm cho hai con số bằng nhau bằng cách tắt quy tắc. Cách đúng là đi xác thực lại
> các cơ hội đang bị loại — hoặc thừa nhận chúng không nên nằm trong forecast.

## Ma trận phân tán

Toàn bộ cơ hội vẽ trên hai trục BANT và 4P, chia thành bốn ô:

| Ô                 | Nghĩa là                              | Nên làm gì                |
| ----------------- | ------------------------------------- | ------------------------- |
| **Theo đuổi**     | Cơ hội thật, ta có lợi thế            | Dồn sức                   |
| **Tái định hình** | Cơ hội thật, nhưng ta chưa có lợi thế | Đổi cách tiếp cận         |
| **Nuôi dưỡng**    | Ta mạnh, nhưng cơ hội chưa chín       | Giữ liên lạc, đừng ép     |
| **Loại bỏ**       | Không thật, cũng không lợi thế        | Đóng lại để lấy thời gian |

Bấm một điểm trên ma trận để mở cơ hội tương ứng.

## Phiên rà soát

Chức năng **rà soát** đi qua từng cơ hội quá hạn và bắt bạn chọn một trong ba:

1. **Giữ** — kèm lý do
2. **Chấm lại** — mở phần đánh giá
3. **Đóng** — chọn lý do thất bại

Sau một phiên rà soát, con số forecast đã lọc đáng tin hơn hẳn, vì không còn cơ hội nào nằm đó chỉ
vì chưa ai dám đóng.

## Liên quan

- [Đánh giá cơ hội](/huong-dan?bai=danh-gia-co-hoi)
- [Cơ hội bán hàng](/huong-dan?bai=co-hoi)
- [Báo cáo](/huong-dan?bai=bao-cao)
