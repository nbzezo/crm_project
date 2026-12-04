import type {
  CalEventStatus,
  CalEventType,
  ContractKind,
  ContractTerm,
  InteractionType,
  Priority,
  RevenueGroup,
  RevenueStage,
  ServiceStatus,
  Stage,
} from '../types';

export { STAGE_PROBABILITY } from '@workflow/contracts';

export const t = {
  app: {
    name: 'WorkFlow',
    tagline: 'Quản lý công việc & khách hàng',
  },
  nav: {
    dashboard: 'Tổng quan',
    feed: 'Bảng tin',
    boards: 'Bảng – Luồng việc',
    projects: 'Dự án',
    customers: 'Khách hàng',
    pipeline: 'Cơ hội bán hàng',
    pipelineHealth: 'Sức khỏe pipeline',
    contracts: 'Hợp đồng',
    revenue: 'Doanh thu',
    documents: 'Tài liệu',
    calendar: 'Lịch',
    timeline: 'Dòng thời gian',
    reports: 'Báo cáo',
    performance: 'Hiệu suất',
    tasks: 'Công việc',
    /* MOT ten cho moi man hinh, dung chung cho sidebar, tieu de trang va
       document.title (xem ROUTE_TITLES trong main.tsx). Truoc day moi cho mot
       ten: bam "Đôn đốc" o sidebar thi trang mo ra ten cung ten voi man hinh,
       va noi bo goi hai ten khac nhau cho cung mot man. */
    followUp: 'Đôn đốc',
    orgDirectory: 'Nội bộ & đối tác',
    myContacts: 'Danh bạ cá nhân',
    ai: 'Trợ lý AI',
    quickNotes: 'Ghi nhanh',
    guide: 'Hướng dẫn',
    settings: 'Cài đặt',
    groupDaily: 'Bàn làm việc',
    groupProjects: 'Dự án',
    groupSales: 'Kinh doanh',
  },
  /* Trang Tai lieu gop hai tab (xem pages/DocumentsHubPage.tsx). Hai mo ta la
     nguyen van mo ta cu cua trang /notes va /documents. */
  documentsHub: {
    tabsLabel: 'Loại tài liệu',
    tabPages: 'Trang tài liệu',
    tabFiles: 'Tệp tải lên',
    description:
      'Trang soạn trong app và tệp tải lên của khách hàng, Cơ hội, Dự án — tìm ở một chỗ.',
    crossToFiles: (count: number, query: string) => `Có ${count} tệp tải lên khớp “${query}” · Xem`,
    crossToPages: (count: number, query: string) =>
      `Có ${count} trang tài liệu khớp “${query}” · Xem`,
  },
  common: {
    add: 'Thêm',
    save: 'Lưu',
    cancel: 'Hủy',
    close: 'Đóng',
    delete: 'Xóa',
    edit: 'Sửa',
    search: 'Tìm kiếm',
    loading: 'Đang tải…',
    error: 'Đã xảy ra lỗi',
    empty: 'Chưa có dữ liệu',
    all: 'Tất cả',
    none: 'Không có',
    confirmDelete: 'Bạn có chắc muốn xóa?',
    yes: 'Đồng ý',
    no: 'Không',
    today: 'Hôm nay',
    overdue: 'Quá hạn',
    done: 'Hoàn thành',
    open: 'Đang mở',
    optional: 'không bắt buộc',
    saving: 'Đang lưu…',
    saveError: 'Lưu không thành công. Vui lòng thử lại.',
    loadError: 'Không tải được dữ liệu.',
    retry: 'Thử lại',
    required: 'Trường này là bắt buộc',
    undo: 'Hoàn tác',
    selectCustomer: '— chọn khách hàng —',
    selectPlaceholder: '— chọn —',
    unsavedTitle: 'Thoát mà không lưu?',
    unsavedBody: 'Bạn có thay đổi chưa được lưu. Đóng lại sẽ mất những thay đổi này.',
    discard: 'Bỏ thay đổi',
    keepEditing: 'Tiếp tục sửa',
    clearFilter: 'Xóa bộ lọc',
    selected: 'đã chọn',
    selectAll: 'Chọn tất cả',
    clearSelection: 'Bỏ chọn',
    openMenu: 'Mở menu điều hướng',
    closeMenu: 'Đóng menu điều hướng',
  },
  account: {
    title: 'Tài khoản',
    menuLabel: 'Tài khoản và đăng xuất',
  },

  auth: {
    signInTitle: 'Đăng nhập WorkFlow',
    signInSubtitle: 'Nhập tài khoản để tiếp tục',
    username: 'Tên đăng nhập',
    email: 'Email',
    emailHint: 'Tài khoản tạo trước đây vẫn đăng nhập được bằng tên đăng nhập cũ',
    password: 'Mật khẩu',
    signIn: 'Đăng nhập',
    signingIn: 'Đang đăng nhập…',
    signOut: 'Đăng xuất',
    signInFailed: 'Sai email hoặc mật khẩu',
    sessionExpired: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại',
    changePassword: 'Đổi mật khẩu',
    currentPassword: 'Mật khẩu hiện tại',
    newPassword: 'Mật khẩu mới',
    newPasswordHint: 'Ít nhất 8 ký tự',
    confirmPassword: 'Nhập lại mật khẩu mới',
    passwordMismatch: 'Hai lần nhập mật khẩu không giống nhau',
    passwordChanged: 'Đã đổi mật khẩu',

    forgot: 'Quên mật khẩu?',
    forgotTitle: 'Lấy lại mật khẩu',
    forgotSubtitle: 'Nhập email của bạn, hệ thống sẽ gửi liên kết đặt lại mật khẩu.',
    forgotSubmit: 'Gửi liên kết',
    forgotSending: 'Đang gửi…',
    /* Cố ý KHÔNG nói "đã gửi tới email này" — câu trả lời phải giống hệt nhau dù
       email có tồn tại hay không, nếu không màn này thành công cụ dò tài khoản. */
    forgotDone:
      'Nếu địa chỉ này có tài khoản, liên kết đặt lại mật khẩu đã được gửi tới hộp thư. Liên kết có hiệu lực trong 60 phút.',
    backToSignIn: 'Quay lại đăng nhập',

    resetTitle: 'Đặt mật khẩu mới',
    activateTitle: 'Kích hoạt tài khoản',
    activateSubtitle: 'Đặt mật khẩu để bắt đầu dùng WorkFlow.',
    resetSubmit: 'Lưu mật khẩu',
    resetChecking: 'Đang kiểm tra liên kết…',
    resetInvalid: 'Liên kết đã hết hạn hoặc đã được dùng',
    resetInvalidHint: 'Hãy yêu cầu một liên kết mới từ màn hình đăng nhập.',
    resetDone: 'Đã đặt mật khẩu mới. Đang đưa bạn vào ứng dụng…',

    forceChangeTitle: 'Đổi mật khẩu để tiếp tục',
    forceChangeSubtitle:
      'Quản trị viên vừa đặt mật khẩu tạm cho tài khoản này. Hãy đặt mật khẩu của riêng bạn.',
    temporaryPassword: 'Mật khẩu tạm',
    forceChangeFailed: 'Không đổi được mật khẩu',
  },

  permissions: {
    noAccessTitle: 'Bạn không có quyền xem trang này',
    noAccessHint: 'Nếu bạn cần dùng chức năng này, hãy liên hệ người quản trị để được cấp quyền.',
    tabPositions: 'Vị trí & phân quyền',
    tabOrg: 'Sơ đồ tổ chức',
  },

  positions: {
    title: 'Vị trí & phân quyền',
    subtitle:
      'Vị trí là dữ liệu, không phải mã nguồn: tạo loại vị trí mới, nhân bản rồi sửa, đổi phạm vi từng ô — tất cả có hiệu lực ngay, không cần cài đặt lại.',
    add: 'Thêm vị trí',
    name: 'Tên vị trí',
    clone: 'Nhân bản',
    cloneFrom: 'Sao chép quyền từ',
    cloneNone: 'Không sao chép — bắt đầu từ trống',
    cloneHint: 'Cách nhanh nhất để đẻ một cấp mới: nhân bản Trưởng phòng rồi đổi tên.',
    holders: '{n} người đang giữ',
    feature: 'Nhóm chức năng',
    setWholeRow: 'Đặt cả hàng',
    saved: 'Đã lưu phân quyền',
    confirmDeleteTitle: 'Xóa vị trí',
    confirmDelete:
      'Xóa vị trí "{name}"? Không xóa được nếu còn người giữ — hãy chuyển họ sang vị trí khác trước.',
  },

  orgChart: {
    title: 'Sơ đồ tổ chức',
    subtitle:
      'Đơn vị mà một quản lý phụ trách chính là đơn vị họ ngồi. Thêm một cấp mới chỉ là thêm một nhánh — không cần sửa mã nguồn.',
    addUnit: 'Thêm đơn vị',
    addRoot: 'Thêm đơn vị gốc',
    addChild: 'Thêm đơn vị con',
    unitName: 'Tên đơn vị',
    unitKind: 'Loại đơn vị',
    unitCode: 'Mã',
    parent: 'Thuộc đơn vị',
    noParent: 'Không thuộc đơn vị nào (cấp cao nhất)',
    head: 'Trưởng đơn vị',
    noHead: 'Chưa có',
    members: '{n} người',
    kinds: 'Loại đơn vị',
    kindsHint:
      'Chỉ là nhãn hiển thị. Loại đơn vị KHÔNG quyết định quyền — quyền đến từ vị trí, phạm vi đến từ chỗ ngồi trong cây.',
    kindName: 'Tên loại',
    kindOrder: 'Thứ tự cấp',
    confirmDeleteUnit: 'Xóa đơn vị "{name}"?',
    confirmDeleteUnitTitle: 'Xóa đơn vị',
    saved: 'Đã lưu sơ đồ tổ chức',
    moveMembers: 'Chuyển người sang đơn vị',
    movedMembers: 'Đã chuyển người sang đơn vị mới',
    viewChart: 'Sơ đồ',
    viewList: 'Danh sách',
    headRule:
      'Trưởng đơn vị (vương miện) tự động XEM được dữ liệu của mọi người trong đơn vị đó và các đơn vị con, kể cả khi vị trí của họ chỉ cho xem dữ liệu của mình. Quyền sửa/xóa vẫn theo vị trí. Ghi chú nhanh luôn riêng tư.',
    setHead: 'Đặt làm trưởng đơn vị',
    unsetHead: 'Bỏ chức trưởng đơn vị',
    headSet: 'Đã đặt trưởng đơn vị',
    headCleared: 'Đã bỏ trưởng đơn vị',
    headElsewhere: 'ngồi ở đơn vị khác',
    editPositions: 'Gán vị trí',
    removeFromUnit: 'Đưa ra khỏi đơn vị',
    noAccount: 'Chưa có tài khoản',
    noPosition: 'Chưa có vị trí',
    emptyUnit: 'Chưa có ai',
    showMore: 'Xem thêm {n} người',
    showLess: 'Thu gọn',
    addPerson: 'Thêm người',
    addChildShort: 'Đơn vị con',
    addPeopleTitle: 'Thêm người vào {name}',
    addPeopleHint:
      'Người đang ở đơn vị khác sẽ được chuyển sang đây. Mỗi người chỉ ngồi ở một đơn vị.',
    addPeopleConfirm: 'Thêm {n} người',
    searchPeople: 'Tìm theo tên hoặc email…',
    noCandidates: 'Không còn ai để thêm',
    notPlaced: 'Chưa xếp đơn vị',
    currentlyIn: 'Đang ở {name}',
    unplaced: '{n} người chưa xếp vào đơn vị nào:',
  },

  users: {
    title: 'Người dùng',
    subtitle: 'Tạo tài khoản, gắn vào sổ danh bạ và khoá khi ai đó nghỉ việc.',
    add: 'Thêm người dùng',
    fullName: 'Họ và tên',
    email: 'Email',
    linkedContact: 'Gắn với người trong sổ danh bạ',
    /* Ban ngan cho tieu de cot — mo ta o dau panel da noi ro y nghia. */
    linkedContactShort: 'Sổ danh bạ',
    noContact: 'Chưa gắn',
    status: 'Trạng thái',
    active: 'Đang hoạt động',
    locked: 'Đã khoá',
    pendingInvite: 'Chờ kích hoạt',
    lastLogin: 'Đăng nhập gần nhất',
    never: 'Chưa bao giờ',
    lock: 'Khoá tài khoản',
    unlock: 'Mở khoá',
    resendInvite: 'Gửi lại thư mời',
    signOutEverywhere: 'Đăng xuất mọi thiết bị',
    inviteSent: 'Đã gửi thư mời',
    inviteLinkManual:
      'Chưa cấu hình email nên hệ thống không gửi được thư. Sao chép liên kết này gửi cho họ:',
    createdHint: 'Tài khoản chưa dùng được cho tới khi họ mở liên kết và đặt mật khẩu.',
    positions: 'Vị trí',
    positionsHint: 'Quyền của tài khoản là quyền gộp từ mọi vị trí họ giữ.',
    noPositions: 'Chưa có vị trí',
    primary: 'Chính',
    primaryLabel: 'Vị trí chính',
    scopeUnit: 'Phạm vi',
    scopeOwnUnit: 'Đơn vị của họ',
    scopeUnitHint: 'Chọn đơn vị khác khi họ kiêm nhiệm hoặc được uỷ quyền tạm thời.',
    orgUnit: 'Đơn vị',
    noOrgUnit: 'Chưa xếp đơn vị',
    orgUnitNeedsContact: 'Gắn với người trong sổ danh bạ trước để xếp đơn vị.',
    editAccess: 'Phân quyền',
    editAccessTitle: 'Vị trí & đơn vị — {name}',
    accessSaved: 'Đã cập nhật vị trí và đơn vị',
    noPositionWarning:
      'Tài khoản chưa có vị trí nào nên đăng nhập vào sẽ không dùng được chức năng nào. Bấm "Phân quyền" để gán.',
    noPositionAccess: 'Bạn không có quyền gán vị trí — nhờ người quản trị phân quyền sau khi tạo.',
    inviteFailed: 'Không gửi được thư mời ({error}). Sao chép liên kết này gửi cho họ:',
    contactTaken: '(đã có tài khoản)',
    editInfo: 'Sửa',
    editInfoTitle: 'Thông tin tài khoản — {name}',
    infoSaved: 'Đã cập nhật thông tin tài khoản',
    contactChangeHint:
      'Đơn vị của tài khoản nằm trên người trong sổ danh bạ — đổi người là đổi luôn đơn vị.',
    setPassword: 'Đặt mật khẩu mới',
    setPasswordHint:
      'Để trống để hệ thống tự sinh mật khẩu tạm. Mọi phiên đăng nhập và liên kết mời cũ của họ sẽ bị hủy.',
    newPassword: 'Mật khẩu mới',
    requireChange: 'Bắt đổi mật khẩu ở lần đăng nhập tới',
    setPasswordSubmit: 'Đặt mật khẩu',
    passwordSet: 'Đã đặt mật khẩu mới',
    generatedPassword: 'Mật khẩu tạm — chỉ hiện một lần, hãy gửi cho họ qua kênh riêng:',
    mustChangePassword: 'Chờ đổi mật khẩu',
  },

  emailSettings: {
    title: 'Email (SMTP)',
    description:
      'Dùng để gửi thư mời tài khoản và liên kết đặt lại mật khẩu. Chưa cấu hình thì hai việc đó phải làm tay.',
    enabled: 'Bật gửi email',
    host: 'Máy chủ SMTP',
    port: 'Cổng',
    secure: 'Dùng TLS ngay từ đầu (cổng 465)',
    secureHint: 'Tắt nếu dùng STARTTLS — thường là cổng 587.',
    username: 'Tên đăng nhập',
    password: 'Mật khẩu',
    passwordSaved: 'Đã lưu mật khẩu — để trống nếu không muốn đổi',
    clearPassword: 'Xóa mật khẩu đã lưu',
    fromName: 'Tên người gửi',
    fromEmail: 'Địa chỉ gửi đi',
    appBaseUrl: 'Địa chỉ web của CRM',
    appBaseUrlHint:
      'Địa chỉ bạn mở CRM này, ví dụ https://crm.congty.vn — KHÔNG phải địa chỉ Gmail. Dùng cho liên kết trong thư mời và cho đăng nhập Google. Để trống thì lấy theo địa chỉ trình duyệt đang mở.',
    test: 'Kiểm tra kết nối',
    testing: 'Đang kiểm tra…',
    testOk: 'Kết nối tới máy chủ SMTP thành công',
    sendTest: 'Gửi thư thử',
    sendTestTo: 'Gửi tới địa chỉ',
    sendTestOk: 'Đã gửi thư thử',
    saveOk: 'Đã lưu cấu hình email',
    lastTest: 'Kiểm tra gần nhất',
    notConfigured: 'Chưa cấu hình',
    provider: 'Kết nối nhanh',
    providerCustom: 'Tùy chỉnh',
    providerSteps: 'Để gửi thư qua {name}:',
    appPassword: 'Mật khẩu ứng dụng (App Password)',
    authMethod: 'Cách đăng nhập Gmail',
    authGoogle: 'Đăng nhập bằng Google (khuyên dùng)',
    authAppPassword: 'Mật khẩu ứng dụng',
    googleIntro:
      'CRM chỉ xin quyền "Gửi email thay bạn" — không đọc, không xóa được thư trong hộp thư. Cần làm một lần trong Google Cloud Console:',
    googleSteps: [
      'Tạo một project tại Google Cloud Console, vào "APIs & Services → Library" và bật Gmail API.',
      'Vào "OAuth consent screen" (Google Auth Platform): chọn External với Gmail cá nhân, Internal với Google Workspace. Thêm scope gmail.send.',
      'Đặt Publishing status là "In production". Để ở Testing thì Google tự thu hồi quyền sau 7 ngày. Ứng dụng chưa xác minh sẽ hiện cảnh báo — bấm "Nâng cao → Tiếp tục".',
      'Vào "Credentials → Create credentials → OAuth client ID", loại Web application, dán Redirect URI bên dưới vào "Authorized redirect URIs".',
      'Dán Client ID và Client Secret vào đây rồi bấm "Lưu và đăng nhập Google".',
    ],
    googleConsoleLink: 'Mở Google Cloud Console',
    googleRedirectUri: 'Redirect URI (dán vào Google Cloud Console)',
    googleRedirectWarn:
      'Chưa khai báo Địa chỉ web của CRM — URI này đang lấy theo trình duyệt. Nếu CRM chạy sau proxy, hãy khai báo địa chỉ thật trước.',
    copy: 'Sao chép',
    copied: 'Đã sao chép',
    googleClientId: 'Client ID',
    googleClientSecret: 'Client Secret',
    googleSecretSaved: 'Đã lưu Client Secret — để trống nếu không muốn đổi',
    googleConnect: 'Lưu và đăng nhập Google',
    googleReconnect: 'Đăng nhập lại',
    googleDisconnect: 'Ngắt kết nối',
    googleConnectedAs: 'Đang gửi thư bằng tài khoản {account}',
    googleNotConnected: 'Chưa đăng nhập tài khoản Google nào.',
    googleConnectedToast: 'Đã kết nối tài khoản Google',
    googleDisconnected: 'Đã ngắt kết nối Google',
    googleFromHint: 'Gmail luôn gửi dưới tên tài khoản đã đăng nhập.',
  },
  driveBackup: {
    title: 'Sao lưu lên Google Drive',
    intro:
      'Mỗi lần chạy, CRM nén cơ sở dữ liệu và đẩy lên Drive, kèm mọi tệp tải lên mới. Có thêm một bản nằm ngoài máy chủ để khi máy hỏng không mất hợp đồng, báo giá. CRM chỉ thấy và sửa được các tệp do chính nó tạo ra, không đọc được phần còn lại của Drive.',
    privacy:
      'Bản sao CSDL chứa toàn bộ dữ liệu khách hàng và mật khẩu đã băm của người dùng. Ai vào được tài khoản Google bên dưới là đọc được chúng — nên dùng tài khoản của công ty, bật xác minh 2 bước, và đừng chia sẻ thư mục sao lưu.',
    connectedAs: 'Đang sao lưu vào Drive của {account}',
    notConnected: 'Chưa đăng nhập tài khoản Google nào.',
    openFolder: 'Mở thư mục sao lưu',
    setupTitle: 'Cần làm một lần trong Google Cloud Console',
    setupSteps: [
      'Dùng cùng project với phần gửi email nếu có, hoặc tạo project mới. Vào "APIs & Services → Library" và bật Google Drive API.',
      'Vào "OAuth consent screen", thêm scope .../auth/drive.file và đặt Publishing status là "In production" (để Testing thì Google thu hồi quyền sau 7 ngày).',
      'Dùng lại OAuth client của phần email (bấm nút bên dưới) hoặc tạo client mới loại Web application. Thêm Redirect URI bên dưới vào "Authorized redirect URIs" — mỗi client có thể có nhiều URI.',
      'Bấm "Lưu và đăng nhập Google", chọn tài khoản và giữ dấu tick quyền tạo tệp trên Drive.',
    ],
    redirectUri: 'Redirect URI (dán vào Google Cloud Console)',
    redirectWarn:
      'Chưa khai báo Địa chỉ web của CRM (mục Email) — URI này đang lấy theo trình duyệt. Nếu CRM chạy sau proxy, hãy khai báo địa chỉ thật trước.',
    reuseEmailClient: 'Dùng lại Client của mục Email',
    clientId: 'Client ID',
    clientSecret: 'Client Secret',
    secretSaved: 'Đã lưu Client Secret — để trống nếu không muốn đổi',
    connect: 'Lưu và đăng nhập Google',
    reconnect: 'Đăng nhập lại',
    disconnect: 'Ngắt kết nối',
    disconnected: 'Đã ngắt kết nối Google Drive',
    connectedToast: 'Đã kết nối Google Drive — bản sao lưu đầu tiên sẽ chạy trong vài phút',
    enabled: 'Tự sao lưu theo lịch',
    interval: 'Chạy',
    keepDb: 'Giữ lại số bản sao CSDL',
    keepDbHint:
      'Bản cũ hơn bị xóa khỏi Drive. Tệp tải lên thì được giữ mãi, kể cả khi đã xóa khỏi CRM.',
    save: 'Lưu cấu hình',
    saved: 'Đã lưu cấu hình sao lưu Drive',
    runNow: 'Sao lưu lên Drive ngay',
    running: 'Đang sao lưu…',
    runStarted: 'Đã bắt đầu sao lưu — có thể mất vài phút',
    lastSuccess: 'Lần thành công gần nhất',
    never: 'Chưa có',
    lastDb: 'Bản sao CSDL',
    lastFiles: 'Tệp tải lên',
    filesSummary: '{uploaded} tệp mới, {failed} lỗi',
    onDrive: '{n} tệp đã có trên Drive',
    pending: '{n} tệp đang chờ sao lưu',
    nextRun: 'Lần chạy tiếp theo',
    restoreTitle: 'Khôi phục tệp bị mất',
    restoreHint:
      '{n} tệp mà CRM cần đã không còn trên máy chủ nhưng có bản trên Drive. Chỉ thêm tệp thiếu, không ghi đè tệp đang có.',
    restoreNoBackup:
      '{n} tệp khác cũng bị mất nhưng chưa từng được sao lưu lên Drive nên không khôi phục được.',
    restore: 'Khôi phục {n} tệp',
    restoreDone: 'Đã khôi phục {restored} tệp, {failed} lỗi, {none} tệp không có bản sao lưu.',
    intervals: [
      [6, 'Mỗi 6 giờ'],
      [12, 'Mỗi 12 giờ'],
      [24, 'Mỗi ngày'],
      [72, 'Mỗi 3 ngày'],
      [168, 'Mỗi tuần'],
    ] as [number, string][],
  },
  routeError: {
    /* Loi tai chunk: hay gap nhat khi deploy ban moi trong luc tab dang mo — ban
       cu tro toi file .js da bi thay the. Nguoi dung chi can tai lai trang. */
    staleTitle: 'Ứng dụng vừa được cập nhật',
    staleBody:
      'Phiên bản bạn đang mở không còn khớp với máy chủ. Tải lại trang để dùng bản mới nhất; dữ liệu đã lưu không bị ảnh hưởng.',
    crashTitle: 'Trang này gặp lỗi',
    crashBody:
      'Không hiển thị được nội dung. Bạn có thể tải lại trang, hoặc quay về Tổng quan rồi thử lại.',
    notFoundTitle: 'Không tìm thấy trang',
    notFoundBody: 'Đường dẫn này không tồn tại hoặc đã được đổi. Hãy chọn một mục trong menu.',
    reload: 'Tải lại trang',
    home: 'Về Tổng quan',
    details: 'Chi tiết kỹ thuật',
  },
  priority: {
    low: 'Thấp',
    medium: 'Trung bình',
    high: 'Cao',
    urgent: 'Khẩn cấp',
  } as Record<Priority, string>,
  /** 7 giai đoạn pipeline theo BRD mục 9. */
  stage: {
    lead: 'Tiềm năng',
    approaching: 'Đang tiếp cận',
    discussing: 'Đang trao đổi',
    poc: 'PoC / Thử nghiệm',
    quoted: 'Gửi báo giá',
    negotiating: 'Đàm phán',
    won: 'Thành công',
    lost: 'Thất bại',
  } as Record<Stage, string>,
  interactionType: {
    call: 'Gọi điện',
    email: 'Email',
    meeting: 'Gặp mặt',
    demo: 'Demo',
    proposal: 'Proposal',
    followup: 'Theo dõi',
    note: 'Ghi chú',
    zalo: 'Zalo',
    other: 'Khác',
  } as Record<InteractionType, string>,
  /** FR-OPP-07 — danh sách lý do thua bắt buộc chọn. */
  lostReason: {
    price: 'Giá cao',
    competitor: 'Có đối thủ tốt hơn',
    no_budget: 'Không có ngân sách',
    project_stopped: 'Dừng dự án',
    solution_mismatch: 'Không phù hợp giải pháp',
    requirement_unmet: 'Không đáp ứng yêu cầu',
    no_contact: 'Không liên hệ được',
    bad_timing: 'Thời điểm chưa phù hợp',
    self_build: 'Khách hàng tự triển khai',
    other: 'Khác',
  } as Record<string, string>,
  accountStatus: {
    prospect: 'Tiềm năng',
    customer: 'Khách hàng',
    inactive: 'Ngừng hợp tác',
  } as Record<string, string>,
  contractStatus: {
    draft: 'Nháp',
    signing: 'Đang ký',
    active: 'Đang hiệu lực',
    expired: 'Hết hạn',
    terminated: 'Đã chấm dứt',
  } as Record<string, string>,
  quotationStatus: {
    draft: 'Nháp',
    sent: 'Đã gửi',
    reviewing: 'Khách đang xem xét',
    revision: 'Yêu cầu chỉnh sửa',
    accepted: 'Chấp nhận',
    rejected: 'Từ chối',
  } as Record<string, string>,
  docType: {
    proposal: 'Proposal',
    quotation: 'Báo giá',
    contract: 'Hợp đồng',
    nda: 'NDA',
    meeting_minute: 'Biên bản họp',
    requirement: 'Yêu cầu khách hàng',
    profile: 'Hồ sơ năng lực',
    other: 'Khác',
  } as Record<string, string>,
  /** Doanh thu khách hàng hiện hữu. */
  revenue: {
    receivable: 'Công nợ',
    receivableHint:
      'Tiền đã xuất hoá đơn mà khách chưa trả. Khác với "còn phải thu" ở dải phễu — số đó gộp cả phần chưa xuất hoá đơn, tức là tiền mình chưa có quyền đòi.',

    title: 'Doanh thu khách hàng hiện hữu',
    subtitle: 'Theo dõi kế hoạch, đối soát, hóa đơn và thu tiền.',
    line: 'Dòng doanh thu',
    newLine: 'Thêm doanh thu',
    service: 'Dịch vụ sử dụng',
    services: 'Danh mục dịch vụ',
    am: 'AM',
    contractKind: 'Loại hợp đồng',
    contractTerm: 'Thời hạn HĐ.',
    status: 'Tình trạng hợp đồng',
    total: 'Doanh thu',
    grandTotal: 'Tổng doanh thu',
    year: 'Năm',
    month: 'Tháng',
    enterMonths: 'Nhập doanh thu 12 tháng',
    noLines:
      'Chưa có dòng doanh thu nào. Thêm khách hàng đang sử dụng dịch vụ để bắt đầu theo dõi.',
    noResults: 'Không tìm thấy dữ liệu phù hợp',
    collectRate: 'Tỷ lệ thu tiền',
    remaining: 'Còn phải thu',
    stage: 'Trạng thái doanh thu',
    amount: 'Doanh thu thực tế',
    forecast: 'Dự kiến ban đầu',
    variance: 'Chênh lệch so với dự kiến',
    setStageForMonth: 'Chuyển trạng thái cả tháng',
    guide: 'Nhập doanh thu theo tháng · Bấm trạng thái để cập nhật tiến độ',
    guideFlow: 'Dự kiến → Đối soát → Xuất hóa đơn → Đã thu tiền',
    searchPlaceholder: 'Tìm khách hàng…',
    /** Biểu đồ doanh thu trống: mọi tháng đều bằng 0 với năm/bộ lọc đang chọn. */
    chartEmpty: (year: number) => `Chưa có doanh thu năm ${year}`,
    chartEmptyFiltered: (year: number) => `Không có doanh thu năm ${year} khớp bộ lọc`,
    chartEmptyHint: 'Nhập từ file Excel hoặc thêm từng dòng doanh thu để biểu đồ có số liệu.',
    chartEmptyFilteredHint: 'Thử nới hoặc xóa bộ lọc ở thanh trên.',
    manualAnchor: 'mốc sửa tay',
    forecastChartEmpty: (year: number) => `Chưa có số liệu dự báo năm ${year}`,
    forecastChartEmptyHint:
      'Dự báo cộng doanh thu theo hợp đồng, cơ hội đang mở và chỉ tiêu KPI — năm này chưa có mục nào.',
    kpiChartEmpty: (year: number) => `Chưa có chỉ tiêu hay doanh thu ghi nhận năm ${year}`,
    kpiChartEmptyHint:
      'Đặt chỉ tiêu theo tháng ở bảng bên dưới, hoặc nhập doanh thu Mới / Mở rộng.',
    baseChartEmpty: (year: number) => `Chưa có doanh thu Nền năm ${year} hay năm trước để so sánh`,
    targetReached: 'Đạt chỉ tiêu',
  },
  /** Giai đoạn của một khoản doanh thu — chuyển tiếp, không cộng dồn thành nhiều khoản. */
  revenueStage: {
    forecast: 'Dự kiến',
    reconciled: 'Đã đối soát',
    invoiced: 'Đã xuất hóa đơn',
    paid: 'Đã thanh toán',
  } as Record<string, string>,
  revenueStageShort: {
    forecast: 'Dự kiến',
    reconciled: 'Đối soát',
    invoiced: 'Đã XHĐ',
    paid: 'Đã TT',
  } as Record<string, string>,
  /** Tổng lũy kế theo phễu: đã thanh toán thì đương nhiên đã đối soát và đã XHĐ. */
  revenueFunnel: {
    amount: 'Tổng doanh thu',
    reconciled: 'Đã đối soát',
    invoiced: 'Đã xuất hóa đơn',
    paid: 'Đã thu tiền',
  } as Record<string, string>,
  /** Chú thích ngắn cho KPI lũy kế — giải thích một khoản "đã XHĐ" cũng tính cả khoản đã thu tiền. */
  revenueFunnelHint: {
    reconciled: 'Bao gồm các khoản đã chuyển sang các bước sau đối soát.',
    invoiced: 'Bao gồm các khoản đã xuất hóa đơn hoặc đã thanh toán.',
  } as Record<string, string>,
  revenueGroup: {
    new: 'Mới',
    expansion: 'Mở rộng',
    base: 'Nền',
  } as Record<string, string>,
  revenueView: {
    total: 'Doanh thu tổng',
    new: 'Mới + Mở rộng',
    base: 'Doanh thu nền',
  },
  contractKind: {
    new: 'Mới',
    expansion: 'Mở rộng',
  } as Record<string, string>,
  contractTerm: {
    long: 'Lâu dài',
    short: 'Ngắn hạn',
    trial: 'Dùng thử',
    other: 'Khác',
  } as Record<string, string>,
  serviceStatus: {
    using: 'Đang sử dụng',
    pending: 'Chờ triển khai',
    paused: 'Tạm dừng',
    stopped: 'Đã ngừng',
  } as Record<string, string>,
  service: {
    name: 'Tên dịch vụ',
    code: 'Mã dịch vụ',
    category: 'Nhóm dịch vụ',
    unit: 'Đơn vị tính',
    defaultPrice: 'Đơn giá tham khảo',
    active: 'Đang cung cấp',
    newService: 'Thêm dịch vụ',
    manage: 'Quản lý dịch vụ',
    noServices: 'Chưa có dịch vụ nào trong danh mục.',
    inUse: 'đang dùng',
  },
  buyingRole: {
    decision_maker: 'Người quyết định',
    economic_buyer: 'Người duyệt chi',
    influencer: 'Người ảnh hưởng',
    technical: 'Kỹ thuật',
    procurement: 'Mua hàng',
    finance: 'Tài chính',
    legal: 'Pháp chế',
    user: 'Người dùng cuối',
    other: 'Khác',
  } as Record<string, string>,
  relationship: {
    excellent: 'Rất tốt',
    good: 'Tốt',
    normal: 'Bình thường',
    new: 'Chưa tiếp cận',
    difficult: 'Không thuận lợi',
  } as Record<string, string>,
  board: {
    newBoard: 'Tạo luồng việc',
    boardName: 'Tên luồng việc',
    addList: 'Thêm cột',
    listName: 'Tên cột',
    addCard: 'Thêm thẻ',
    cardTitle: 'Tiêu đề thẻ',
    archived: 'Đã lưu trữ',
    archive: 'Lưu trữ',
    unarchive: 'Bỏ lưu trữ',
    linkedCustomer: 'Khách hàng liên quan',
    noBoards: 'Chưa có luồng việc nào. Tạo luồng việc đầu tiên để bắt đầu.',
  },
  card: {
    description: 'Mô tả',
    descriptionPlaceholder: 'Thêm mô tả chi tiết hơn…',
    startDate: 'Ngày bắt đầu',
    dueDate: 'Hạn hoàn thành',
    priority: 'Mức độ ưu tiên',
    customer: 'Khách hàng',
    deal: 'Cơ hội bán hàng',
    labels: 'Nhãn',
    checklist: 'Việc cần làm',
    addChecklistItem: 'Thêm mục',
    markDone: 'Đánh dấu hoàn thành',
    markUndone: 'Bỏ đánh dấu hoàn thành',
    addReminder: 'Thêm nhắc hẹn',
    deleteCard: 'Xóa thẻ',
    inList: 'trong danh sách',
    assignee: 'Người phụ trách',
    unassigned: 'Chưa giao',
    mine: 'Việc của tôi',
  },

  /**
   * Vòng đời công việc (v16).
   *
   * `waiting_customer` và `blocked` là lý do tồn tại của danh sách này: việc đang
   * chờ bên ngoài không phải việc bị bỏ quên, và phân biệt được mới biết nhắc ai.
   */
  cardStatus: {
    todo: 'Chưa bắt đầu',
    doing: 'Đang làm',
    waiting_customer: 'Chờ khách phản hồi',
    blocked: 'Bị chặn',
    review: 'Chờ duyệt',
    done: 'Hoàn thành',
  } as Record<string, string>,

  projectStatus: {
    planning: 'Đang lập kế hoạch',
    active: 'Đang triển khai',
    on_hold: 'Tạm dừng',
    done: 'Đã hoàn thành',
    cancelled: 'Đã hủy',
  } as Record<string, string>,

  /** Sức khỏe dự án — tính khi đọc, không bao giờ lưu (xem projectService.ts). */
  projectHealth: {
    unknown: 'Chưa đủ dữ liệu',
    green: 'Đúng kế hoạch',
    amber: 'Cần theo dõi',
    red: 'Có rủi ro',
  } as Record<string, string>,

  /** Sổ rủi ro của dự án (v26) — một bảng cho bốn loại. */
  riskKind: {
    risk: 'Rủi ro',
    issue: 'Vấn đề',
    change: 'Đề nghị thay đổi',
    decision: 'Quyết định',
  } as Record<string, string>,

  riskSeverity: {
    low: 'Thấp',
    medium: 'Trung bình',
    high: 'Cao',
  } as Record<string, string>,

  riskStatus: {
    open: 'Đang mở',
    mitigating: 'Đang xử lý',
    closed: 'Đã đóng',
  } as Record<string, string>,

  /** Hai mô hình quản lý triển khai của đặc tả 6.2. */
  deliveryModel: {
    A: 'Mô hình A — luồng việc riêng của dự án',
    B: 'Mô hình B — luồng triển khai chung',
  } as Record<string, string>,

  /** Trạng thái mốc của một giai đoạn — suy ra khi đọc. */
  milestoneState: {
    none: 'Chưa đặt mốc',
    done: 'Đã xong',
    overdue: 'Trễ hạn',
    due_soon: 'Sắp đến hạn',
    on_track: 'Đúng tiến độ',
  } as Record<string, string>,

  nudgeChannel: {
    zalo: 'Zalo',
    email: 'Email',
    call: 'Gọi điện',
    meeting: 'Gặp mặt',
    other: 'Khác',
  } as Record<string, string>,

  /** Loại tổ chức trong sổ danh bạ — chỉ `customer` nằm trong pipeline CRM. */
  orgKind: {
    own: 'Công ty tôi',
    customer: 'Khách hàng',
    partner: 'Đối tác',
    vendor: 'Nhà cung cấp',
  } as Record<string, string>,
  customer: {
    owner: 'Người phụ trách',
    ownerHint:
      'Quyết định ai nhìn thấy hồ sơ này: người phụ trách và cấp trên của họ. Đổi ô này là bàn giao.',

    newCustomer: 'Thêm khách hàng',
    name: 'Tên công ty',
    taxCode: 'Mã số thuế',
    industry: 'Ngành nghề',
    address: 'Địa chỉ',
    website: 'Website',
    phone: 'Điện thoại',
    email: 'Email',
    status: 'Trạng thái',
    active: 'Đang hợp tác',
    inactive: 'Ngừng hợp tác',
    notes: 'Ghi chú',
    contacts: 'Người liên hệ',
    info: 'Thông tin',
    deals: 'Cơ hội',
    interactions: 'Lịch sử tương tác',
    tasks: 'Công việc',
    totalWon: 'Đã chốt',
    openPipeline: 'Đang theo đuổi',
    noCustomers: 'Chưa có khách hàng nào.',
    shortName: 'Tên viết tắt',
    size: 'Quy mô',
    source: 'Nguồn',
    duplicateWarning: 'Có thể trùng với khách hàng đã có:',
    duplicateHint: 'Tên hoặc website tương tự vẫn có thể lưu; mã số thuế trùng sẽ bị chặn.',
    revenue: 'Doanh thu',
  },
  contact: {
    fullName: 'Họ và tên',
    title: 'Chức vụ',
    primary: 'Liên hệ chính',
    zalo: 'Zalo',
    addContact: 'Thêm người liên hệ',
  },
  deal: {
    ownerHint: 'Cơ hội hiện ra với người phụ trách và cấp trên của họ. Mặc định là người tạo.',

    newDeal: 'Thêm cơ hội',
    title: 'Tên cơ hội',
    value: 'Giá trị (VNĐ)',
    expectedClose: 'Dự kiến chốt',
    lostReason: 'Lý do thất bại',
    stage: 'Giai đoạn',
    notes: 'Ghi chú',
    noDeals: 'Chưa có cơ hội nào.',
  },
  contract: {
    newContract: 'Thêm hợp đồng',
    name: 'Tên hợp đồng',
    number: 'Số hợp đồng',
    relatedDeal: 'Cơ hội liên quan',
    paymentTerms: 'Điều khoản thanh toán',
    signDate: 'Ngày ký',
    startDate: 'Ngày bắt đầu',
    endDate: 'Ngày kết thúc',
  },
  quotation: {
    newQuotation: 'Thêm báo giá',
    code: 'Mã báo giá',
    quoteDate: 'Ngày báo giá',
    validUntil: 'Hiệu lực đến',
    versionHint: 'Báo giá mới của cùng cơ hội sẽ tự tăng phiên bản',
  },
  interaction: {
    newInteraction: 'Ghi nhận tương tác',
    occurredAt: 'Thời điểm',
    summary: 'Nội dung',
    relatedContact: 'Người liên hệ',
    relatedDeal: 'Cơ hội liên quan',
    noInteractions: 'Chưa có tương tác nào được ghi nhận.',
  },
  reminder: {
    reminders: 'Nhắc hẹn',
    newReminder: 'Tạo nhắc hẹn',
    dueAt: 'Thời điểm nhắc',
    note: 'Ghi chú',
    noReminders: 'Không có nhắc hẹn nào sắp tới.',
    markDone: 'Đánh dấu đã xong',
  },
  calendar: {
    month: 'Tháng',
    week: 'Tuần',
    day: 'Ngày',
    list: 'Danh sách',
    /** Chu giai — mo ta tung nguon su kien dang hien tren lich. */
    legendTasks: 'Công việc (màu theo mức ưu tiên)',
    legendNextAction: 'Việc tiếp theo của cơ hội',
    legendDealClose: 'Cơ hội — dự kiến chốt',
    legendContractEnd: 'Hợp đồng — ngày hết hạn',
    moreEvents: 'lịch khác',
    /** Nhan loai cho tung nguon su kien. */
    sourceCard: 'Công việc',
    sourceReminder: 'Nhắc hẹn',
    sourceNextAction: 'Việc tiếp theo',
    sourceDealClose: 'Cơ hội — dự kiến chốt',
    sourceContractEnd: 'Hợp đồng — hết hạn',
    /** Ngan keo chi tiet. */
    openCard: 'Mở thẻ công việc',
    openDeal: 'Mở cơ hội',
    openContract: 'Mở danh sách hợp đồng',
    derivedNote: 'Lịch này sinh ra từ dữ liệu khác — sửa tại chính nguồn của nó.',
    noSource: 'Nhắc hẹn này không gắn với thẻ nào.',
    fieldType: 'Loại',
    fieldTime: 'Thời gian',
    fieldDate: 'Ngày',
    fieldRelated: 'Liên quan',
    allDay: 'Cả ngày',
    emptyDay: 'Không có lịch trong ngày này.',
    /** Tao / sua lich ca nhan. */
    create: 'Tạo lịch',
    newEvent: 'Tạo lịch mới',
    editEvent: 'Sửa lịch',
    quickCreate: 'TẠO LỊCH',
    moreDetail: 'Thêm chi tiết',
    fieldTitle: 'Tiêu đề',
    fieldStart: 'Bắt đầu',
    fieldEnd: 'Kết thúc',
    fieldLocation: 'Địa điểm',
    fieldDescription: 'Mô tả',
    fieldReminder: 'Nhắc lịch',
    fieldStatus: 'Trạng thái',
    noReminder: 'Không nhắc',
    minutesBefore: 'phút trước',
    hoursBefore: 'giờ trước',
    dayBefore: '1 ngày trước',
    conflictTitle: 'Thời gian này đang có lịch:',
    conflictKeep: 'Vẫn lưu',
    created: 'Đã tạo lịch',
    updated: 'Đã cập nhật lịch',
    deleted: 'Đã xóa lịch',
    completed: 'Đã hoàn thành',
    confirmDelete: 'Bạn có chắc muốn xóa lịch này?',
  },
  /** Loai lich ca nhan (bang calendar_events). */
  calendarType: {
    task: 'Công việc',
    meeting: 'Cuộc họp',
    call: 'Cuộc gọi',
    reminder: 'Nhắc hẹn',
    appointment: 'Lịch hẹn',
    deadline: 'Deadline',
    other: 'Khác',
  } as Record<CalEventType, string>,
  calendarStatus: {
    pending: 'Chưa hoàn thành',
    done: 'Hoàn thành',
    cancelled: 'Đã hủy',
  } as Record<CalEventStatus, string>,
  timeline: {
    groupByBoard: 'Theo luồng việc',
    groupByCustomer: 'Theo khách hàng',
    zoomWeek: 'Tuần',
    zoomMonth: 'Tháng',
    zoomQuarter: 'Quý',
    unscheduled: 'Chưa xếp lịch',
    noItems: 'Chưa có công việc nào có ngày bắt đầu hoặc hạn hoàn thành.',
  },
  table: {
    showing: 'Hiển thị',
    tasks: 'công việc',
    filterText: 'Lọc theo tên…',
    status: 'Trạng thái',
  },
  reports: {
    thisMonth: 'Tháng này',
    thisQuarter: 'Quý này',
    sixMonths: '6 tháng',
    custom: 'Tùy chọn',
    completedByWeek: 'Công việc hoàn thành theo tuần',
    openByPriority: 'Công việc đang mở theo ưu tiên',
    pipelineByStage: 'Giá trị pipeline theo giai đoạn',
    wonByMonth: 'Doanh thu chốt thành công theo tháng',
    interactionsByType: 'Tương tác theo loại',
    topCustomers: 'Khách hàng đóng góp nhiều nhất',
    winRate: 'Tỷ lệ thành công',
    openPipeline: 'Pipeline đang mở',
    dueThisWeek: 'Đến hạn tuần này',
  },
  /* Trang Huong dan su dung (1.40.0). Noi dung tung bai nam trong
     client/src/content/guide/*.md, o day chi la chu cua khung trang. */
  guide: {
    pageDescription:
      'Tra cứu cách dùng từng màn hình. Gõ không dấu cũng tìm được; ảnh minh hoạ chụp ở chế độ tối.',
    searchPlaceholder: 'Tìm trong hướng dẫn…',
    clearSearch: 'Xóa ô tìm',
    resultsTitle: 'Kết quả tìm',
    matchCount: (n: number) => `${n} bài khớp`,
    noMatch: (term: string) => `Không có bài nào khớp “${term}”.`,
    noMatchHint: 'Thử một từ khác, hoặc gõ tên nút bạn đang nhìn thấy trên màn hình.',
    openHelp: 'Hướng dẫn cho màn hình này',
  },

  settings: {
    pageTitle: 'Cài đặt',
    pageSubtitle: 'Cấu hình nhãn, chấm điểm cơ hội, trợ lý AI và dữ liệu hệ thống',
    tabLabels: 'Nhãn',
    tabPicklists: 'Danh mục',
    tabPipeline: 'Giai đoạn bán hàng',
    tabProfile: 'Hồ sơ cấu hình',
    tabScoring: 'Chấm điểm cơ hội',
    tabHandover: 'Bàn giao',
    tabDelivery: 'Triển khai',
    tabTaskFlow: 'Quy trình công việc',
    tabAi: 'Trợ lý AI',
    tabTelegram: 'Telegram',
    tabData: 'Dữ liệu & sao lưu',
    tabShares: 'Liên kết chia sẻ',
    tabAccount: 'Tài khoản',
    groupOrg: 'Tổ chức',
    groupProcess: 'Quy trình',
    groupIntegration: 'Kết nối',
    groupData: 'Dữ liệu',
    groupSystem: 'Hệ thống',
    tabEmail: 'Email',
    tabUsers: 'Người dùng',
    tabAbout: 'Giới thiệu',
    scoringTitle: 'Chấm điểm cơ hội (Có thật không + Lợi thế)',
    backup: 'Sao lưu & xuất dữ liệu',
    backupChoiceHint:
      'Chọn tải bản sao lưu về máy hoặc gửi trực tiếp vào nhóm Telegram. Hai nút này chỉ sao lưu cơ sở dữ liệu, không gồm tệp tải lên — tệp được sao lưu bằng mục Google Drive bên dưới.',
    backupDownload: 'Tải về máy',
    backupSendTelegram: 'Gửi qua Telegram',
    backupTelegramNotReady: 'Chưa cấu hình Telegram (xem tab Telegram) để gửi sao lưu',
    backupList: 'Các bản sao lưu',
    exportJson: 'Xuất dữ liệu JSON',
    exportCsv: 'Xuất CSV (mở bằng Excel)',
    manageLabels: 'Quản lý nhãn',
    labelName: 'Tên nhãn',
    dataLocation: 'Dữ liệu được lưu tại server/data/app.db',
    sampleData: 'Dữ liệu mẫu',
  },
  /** Quản lý nhãn 2 cấp (BRD Nhãn v1.2). */
  labels: {
    group: 'Nhóm nhãn',
    newGroup: 'Nhóm mới',
    newLabel: 'Nhãn mới',
    inGroup: 'Thuộc nhóm',
    name: 'Tên nhãn',
    color: 'Màu',
    description: 'Mô tả',
    scope: 'Áp dụng cho',
    scopeAll: 'Mọi đối tượng',
    status: 'Trạng thái',
    active: 'Đang dùng',
    inactive: 'Vô hiệu hóa',
    used: 'bản ghi',
    usedNone: 'chưa dùng',
    searchPlaceholder: 'Tìm nhãn…',
    noResults: 'Không có nhãn nào khớp.',
    emptyForScope: 'Chưa có nhãn nào dùng được ở đây.',
    empty: 'Chưa có nhãn nào. Tạo một nhóm rồi thêm nhãn con vào đó.',
    addChild: 'Thêm nhãn vào nhóm này',
    moveTo: 'Chuyển sang nhóm',
    merge: 'Gộp vào nhãn khác',
    mergeInto: 'Gộp vào',
    mergeHint: 'Mọi bản ghi đang dùng nhãn này sẽ chuyển sang nhãn đích, nhãn này bị xóa.',
    viewRecords: 'Xem bản ghi đang dùng',
    deleteUsed: 'Nhãn đang được dùng',
    deleteUsedBody: (n: number) =>
      `Nhãn này đang gắn ở ${n} bản ghi. Nên vô hiệu hóa thay vì xóa — dữ liệu cũ vẫn giữ được nhãn.`,
    deleteAnyway: 'Gỡ khỏi tất cả rồi xóa',
    deactivate: 'Vô hiệu hóa',
    duplicate: 'Trong nhóm này đã có nhãn cùng tên (không phân biệt dấu và chữ hoa/thường).',
    conflictTitle: 'Trùng với trường nghiệp vụ',
    conflictBody: (field: string, value: string) =>
      `Tên nhãn trùng với ${field}: “${value}”. Nên lọc theo trường đó thay vì tạo nhãn — nếu không, số liệu theo trường và theo nhãn sẽ lệch nhau.`,
    createAnyway: 'Vẫn tạo nhãn',
    systemGroupHint: 'Nhóm mặc định cho nhãn cũ và nhãn tạo nhanh.',
    filterAnd: 'VÀ',
    filterOr: 'HOẶC',
    filterMode: 'Cách ghép nhiều nhãn',
    filterAndHint: 'Bản ghi phải có tất cả nhãn đã chọn',
    filterOrHint: 'Bản ghi có ít nhất một nhãn đã chọn',
  },
  labelEntity: {
    card: 'Công việc',
    customer: 'Khách hàng',
    deal: 'Cơ hội',
    contact: 'Người liên hệ',
    contract: 'Hợp đồng',
  } as Record<'card' | 'customer' | 'deal' | 'contact' | 'contract', string>,
  search: {
    placeholder: 'Tìm thẻ, khách hàng, cơ hội…',
    hint: 'Nhấn Ctrl+K để tìm kiếm',
    noResults: 'Không tìm thấy kết quả nào.',
    cards: 'Thẻ công việc',
    customers: 'Khách hàng',
    deals: 'Cơ hội',
  },
  tasksWorkspace: {
    scopeNav: 'Điều hướng công việc',
    savedViews: 'Chế độ xem đã lưu',
    noSavedViews: 'Chưa có chế độ xem đã lưu.',
    saveCurrentView: 'Lưu chế độ xem hiện tại…',
    deleteSavedView: 'Xóa chế độ xem',
    sharedView: 'Chia sẻ với đội',
    boards: 'Luồng việc',
    boardsTitle: 'Danh sách công việc',
    noBoards: 'Chưa có luồng việc nào.',
    selectTask: 'Chọn',
    deselectTask: 'Bỏ chọn',
    markDone: 'Đánh dấu hoàn thành',
    markUndone: 'Đánh dấu chưa hoàn thành',
    watch: 'Theo dõi',
    unwatch: 'Bỏ theo dõi',
    watchHint: 'Theo dõi để nhận thông báo khi việc này thay đổi',
    watchingHint:
      'Bạn đang theo dõi việc này và sẽ nhận thông báo khi nó thay đổi. Bấm để bỏ theo dõi.',
  },
  /* Khung chi tiet neo + menu chuot phai tren dong/the cong viec (components/tasks). */
  tasksInspector: {
    title: 'Chi tiết công việc',
    keyboardHint:
      'Mũi tên lên/xuống để chuyển dòng, Space để mở hoặc đóng khung chi tiết, Shift+F10 để mở menu thao tác',
    open: 'Mở',
    openInPane: 'Mở trong khung chi tiết',
    complete: 'Hoàn thành',
    uncomplete: 'Bỏ hoàn thành',
    priority: 'Ưu tiên',
    due: 'Đổi hạn',
    dueToday: 'Hôm nay',
    dueTomorrow: 'Ngày mai',
    dueNextWeek: 'Tuần sau',
    dueNone: 'Bỏ hạn',
    remove: 'Xóa công việc',
    removed: (title: string, subtasks: number) =>
      subtasks > 0 ? `Đã xóa “${title}” và ${subtasks} việc con` : `Đã xóa “${title}”`,
  },
  /* Thanh tren kieu macOS-hybrid: nut "Tạo", menu "…" va nhom Lệnh trong Ctrl/⌘+K. */
  toolbar: {
    create: 'Tạo',
    quickCreate: 'Tạo nhanh',
    more: 'Thêm công cụ',
    moreTitle: 'Công cụ',
    music: 'Nhạc',
    lock: 'Khóa màn hình',
    commands: 'Lệnh',
    changeTheme: 'Đổi giao diện…',
    currentTheme: 'Đang dùng',
  },
  /* Menu chuot phai (components/common/ContextMenu.tsx) tren dong khach hang va the co hoi. */
  contextMenu: {
    actionsFor: (name: string) => `Thao tác cho ${name}`,
    quickView: 'Xem nhanh',
    openProfile: 'Mở hồ sơ',
    openDetail: 'Mở chi tiết',
    copyLink: 'Sao chép liên kết',
    linkCopied: 'Đã sao chép liên kết',
    copyFailed: 'Không sao chép được liên kết',
    moveStage: 'Chuyển giai đoạn',
    call: 'Gọi điện',
    edit: 'Chỉnh sửa',
    deleteCustomer: 'Xóa khách hàng',
  },
  /* Khung xem nhanh neo canh danh sach (components/common/InspectorPane.tsx). */
  inspector: {
    keyboardHint: 'Mũi tên lên/xuống để chuyển dòng, Space để mở hoặc đóng xem nhanh',
  },
  /* Lenh theo ngu canh trong Ctrl/⌘+K (components/common/paletteContext.ts). */
  paletteContext: {
    groupTitle: (name: string) => `Thao tác với «${name}»`,
    createTask: (name: string) => `Tạo việc cho «${name}»`,
    askAssistant: (name: string) => `Hỏi trợ lý AI về «${name}»`,
    hintCreateTask: 'tạo việc',
    hintAskAssistant: 'hỏi AI',
    customerPrompt: (name: string) =>
      `Tóm tắt tình hình khách hàng «${name}»: cơ hội, việc đang mở, rủi ro cần lưu ý.`,
    dealPrompt: (name: string) =>
      `Đánh giá cơ hội «${name}»: khả năng chốt, việc đang mở, rủi ro và bước tiếp theo.`,
    showInspector: 'Hiện khung chi tiết',
    hideInspector: 'Ẩn khung chi tiết',
  },
  /* Khung chi tiet co hoi tren bang Kanban (components/crm/DealInspector.tsx). */
  pipelineInspector: {
    openInPane: 'Mở trong khung chi tiết',
    openFullPage: 'Mở trang đầy đủ',
    nextStage: 'Chuyển sang giai đoạn kế tiếp',
    createNextTask: 'Tạo việc tiếp theo',
    markLost: 'Đánh dấu thua',
    keyboardHint:
      'Space để mở hoặc đóng khung chi tiết, mũi tên lên/xuống để chuyển thẻ, Enter để nhấc thẻ kéo',
    value: 'Giá trị',
    probability: 'Xác suất',
    stage: 'Giai đoạn',
    owner: 'Người phụ trách',
    noOwner: 'Chưa giao',
    expectedClose: 'Dự kiến chốt',
    customer: 'Khách hàng',
    contact: 'Liên hệ',
    signals: 'Cảnh báo',
    nextAction: 'Việc kế tiếp',
    noNextAction: 'Chưa có việc kế tiếp',
    openTasks: 'Công việc đang mở',
    noOpenTasks: 'Chưa có công việc nào đang mở',
    moreTasks: (count: number) => `và ${count} việc khác`,
    tasksError: 'Không tải được công việc',
    daysInStage: (days: number) => `${days} ngày ở giai đoạn này`,
  },
};

