# Nợ kỹ thuật: dependency audit allowlist

Ngày rà soát: 2026-12-02 (lần đầu 2026-10-31). Hết hạn: **2026-12-31**.

Danh sách máy đọc được nằm ở `audit-allowlist.json`; `scripts/audit-gate.mjs` chạy trong CI
(Quality) và **làm trượt** khi có lỗ hổng moderate trở lên ngoài danh sách, hoặc khi danh sách
quá hạn. Sửa bảng dưới đây thì sửa cả file JSON.

Rà soát 2026-12-02 (bản 1.44.4): `npm audit fix` đã vá `cross-spawn` (critical) và các gói dev;
nâng `react-router` lên 7.18.7 (vá DoS). Thử ép `lodash-es` lên 4.18.1 bằng `overrides` không
được: chevrotain ghim cứng `4.17.21`, npm bỏ hẳn gói khỏi cây — nên giữ trong allowlist.

Allowlist này chỉ áp dụng cho 13 cảnh báo còn lại sau `npm audit fix` không breaking. Không dùng
`npm audit fix --force`; phải rà soát lại trước ngày hết hạn hoặc ngay khi upstream có bản vá tương
thích.

| Dependency gốc | Cảnh báo được chấp nhận tạm thời | Lý do và giới hạn |
| --- | --- | --- |
| `@excalidraw/excalidraw@0.18.1` | `@chevrotain/cst-dts-gen`, `@chevrotain/gast`, `@excalidraw/excalidraw`, `@excalidraw/mermaid-to-excalidraw`, `@mermaid-js/parser`, `chevrotain`, `katex`, `langium`, `lodash-es`, `mermaid`, `nanoid` | **Lý do cũ không còn đúng:** từ 1.43.0, `FlowchartCanvas.tsx` dùng `TTDDialog` (Văn bản thành sơ đồ), tức là CÓ chạy Mermaid converter. Đánh giá lại: mọi gói này chạy trong trình duyệt của chính người dùng, đầu vào là văn bản họ gõ hoặc Mermaid do AI trả về; không mã nào gọi `_.template`, KaTeX chỉ dựng công thức, nanoid chỉ sinh id nội bộ — rủi ro thấp nhưng không bằng 0. Hạn ngắn (2026-12-31): thử thay `@excalidraw/mermaid-to-excalidraw` 3.x (không còn phụ thuộc mermaid/langium/lodash-es) qua `overrides`, kiểm hộp Văn bản thành sơ đồ; không được thì tách TTDDialog ra hoặc chấp nhận có thời hạn. |
| `exceljs@4.4.0` | `exceljs`, `uuid`, `archiver`, `archiver-utils`, `zip-stream`, `glob`, `unzipper`, `rimraf` | Ứng dụng chỉ dùng `ExcelJS.Workbook`; không gọi UUID v3/v5/v6 với buffer do bên ngoài cung cấp. npm chỉ đề xuất hạ xuống `3.4.0`, có nguy cơ hồi quy import/export Excel. Thêm ngày 2026-12-09: `unzipper` (Zip Slip) và `fstream`/`rimraf` chỉ chạy khi giải nén ra đĩa, máy chủ chỉ gọi `xlsx.load(buffer)` trong bộ nhớ (đã qua chặn bom ZIP ở `lib/zipEntries.ts`); `archiver`/`zip-stream`/`glob` chỉ dùng để `writeBuffer` tệp do máy chủ tự tạo. Ép `archiver` 8 qua `overrides` là nhảy 3 bản chính, chưa thử. |

Điều kiện gỡ allowlist: upstream phát hành bản tương thích không còn advisory, hoặc test hồi quy xác
nhận được một bản thay thế/hạ phiên bản an toàn. Nếu code bắt đầu dùng Mermaid conversion hay UUID
trực tiếp, allowlist tương ứng mất hiệu lực ngay.
