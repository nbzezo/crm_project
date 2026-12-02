# Kế hoạch thống nhất UI/UX (đặc tả thực thi)

Nguồn: đánh giá ngày 2026-12-02 trên `main` @ `e69dd9d` (bản 1.46.0). Báo cáo đầy đủ nằm trong
tài liệu "Đánh giá đồng nhất UI/UX – WorkFlow CRM 1.46.0". File này là đặc tả để Claude Code làm
theo, gồm 3 giai đoạn chia vào 2 PR.

Cách đo đã dùng: quét 243 file `.tsx` trong `client/src` và chụp, đo 25 route bằng Playwright với
dữ liệu `npm run seed`. Desktop 1440×900 ở theme Sáng/Tối/Đơn sắc/Ubuntu, mobile chạy trên Pixel 7.

## Luật làm việc (bắt buộc)

- **Không bao giờ đẩy `main`.** Đẩy `main` là deploy thẳng production.
- PR 1: nhánh `claude/ui-consistency` (nhánh chứa file này) → `main`. Gồm giai đoạn A và B.
  Bản **1.46.1**.
- PR 2: nhánh `claude/ui-consistency-patterns` tách từ đầu PR 1 → base là `claude/ui-consistency`
  (PR xếp chồng). Gồm giai đoạn C. Bản **1.47.0**.
- Mỗi PR tăng phiên bản ở 4 chỗ và thêm `RELEASE_NOTES` đúng như `CLAUDE.md` yêu cầu. Nếu `main`
  đã lên số cao hơn thì lấy số kế tiếp.
- Không migration, không đổi máy chủ, không thêm thư viện.
- Trước mỗi lần đẩy, chạy đủ 10 bước CI trong `CLAUDE.md`. Ba bài e2e đã biết là trượt trong container
  thì để CI phán quyết; còn bất kỳ bước nào khác trượt thì phải sửa.
- Chuỗi giao diện bằng tiếng Việt, theo quy chuẩn chính tả ở mục B1.
- Mỗi mục một commit riêng (ví dụ `fix(ui): L1 ...`), để review được theo từng mục.

## Giai đoạn A: sửa lỗi (PR 1)

### L1. Hai thẻ `<h1>` trên 10 route

`App.tsx` chèn `<h1 class="sr-only">` khi route không khai `visibleHeading`. 10 route sau tự render
h1 qua `PageHeader` nên bị trùng: `performance`, `pipeline-health`, `contracts`, `revenue`, `boards`,
`timeline`, `reports`, `ai` (h1 "Trợ lý công việc & CRM"), `settings`, `huong-dan`.

- Sửa trong `client/src/main.tsx`: thêm `visibleHeading: true` cho 10 route trên.
- Kiểm lại từng route bằng DOM: đúng **1** thẻ `h1`. Riêng `boards/:boardId`, `calendar`,
  `org-directory`, `feed` chưa có h1 nhìn thấy, nên giữ h1 ẩn ở giai đoạn này (sửa ở C1).
- Test (thêm vào client): mọi route con trong `main.tsx` khai `visibleHeading` **tường minh**
  (`true` hoặc `false`). Gợi ý: đọc mã nguồn `main.tsx` như `terminology.test.ts` đang làm, hoặc
  export mảng route để test.

### L2. Chip dùng màu Tailwind mặc định, tương phản thấp ở theme Sáng

Đo được trên nền tint 15% của `--tr-panel` sáng: `amber-500` 1,83:1, `emerald-500` 2,10:1,
`violet-400` 2,27:1, `amber-600` 2,59:1. Ngưỡng AA là 4,5:1.