export const PRIORITY_ORDER: Priority[] = ['urgent', 'high', 'medium', 'low'];
export const STAGE_ORDER: Stage[] = [
  'lead',
  'approaching',
  'discussing',
  'poc',
  'quoted',
  'negotiating',
  'won',
  'lost',
];
export const OPEN_STAGES: Stage[] = STAGE_ORDER.filter((s) => s !== 'won' && s !== 'lost');

export const LOST_REASON_ORDER = [
  'price',
  'competitor',
  'no_budget',
  'project_stopped',
  'solution_mismatch',
  'requirement_unmet',
  'no_contact',
  'bad_timing',
  'self_build',
  'other',
];

export const CONTRACT_STATUS_ORDER = ['draft', 'signing', 'active', 'expired', 'terminated'];
export const QUOTATION_STATUS_ORDER = [
  'draft',
  'sent',
  'reviewing',
  'revision',
  'accepted',
  'rejected',
];
export const DOC_TYPE_ORDER = [
  'proposal',
  'quotation',
  'contract',
  'nda',
  'meeting_minute',
  'requirement',
  'profile',
  'other',
];
export const REVENUE_STAGE_ORDER: RevenueStage[] = ['forecast', 'reconciled', 'invoiced', 'paid'];
export const CONTRACT_KIND_ORDER: ContractKind[] = ['new', 'expansion'];
export const CONTRACT_TERM_ORDER: ContractTerm[] = ['long', 'short', 'trial', 'other'];
export const SERVICE_STATUS_ORDER: ServiceStatus[] = ['using', 'pending', 'paused', 'stopped'];

