# Hướng dẫn dự án WorkFlow CRM

## Mỗi lần phát hành phải cập nhật phiên bản và mô tả

Mọi cập nhật đẩy lên `main` đều phải kèm một bản phát hành mới, giống release note trên GitHub.
Bản phát hành hiển thị ở **Cài đặt → Giới thiệu**.

Trước khi đẩy, làm đủ cả ba việc:

1. **Tăng số phiên bản** (semver) ở bốn chỗ, luôn cùng một số:
   - `package.json` (gốc), `client/package.json`
   - `package-lock.json`: dòng `version` ở đầu file, trong khối `""` và trong khối `"client"`
2. **Thêm ghi chú ở ĐẦU danh sách `RELEASE_NOTES`** trong `client/src/lib/appRelease.ts`:
   `version`, `date` (YYYY-MM-DD), `title` ngắn, `changes` là các gạch đầu dòng bằng tiếng Việt
   mô tả điều người dùng thấy được. Cập nhật `APP_UPDATED_AT` thành cùng ngày.
3. **Nêu rõ trong tin nhắn commit** số phiên bản mới, và nếu có migration thì số migration.

Quy ước tăng số: tính năng mới → tăng số giữa (1.3.0 → 1.4.0); sửa lỗi hoặc chỉnh nhỏ →
tăng số cuối (1.3.0 → 1.3.1); thay đổi phá vỡ → tăng số đầu.

Nếu `main` có thêm commit từ nơi khác trước khi đẩy, hợp nhất `main` trước rồi lấy số phiên bản
kế tiếp, gộp ghi chú của các thay đổi chưa có trong `RELEASE_NOTES`.

## Migration CSDL

- Migration chạy tự động khi máy chủ khởi động; đẩy `main` là deploy thẳng lên production.
- Trước khi thêm `migrate-vNN.sql`, kiểm tra `LATEST_VERSION` trong `server/src/db/migrate.ts` **trên
  `main` mới nhất** (`git fetch`), vì nhiều nhánh có thể cùng lấy một số.
- Mỗi migration kèm `migrate-vNN-rollback.sql` và một dòng trong `server/src/db/rollback.ts`.
- Bảng dữ liệu nghiệp vụ mới phải có trong `EXPORT_TABLES` (`server/src/routes/system.ts`); bảng
  riêng tư hoặc chứa token thì khai báo trong `NON_BUSINESS` ở `server/src/test/exportTables.test.ts`,
  kèm lý do.

## Chạy kiểm tra

**Cổng chặn thật nằm ở `.github/workflows/quality.yml`.** Deploy chỉ chạy sau khi workflow
`Quality` thành công (`deploy.yml` nghe `workflow_run` với điều kiện
`conclusion == 'success'`), nên Quality trượt là **không có gì lên máy chủ** — bản 1.44.0 và
1.44.1 đã bị chặn đúng kiểu đó. Trước khi đẩy `main`, chạy đủ mười bước y như CI:

```bash
node scripts/audit-gate.mjs       # lo hong dependency ngoai audit-allowlist.json / allowlist het han
npm run format:check              # prettier --check . (TOÀN repo, không chỉ file vừa sửa)
npm run check:ui                  # cấm mã màu nguyên bản ngoài theme/palettes.ts + kiểm tương phản
npm run lint                      # eslint . --max-warnings=0 (CẢNH BÁO cũng làm trượt)
npm run typecheck                 # contracts + server + client
npm run build -w @workflow/contracts
npm test -w server                # 596 test
npm test -w client                # 233 test
npm run build                     # có kiểm kích thước bundle
npm run test:e2e                  # Playwright
```

Bốn bước dễ bị bỏ sót nhất vì không có trong lệnh rút gọn: `audit-gate` (allowlist có hạn,
hết hạn là trượt), `format:check` (chạy cả repo), `check:ui` (chặn hex ngoài palette) và `build`
(kiểm bundle).

⚠️ **`npm run test:e2e` trong container đám mây không đáng tin.** Các bài
`notification center xu ly, hoan tac va mo dung ngu canh lich` và
`quet a11y tren cac route chinh o ca theme sang va toi` trượt ngay cả trên commit mà CI báo
xanh (đã kiểm chứng trên 960a83e / 1.43.2), do Chromium và thời gian chạy khác CI. Từ 2026-12-02
có thêm bài thứ ba `ghi chu hop: chen khoi So do tu duy va So do logic` (Chromium trong container
báo `Permissions policy violation: unload`; trượt cả trên 23d6182 / 1.44.3). Các bài còn lại thì
tin được. Nếu chỉ ba bài đó trượt, hãy để CI phán quyết.

## Dọn worktree trên Windows: tháo junction TRƯỚC khi xóa

`git worktree remove --force` **đi xuyên junction**. Worktree mượn `node_modules` của repo chính
qua junction, mà `node_modules` của npm workspaces lại chứa junction trỏ ngược về mã nguồn, nên
xóa worktree sẽ xóa luôn mã nguồn repo chính:

```
<worktree>/node_modules --junction--> <repo>/node_modules
                                        |-- client              --junction--> <repo>/client
                                        |-- server              --junction--> <repo>/server
                                        `-- @workflow/contracts --junction--> <repo>/packages/contracts