- `components/tasks/AssigneePicker.tsx` (dòng ~11–13: customer/partner/vendor).
- `components/tasks/CardStatusControl.tsx` (dòng ~16–34: waiting_customer, review).
- `pages/PerformancePage.tsx` (dòng ~110).
- Thay bằng token ngữ nghĩa. Dùng token có sẵn nếu khớp nghĩa (`tr-warning`, `tr-success`…). Nếu
  thiếu, như "đang review" màu tím, thì thêm cặp `--tr-*-bg/--tr-*-fg` vào `index.css` cho **cả 4
  theme**, rồi khai vào `@theme`.
- Thêm các cặp mới vào `client/scripts/check-contrast.mjs` để khoá ≥ 4,5:1 ở mọi theme.

### L3. Nội dung bị cắt hoặc tràn

- `pages/ContractsPage.tsx` (~dòng 363): bảng tràn 1235/1166px ở viewport 1440, cột thao tác "Xem"
  bị cắt. Cho cột thao tác chỉ dùng icon (`IconButton`, có `label`), hoặc giảm độ rộng cột, sao cho
  vừa ở 1280px khi sidebar mở. Đổi `rounded-lg` ở đây thành `rounded-panel`.
- `pages/RevenuePage.tsx`: ô chọn năm hiện "Năm 202". Đặt độ rộng tối thiểu đủ cho "Năm 2026".
- Tab Doanh thu trên mobile bị cắt ở "Doanh thu nền". Cho cuộn ngang, có mép mờ hoặc snap, giống
  `Tabs` dùng chung.

### L4. Nút "+" nổi che dữ liệu

`components/layout/QuickCreateFab.tsx` (`fixed right-5 bottom-…`) che cột phải ở `/` (Cơ hội theo
giai đoạn) và cột trạng thái ở `/tasks`. Thêm khoảng đệm cuối vùng cuộn `main` trên desktop, bằng
chiều cao FAB + 16px, qua một biến CSS như `--tr-fab-clearance`, để cuộn hết thì không còn gì nằm
dưới nút.

**Xong giai đoạn A khi:** mỗi route có đúng 1 h1, các chip đạt ≥ 4,5:1 ở 4 theme, bảng Hợp đồng
không tràn ở 1440px, và FAB không che dữ liệu khi cuộn hết.

## Giai đoạn B: câu chữ và luật tự động (PR 1)

### B1. Chính tả và thuật ngữ

Quy chuẩn: giữ kiểu đang chiếm đa số.

| Thay | Bằng | Ghi chú |
| --- | --- | --- |
| Xoá | Xóa | 47 chỗ, có cả trong `i18n/vi.ts` |
| Huỷ | Hủy | 10 chỗ |
| Tuỳ, tuỳ | Tùy, tùy | 6 chỗ |
| Xoá lọc, Xóa lọc, Bỏ lọc, Đặt lại (nút bỏ lọc) | Xóa bộ lọc | Chỉ đổi khi nút đó thật sự là xóa bộ lọc |
| "Đang tải…" khi tải tệp lên | "Đang tải lên…" | `DocumentUpload`, `QuickNoteAttachments`, `AttachmentSection`, `Composer`, `VoiceNoteRecorder` |
| AI Brief | Tóm tắt AI | `components/ai/AiBrief.tsx` |
| Deal (chuỗi hiển thị) | Cơ hội | `AssistantChat.tsx` (gợi ý), `ScoringSettings.tsx` (nhãn) |
| Nút gạt "Pipeline / Danh sách" | "Kanban / Danh sách" | `PipelinePage.tsx`; giữ tên trang "Sức khỏe pipeline" |
| follow-up (trong nhãn) | theo dõi | Ví dụ "Cần follow-up" thành "Cần theo dõi" |

Không đổi định danh trong mã, khoá i18n hay giá trị lưu CSDL; chỉ đổi chuỗi hiển thị. Cập nhật test
và e2e nào đang khớp chuỗi cũ.

### B2. Khoá luật

- `client/scripts/check-ui-system.mjs`: chặn lớp màu Tailwind mặc định trong `.tsx`. Dùng regex
  `\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide|decoration)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b`.