/** Màu tình trạng dịch vụ — dùng chung bảng doanh thu và hồ sơ khách hàng. */
export const SERVICE_STATUS_COLORS: Record<ServiceStatus, string> = {
  using: '#0ca30c',
  pending: '#579dff',
  paused: '#eda100',
  stopped: '#8590a2',
};

/**
 * Màu 4 giai đoạn doanh thu: cùng sắc xanh đậm dần theo vòng đời tiền
 * (dự kiến → đối soát → xuất hóa đơn), riêng "đã thanh toán" dùng xanh lá kết quả.
 */
/** Nhóm doanh thu: Mới / Mở rộng là 12 tháng đầu, sau đó chuyển sang Nền. */
export const REVENUE_GROUP_ORDER: RevenueGroup[] = ['new', 'expansion', 'base'];
export const REVENUE_GROUP_COLORS: Record<RevenueGroup, string> = {
  /* Đã chạy bộ kiểm palette (CVD, độ sáng, tương phản) cho cả nền sáng và tối. */
  new: '#2a9d8f',
  expansion: '#c2852f',
  base: '#5a6fb0',
};

export const REVENUE_STAGE_COLORS: Record<RevenueStage, string> = {
  forecast: '#9ec5f4',
  reconciled: '#3987e5',
  invoiced: '#7c6fd6',
  paid: '#0ca30c',
};

