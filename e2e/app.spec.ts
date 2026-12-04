import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Bo tieu chi axe quet cho moi man hinh.
 *
 * Truoc day danh sach dung o 'wcag21aa', nen toan bo WCAG 2.2 khong duoc kiem:
 * kich thuoc dich 24x24 (2.5.8), focus bi thanh dinh che (2.4.11) va thao tac
 * keo-tha khong co phuong an thay the (2.5.7) — dung ba dieu ma mot app nhieu
 * bang bieu va kanban de vi pham nhat.
 */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

function localDate(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function localDateTime(offsetMinutes: number): string {
  const date = new Date(Date.now() + offsetMinutes * 60_000);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

type Page = import('@playwright/test').Page;
type TestInfo = import('@playwright/test').TestInfo;

/** Duoi md app khong co thanh ben: dieu huong la thanh tab day + sheet "Thêm". */
function isMobile(testInfo: TestInfo): boolean {
  return testInfo.project.name === 'mobile-chromium';
}

/**
 * Bam mot muc dieu huong chinh BEN TRONG app (khong `page.goto`). Desktop: lien
 * ket o thanh ben. Mobile: mo sheet "Tất cả mục" tu tab "Thêm" roi bam lien ket
 * trong do — nut hamburger cu da bo tu khi co thanh tab.
 */
async function clickNavLink(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  if (isMobile(testInfo)) {
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Thêm' })
      .click();
    const sheet = page.getByRole('dialog', { name: 'Tất cả mục' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('link', { name, exact: true }).click();
    return;
  }
  await page.getByRole('link', { name, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  // E2E khong phu thuoc mang ngoai: font da co fallback he thong trong CSS.
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' })
  );
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tổng quan');
  expect(errors).toEqual([]);
});

test('menu duoc nhom theo luong cong viec va chi keo tha trong che do tuy chinh', async ({
  page,
}, testInfo) => {
  if (testInfo.project.name === 'mobile-chromium') {
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Thêm' })
      .click();
    const sheet = page.getByRole('dialog', { name: 'Tất cả mục' });
    for (const group of ['Bàn làm việc', 'Kinh doanh', 'Dự án'])
      await expect(sheet.getByRole('region', { name: group })).toBeVisible();
    await expect(sheet.getByRole('link', { name: 'Cơ hội bán hàng' })).toBeVisible();
    await expect(sheet.getByRole('link', { name: 'Báo cáo' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Ghi nhanh' })).toBeVisible();
    /* 1.14.0 bo muc Trợ lý AI khoi dieu huong: tren dien thoai loi vao la tab
       "Tạo" → "Trợ lý AI" (canh Ghi nhanh), mo khung chat nhanh. */
    await expect(sheet.getByRole('link', { name: 'Trợ lý AI' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Tạo' })
      .click();
    await expect(
      page.getByRole('dialog', { name: 'Tạo nhanh' }).getByRole('button', { name: 'Trợ lý AI' })
    ).toBeVisible();
    return;
  }

  const container = page.getByRole('complementary');

  for (const group of ['Bàn làm việc', 'Kinh doanh', 'Dự án']) {
    await expect(container.getByRole('button', { name: group, exact: true })).toBeVisible();
  }
  const projectsGroup = container.getByRole('button', { name: 'Dự án', exact: true });
  if ((await projectsGroup.getAttribute('aria-expanded')) === 'false') await projectsGroup.click();
  await expect(container.getByRole('link', { name: 'Cơ hội bán hàng' })).toBeVisible();
  await expect(container.getByRole('link', { name: 'Sức khỏe pipeline' })).toBeVisible();
  await expect(container.getByRole('link', { name: 'Báo cáo' })).toBeVisible();
  /* macOS-hybrid: Ghi nhanh (cung Nhac, Huong dan, Cai dat, Khoa) nam trong menu
     "…" Thêm công cụ tren thanh tren. */
  const moreTools = page.getByRole('button', { name: 'Thêm công cụ' });
  await moreTools.click();
  await expect(
    page.getByRole('menu', { name: 'Thêm công cụ' }).getByRole('menuitem', { name: /Ghi nhanh/ })
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(moreTools).toHaveAttribute('aria-expanded', 'false');
  /* 1.14.0 bo muc Trợ lý AI khoi thanh ben: loi vao la nut ✨ tren thanh tren. */
  await expect(container.getByRole('link', { name: 'Trợ lý AI' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Trợ lý AI', exact: true })).toBeVisible();

  if (testInfo.project.name === 'desktop-chromium') {
    await expect(container.getByRole('button', { name: 'Sắp xếp Công việc' })).toHaveCount(0);
    await container.getByRole('button', { name: 'Tùy chỉnh menu' }).click();
    await expect(container.getByRole('button', { name: 'Sắp xếp Công việc' })).toBeVisible();
    await container.getByRole('button', { name: 'Xong' }).click();
    await expect(container.getByRole('button', { name: 'Sắp xếp Công việc' })).toHaveCount(0);
  }
});

/**
 * Mo danh sach giao dien. Tu 1.14.0 tren MOI co man hinh no nam trong menu tai
 * khoan, muc "Giao dien" — nut "Giao dien: …" tren thanh tren da nhuong cho cho
 * nut Khoa man hinh.
 */
async function openThemePicker(page: Page) {
  await page.getByRole('button', { name: 'Tài khoản và đăng xuất' }).click();
  const menu = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('button', { name: /^Giao diện/ }) });
  await menu.getByRole('button', { name: /^Giao diện/ }).click();
  await expect(menu.getByRole('menuitemradio').first()).toBeVisible();
  return menu;
}

test('chon va luu giao dien, quet a11y tren tung theme', async ({ page }) => {
  // Bo theme rut con bon: sang, toi, Ubuntu, Don sac. Quet axe tren tung theme vi
  // tuong phan la thu duy nhat khong the suy ra tu theme nay sang theme khac.
  const themes = [
    { label: 'Sáng', value: 'light' },
    { label: 'Tối', value: 'dark' },
    { label: 'Ubuntu 26', value: 'ubuntu' },
    { label: 'Đơn sắc', value: 'mono' },
  ] as const;

  for (const theme of themes) {
    const picker = await openThemePicker(page);
    /* `menuitemradio` chu khong con la `button`: chon giao dien la mot lua chon
       loai tru nhau nen cac muc gio khai bao dung vai tro do (xem ThemeToggle). */
    const option = picker.getByRole('menuitemradio', { name: new RegExp(`^${theme.label}`) });
    await option.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.value);
    const reopened = await openThemePicker(page);
    await expect(
      reopened.getByRole('menuitemradio', { name: new RegExp(`^${theme.label}`) })
    ).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    const scan = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(
      scan.violations.map(({ id, impact, nodes }) => ({
        id,
        impact,
        nodes: nodes.map(({ target, html, failureSummary }) => ({ target, html, failureSummary })),
      }))
    ).toEqual([]);
  }

  // Lua chon phai song qua lan tai lai. Bam theo phan tu cuoi cua `themes` thay
  // vi mot gia tri cung, de doi thu tu danh sach khong lam hong bai test nay.
  const last = themes[themes.length - 1];
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', last.value);
  const afterReload = await openThemePicker(page);
  await expect(
    afterReload.getByRole('menuitemradio', { name: new RegExp(`^${last.label}`) })
  ).toHaveAttribute('aria-checked', 'true');
});

test('theme Don sac tai font rieng, in hoa tieu de va khong bat che do toi', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('workflow-theme', 'mono'));
  /* Tu xl (1.52.0) Tong quan dua tieu de len thanh cong cu (co nho, khong in hoa):
     do tieu de lon tren mot trang khong dung thanh cong cu. */
  await page.goto('/contracts');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'mono');
  await expect(page.locator('link#tr-font-mono')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  const heading = page.locator('h1.tr-display').first();
  await expect(heading).toBeVisible();
  const style = await heading.evaluate((el) => {
    const s = getComputedStyle(el);
    return { family: s.fontFamily, transform: s.textTransform };
  });
  expect(style.family).toContain('Archivo');
  expect(style.transform).toBe('uppercase');
  // Khong thuoc DARK_THEMES: thu vien (BlockNote, Excalidraw...) phai chay nen sang.
  const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  expect(scheme).toBe('light');
});

test('notification center xu ly, hoan tac va mo dung ngu canh lich', async ({
  page,
  request,
}, testInfo) => {
  const title = `E2E Nhắc lịch ${testInfo.project.name} ${Date.now()}`;
  const created = await request.post('/api/reminders', {
    data: {
      title,
      note: 'Nội dung kiểm thử notification center',
      due_at: localDateTime(60),
    },
  });
  expect(created.ok()).toBeTruthy();
  await page.reload();

  const bell = page.getByRole('button', { name: /Thông báo —/ });
  await bell.click();
  const center = page.getByRole('dialog', { name: 'Trung tâm thông báo' });
  await expect(center).toBeVisible();
  await expect(center.getByRole('tab', { name: /Chưa đọc/ })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(center.getByText(title, { exact: true })).toBeVisible();

  await center.getByRole('button', { name: `Nhắc lại sau: ${title}` }).click();
  await expect(center.getByRole('button', { name: '30 phút' })).toBeVisible();
  await expect(center.getByRole('button', { name: 'Mai 09:00' })).toBeVisible();

  const scan = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(
    scan.violations.map(({ id, impact, nodes }) => ({
      id,
      impact,
      nodes: nodes.map(({ target, html, failureSummary }) => ({ target, html, failureSummary })),
    }))
  ).toEqual([]);

  await center.getByRole('button', { name: `Hoàn thành: ${title}` }).click();
  await expect(page.getByText(`Đã hoàn thành “${title}”`)).toBeVisible();
  await expect(center.getByText(title, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  // Desktop: toast nam ngoai popover nen click Hoan tac dong popover theo dung
  // quy tac click-outside. Mobile: toast nam TREN sheet nen sheet van mo. Mo lai
  // neu can de kiem tra du lieu da duoc khoi phuc.
  if (!(await center.isVisible())) await bell.click();
  await expect(center).toBeVisible();
  await expect(center.getByText(title, { exact: true })).toBeVisible();

  await center.getByRole('button', { name: new RegExp(`^${escapeRegex(title)}`) }).click();
  await expect(page).toHaveURL(/\/calendar\?cv=list&cd=/);
  await expect(page.getByRole('dialog', { name: title })).toBeVisible();
});

test('dieu huong lazy routes, heading va search keyboard/deep-link', async ({
  page,
  request,
}, testInfo) => {
  const suffix = testInfo.project.name;
  const customerResponse = await request.post('/api/customers', {
    data: { name: `E2E Acme ${suffix}` },
  });
  expect(customerResponse.ok()).toBeTruthy();
  const customer = (await customerResponse.json()) as { id: number };
  const dealResponse = await request.post('/api/deals', {
    data: { customer_id: customer.id, title: `E2E Opportunity ${suffix}` },
  });
  expect(dealResponse.ok()).toBeTruthy();
  const deal = (await dealResponse.json()) as { id: number };

  await page.keyboard.press('Control+K');
  const searchDialog = page.getByRole('dialog');
  await expect(searchDialog).toBeVisible();
  const dealTitle = `E2E Opportunity ${suffix}`;
  await searchDialog.getByRole('textbox').fill(dealTitle);
  await expect(searchDialog.getByText(dealTitle, { exact: true })).toBeVisible();
  await searchDialog.getByText(dealTitle, { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/deals/${deal.id}$`));
  // Trang chi tiet chi co MOT h1: ten co hoi (truoc day con them h1 an "Chi tiết cơ hội").
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(dealTitle);

  await page.goto('/contracts');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hợp đồng');
  await page.goto('/documents?tab=files');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tài liệu');

  await page.goto('/settings');
  const tabs = page.getByRole('tab');
  /* Duoi md Cai dat la mau "danh sach -> panel": chon mot muc thi danh sach
     nhuong cho panel (xem bai "mobile layout > cài đặt mở panel..."), nen dieu
     huong ban phim giua cac tab chi co nghia tren desktop. */
  if (!isMobile(testInfo)) {
    /* Cột nhóm dọc thay dải tab ngang: mười một mục không bao giờ vừa một hàng
       trong khung 896px, và năm mục cuối trước đây nằm ngoài màn hình mà không có
       dấu hiệu gì. Khẳng định hướng để không ai vô tình đổi ngược lại. */
    await expect(page.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical');
    /*
     * Điều đang được bảo vệ là ĐIỀU HƯỚNG BÀN PHÍM của tablist, không phải số tab —
     * nên `End` bám theo tab cuối cùng thay vì một chỉ số cứng. Đếm cứng khiến mỗi
     * lần thêm một mục Cài đặt lại làm hỏng một bài test không liên quan gì.
     */
    /* `count()` đọc một lần, không tự thử lại như `toHaveCount` — gọi thẳng sẽ đếm
       phải trang chưa render xong của route lazy và luôn ra 0. */
    await expect(tabs.first()).toBeVisible();
    const tabCount = await tabs.count();
    expect(tabCount).toBeGreaterThanOrEqual(4);

    /* 1.32.0: kich hoat THU CONG — mui ten chi doi tieu diem, Enter moi mo muc.
       Moi muc la mot trang nang va co the hoi "con thay doi chua luu", nen luot
       qua bang mui ten khong duoc mo tung trang. */
    await tabs.nth(0).focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(1)).toBeFocused();
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('End');
    await expect(tabs.nth(tabCount - 1)).toBeFocused();

    await page.keyboard.press('Home');
    await expect(tabs.nth(0)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      'settingstab-overview'
    );

    /* O tim loc danh sach muc, ca theo tu khoa khong dau. */
    await page.getByRole('searchbox', { name: 'Tìm cài đặt' }).fill('sao luu');
    await expect(tabs.filter({ hasText: 'Sao lưu' })).toBeVisible();
    await expect(tabs.filter({ hasText: 'Người dùng' })).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Tìm cài đặt' }).fill('');
  }

  /* Tab nằm trong URL: F5 phải giữ đúng chỗ đang xem, và link gửi được cho
     người khác. Trước đây nó là useState nên cả hai đều không làm được. */
  await tabs.filter({ hasText: 'Vị trí & phân quyền' }).click();
  await expect(page).toHaveURL(/tab=positions/);
  await page.reload();
  await expect(page.getByRole('tabpanel')).toHaveAttribute(
    'aria-labelledby',
    'settingstab-positions'
  );
  // Mobile: panel dang mo che danh sach — quay lai danh sach truoc khi chon muc khac.
  if (isMobile(testInfo)) await page.getByRole('button', { name: 'Cài đặt' }).click();

  await tabs.filter({ hasText: 'Giới thiệu' }).click();
  await expect(page).toHaveURL(/tab=about/);
  await expect(page.getByRole('heading', { name: 'WorkFlow', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lịch sử thay đổi', exact: true })).toBeVisible();
});

test('menu tai khoan tren thanh tren: ho so, vi tri, doi mat khau', async ({ page }) => {
  await page.goto('/');
  /* *Tài khoản* đã rời khỏi Cài đặt sang menu avatar — nó là thứ duy nhất ở đó
     mà mọi người đều dùng, còn mười một mục còn lại đều là việc quản trị. */
  await page.getByRole('button', { name: 'Tài khoản và đăng xuất' }).click();

  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible();
  /* Vị trí hiện ngay trong menu: từ khi có phân quyền, "vì sao tôi không thấy
     khách hàng này" là câu hỏi thường trực, và câu trả lời luôn là vị trí cộng
     chỗ ngồi trong cây đơn vị.

     Chỉ khẳng định VỊ TRÍ, không khẳng định đơn vị: tài khoản bootstrap chưa
     được gắn vào sổ danh bạ nên nó chưa có đơn vị nào — đúng như thiết kế, và
     phần `· đơn vị` chỉ hiện khi có. */
  await expect(menu).toContainText('Quản trị hệ thống');

  await menu.getByRole('button', { name: 'Tài khoản' }).click();
  await expect(page.getByRole('dialog').getByText('Mật khẩu hiện tại')).toBeVisible();
});

test('tro ly AI viet lai noi dung tho va chuyen day du sang form tao cong viec', async ({
  page,
}) => {
  const roughTask =
    'Thứ sáu gọi lại khách hàng thử nghiệm về báo giá, ưu tiên cao, chuẩn bị câu hỏi KYC';
  let assistPayload: Record<string, unknown> | undefined;

  // Khong goi model ngoai trong E2E; response gia lap bao ve hop dong UI -> form chung.
  await page.route('**/api/ai/assist/task', async (route) => {
    assistPayload = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        title: 'Gọi lại khách hàng về báo giá KYC',
        description: 'Trao đổi các điểm còn vướng trong báo giá và xác nhận yêu cầu KYC.',
        priority: 'high',
        start_date: '2026-08-19',
        due_date: '2026-08-21',
        checklist: ['Chuẩn bị câu hỏi KYC', 'Xác nhận bước tiếp theo'],
        links: {
          customer_id: null,
          contact_id: null,
          deal_id: null,
          contract_id: null,
          quotation_id: null,
        },
        project_id: null,
        assignee_contact_id: null,
        labels: {
          customer_id: null,
          contact_id: null,
          deal_id: null,
          contract_id: null,
          quotation_id: null,
          project_id: null,
          assignee_contact_id: null,
        },
        confidence: 0.93,
        rationale: 'Đã tách thời hạn, ưu tiên và các bước chuẩn bị.',
        warnings: [],
        meta: { requestId: 'e2e-ai-task', provider: 'deepseek', model: 'mock-model' },
      }),
    });
  });

  await page.goto('/ai');
  /* Trang AI gio chi co MOT o nhap; y dinh chon bang chip. Truoc day co hai khoi
     gan nhu giong het nhau nen rat de go cau hoi vao o tao task. */
  await page.getByRole('button', { name: 'Tạo việc' }).click();
  await page.getByLabel('Nội dung việc').fill(roughTask);
  await page.getByRole('button', { name: 'Viết lại thành task' }).click();

  await expect(page.getByText('AI đã viết lại')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Gọi lại khách hàng về báo giá KYC' })
  ).toBeVisible();
  await expect(page.getByText('Chuẩn bị câu hỏi KYC', { exact: true })).toBeVisible();
  expect(assistPayload).toMatchObject({ draft: roughTask, mode: 'balanced' });

  await page.getByRole('button', { name: 'Kiểm tra & tạo công việc' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tạo công việc' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Tiêu đề')).toHaveValue('Gọi lại khách hàng về báo giá KYC');
  await expect(dialog.getByLabel('Mô tả')).toHaveValue(
    'Trao đổi các điểm còn vướng trong báo giá và xác nhận yêu cầu KYC.'
  );
  await expect(dialog.getByLabel('Mức độ ưu tiên')).toHaveValue('high');
  /* O ngay hien dd/MM/yyyy chu khong phai chuoi ISO: `<input type="date">` ve
     theo locale trinh duyet nen noi nhap la mm/dd trong khi ca app hien dd/MM
     — nay da thay bang o text tu ve (xem DateInput trong ui.tsx). */
  await expect(dialog.getByLabel('Ngày bắt đầu')).toHaveValue('19/08/2026');
  await expect(dialog.getByLabel('Hạn hoàn thành')).toHaveValue('21/08/2026');
  await expect(dialog.getByLabel('Việc cần làm')).toHaveValue(
    'Chuẩn bị câu hỏi KYC\nXác nhận bước tiếp theo'
  );
  await expect(dialog.getByText(/AI đã điền:/)).toContainText('checklist');
});

test('dashboard va board khong tran ngang viewport', async ({ page, request }, testInfo) => {
  const boardResponse = await request.post('/api/boards', {
    data: { name: 'E2E Responsive Board' },
  });
  expect(boardResponse.ok()).toBeTruthy();
  const board = (await boardResponse.json()) as { id: number };

  for (const pathname of ['/', `/boards/${board.id}`]) {
    await page.goto(pathname);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `${testInfo.project.name}: ${pathname} tran ngang`).toBeLessThanOrEqual(1);
  }
});

test('timeline full-width, filter, tooltip, group va responsive sidebar', async ({
  page,
  request,
}, testInfo) => {
  const suffix = testInfo.project.name;
  const boardName = `E2E Timeline ${suffix}`;
  const boardResponse = await request.post('/api/boards', { data: { name: boardName } });
  expect(boardResponse.ok()).toBeTruthy();
  const board = (await boardResponse.json()) as { id: number };

  const boardFullResponse = await request.get(`/api/boards/${board.id}/full`);
  expect(boardFullResponse.ok()).toBeTruthy();
  const boardFull = (await boardFullResponse.json()) as { lists: { id: number; name: string }[] };
  const listId = boardFull.lists[0]?.id;
  const listName = boardFull.lists[0]?.name;
  expect(listId).toBeTruthy();
  expect(listName).toBeTruthy();

  const taskTitle = `Soạn đề xuất hệ thống ${suffix}`;
  const scheduledResponse = await request.post('/api/cards', {
    data: {
      list_id: listId,
      title: taskTitle,
      priority: 'high',
      start_date: localDate(-1),
      due_date: localDate(4),
    },
  });
  expect(scheduledResponse.ok()).toBeTruthy();
  const scheduled = (await scheduledResponse.json()) as { id: number };
  const checklistResponse = await request.post(`/api/cards/${scheduled.id}/checklist`, {
    data: { content: 'Kiểm tra tiến độ thật' },
  });
  expect(checklistResponse.ok()).toBeTruthy();

  const overdueTitle = `Mốc quá hạn ${suffix}`;
  const overdueResponse = await request.post('/api/cards', {
    data: {
      list_id: listId,
      title: overdueTitle,
      priority: 'urgent',
      start_date: localDate(-3),
      due_date: localDate(-3),
    },
  });
  expect(overdueResponse.ok()).toBeTruthy();

  const unscheduledTitle = `Việc chưa xếp lịch ${suffix}`;
  const unscheduledResponse = await request.post('/api/cards', {
    data: { list_id: listId, title: unscheduledTitle, priority: 'medium' },
  });
  expect(unscheduledResponse.ok()).toBeTruthy();

  await page.goto(`/boards/${board.id}?view=timeline`);
  await page.waitForLoadState('networkidle');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  const timeline = page.getByTestId('timeline-grid');
  const scroll = page.getByTestId('timeline-scroll');
  const canvas = page.getByTestId('timeline-canvas');
  await expect(timeline).toBeVisible();
  const scrollBox = await scroll.boundingBox();
  const canvasBox = await canvas.boundingBox();
  expect(canvasBox?.width ?? 0).toBeGreaterThanOrEqual((scrollBox?.width ?? 0) - 1);

  /* Man hep: cot cong viec co dinh 136px va tay nam doi do rong bi an co chu
     dich (TimelineView, `isNarrow`) — chi kiem doi do rong tren desktop. */
  if (!isMobile(testInfo)) {
    const labelColumn = page.getByTestId('timeline-label-column');
    const labelBefore = await labelColumn.boundingBox();
    const resizeHandle = page.getByRole('separator', {
      name: 'Thay đổi độ rộng cột công việc',
    });
    await resizeHandle.focus();
    await page.keyboard.press('ArrowRight');
    const labelAfter = await labelColumn.boundingBox();
    expect(labelAfter?.width ?? 0).toBeGreaterThan(labelBefore?.width ?? 0);
  }

  const groupButton = page.getByRole('button', { name: new RegExp(escapeRegex(listName ?? '')) });
  await expect(page.getByTitle(taskTitle)).toBeVisible();
  await groupButton.click();
  await expect(page.getByTitle(taskTitle)).toBeHidden();
  await groupButton.click();
  await expect(page.getByTitle(taskTitle)).toBeVisible();

  const taskBar = page.getByRole('button', {
    name: new RegExp(`^${escapeRegex(taskTitle)}, .*ưu tiên`),
  });
  await taskBar.hover();
  const taskTooltip = page.getByRole('tooltip');
  await expect(taskTooltip).toContainText(taskTitle);
  await expect(taskTooltip).toContainText('Tiến độ');
  await expect(taskTooltip).toContainText('0%');

  const overdueBar = page.getByRole('button', {
    name: new RegExp(`^${escapeRegex(overdueTitle)}, mốc ngày`),
  });
  await overdueBar.hover();
  await expect(page.getByRole('tooltip')).toContainText(/Quá hạn \d+ ngày/);

  // Moc "Hom nay" tren dong thoi gian; nhom menu dau da doi ten "Ban lam viec" tu 1.8.0.
  await expect(page.getByText('Hôm nay', { exact: true })).toHaveCount(2);
  const search = page.getByRole('searchbox', { name: 'Tìm công việc trên dòng thời gian' });
  await search.fill(taskTitle);
  await expect(page.getByText('1/2 công việc đã xếp lịch')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
  await page.getByRole('combobox', { name: 'Lọc theo mức ưu tiên' }).selectOption('urgent');
  await expect(page.getByText('1/2 công việc đã xếp lịch')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();

  await expect(page.getByTitle(`Xếp lịch cho ${unscheduledTitle}`)).toBeVisible();

  if (testInfo.project.name === 'desktop-chromium') {
    const widthBefore = (await timeline.boundingBox())?.width ?? 0;
    await page.getByRole('button', { name: 'Thu gọn thanh điều hướng' }).click();
    await expect
      .poll(async () => (await timeline.boundingBox())?.width ?? 0)
      .toBeGreaterThan(widthBefore + 100);
  }

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow, `${testInfo.project.name}: timeline tran ngang trang`).toBeLessThanOrEqual(1);
});

test('giao viec cho nguoi cua to chuc khac roi loc theo nguoi phu trach', async ({
  page,
  request,
}, testInfo) => {
  const suffix = testInfo.project.name;

  // To chuc noi bo + nhan su cua chinh minh — thu khong ton tai truoc v15.
  const orgResponse = await request.post('/api/customers', {
    data: { name: `E2E Noi bo ${suffix}`, org_kind: 'own' },
  });
  expect(orgResponse.ok()).toBeTruthy();
  const org = (await orgResponse.json()) as { id: number };
  const staffResponse = await request.post(`/api/customers/${org.id}/contacts`, {
    data: { full_name: `E2E Nhan su ${suffix}` },
  });
  expect(staffResponse.ok()).toBeTruthy();
  const staff = (await staffResponse.json()) as { id: number };

  // Khach hang rieng biet: viec VE khach hang nay nhung DO nhan su noi bo lam.
  const customerResponse = await request.post('/api/customers', {
    data: { name: `E2E Khach giao viec ${suffix}` },
  });
  expect(customerResponse.ok()).toBeTruthy();
  const customer = (await customerResponse.json()) as { id: number };
  const boardResponse = await request.post('/api/boards', {
    data: { name: `E2E Bang giao viec ${suffix}` },
  });
  expect(boardResponse.ok()).toBeTruthy();
  const board = (await boardResponse.json()) as { id: number };
  const listResponse = await request.post('/api/lists', {
    data: { board_id: board.id, name: 'Cần làm' },
  });
  expect(listResponse.ok()).toBeTruthy();
  const list = (await listResponse.json()) as { id: number };

  const cardTitle = `E2E Viec da giao ${suffix}`;
  const cardResponse = await request.post('/api/cards', {
    data: {
      list_id: list.id,
      title: cardTitle,
      customer_id: customer.id,
      assignee_contact_id: staff.id,
    },
  });
  expect(cardResponse.ok(), 'giao viec lien to chuc phai duoc chap nhan').toBeTruthy();

  await page.goto('/tasks');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Công việc');
  await expect(page.getByRole('button', { name: 'Thêm công việc' })).toBeVisible();
  // Dong the tren mobile doc ca han/trang thai vao ten nut, nen so khop phan dau.
  const taskRow = isMobile(testInfo)
    ? page.getByRole('button', { name: new RegExp(`^${escapeRegex(cardTitle)}`) })
    : page.getByRole('button', { name: cardTitle, exact: true });
  await expect(taskRow).toBeVisible();

  // Loc theo dung nguoi do — viec phai con lai.
  // Cung mot nut: nhan "Lọc & sắp xếp" duoi lg, "Bộ lọc nâng cao" tu lg.
  await page.getByRole('button', { name: /Bộ lọc nâng cao|Lọc & sắp xếp/ }).click();
  /* `exact: true`: `name` cua getByRole so khop theo CHUOI CON, ma AssigneePicker
     (role="combobox" — xem Combobox.tsx) co nhan dang "Người phụ trách: <ten viec>"
     nen khong exact thi `.first()` bat nham no thay vi o loc. */
  await page
    .getByRole('combobox', { name: 'Người phụ trách', exact: true })
    .selectOption(String(staff.id));
  await expect(taskRow).toBeVisible();

  // Loc "Chua giao" — viec da co nguoi nen phai bien mat.
  await page.getByRole('combobox', { name: 'Người phụ trách', exact: true }).selectOption('none');
  await expect(taskRow).toHaveCount(0);

  /* Man "Theo doi tien do": viec qua han cua nguoi do phai hien ra, va ghi mot lan nhac
     phai lam bo dem tren the tang len. */
  const overdueTitle = `E2E Viec qua han ${suffix}`;
  const overdue = await request.post('/api/cards', {
    data: {
      list_id: list.id,
      title: overdueTitle,
      due_date: localDate(-2),
      assignee_contact_id: staff.id,
    },
  });
  expect(overdue.ok()).toBeTruthy();
  const overdueCard = (await overdue.json()) as { id: number };

  await page.goto('/follow-up');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Đôn đốc');
  await expect(page.getByText(overdueTitle, { exact: true })).toBeVisible();
  await expect(page.getByText(`trễ 2 ngày`).first()).toBeVisible();

  const nudge = await request.post('/api/nudges', {
    data: { card_id: overdueCard.id, channel: 'zalo', message: 'Nhắc tiến độ' },
  });
  expect(nudge.ok()).toBeTruthy();

  await page.reload();
  await expect(page.getByText(/đã đôn đốc 1/).first()).toBeVisible();
});

test('du an gom bang va cong viec, suc khoe hien tren danh sach', async ({
  page,
  request,
}, testInfo) => {
  const suffix = testInfo.project.name;
  const projectName = `E2E Du an ${suffix}`;

  const project = await request.post('/api/projects', {
    data: {
      name: projectName,
      code: 'E2E-01',
      plan_start: localDate(0),
      plan_end: localDate(30),
      status: 'active',
    },
  });
  expect(project.ok()).toBeTruthy();
  const projectId = ((await project.json()) as { id: number }).id;

  const targetProjectName = `E2E Du an dich ${suffix}`;
  const targetProject = await request.post('/api/projects', {
    data: { name: targetProjectName, status: 'active' },
  });
  expect(targetProject.ok()).toBeTruthy();
  const targetProjectId = ((await targetProject.json()) as { id: number }).id;
  const targetBoard = await request.post('/api/boards', {
    data: { name: `E2E Bang dich ${suffix}`, project_id: targetProjectId },
  });
  expect(targetBoard.ok()).toBeTruthy();

  const org = await request.post('/api/customers', {
    data: { name: `E2E To chuc du an ${suffix}`, org_kind: 'own' },
  });
  expect(org.ok()).toBeTruthy();
  const orgId = ((await org.json()) as { id: number }).id;
  const assigneeName = `E2E Phu trach du an ${suffix}`;
  const assignee = await request.post(`/api/customers/${orgId}/contacts`, {
    data: { full_name: assigneeName },
  });
  expect(assignee.ok()).toBeTruthy();

  const board = await request.post('/api/boards', {
    data: { name: `E2E Bang du an ${suffix}`, project_id: projectId },
  });
  expect(board.ok()).toBeTruthy();
  const boardId = ((await board.json()) as { id: number }).id;
  const full = await request.get(`/api/boards/${boardId}/full`);
  const listId = ((await full.json()) as { lists: { id: number }[] }).lists[0].id;

  // Có ngày thì mới lên được trục thời gian — Gantt chỉ vẽ việc đã xếp lịch.
  const taskTitle = `E2E Viec du an ${suffix}`;
  const task = await request.post('/api/cards', {
    data: {
      list_id: listId,
      title: taskTitle,
      start_date: localDate(1),
      due_date: localDate(5),
    },
  });
  expect(task.ok()).toBeTruthy();

  await page.goto('/projects');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dự án');
  const card = page.getByRole('link', { name: new RegExp(escapeRegex(projectName)) });
  await expect(card).toBeVisible();
  await expect(card.getByText('Đúng kế hoạch')).toBeVisible();

  await card.click();
  await expect(page).toHaveURL(new RegExp(`/projects/${projectId}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(projectName);

  // Tab Công việc phải thấy việc tạo trong bảng của dự án (project_id suy ra từ bảng).
  await page.getByRole('tab', { name: 'Công việc' }).click();
  await expect(page.getByText(taskTitle).first()).toBeVisible();

  /* Sửa trực tiếp trong tab dự án phải làm mới chính query chi tiết dự án. Trước
     đây API đã lưu nhưng ô Người phụ trách vẫn hiện "Chưa giao" cho tới khi tải lại. */
  await page.getByRole('button', { name: 'Cây việc', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Dạng xem' })
    .getByRole('button', { name: /Bảng tính/ })
    .click();
  /* Duoi md "Bảng tính" hien thanh danh sach the (bang khong vua man hinh), nen
     khong co o sua truc tiep Người phụ trách — ca nay chi co tren desktop. */
  if (!isMobile(testInfo)) {
    const assigneePicker = page.getByRole('combobox', {
      name: `Người phụ trách: ${taskTitle}`,
    });
    await assigneePicker.click();
    await page
      .getByRole('dialog', { name: `Người phụ trách: ${taskTitle}` })
      .getByRole('button', { name: new RegExp(escapeRegex(assigneeName)) })
      .click();
    await expect(assigneePicker).toContainText(assigneeName);
  }

  /* Chip Dự án trong drawer là một bộ chọn thật. Combobox này nằm trong một
     popover khác, nên ca này đồng thời chặn hồi quy popover cha đóng trước click.
     Dong the tren mobile doc ca han/trang thai vao ten nut, nen so khop phan dau. */
  await (
    isMobile(testInfo)
      ? page.getByRole('button', { name: new RegExp(`^${escapeRegex(taskTitle)}`) }).first()
      : page.getByRole('button', { name: taskTitle, exact: true })
  ).click();
  const drawer = page.getByRole('dialog', { name: taskTitle });
  await drawer.getByRole('button', { name: `Dự án: ${projectName}` }).click();
  await page.getByRole('combobox', { name: 'Chọn dự án cho công việc' }).click();
  await page
    .getByRole('dialog', { name: 'Chọn dự án cho công việc' })
    .getByRole('button', { name: new RegExp(escapeRegex(targetProjectName)) })
    .click();
  await expect(drawer.getByRole('button', { name: `Dự án: ${targetProjectName}` })).toBeVisible();

  // Tra lai du an goc de phan con lai cua ca kiem thu tiep tuc tren cung ngu canh.
  await drawer.getByRole('button', { name: `Dự án: ${targetProjectName}` }).click();
  await page.getByRole('combobox', { name: 'Chọn dự án cho công việc' }).click();
  await page
    .getByRole('dialog', { name: 'Chọn dự án cho công việc' })
    .getByRole('button', { name: new RegExp(escapeRegex(projectName)) })
    .click();
  await expect(drawer.getByRole('button', { name: `Dự án: ${projectName}` })).toBeVisible();
  await drawer.getByRole('button', { name: 'Đóng', exact: true }).click();

  /* Một việc bị chặn kéo sức khỏe xuống đỏ ngay — chỉ số tính khi đọc, không có
     cột lưu nào để lệch. */
  const blocked = await request.post('/api/cards', {
    data: { list_id: listId, title: `E2E Viec bi chan ${suffix}` },
  });
  const blockedId = ((await blocked.json()) as { id: number }).id;
  await request.patch(`/api/cards/${blockedId}`, {
    data: { status: 'blocked', blocked_reason: 'Chờ cấp quyền' },
  });

  await page.goto('/projects');
  await expect(
    page.getByRole('link', { name: new RegExp(escapeRegex(projectName)) }).getByText('Có rủi ro')
  ).toBeVisible();

  /* Dự án có đủ dạng xem như một bảng (v19) — Gantt cấp dự án là thứ trước đó
     không có cách nào mở được. */
  await page.goto(`/projects/${projectId}?view=timeline`);
  await page.getByRole('tab', { name: 'Công việc' }).click();
  await expect(page.getByTestId('timeline-canvas')).toBeVisible();

  /* Kéo thẻ sang bảng của dự án khác thì việc rời khỏi dự án ngay — dự án suy từ
     bảng, không còn cột riêng trên thẻ để lệch. */
  const outsideBoard = await request.post('/api/boards', {
    data: { name: `E2E Bang ngoai ${suffix}` },
  });
  const outsideId = ((await outsideBoard.json()) as { id: number }).id;
  const outsideFull = await request.get(`/api/boards/${outsideId}/full`);
  const outsideList = ((await outsideFull.json()) as { lists: { id: number }[] }).lists[0].id;
  await request.patch(`/api/cards/${blockedId}/move`, { data: { list_id: outsideList } });

  const moved = await request.get(`/api/cards/${blockedId}`);
  expect(((await moved.json()) as { project_id: number | null }).project_id).toBeNull();
});

test('cot Kanban khai bao trang thai va dong bo hai chieu tren giao dien', async ({
  page,
  request,
}, testInfo) => {
  const suffix = testInfo.project.name;
  const board = await request.post('/api/boards', { data: { name: `E2E Bang anh xa ${suffix}` } });
  const boardId = ((await board.json()) as { id: number }).id;
  const full = await request.get(`/api/boards/${boardId}/full`);
  const lists = ((await full.json()) as { lists: { id: number; status_mapping: string | null }[] })
    .lists;

  // Bảng mới phải có sẵn ánh xạ — nếu không, cột và trạng thái lại trôi tự do.
  expect(lists.map((l) => l.status_mapping)).toEqual(['todo', 'doing', 'review', 'done']);

  const cardTitle = `E2E The anh xa ${suffix}`;
  const created = await request.post('/api/cards', {
    data: { list_id: lists[0].id, title: cardTitle },
  });
  const cardId = ((await created.json()) as { id: number }).id;

  await page.goto(`/boards/${boardId}`);
  // Cột mang nghĩa vòng đời thì nói ra ngay trên tiêu đề cột.
  await expect(page.getByText('Hoàn thành', { exact: true }).first()).toBeVisible();

  // Kéo thẻ sang cột "Hoàn thành" (qua API) rồi kiểm tra giao diện phản ánh đúng.
  await request.patch(`/api/cards/${cardId}/move`, { data: { list_id: lists[3].id } });
  const afterMove = (await (await request.get(`/api/cards/${cardId}`)).json()) as {
    status: string;
    is_done: number;
  };
  expect(afterMove.status).toBe('done');
  expect(afterMove.is_done).toBe(1);

  // Chiều ngược lại: đổi trạng thái thì thẻ tự nhảy về đúng cột.
  await request.patch(`/api/cards/${cardId}`, { data: { status: 'doing' } });
  const afterStatus = (await (await request.get(`/api/cards/${cardId}`)).json()) as {
    list_id: number;
    status: string;
  };
  expect(afterStatus.list_id).toBe(lists[1].id);
  expect(afterStatus.status).toBe('doing');

  await page.reload();
  await expect(page.getByText(cardTitle, { exact: true })).toBeVisible();
});

test('WCAG AA scan, skip-link va reflow 200%', async ({ page, request }, testInfo) => {
  const boardResponse = await request.post('/api/boards', {
    data: { name: `E2E Accessibility ${testInfo.project.name}` },
  });
  expect(boardResponse.ok()).toBeTruthy();
  const board = (await boardResponse.json()) as { id: number };

  for (const pathname of ['/', `/boards/${board.id}`]) {
    await page.goto(pathname);
    await page.waitForLoadState('networkidle');
    const scan = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(
      scan.violations.map(({ id, impact, nodes }) => ({
        id,
        impact,
        nodes: nodes.map(({ target, html, failureSummary }) => ({ target, html, failureSummary })),
      }))
    ).toEqual([]);

    if (testInfo.project.name === 'mobile-chromium') {
      const touchTargets =
        pathname === '/'
          ? [page.getByRole('button', { name: /Tìm thẻ/ })]
          : /* Tay nam keo cot chi hien voi con tro hover (`hoverable:flex`); tren cam
               ung thao tac cot di qua menu. */
            await page.getByRole('button', { name: /Thao tác với cột/ }).all();
      expect(touchTargets.length).toBeGreaterThan(0);
      for (const target of touchTargets) {
        const box = await target.boundingBox();
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
    }
  }

  await page.goto('/');
  // Cong xac thuc (AuthGate) render mot spinner truoc khi app xuat hien — cho
  // mang lang di roi moi bam Tab, neu khong Tab roi vao body luc con spinner.
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: 'Bỏ qua đến nội dung chính' });
  await expect(skipLink).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();

  await page.evaluate(() => {
    document.documentElement.style.zoom = '2';
  });
  const overflowAtZoom = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(
    overflowAtZoom,
    `${testInfo.project.name}: dashboard tran ngang o 200%`
  ).toBeLessThanOrEqual(1);
});

test('quay lai giu vi tri cuon, dieu huong moi ve dau trang va doi focus', async ({
  page,
  request,
}, testInfo) => {
  // Tu tao du lieu thay vi dua vao seed: bai test can mot danh sach DU DAI de co
  // cho ma cuon, va so khach hang trong seed thi khong dam bao dieu do.
  const tag = `E2E Scroll ${testInfo.project.name} ${Date.now()}`;
  for (let i = 0; i < 25; i++) {
    const created = await request.post('/api/customers', { data: { name: `${tag} ${i}` } });
    expect(created.ok()).toBeTruthy();
  }

  const scrollTop = () => page.evaluate(() => document.getElementById('main-content')!.scrollTop);

  // Di bang URL chu khong bam thanh ben: tren mobile thanh ben nam trong ngan keo.
  await page.goto('/customers');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Khách hàng');
  /* Cho toi khi danh sach du dai de co cho ma cuon. Khong bam vao mot o chu cu
     the: trang doi bo cuc theo be rong (bang tren desktop, the tren mobile) nen
     cung mot ten co the dang bi an. Dieu kien that su can la chieu cao. */
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const main = document.getElementById('main-content')!;
          return main.scrollHeight - main.clientHeight;
        }),
      { timeout: 10_000 }
    )
    .toBeGreaterThan(400);

  await page.evaluate(() => {
    document.getElementById('main-content')!.scrollTo({ top: 240 });
  });
  await expect.poll(scrollTop).toBeGreaterThan(0);
  const before = await scrollTop();

  /* Dieu huong BEN TRONG app, khong dung `page.goto`: goto la tai lai ca trang,
     ma vi tri cuon von duoc giu trong bo nho cua tai lieu — tai lai thi mat sach,
     dung nhu ky vong. */
  await clickNavLink(page, testInfo, 'Báo cáo');
  await expect(page).toHaveURL(/\/reports$/);
  /* "Ve dau trang", khong phai "dung bang 0 tai tich tac nay": doc ngay sau khi
     URL doi la doc vao luc bo cuc con dang on dinh, va vai pixel sai lech khong
     noi len dieu gi ve hanh vi dang duoc bao ve. */
  await expect.poll(scrollTop, { timeout: 3000 }).toBeLessThan(20);

  // Quay lai: phai tra ve dung cho da cuon toi, khong nem ve dau trang.
  await page.goBack();
  await expect(page).toHaveURL(/\/customers$/);
  await expect.poll(scrollTop, { timeout: 5000 }).toBeGreaterThan(before - 10);
});

test('dieu huong trong app dua focus vao vung noi dung', async ({ page }, testInfo) => {
  // `page.goto` la tai lai ca trang nen khong kiem tra duoc hanh vi nay — phai
  // dieu huong BEN TRONG app, tuc la bam mot lien ket cua react-router.
  await clickNavLink(page, testInfo, 'Báo cáo');
  await expect(page).toHaveURL(/\/reports$/);
  await expect(page.locator('#main-content')).toBeFocused();
});

/*
 * Hai test duoi bao ve mot su co tung lam vo ca trang: cay phu thuoc co HAI ban
 * React cung luc. `@excalidraw/excalidraw` keo theo `@radix-ui/react-tabs@1.0.2`
 * voi peer `react: ^16.8 || ^17.0 || ^18.0`, nen npm cai react@18 o node_modules
 * goc va day react@19 cua client xuong client/node_modules. Moi thu vien duoc
 * hoist (@mantine/core cua @blocknote/mantine, @tiptap, @radix-ui...) chay tren
 * React 18, con code app chay tren React 19.
 *
 * @mantine/core 9 khai bao peer `react: ^19.2.0` va render context object truc
 * tiep — `jsx(MantineContext, { value, children })`. React 19 cho phep; React 18
 * thi canh bao "Rendering <Context> directly is not supported" roi nem
 * "render is not a function", keo ca trang vao errorElement.
 *
 * Bam duoi day la `overrides` trong package.json goc (ep mot ban React duy nhat)
 * va `resolve.dedupe` trong client/vite.config.ts. Hai test nay se do lai neu
 * cay phu thuoc tach lam hai ban React lan nua — trieu chung chi lo ra luc chay,
 * typecheck va build deu khong bat duoc.
 */

/** Gom loi trang + loi console cho rieng mot test (beforeEach chi gom cho no). */
function collectPageErrors(page: import('@playwright/test').Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

test('ghi chu nhanh: mo trinh soan thao khong lam vo trang', async ({ page }, testInfo) => {
  const errors = collectPageErrors(page);

  /* Dien thoai: nut "Ghi nhanh" ngay tren thanh tren. Desktop (macOS-hybrid): muc
     "Ghi nhanh" trong menu "…" Thêm công cụ — mo bang ban phim: mui ten roi Enter. */
  if (isMobile(testInfo)) {
    await page.getByRole('button', { name: 'Ghi nhanh', exact: true }).click();
  } else {
    const moreTools = page.getByRole('button', { name: 'Thêm công cụ' });
    await expect(moreTools).toHaveAttribute('aria-haspopup', 'menu');
    await moreTools.click();
    const menu = page.getByRole('menu', { name: 'Thêm công cụ' });
    await expect(menu.getByRole('menuitem').first()).toBeFocused();
    const quickNotes = menu.getByRole('menuitem', { name: /Ghi nhanh/ });
    await page.keyboard.press('ArrowDown');
    await expect(quickNotes).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toBeHidden();
  }
  const board = page.getByRole('dialog', { name: 'Ghi chú nhanh' });
  await expect(board).toBeVisible();

  await board.getByRole('button', { name: 'Ghi chú mới' }).click();

  /* Vung soan thao BlockNote la contenteditable do ProseMirror dung len. No chi
     xuat hien khi MantineProvider render troi lot — dung cho da vo truoc day. */
  const editor = page.locator('.bn-editor[contenteditable="true"]');
  await expect(editor).toBeVisible();

  // Desktop dung kich thuoc mac dinh da chon; man hinh hep van kep theo viewport.
  const floatingNote = page.getByRole('dialog', { name: 'Ghi chú không tiêu đề' });
  const viewport = page.viewportSize();
  const floatingBox = await floatingNote.boundingBox();
  expect(floatingBox).not.toBeNull();
  if (isMobile(testInfo)) {
    // Man hep: cua so ghi chu chiem tron man hinh va khong keo duoc (QuickNoteWindows, isNarrow).
    expect(Math.round(floatingBox!.width)).toBe(viewport!.width);
    expect(Math.round(floatingBox!.height)).toBe(viewport!.height);
  } else {
    expect(Math.round(floatingBox!.width)).toBe(Math.min(528, viewport!.width - 32));
    expect(Math.round(floatingBox!.height)).toBe(Math.min(648, viewport!.height - 48));

    // Trong luc keo chi dung transform (khong render lai ca Bang o tung pixel),
    // khi tha moi chot toa do. ResizeObserver cung khong duoc lam cua so co dan.
    const titleBar = floatingNote.locator(':scope > div').first();
    const titleBarBox = await titleBar.boundingBox();
    await page.mouse.move(titleBarBox!.x + 40, titleBarBox!.y + 20);
    await page.mouse.down();
    await page.mouse.move(titleBarBox!.x + 88, titleBarBox!.y + 52, { steps: 16 });
    await expect
      .poll(() => floatingNote.evaluate((node) => node.style.transform))
      .toContain('translate3d');
    await page.mouse.up();
    await expect.poll(() => floatingNote.evaluate((node) => node.style.transform)).toBe('');
    await page.waitForTimeout(150);
    const stableBox = await floatingNote.boundingBox();
    expect(Math.round(stableBox!.width)).toBe(Math.round(floatingBox!.width));
    expect(Math.round(stableBox!.height)).toBe(Math.round(floatingBox!.height));
  }

  await editor.pressSequentially('Ghi chu kiem thu');
  await expect(editor).toContainText('Ghi chu kiem thu');

  if (isMobile(testInfo)) {
    /* Man hep khong co khay bong bong: "Quay lại" thu ghi chu vao vien
       "Ghi nhanh · N", bam vien mo danh sach cac ghi chu dang mo. */
    await page.getByRole('button', { name: 'Quay lại danh sách ghi nhanh' }).click();
    await expect(page.getByRole('button', { name: 'Ghi nhanh · 1' })).toBeVisible();
    await board.getByRole('button', { name: 'Ghi chú mới' }).click();
    await expect(page.locator('.bn-editor[contenteditable="true"]')).toBeVisible();
    await page.getByRole('button', { name: 'Quay lại danh sách ghi nhanh' }).click();
    await page.getByRole('button', { name: 'Ghi nhanh · 2' }).click();
    const openList = page.getByRole('dialog', { name: 'Ghi nhanh đang mở' });
    await expect(openList).toBeVisible();
    await expect(openList.getByRole('button', { name: /^Ghi chú #/ })).toHaveCount(2);
    await expect(page.getByText('Trang này gặp lỗi')).toHaveCount(0);
    expect(errors).toEqual([]);
    return;
  }

  // Moi ghi chu la mot cua so rieng. Thu nho khong unmount editor (autosave van
  // chay), va nhieu ghi chu thu nho duoc gom vao cung mot khay bong bong.
  await page.getByRole('button', { name: 'Thu nhỏ thành bong bóng' }).click();
  await expect(page.getByRole('region', { name: '1 ghi chú đang thu nhỏ' })).toBeVisible();

  await board.getByRole('button', { name: 'Ghi chú mới' }).click();
  await expect(page.getByRole('button', { name: 'Ghim cửa sổ trên cùng' })).toBeVisible();
  await page.getByRole('button', { name: 'Thu nhỏ thành bong bóng' }).click();
  const bubbleTray = page.getByRole('region', { name: '2 ghi chú đang thu nhỏ' });
  await expect(bubbleTray).toBeVisible();
  const trayBox = await bubbleTray.boundingBox();
  expect(trayBox).not.toBeNull();
  expect(Math.round(viewport!.height - trayBox!.y - trayBox!.height)).toBeGreaterThanOrEqual(90);

  await expect(page.getByText('Trang này gặp lỗi')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('ghi chu hop: chen khoi So do tu duy va So do logic', async ({ page }) => {
  const errors = collectPageErrors(page);

  /* Moi khoi chen vao MOT ghi chu rieng: sau khi chen, con tro nam trong canvas
     (mind-elixir / Excalidraw deu tu bat phim), nen go '/' lan hai khong con mo
     duoc menu slash. Tach ra cung dung y do cua test hon — can biet TUNG canvas
     tu render duoc, khong phai ca hai phai cung ton tai mot luc. */
  const blocks = [
    {
      title: 'Sơ đồ tư duy',
      canvas: 'me-root',
      preview: () => page.locator('.bn-editor me-root'),
    },
    {
      title: 'Sơ đồ logic',
      canvas: '.excalidraw',
      preview: () => page.getByRole('button', { name: 'Sơ đồ trống — bấm để vẽ' }),
    },
  ];

  for (const block of blocks) {
    await page.goto('/documents?tab=pages');
    await page.getByRole('button', { name: 'Tạo trang' }).click();
    await page
      .getByRole('dialog', { name: 'Chọn mục đích tài liệu' })
      .getByRole('button', { name: /Trang trắng/ })
      .click();

    const editor = page.locator('.bn-editor[contenteditable="true"]');
    await expect(editor).toBeVisible();

    await editor.click();
    await editor.pressSequentially('/');
    const menuItem = page.getByRole('option', { name: block.title });
    await expect(menuItem).toBeVisible();
    await menuItem.click();

    /* Khoi nam TRONG editor, nen no chi render duoc khi lop Mantine ben ngoai da
       render xong — do cung la ly do no do theo khi cay co hai ban React.
       Ca hai canvas deu lazy-load nen cho rong tay hon mac dinh. Chon dung
       phan tu do THU VIEN dung len (`me-root` cua mind-elixir, `.excalidraw`),
       khong phai div boc ngoai cua block — div boc van co mat ke ca khi canvas
       ben trong chet, nen no khong chung minh duoc dieu gi. */
    /* Khoi moi chen (chua co du lieu) tu mo khung sua toan man hinh (1.43.0); bam
       Xong thi trong trang con ban xem. */
    const fullscreen = page.getByRole('dialog', { name: block.title });
    await expect(fullscreen.locator(block.canvas)).toBeVisible({ timeout: 20_000 });
    await fullscreen.getByRole('button', { name: 'Xong' }).click();
    await expect(fullscreen).toHaveCount(0);
    await expect(block.preview()).toBeVisible({ timeout: 20_000 });

    await expect(page.getByText('Trang này gặp lỗi')).toHaveCount(0);
  }

  expect(errors).toEqual([]);
});

/**
 * Quet a11y tren dien rong hon bai "chon va luu giao dien".
 *
 * Bai kia chi quet DASHBOARD qua bon theme, va khong bai nao mo mot form/modal
 * ra roi quet — nen toan bo DealForm/ContractForm/khoi tai tai lieu chua tung
 * duoc axe nhin thay. Bo sung o day de:
 *  - cac route chinh deu duoc do (khong chi trang chu),
 *  - modal bieu mau duoc quet khi DANG MO,
 *  - va vi WCAG_TAGS da gom wcag22aa nen bai nay cung bat luon kich thuoc vung
 *    cham 24px cua cac icon hanh dong trong bang.
 */
const A11Y_ROUTES = [
  /* '/' va '/tasks' o day de rule target-size (WCAG 2.2) do duoc cac nut nho
     tren Dashboard va trang Cong viec — tim bang cong cu thay vi ra bang mat. */
  '/',
  '/tasks',
  '/customers',
  '/pipeline',
  '/pipeline-health',
  '/contracts',
  '/documents',
  '/reports',
  '/calendar',
  '/revenue',
];

async function expectNoViolations(page: import('@playwright/test').Page, label: string) {
  /* Cho animation chay xong TRUOC khi do.
     `.tr-anim-pop` fade opacity 0 -> 1 trong 180ms; quet giua chung se doc duoc
     mau da bi tong hop voi nen va bao sai tuong phan — dung kieu loi do ma ban
     ra soat 18/09/2026 mac phai. Bo qua animation lap vo han (spinner) vi chung
     khong bao gio `finished`. */
  await page.evaluate(() =>
    Promise.race([
      Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
      // Tran cung: mot so animation (lap vo han, hoac bi huy giua chung) khong
      // bao gio `finished`, doi mai se treo ca bai test.
      new Promise((resolve) => setTimeout(resolve, 400)),
    ])
  );
  const scan = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(
    scan.violations.map(({ id, impact, nodes }) => ({
      where: label,
      id,
      impact,
      nodes: nodes.map(({ target, html, failureSummary }) => ({ target, html, failureSummary })),
    }))
  ).toEqual([]);
}

test('quet a11y tren cac route chinh o ca theme sang va toi', async ({ page }) => {
  // 8 route x 2 theme = 16 lan tai trang kem 16 lan quet axe — vuot xa han 30s
  // mac dinh cua Playwright.
  test.setTimeout(240_000);

  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((value) => {
      window.localStorage.setItem('workflow-theme', value);
    }, theme);

    for (const pathname of A11Y_ROUTES) {
      await page.goto(pathname);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expectNoViolations(page, `${theme} ${pathname}`);
    }
  }
});

test('quet a11y khi bieu mau dang mo va nut Luu khong bi khoa am tham', async ({ page }) => {
  // --- Form co hoi ---
  await page.goto('/pipeline');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Thêm cơ hội' }).first().click();
  const dealDialog = page.getByRole('dialog', { name: /Thêm cơ hội/ });
  await expect(dealDialog).toBeVisible();
  await expectNoViolations(page, 'DealForm mo');

  /* Nut Luu phai BAM DUOC khi con thieu truong. Truoc day no bi `disabled` nen
     bam khong co gi xay ra: khong bao loi, khong nhay focus — va vi nut bi khoa
     nen co `submitted` khong bao gio bat len, khien moi loi inline ben duoi tro
     thanh code chet. */
  const save = dealDialog.getByRole('button', { name: 'Lưu' });
  await expect(save).toBeEnabled();
  await save.click();

  // Bang tom tat loi + loi inline duoi tung o phai xuat hien.
  await expect(dealDialog.getByRole('alert')).toContainText('còn trường bắt buộc chưa điền');
  await expect(dealDialog.getByText('Trường này là bắt buộc').first()).toBeVisible();
  // Va focus phai nhay ve o dau tien bi loi, khong de nguoi dung tu di tim.
  await expect(dealDialog.locator('#deal-title')).toBeFocused();
  await expectNoViolations(page, 'DealForm sau khi submit thieu truong');

  await dealDialog.getByRole('button', { name: 'Hủy' }).click();

  // --- Form hop dong ---
  await page.goto('/contracts');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Thêm hợp đồng' }).first().click();
  const contractDialog = page.getByRole('dialog', { name: /Thêm hợp đồng/ });
  await expect(contractDialog).toBeVisible();
  await expectNoViolations(page, 'ContractForm mo');

  // --- Khoi tai tai lieu ---
  await page.goto('/documents?tab=files');
  await page.waitForLoadState('networkidle');
  await expectNoViolations(page, 'Trang tai lieu');
});

test('o nhap ngay doc dd/MM/yyyy chu khong phai mm/dd/yyyy', async ({ page }) => {
  await page.goto('/contracts');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Thêm hợp đồng' }).first().click();
  const dialog = page.getByRole('dialog', { name: /Thêm hợp đồng/ });
  await expect(dialog).toBeVisible();

  /* Ca gay hong trong ban ra soat: go ngay ky 03/04 hieu la 3 thang 4, nhung
     `<input type="date">` cua Chrome doc theo locale trinh duyet nen luu thanh
     4 thang 3 — lech mot thang cho toan bo nhac gia han 90/60/30/7 ngay. */
  const signDate = dialog.getByLabel('Ngày ký');
  await signDate.fill('');
  await signDate.pressSequentially('03042027');
  await expect(signDate).toHaveValue('03/04/2027');
});

test('menu Tạo nhanh: nhóm, phím tắt, bàn phím và a11y', async ({ page }, testInfo) => {
  if (isMobile(testInfo)) {
    /* Mobile khong co FAB: tab "Tạo" giua thanh day mo bottom sheet cung cac muc. */
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Tạo' })
      .click();
    const sheet = page.getByRole('dialog', { name: 'Tạo nhanh' });
    await expect(sheet).toBeVisible();
    for (const name of ['Cơ hội', 'Khách hàng', 'Công việc', 'Ghi nhanh', 'Trang tài liệu']) {
      await expect(sheet.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expectNoViolations(page, 'sheet Tạo nhanh đang mở');
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    return;
  }
  /* macOS-hybrid: nut "Tạo" tren thanh tren thay nut noi (FAB) goc phai duoi —
     FAB che du lieu cot phai o 1440×900. */
  const fab = page.locator('header.tr-topbar').getByRole('button', { name: 'Tạo nhanh' });
  await expect(fab).toBeVisible();
  await expect(fab).toHaveText('Tạo');
  await expect(fab).toHaveAttribute('aria-expanded', 'false');
  await fab.click();

  const menu = page.getByRole('menu', { name: 'Tạo nhanh' });
  await expect(menu).toBeVisible();

  /* Hai thu can tao nhanh nhat trong mot CRM phai co mat, va hai muc ghi chu
     phai doc ra khac nhau — truoc day ca hai deu ten "Ghi chú" va deu dung hinh
     quyen so nen khong phan biet noi. */
  for (const name of ['Cơ hội', 'Khách hàng', 'Công việc', 'Ghi chú nhanh', 'Trang tài liệu']) {
    await expect(menu.getByRole('menuitem', { name: new RegExp(name) })).toBeVisible();
  }

  // Phim tat da ton tai tu truoc nhung khong hien ra o dau.
  await expect(menu.getByText('Ctrl ⇧ N')).toBeVisible();

  await expectNoViolations(page, 'menu Tạo nhanh đang mở');

  // Mui ten di qua cac muc; Escape dong va tra focus ve nut.
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(menu.getByRole('menuitem').last()).toBeFocused();

  // Escape phai dong duoc — truoc day menu chi la mot <div> khong xu ly ban phim.
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(fab).toHaveAttribute('aria-expanded', 'false');
  await expect(fab).toBeFocused();
});

test('tạo trang tài liệu từ mẫu và lưu nội dung khi quay lại', async ({ page }, testInfo) => {
  await page.goto('/documents?tab=pages');
  await page.getByRole('button', { name: 'Tạo trang' }).click();
  const picker = page.getByRole('dialog', { name: 'Chọn mục đích tài liệu' });
  await expect(picker).toBeVisible();
  await picker.getByRole('button', { name: /^Kế hoạch/ }).click();

  const title = page.getByRole('textbox', { name: 'Tiêu đề trang' });
  await expect(title).toHaveValue('Kế hoạch mới');
  await expect(page.getByText('Mốc thời gian', { exact: true })).toBeVisible();
  const canvas = page.locator('.document-editor-canvas');
  const height = await canvas.evaluate((element) => element.getBoundingClientRect().height);
  const viewportHeight = page.viewportSize()?.height ?? 800;
  expect(height).toBeGreaterThanOrEqual(Math.max(320, viewportHeight - 300) - 1);
  const canvasBox = await canvas.boundingBox();
  const toolbarBox = await page.locator('.document-editor-toolbar').boundingBox();
  expect(canvasBox).not.toBeNull();
  expect(toolbarBox).not.toBeNull();
  expect(toolbarBox!.y).toBeLessThan(canvasBox!.y + 80);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    (page.viewportSize()?.width ?? 1280) + 1
  );

  const newTitle = `Kế hoạch nghiệm thu ${testInfo.project.name}`;
  await title.fill(newTitle);
  await page.getByRole('button', { name: 'Quay lại danh sách trang' }).click();
  await expect(page.getByText(newTitle, { exact: true })).toBeVisible();
});

/* /notes da gop vao tab "Trang tài liệu" cua /documents — link cu phai con chay. */
test('link cũ /notes?open= chuyển sang tab Trang tài liệu', async ({ page }) => {
  await page.goto('/notes?open=999999');
  await expect(page).toHaveURL(/\/documents\?tab=pages&open=999999/);
  await expect(page.getByRole('tab', { name: 'Trang tài liệu' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

test('đổi tab Tài liệu bằng bàn phím', async ({ page }) => {
  await page.goto('/documents?tab=pages');
  await page.getByRole('tab', { name: 'Trang tài liệu' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/tab=files/);
  await expect(page.getByRole('tab', { name: 'Tệp tải lên' })).toBeFocused();
  await expect(page.getByRole('button', { name: /Tải tệp lên/ })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
});

/* 1.28.0: tu khoa dung chung hai tab va nam tren URL; mo mot trang ghi `?open=`
   nen Back cua trinh duyet quay ve danh sach thay vi roi khoi trang Tai lieu. */
test('Tài liệu: từ khoá giữ qua tab, mở trang ghi lên URL và Back về danh sách', async ({
  page,
  request,
}, testInfo) => {
  const marker = `Tìm chéo ${testInfo.project.name} ${Date.now()}`;
  const created = await request.post('/api/meeting-notes', {
    data: { title: marker, purpose_key: 'meeting', content_text: 'nội dung thử' },
  });
  expect(created.ok()).toBeTruthy();
  const note = (await created.json()) as { id: number };

  await page.goto('/documents?tab=pages');
  await page.getByRole('textbox', { name: /Tìm tiêu đề, nội dung trang/ }).fill(marker);
  await expect(page).toHaveURL(/[?&]q=/);
  const row = page.getByRole('button', { name: marker, exact: true });
  await expect(row).toBeVisible();

  await row.click();
  await expect(page).toHaveURL(new RegExp(`open=${note.id}`));
  await expect(page.getByRole('textbox', { name: 'Tiêu đề trang' })).toHaveValue(marker);
  await page.goBack();
  await expect(page.getByRole('button', { name: marker, exact: true })).toBeVisible();

  await page.getByRole('tab', { name: /Tệp tải lên/ }).click();
  await expect(page).toHaveURL(/tab=files/);
  await expect(page.getByRole('textbox', { name: /Tìm tên, mô tả/ })).toHaveValue(marker);
});

test.describe('mobile layout', () => {
  test.skip(({ isMobile }) => !isMobile, 'Chỉ kiểm tra project mobile');

  test('thanh tab có năm mục, điều hướng và mở Tạo nhanh', async ({ page }) => {
    const tabs = page.getByRole('navigation', { name: 'Điều hướng chính' });
    await expect(tabs.locator('a, button')).toHaveCount(5);
    await tabs.getByRole('link', { name: 'Công việc' }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await tabs.getByRole('button', { name: 'Tạo' }).click();
    await expect(page.getByRole('dialog', { name: 'Tạo nhanh' })).toBeVisible();
  });

  test('các trang chính không tràn ngang', async ({ page, request }) => {
    const response = await request.post('/api/boards', {
      data: { name: `Mobile layout ${Date.now()}` },
    });
    expect(response.ok()).toBeTruthy();
    const board = (await response.json()) as { id: number };
    for (const route of [
      '/',
      '/tasks',
      `/boards/${board.id}`,
      '/customers',
      '/revenue',
      '/org-directory',
      '/reports',
    ]) {
      await page.goto(route);
      await expect(page.getByRole('main')).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow, route).toBeLessThanOrEqual(1);
    }
  });

  test('nút topbar có vùng chạm ít nhất 44px', async ({ page }) => {
    for (const button of await page.locator('header.tr-topbar button:visible').all()) {
      const box = await button.boundingBox();
      if (box)
        expect(
          box.width,
          (await button.getAttribute('aria-label')) ?? 'topbar button'
        ).toBeGreaterThanOrEqual(44);
    }
  });

  test('cài đặt mở panel rồi quay lại danh sách', async ({ page }) => {
    await page.goto('/settings');
    const aiTab = page.getByRole('tab', { name: 'Trợ lý AI' });
    await expect(aiTab).toBeVisible();
    await aiTab.click();
    await expect(page).toHaveURL(/\?tab=ai/);
    await expect(page.getByRole('button', { name: 'Cài đặt' })).toBeVisible();
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await expect(aiTab).toBeVisible();
  });

  test('bảng cho đổi tên danh sách qua menu cảm ứng', async ({ page, request }) => {
    const response = await request.post('/api/boards', {
      data: { name: `Mobile Kanban ${Date.now()}` },
    });
    expect(response.ok()).toBeTruthy();
    const board = (await response.json()) as { id: number };
    const full = await request.get(`/api/boards/${board.id}/full`);
    const lists = ((await full.json()) as { lists: { id: number; name: string }[] }).lists;
    expect(lists.length).toBeGreaterThan(0);
    await page.goto(`/boards/${board.id}`);
    await page.getByRole('button', { name: `Thao tác với cột ${lists[0].name}` }).click();
    await page.getByRole('button', { name: 'Đổi tên cột' }).click();
    const editor = page.getByRole('textbox', { name: 'Tên cột' });
    await editor.fill('Cột mobile');
    await editor.press('Enter');
    await expect(page.getByText('Cột mobile').first()).toBeVisible();
  });
});

test('them khach hang: tra MST bang AI roi chon truong de dien vao form', async ({ page }) => {
  await page.route('**/api/ai/assist/customer', (route) =>
    route.fulfill({
      json: {
        suggestion: {
          name: 'Công Ty Cổ Phần Sao Mai',
          tax_code: '0102030405',
          address: '1 Tràng Tiền, Hà Nội',
          industry: 'Phân phối thiết bị',
          size: 'SME',
        },
        sources: {
          name: 'registry',
          tax_code: 'registry',
          address: 'registry',
          industry: 'ai',
          size: 'ai',
        },
        registry: null,
        warnings: [],
        confidence: 0.8,
        rationale: '',
        web_searched: true,
        web_sources: [{ url: 'https://saomai.example', title: 'Sao Mai — Giới thiệu' }],
        meta: null,
      },
    })
  );
  await page.goto('/customers');
  await page.waitForLoadState('networkidle');
  /* Ten truy cap luon la nhan day du (AddButton). Khong khoanh trong <main>: tu xl
     nut nam tren thanh cong cu (1.52.0). */
  await page.getByRole('button', { name: 'Thêm khách hàng', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: /Thêm khách hàng/ });
  await expect(dialog).toBeVisible();

  await dialog.getByLabel('Tìm thông tin bằng AI').fill('0102030405');
  await dialog.getByRole('button', { name: 'Tìm', exact: true }).click();
  await expect(dialog.getByText('Đề xuất — chọn trường')).toBeVisible();
  await expect(dialog.getByText('Đã xác thực').first()).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Sao Mai — Giới thiệu' })).toBeVisible();
  await expectNoViolations(page, 'CustomerForm goi y AI');

  await dialog.getByRole('button', { name: 'Áp dụng đã chọn' }).click();
  await expect(dialog.locator('#customer-name')).toHaveValue('Công Ty Cổ Phần Sao Mai');
  await expect(dialog.getByLabel('Mã số thuế', { exact: true })).toHaveValue('0102030405');
  await expect(dialog.getByLabel('Quy mô')).toHaveValue('SME');
  await dialog.getByRole('button', { name: 'Hủy' }).click();
});

/* ---------- 1.52.0: inspector, menu chuot phai cua the co hoi, lenh ngu canh ⌘K ----------
   Ca ba chi chay tren desktop: khung inspector can `(min-width: 1280px)` (dung bang
   viewport Desktop Chrome), menu chuot phai can chuot, ⌘K + phim sua doi can ban phim. */

/** Chi chu so: may chu chuan hoa ten khach hang kieu Title Case ("abc" -> "Abc"). */
function uniqueSuffix(): string {
  return `${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

async function createCustomer(
  request: import('@playwright/test').APIRequestContext,
  name: string
): Promise<{ id: number }> {
  const response = await request.post('/api/customers', { data: { name } });
  expect(response.ok()).toBeTruthy();
  return (await response.json()) as { id: number };
}

test('inspector khach hang: Space mo khung neo, Esc tra focus, Ctrl+Alt+I tat/bat', async ({
  page,
  request,
}, testInfo) => {
  test.skip(isMobile(testInfo), 'Khung inspector chi co tu 1280px');
  const name = `E2E Inspector ${uniqueSuffix()}`;
  const customer = await createCustomer(request, name);

  try {
    await page.goto('/customers');
    const row = page.locator(`tr[data-customer-id="${customer.id}"]`);
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute('aria-selected', 'false');

    /* Dong dung roving tabindex: focus thang vao dong roi Space mo khung xem nhanh. */
    await row.focus();
    await page.keyboard.press('Space');
    const pane = page.getByRole('region', { name: new RegExp(escapeRegex(name)) });
    await expect(pane).toBeVisible();
    await expect(row).toHaveAttribute('aria-selected', 'true');
    // Khung NEO, khong modal: khong co dialog nao mo.
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(pane).toHaveCount(0);
    await expect(row).toBeFocused();
    await expect(row).toHaveAttribute('aria-selected', 'false');

    /* Ctrl+Alt+I (⌥⌘I tren Mac) tat che do inspector: bam ten khach hang mo ngan
       keo modal nhu truoc 1.52.0, khong mo khung neo. */
    await page.keyboard.press('Control+Alt+KeyI');
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('workflow-inspector-enabled')))
      .toBe('0');
    await row.getByRole('button', { name, exact: true }).click();
    const drawer = page.getByRole('dialog', { name: new RegExp(escapeRegex(name)) });
    await expect(drawer).toBeVisible();
    await expect(pane).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);

    // Bat lai: bam ten lai mo khung neo.
    await page.keyboard.press('Control+Alt+KeyI');
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('workflow-inspector-enabled')))
      .toBe('1');
    await row.getByRole('button', { name, exact: true }).click();
    await expect(pane).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally {
    await page.evaluate(() => localStorage.removeItem('workflow-inspector-enabled'));
  }
});

test('menu chuot phai tren the co hoi: Esc dong, chuyen giai doan ke tiep va chon giai doan', async ({
  page,
  request,
}, testInfo) => {
  test.skip(isMobile(testInfo), 'Menu chuot phai can chuot; cam ung co bai rieng');
  const suffix = uniqueSuffix();
  const customer = await createCustomer(request, `E2E Menu KH ${suffix}`);
  const title = `E2E Menu Deal ${suffix}`;
  /* Tiem nang -> Dang tiep can -> Dang trao doi: ca hai buoc deu khong co cong BANT
     (mac dinh chi Gui bao gia >= 7 va Dam phan >= 9) nen khong mo hop thoai nao. */
  const dealResponse = await request.post('/api/deals', {
    data: { customer_id: customer.id, title, stage: 'lead' },
  });
  expect(dealResponse.ok()).toBeTruthy();
  const deal = (await dealResponse.json()) as { id: number; stage: string };
  expect(deal.stage).toBe('lead');
  const stageOf = async () => {
    const response = await request.get(`/api/deals/${deal.id}`);
    return ((await response.json()) as { stage: string }).stage;
  };

  await page.goto('/pipeline');
  const card = page.locator(`[data-deal-id="${deal.id}"]`);
  await expect(card).toBeVisible();

  const menu = page.getByRole('menu');
  await card.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  await card.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: /Chuyển sang giai đoạn kế tiếp/ }).click();
  await expect(menu).toHaveCount(0);
  await expect.poll(stageOf).toBe('approaching');
  /* Menu dung ban sao co hoi luc mo: doi bang tai lai (the sang cot moi) roi moi mo
     lai, neu khong nhom giai doan van danh dau giai doan cu. */
  await expect(
    page.locator(`[data-deal-column="approaching"] [data-deal-id="${deal.id}"]`)
  ).toBeVisible();

  /* Nhom "Chuyển giai đoạn": giai doan hien tai la menuitemradio dang chon va bi khoa. */
  await card.click({ button: 'right' });
  await expect(menu).toBeVisible();
  const stageGroup = menu.getByRole('group', { name: 'Chuyển giai đoạn' });
  await expect(stageGroup.getByRole('menuitemradio', { name: /Đang tiếp cận/ })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await stageGroup.getByRole('menuitemradio', { name: /Đang trao đổi/ }).click();
  await expect(menu).toHaveCount(0);
  await expect.poll(stageOf).toBe('discussing');
  await expect(
    page.locator(`[data-deal-column="discussing"] [data-deal-id="${deal.id}"]`)
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('lenh ngu canh Ctrl+K: Ctrl+Enter tao viec gan khach hang, Alt+Enter dien san cau hoi AI', async ({
  page,
  request,
}, testInfo) => {
  test.skip(isMobile(testInfo), 'Phim tat Ctrl/Alt+Enter can ban phim vat ly');
  const name = `E2E Palette ${uniqueSuffix()}`;
  await createCustomer(request, name);
  const aiCalls: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'POST' && /\/api\/ai\/(ask|chats)/.test(req.url()))
      aiCalls.push(req.url());
  });

  const openPaletteWith = async () => {
    await page.keyboard.press('Control+K');
    const palette = page.getByRole('dialog', { name: 'Tìm thẻ, khách hàng, cơ hội…' });
    await expect(palette).toBeVisible();
    await palette.getByRole('textbox').fill(name);
    /* Nhom lenh "Thao tác với «tên»" chi hien khi ket qua dau tien la khach hang nay. */
    await expect(palette.getByText(`Thao tác với «${name}»`)).toBeVisible();
    return palette;
  };

  let palette = await openPaletteWith();
  await expect(palette.getByText(`Tạo việc cho «${name}»`)).toBeVisible();
  /* Tai khoan e2e la quan tri he thong (co ai:read) nen lenh hoi AI luon hien; neu
     khong co quyen, SearchBox an lenh va Alt+Enter khong lam gi. */
  await expect(palette.getByText(`Hỏi trợ lý AI về «${name}»`)).toBeVisible();
  await page.keyboard.press('Control+Enter');
  await expect(palette).toHaveCount(0);
  const taskDialog = page.getByRole('dialog', { name: 'Tạo công việc' });
  await expect(taskDialog).toBeVisible();
  await expect(taskDialog).toContainText(`Khách hàng: ${name}`);
  await taskDialog.getByRole('button', { name: 'Hủy' }).click();
  await expect(taskDialog).toHaveCount(0);

  palette = await openPaletteWith();
  await page.keyboard.press('Alt+Enter');
  await expect(palette).toHaveCount(0);
  const assistant = page.getByRole('dialog', { name: 'Trợ lý AI' });
  await expect(assistant).toBeVisible();
  const composer = assistant.getByLabel('Câu hỏi cho trợ lý');
  await expect(composer).toHaveValue(new RegExp(escapeRegex(`«${name}»`)));
  await expect(composer).toBeFocused();
  /* Chi DIEN san, khong tu gui: gui thi o nhap bi xoa va co POST /api/ai/ask (hoac
     tao cuoc tro chuyen). Doi qua mot nhip de request neu co kip di. */
  await page.waitForTimeout(500);
  expect(aiCalls).toEqual([]);
  await expect(composer).toHaveValue(new RegExp(escapeRegex(`«${name}»`)));
  await assistant.getByRole('button', { name: 'Đóng trợ lý' }).click();
  await expect(assistant).toBeHidden();
});