- `client/src/i18n/terminology.test.ts`: thêm cấm "Xoá", "Huỷ", "Tuỳ", "Deal", "AI Brief" trong
  chuỗi hiển thị. Lưu ý không bắt nhầm chữ "hoàn"/"Hoàn" khi viết regex cho dấu.
- Test `visibleHeading` từ L1.
- Cập nhật `docs/DESIGN-SYSTEM.md`, mục "Kiểm tra tự động", liệt kê các luật mới.

**Xong PR 1 khi:** 10 bước CI đạt (trừ 3 bài e2e đã biết), bản 1.46.1 có ghi chú phát hành, và PR
mở vào `main` với mô tả liệt kê L1–L4 và B1–B2.

## Giai đoạn C: thống nhất mẫu (PR 2)

Hiện trạng đo được ở trang chủ của mỗi mục nằm trong báo cáo. Ở đây chỉ ghi việc cần làm.

### C1. Tiêu đề trang

- Mọi trang có điều hướng dùng `PageHeader`. h1 một cỡ duy nhất: 24px/600 trên desktop, 20px trên
  mobile. Bỏ ngoại lệ 30px/700 ở `DashboardPage`, 20px ở `CustomerDetailPage`/`DealDetailPage`,
  18px ở `TasksWorkspace`, 16px ở `AiWorkspacePage`. Trang chi tiết dùng `PageHeader` kèm
  `Breadcrumbs`.
- Thêm h1 nhìn thấy cho `FeedPage` (thay `<p>` 20px), `CalendarPage`, `OrgDirectoryPage`. Cho trang
  chi tiết Bảng có h1 là tên bảng, giữ nền bảng. Sau đó đặt `visibleHeading: true` cho các route này.
- Lề trang lấy từ `PageShell`. Bỏ `max-w-[1600px] mx-auto` tự đặt ở `DashboardPage` nếu `PageShell`
  đã lo việc đó.
- Mobile: thanh trên cùng đã hiện tên trang thì không lặp tiêu đề lớn ngay dưới. Chọn một cách và
  áp cho mọi trang; gợi ý là ẩn h1 bằng `sr-only` dưới `md`. Bỏ tiêu đề mục trùng tên trang (ví dụ
  "Hợp đồng" ở `ContractsPage`).

### C2. Tab và chế độ xem

- Quy tắc: `Tabs` (gạch chân) cho các phần nội dung khác nhau của một trang; `Segmented` cho cùng dữ
  liệu nhưng khác cách xem (Kanban/Danh sách/Lịch…).
- Gộp 6 tablist tự viết vào `components/common/Tabs.tsx`: `TasksWorkspace`, `ReminderBell`,
  `CardModal`, `DealDetailPage`, `DashboardPage`, `PerformancePage`.
- Tab Doanh thu (`RevenuePage`) đang là viên nang tô đặc nhưng là các phần nội dung khác nhau, nên
  chuyển sang `Tabs`.
- Chế độ xem ở Công việc (đang là tab gạch chân), Cơ hội, Lịch và Bảng (thanh nổi dưới đáy cộng
  dropdown "Kanban") đều chuyển sang `Segmented`, đặt cùng vị trí trong `PageHeader` actions. Bỏ
  phần thừa: dropdown hoặc thanh nổi.
- Rà các nhóm `aria-pressed` tự viết (`grep -rl aria-pressed client/src`). Nhóm nào là chọn một
  trong nhiều thì chuyển sang `Segmented`.

### C3. Mức ưu tiên, KPI, badge

- Một cách hiển thị mức ưu tiên là `PriorityBadge`. Ở bảng Công việc, ô chọn vẫn giữ được, nhưng
  phần hiển thị dùng badge ở dạng nút mở `Popover`. Thẻ Kanban và Tổng quan cũng dùng `PriorityBadge`.