/** Nền nhạt của ô doanh thu theo giai đoạn — đủ tương phản để đọc chữ đen. */
export const REVENUE_STAGE_TINTS: Record<RevenueStage, string> = {
  forecast: 'transparent',
  reconciled: 'rgba(57, 135, 229, 0.12)',
  invoiced: 'rgba(124, 111, 214, 0.16)',
  paid: 'rgba(12, 163, 12, 0.16)',
};

export const ACCOUNT_SIZES = ['SME', 'Mid-market', 'Enterprise'];
export const ACCOUNT_SOURCES = [
  'Giới thiệu',
  'Sự kiện / Hội chợ',
  'LinkedIn',
  'Website',
  'Gọi lạnh',
  'Đối tác',
  'Khác',
];
/** Gợi ý hành động tiếp theo (FR-OPP-05). */
export const NEXT_ACTIONS = [
  'Gọi khách hàng',
  'Gửi báo giá',
  'Gửi proposal',
  'Hẹn meeting',
  'Theo dõi lại',
  'Chỉnh báo giá',
  'Gửi hợp đồng',
];

/**
 * Bang mau muc uu tien — da kiem dinh CVD (all-pairs, nen trang):
 * CVD ΔE nho nhat 9.1, normal-vision 22.9. Luon di kem nhan chu, khong dua vao mau don doc.
 */
