# Nợ kỹ thuật: dependency audit allowlist

Ngày rà soát: 2026-12-26 (lần đầu 2026-10-31). Hết hạn: **2027-03-31**. Danh sách hiện **trống**.

Danh sách máy đọc được nằm ở `audit-allowlist.json`; `scripts/audit-gate.mjs` chạy trong CI
(Quality) và **làm trượt** khi có lỗ hổng moderate trở lên ngoài danh sách, hoặc khi danh sách
quá hạn (kể cả khi trống: đến hạn thì rà lại `overrides` dưới đây rồi gia hạn).

## Rà soát 2026-12-26 (bản 1.52.5): gỡ toàn bộ 20 mục

`npm audit --omit=dev` về 0 cảnh báo nhờ `overrides` trong `package.json`:

| Override | Lý do | Khi nào gỡ được |
| --- | --- | --- |
| `@excalidraw/mermaid-to-excalidraw` 3.6.0, kèm `nanoid` ^5.1.16 | Bản 3.x không còn phụ thuộc mermaid/langium/chevrotain/lodash-es. `@excalidraw/excalidraw@0.18.1` ghim cứng 2.2.2 | Excalidraw tự dùng 3.x trở lên |
| `@excalidraw/excalidraw` → `nanoid` ^3.3.18 | Excalidraw ghim 3.3.3 có lỗ hổng; cùng bản chính 3 | Excalidraw nâng nanoid |
| `exceljs` → `unzipper` ^0.12.5, `uuid` ^11.1.1 | `exceljs@4.4.0` là bản mới nhất nhưng còn dùng bản cũ | exceljs phát hành bản mới |

`archiver`, `archiver-utils`, `zip-stream`, `glob`, `rimraf` không còn bị cảnh báo nên chỉ gỡ khỏi
danh sách. Khi nâng Excalidraw hoặc exceljs phải thử lại hộp Văn bản thành sơ đồ và nhập/xuất Excel.

Không dùng `npm audit fix --force`. Có cảnh báo mới chưa vá được thì thêm tên gói vào
`audit-allowlist.json` và ghi lý do, giới hạn vào tài liệu này.