- Tạo `StatTile` trong `components/common/`, gồm nhãn, giá trị, dòng phụ, icon tùy chọn, `tone` và
  `onClick` tùy chọn. Thay 4 kiểu KPI ở `DashboardWidgets` (Metric), `CustomersPage`, `PipelinePage`
  (số trơn), `RevenueKpiView`/`RevenueFunnelCards`. Giữ móc `tr-kpi`/`data-tone` cho theme Đơn sắc.
- Gộp badge trùng: `HealthBadge` (2 định nghĩa), `StatusBadge`/`StatusChip`/`CardStatusChip`,
  `HealthPill`. Còn lại hai họ: `ColorBadge` cho màu dữ liệu người dùng cấu hình, và một `Badge`
  theo tone ngữ nghĩa (`neutral|info|success|warning|danger`) nền tint, chữ đậm.

### C4. Thang chữ, bo góc, icon

- 29 chỗ `text-[9px]`, `text-[10px]`, `text-[11px]` chuyển thành `text-xs` (12px). Huy hiệu đếm
  trong `ReminderBell`/`MobileTabBar`/`MoreSheet` giữ cỡ nhỏ thì đặt thành một tiện ích có tên trong
  `index.css` (ví dụ `.tr-count-badge`), không dùng giá trị tùy ý. `MoreSheet` đang có `text-white`,
  đổi sang token.
- `rounded` trần (165 chỗ) và `rounded-sm|md|lg|xl|2xl` (65 chỗ) chuyển sang token theo bảng "Quy
  tắc bo góc" trong `DESIGN-SYSTEM.md`.
- Icon lucide theo thang 14 (trong chữ nhỏ/chip), 16 (mặc định trong nút), 20 (tiêu đề), 32 trở lên
  (trạng thái rỗng). Hiện có 19 cỡ; đưa 11/12/13/15/17/18 về cỡ gần nhất.
- Thêm luật vào `check-ui-system.mjs`: chặn `text-[Npx]` với N < 12, chặn `rounded` trần và
  `rounded-(sm|md|lg|xl|2xl)` trong `.tsx`, và có danh sách ngoại lệ tường minh như `HEX_ALLOWED_FILES`.

### C5. Trạng thái tải

- Trạng thái chờ dữ liệu dùng `Skeleton`/`SkeletonRows` thay cho `<p>Đang tải…</p>` ở `FeedPage`,
  `GroupPanels`, `PostCard`, `AttachPicker`, `ShareButton`, `FocusDigestDialog`, `AiSettings`,
  `PublicSharePage`, `MusicPanel`.
- Tạo `Spinner` dùng chung, có `role="status"` và nhãn, thay 9 chỗ `animate-spin` tự dựng.

### C6. Hành động chính trên mobile

Một kiểu duy nhất: nút primary trong `PageHeader`, nhãn ngắn "+ Thêm" trên mobile, không tràn ngang.
Áp cho Công việc (đang là icon trơn), Doanh thu (đang tràn ngang) và Hợp đồng (đang nằm trong bộ lọc).

### C7. Khoá luật và tài liệu

- Luật mới trong `check:ui` ở C4. Thêm luật cấm `role="tablist"` ngoài `common/Tabs.tsx`.
- Cập nhật `docs/DESIGN-SYSTEM.md`: thêm mục về tiêu đề trang, `StatTile`, `Badge`, `Spinner`, quy
  tắc Tabs/Segmented, thang icon.
- Chụp lại 25 route ở desktop và mobile, theme Sáng và Đơn sắc, rồi so với hiện trạng. Đính kèm vài ảnh
  trước/sau vào mô tả PR. Có thể dựa trên `scripts/guide-shots`.

**Xong PR 2 khi:** 10 bước CI đạt (trừ 3 bài e2e đã biết), `check:ui` có luật mới và vẫn đạt, theme
Đơn sắc vẫn đúng các móc `tr-*` trong `DESIGN-SYSTEM.md`, bản 1.47.0 có ghi chú phát hành, và PR mở
với base `claude/ui-consistency`.