/**
 * Mau nhan trang thai — dung cho ColorBadge (tu chon muc den/trang cho du tuong phan).
 * Truoc day ba trang khai bao rieng ba ban sao gan giong nhau, sua mot cho la lech.
 */
export const ACCOUNT_STATUS_COLORS: Record<string, string> = {
  prospect: '#579dff',
  customer: '#0ca30c',
  inactive: '#8590a2',
};

export const CONTRACT_STATUS_COLORS: Record<string, string> = {
  draft: '#8590a2',
  signing: '#579dff',
  active: '#0ca30c',
  expired: '#eda100',
  terminated: '#d03b3b',
};

export const QUOTATION_STATUS_COLORS: Record<string, string> = {
  draft: '#8590a2',
  sent: '#579dff',
  reviewing: '#6cc3e0',
  revision: '#eda100',
  accepted: '#0ca30c',
  rejected: '#d03b3b',
};

export const PRIORITY_COLORS: Record<Priority, string> = {
  urgent: '#d03b3b',
  high: '#eda100',
  /* Truoc day la '#2a78d6'. Mau do roi dung vao dai chet: voi muc den chi dat
     4,46:1 va voi muc trang 4,42:1 — khong lua chon nao qua duoc 4,5:1, nen huy
     hieu "Trung binh" truot AA (axe bat duoc sau khi bat tag WCAG 2.2).
     Da ha do sang tu 50,2% xuong 48,7% va giu nguyen tong mau 212,8 do lan do
     bao hoa 68%, nen phan kiem dinh mu mau cua bang mau khong bi anh huong.
     Gio dat 4,67:1 voi muc trang. */
  medium: '#2874d0',
  low: '#1baf7a',
};