```

Ngày 2026-10-18 chuỗi này đã xóa 713 file đã track trong `client/`, `server/`, `packages/`.
Đã kiểm chứng: `rd /s /q`, `Remove-Item -Recurse -Force` và `git clean -ffdx` **không** đi xuyên;
chỉ `git worktree remove` mới nguy hiểm.

Vì vậy **không bao giờ xóa worktree trực tiếp**, dùng lệnh có tháo junction:

- Worktree của Claude Code (`.claude/worktrees/`): `pwsh scripts/clean-worktrees.ps1` chạy thử
  (chỉ liệt kê), rồi thêm `-Apply` để xóa thật, `-Force` nếu muốn bỏ cả thay đổi chưa commit.
- Worktree của Codex (`.codex-worktrees/`): `pwsh scripts/codex.ps1 clean`

Cả hai dùng chung `scripts/worktree-junctions.ps1`: quét đệ quy toàn bộ worktree, tháo từng
junction, xác nhận còn 0, rồi mới xóa; còn sót thì từ chối xóa.

Nếu lỡ xóa trực tiếp và `git status` hiện hàng loạt file `D`: index còn nguyên nên
`git restore -- client packages server` lấy lại được mã nguồn, sau đó phải dựng lại phụ thuộc
bằng `npm ci && npm run build -w @workflow/contracts`.

## Giao việc cho Codex (chạy local)

Claude vẫn viết mã; Codex chỉ thay phần "chân tay" khối lượng lớn. Chia việc theo số liệu đo ngày
2026-10-06: chi phí chính của Claude là **số lượt** (mỗi lượt đọc lại toàn bộ ngữ cảnh), không phải số dòng.

- **Claude tự làm:** thiết kế, máy chủ/CSDL/migration, phân quyền/bảo mật, lỗi khó, phát hành, git;
  việc nhỏ hoặc nằm trong phần mã vừa đọc (tự làm hết trong 1–2 lượt thì rẻ hơn giao); sửa lại
  khi Codex bị chặn hoặc kiểm tra trượt.
- **Giao Codex:** việc nhiều file, lặp lại, đặc tả rõ, có test giữ cửa, mà tự làm sẽ tốn từ khoảng
  3 lượt trở lên (phải đọc nhiều file chưa quen, sửa hàng loạt, viết test theo mẫu, chạy test dài).

1. Commit phần đang làm (Codex chỉ thấy `HEAD`), viết đặc tả vào file trong scratchpad: mục tiêu,
   file được sửa, điều kiện xong, kiểm tra cần chạy. Việc có sửa mã thì đặc tả phải nêu sẵn các
   trường hợp test (Codex tự viết test cho mã của chính nó thì test đạt chưa chắc mã đúng).
2. **Một lệnh, một lượt:**
   `pwsh scripts/codex.ps1 go -Slug <ten> -Spec <file> -Allow '<mẫu,...>' -Message '<commit>'`
   - chạy `codex exec` trong worktree `.codex-worktrees/<phiên>--<ten>` (sandbox `workspace-write`,
     Codex đọc `AGENTS.md`: không git, không migration, không tăng phiên bản);
   - chặn file cấm và file ngoài `-Allow`, chép vào worktree hiện tại, chạy tsc, vitest, test máy
     chủ (nếu đụng `server/`), eslint, prettier;
   - đạt thì tự commit và dọn. **Không đọc diff khi đạt.** Trượt hoặc bị chặn thì worktree Codex được
     giữ lại: lúc đó mới đọc diff, giao lại hoặc tự sửa (`run`/`apply`/`status` dùng riêng được).
3. Khi người dùng báo đóng phiên: `pwsh scripts/codex.ps1 clean` dọn worktree, nhánh và log Codex
   **của phiên này**. Việc còn thay đổi chưa apply thì bị bỏ qua và báo lại; chỉ thêm `-Force` khi
   người dùng đồng ý bỏ. Không dùng `-AllSessions` khi các phiên khác còn chạy.
4. Worktree dùng chung `node_modules` của repo chính: test máy chủ báo thiếu export từ
   `@workflow/contracts` thì build lại contracts ở repo chính (`npm run build -w @workflow/contracts`).

### Gỡ bỏ quy trình Codex (khi thấy không hiệu quả)

1. Dọn mọi việc Codex còn lại (đóng các phiên đang dùng Codex trước):
   `pwsh scripts/codex.ps1 clean -AllSessions -Force`, rồi xóa thư mục `.codex-worktrees/` ở gốc repo chính.
2. Xóa `scripts/codex.ps1`, `AGENTS.md`, mục "Giao việc cho Codex" (cả phần gỡ bỏ này) trong `CLAUDE.md`
   và dòng `.codex-worktrees/` trong `.gitignore`. Phát hành bản vá như mọi lần đẩy `main`.
3. Xóa bộ nhớ của Claude: file `codex-delegation-workflow.md` và dòng tương ứng trong `MEMORY.md` ở
   `C:\Users\tuand\.claude\projects\C--X1-Gen7---Document-Clone-Trello\memory\`.
   (Hoặc chỉ cần nói với Claude "gỡ quy trình Codex", Claude làm cả ba bước.)
Không cần gỡ Codex CLI; quy trình này không đổi cấu hình nào của Codex (`~/.codex`).