/** Giai doan ban hang: 3 buoc dang mo dung thang mau xanh dam dan, chot dung mau trang thai. */
export const STAGE_COLORS: Record<Stage, string> = {
  lead: '#cde2fb',
  approaching: '#9ec5f4',
  discussing: '#6da7ec',
  /* Chen giữa 'discussing' và 'quoted' trên cùng một dải xanh — thang màu phải
     đọc được như một tiến trình, không phải một bảng màu ngẫu nhiên. */
  poc: '#4f95e8',
  quoted: '#3987e5',
  negotiating: '#1c5cab',
  won: '#0ca30c',
  lost: '#d03b3b',
};

/** Màu giai đoạn chưa đặt màu (giai đoạn tự thêm ở Cài đặt → Giai đoạn bán hàng). */
export const STAGE_FALLBACK_COLOR = '#8590a2';

/** Mau bieu do mot chuoi so lieu (truc mang danh tinh, khong phai mau). */
export const CHART_PRIMARY = '#2a78d6';

/** Cac o mau phan loai theo thu tu co dinh — da kiem dinh cho 5 slot dau. */
export const CATEGORICAL_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4'];

/* `CHART_INK` da bi bo: mau luoi/truc/nhan cua recharts nay dat bang token trong
   index.css (khoi `.recharts-*`) de doi theo tung theme. */

/** Cơ hội bị điều kiện còn thiếu chặn khỏi dự báo doanh thu. */
export const VETO_BADGE_COLOR = '#e04b3a';

/** Doi thu da tham gia soan tieu chi — canh bao muc vua trong hoi dong mua hang. */
export const SHAPED_REQUIREMENTS_COLOR = '#e8a33d';
