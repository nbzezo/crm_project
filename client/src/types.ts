import type {
  CardFlow,
  CardFlowStep,
  CardStatus,
  ContractKind,
  ContractTerm,
  InteractionType,
  LabelEntity,
  NudgeChannel,
  OrgKind,
  Priority,
  DeliveryModel,
  ProjectHealth,
  ProjectStatus,
  RevenueStage,
  RiskKind,
  RiskSeverity,
  RiskStatus,
  ServiceStatus,
  Stage,
} from '@workflow/contracts';

export type {
  CardFlow,
  CardFlowStep,
  CardStatus,
  ContractKind,
  ContractTerm,
  DeliveryModel,
  InteractionType,
  LabelEntity,
  NudgeChannel,
  OrgKind,
  Priority,
  ProjectHealth,
  ProjectStatus,
  RevenueStage,
  RiskKind,
  RiskSeverity,
  RiskStatus,
  ServiceStatus,
  Stage,
};

/** Loại đối tượng gắn nhãn được (FR-TAG-30). */

/**
 * Nhãn — tối đa 2 cấp: `parent_id = null` là nhãn cha (nhóm, không gắn trực tiếp
 * vào bản ghi, BR-TAG-13); `parent_id` khác null là nhãn con, đơn vị được gắn.
 */
export interface Label {
  id: number;
  name: string;
  color: string;
  parent_id?: number | null;
  description?: string;
  status?: 'active' | 'inactive';
  /** JSON gốc; dùng `scope_list` cho tiện. */
  scope?: string;
  scope_list?: LabelEntity[];
  is_starred?: number;
  position?: number;
  is_system?: number;
  group_name?: string | null;
  used_count?: number;
  used_by_type?: Record<string, number>;
}

/** Một nhóm nhãn kèm các nhãn con — dùng cho màn Quản lý nhãn (`?tree=1`). */
export interface LabelGroup extends Label {
  children: Label[];
}

export interface LabelRecord {
  entity_type: LabelEntity;
  id: number;
  title: string;
}

/** Kết quả kiểm tra tên nhãn trước khi lưu (FR-TAG-39). */
export interface LabelNameCheck {
  duplicate: boolean;
  conflict: { field: string; value: string } | null;
}

export interface Board {
  id: number;
  name: string;
  color: string;
  background: string;
  is_starred: number;
  customer_id: number | null;
  customer_name?: string | null;
  project_id?: number | null;
  project_name?: string | null;
  is_archived: number;
  card_count?: number;
  created_at: string;
  updated_at: string;
}

export interface List {
  id: number;
  name: string;
  position: number;
  is_collapsed: number;
  /**
   * Cột này **nghĩa là** trạng thái nào (v19); `null` = cột không mang nghĩa vòng đời.
   *
   * Kéo thẻ vào cột có ánh xạ sẽ đặt `card.status`, và đổi `status` sẽ kéo thẻ
   * sang cột tương ứng. Cột không ánh xạ ("Kho ý tưởng", "Theo khách"…) vẫn dùng
   * bình thường để xếp thẻ mà không đụng đến vòng đời — đó là chỗ giữ được tự do
   * bố cục kiểu Trello trong khi vòng đời chỉ có một nguồn sự thật.
   */
  status_mapping: string | null;
  cards: Card[];
}

export interface Card {
  id: number;
  list_id: number;
  title: string;
  description?: string;
  position: number;
  start_date: string | null;
  due_date: string | null;
  priority: Priority;
  customer_id: number | null;
  customer_name?: string | null;
  contact_id?: number | null;
  contact_name?: string | null;
  deal_id: number | null;
  deal_title?: string | null;
  contract_id?: number | null;
  contract_name?: string | null;
  quotation_id?: number | null;
  quotation_code?: string | null;
  /**
   * Người phụ trách — trục riêng, KHÔNG thuộc nhóm liên kết CRM ở trên.
   *
   * Các khóa `customer_id`…`quotation_id` trả lời "việc này VỀ cái gì" và bắt buộc
   * cùng một khách hàng. Người phụ trách trả lời "AI LÀM" và thường nằm ngoài phạm
   * vi đó — việc về khách hàng A phần lớn do nhân sự công ty mình làm.
   */
  assignee_contact_id?: number | null;
  assignee_name?: string | null;
  assignee_title?: string | null;
  assignee_phone?: string | null;
  assignee_email?: string | null;
  assignee_zalo?: string | null;
  assignee_org_id?: number | null;
  assignee_org_name?: string | null;
  assignee_org_kind?: OrgKind | null;
  /**
   * Vòng đời công việc (v16) — `is_done` vẫn tồn tại và luôn khớp:
   * `is_done === 1` ⇔ `status === 'done'`. Máy chủ giữ bất biến này.
   */
  status: CardStatus;
  /** Trạng thái cụ thể (v67, cấu hình được); `status` là ý nghĩa của nó. */
  status_key?: string | null;
  blocked_reason?: string | null;
  blocked_since?: string | null;
  approver_contact_id?: number | null;
  approver_name?: string | null;
  /** JSON `{"unit":"day|week|month","interval":n}` hoặc null. */
  recur_rule?: string | null;
  recur_until?: string | null;
  nudge_count?: number;
  last_nudged_at?: string | null;
  project_id?: number | null;
  project_name?: string | null;
  /**
   * Hạn **lần đầu tiên** được đặt — không bao giờ ghi đè. `slip_count` là số lần
   * đã dời hạn kể từ đó, `slip_days` là tổng độ trượt. Trước v18 việc dời hạn
   * không để lại dấu vết nào.
   */
  baseline_due_date?: string | null;
  slip_count?: number;
  slip_days?: number | null;
  estimate_hours?: number | null;
  spent_hours?: number;
  is_milestone?: number;
  is_done: number;
  completed_at?: string | null;
  cover_color: string | null;
  created_at?: string;
  parent_id: number | null;
  label_ids: number[];
  checklist_total: number;
  checklist_done: number;
  /** Tiến độ quy trình của trạng thái HIỆN TẠI (v66); 0/0 khi không có. */
  flow_total?: number;
  flow_done?: number;
  subtask_total?: number;
  subtask_done?: number;
  attachment_total?: number;
}

export interface BoardFull extends Board {
  lists: List[];
  labels: Label[];
}

export interface ChecklistItem {
  id: number;
  card_id: number;
  content: string;
  is_done: number;
  position: number;
}

interface CardComment {
  id: number;
  card_id: number;
  body: string;
  created_at: string;
  updated_at: string | null;
}

export type FieldType = 'text' | 'number' | 'date' | 'select' | 'checkbox';

/** Dinh nghia truong thong tin — board_id null nghia la dung chung cho moi bang. */
interface CardField {
  id: number;
  board_id: number | null;
  name: string;
  field_type: FieldType;
  options: string[];
  show_on_card: number;
  position: number;
}

/** Dinh nghia truong kem gia tri da nhap cho mot the cu the. */
export interface CardFieldValue extends CardField {
  value: string;
}

export interface CardDetail extends Card {
  dependencies: { predecessors: CardDependency[]; successors: CardDependency[] };
  due_changes: CardDueChange[];
  labels: Label[];
  checklist: ChecklistItem[];
  reminders: Reminder[];
  comments: CardComment[];
  subtasks: SubTask[];
  attachments: CrmDocument[];
  fields: CardFieldValue[];
  parent: { id: number; title: string } | null;
  board: { id: number; name: string; list_id: number; list_name: string } | null;
  /** Quy trình theo từng trạng thái (v66), theo thứ tự vòng đời. */
  flows?: CardFlow[];
}

export interface SubTask {
  id: number;
  title: string;
  priority: Priority;
  start_date: string | null;
  due_date: string | null;
  is_done: number;
  customer_id: number | null;
  customer_name: string | null;
  assignee_contact_id?: number | null;
  assignee_name?: string | null;
  assignee_org_kind?: OrgKind | null;
}

/** Một người có thể giao việc — mọi nhân sự đang hoạt động của mọi tổ chức. */
export interface Assignee {
  id: number;
  full_name: string;
  title: string | null;
  phone: string | null;
  email: string | null;
  zalo: string | null;
  is_me: number;
  org_id: number;
  org_name: string;
  org_kind: OrgKind;
}

export interface Customer {
  id: number;
  name: string;
  tax_code: string | null;
  industry: string | null;
  address: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  short_name: string | null;
  size: string | null;
  source: string | null;
  status: 'prospect' | 'customer' | 'inactive';
  /** Chỉ `customer` là đối tượng của pipeline / doanh thu / báo cáo CRM. */
  org_kind: OrgKind;
  /**
   * Ai phụ trách hồ sơ này — trục phân quyền dữ liệu (v40).
   *
   * Người phụ trách và cấp trên của họ trong cây đơn vị nhìn thấy hồ sơ; người ở
   * đơn vị khác thì không. Đổi ô này là bàn giao.
   */
  owner_contact_id: number | null;
  notes: string;
  /** v54: hạng chăm sóc và nhịp liên hệ đặt tay (null = theo hạng). */
  care_tier?: CareTier;
  care_cadence_days?: number | null;
  health?: CustomerHealth;
  deal_count?: number;
  open_deal_count?: number;
  open_task_count?: number;
  overdue_task_count?: number;
  total_won_vnd?: number;
  open_pipeline_vnd?: number;
  active_contract_count?: number;
  last_activity_at?: string | null;
  deals_without_next_action_count?: number;
  overdue_next_action_count?: number;
  next_deal_action?: string | null;
  next_deal_action_date?: string | null;
  next_task_title?: string | null;
  next_task_due_date?: string | null;
  next_reminder_title?: string | null;
  next_reminder_due_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Contact {
  /**
   * Vị trí trong hệ phân quyền — chỉ có với người đã được cấp tài khoản.
   *
   * Khác `title` (chữ tự do gõ tay): chỉ vị trí mới quyết định người đó thấy gì.
   * Hai chuỗi thường trông giống hệt nhau nên đừng hiện cả hai — xem `roleLine`
   * trong ContactList.
   */
  position_name?: string | null;
  /** Đơn vị người này ngồi. Cùng với vị trí, nó quyết định phạm vi dữ liệu. */
  org_unit_id?: number | null;
  org_unit_name?: string | null;
  id: number;
  customer_id: number;
  full_name: string;
  title: string | null;
  department: string | null;
  phone: string | null;
  email: string | null;
  zalo: string | null;
  linkedin: string | null;
  buying_role: string | null;
  relationship: string | null;
  is_primary: number;
  /** Đại diện chính người dùng — dùng cho bộ lọc "Việc của tôi". Duy nhất toàn sổ. */
  is_me: number;
  /** Nghỉ việc thì tắt: ẩn khỏi ô chọn người phụ trách mà không mất lịch sử. */
  is_active: number;
  notes: string;
  /** v54: 'MM-DD' hoặc 'YYYY-MM-DD'. */
  birthday?: string | null;
}

export interface Deal {
  /** Ai phụ trách — trục phân quyền dữ liệu (v40). Đổi ô này là bàn giao. */
  owner_contact_id: number | null;
  id: number;
  customer_id: number;
  customer_name?: string;
  contact_id: number | null;
  contact_name?: string | null;
  title: string;
  product: string | null;
  stage: Stage;
  probability: number;
  value_vnd: number;
  won_value_vnd: number | null;
  position: number;
  expected_close_date: string | null;
  closed_at: string | null;
  lost_reason: string | null;
  lost_note: string | null;
  source: string | null;
  need: string | null;
  competitor: string | null;
  next_action: string | null;
  next_action_date: string | null;
  is_renewal: number;
  notes: string;
  /**
   * Dự án triển khai sinh ra từ cơ hội này (v23) — một cơ hội tối đa một dự án,
   * ràng buộc bằng chỉ mục duy nhất trong CSDL chứ không chỉ ở tầng giao diện.
   */
  project_id: number | null;
  project_name?: string | null;
  project_status?: ProjectStatus | null;
  /**
   * Hồ sơ bàn giao đã đủ để đội triển khai tiếp nhận chưa.
   *
   * Là một cờ chứ không phải một giai đoạn mới: "Won nhưng chưa đủ hồ sơ" vẫn là
   * Won về mặt thương mại, chèn thêm stage sẽ phá mọi báo cáo đang đếm theo đúng
   * bảy giai đoạn.
   */
  handover_ready: number;
  /** >0: trạng thái bàn giao do checklist quản lý, không được sửa trực tiếp. */
  handover_count?: number;
  /* PoC — bốn trường đầu chính là điều kiện chuyển sang giai đoạn này (đặc tả S03). */
  poc_scope: string | null;
  poc_start_date: string | null;
  poc_end_date: string | null;
  poc_criteria: string | null;
  poc_result: string | null;
  /**
   * Tạm dừng là một **cờ**, không phải một giai đoạn (v27).
   *
   * Một cơ hội tạm dừng vẫn đang nằm ở một chỗ trong pipeline — dừng giữa đàm
   * phán khác hẳn dừng ngay sau báo giá. Biến nó thành giai đoạn sẽ xóa mất
   * chính thông tin đó, và khi mở lại thì không ai biết phải trả về đâu.
   */
  on_hold: number;
  on_hold_reason: string | null;
  on_hold_review_date: string | null;
  /** Mốc đổi giai đoạn gần nhất; nguồn để tính `days_in_stage`. */
  stage_entered_at: string | null;
  /** Hạng mục dự báo do người bán chọn (v77) — độc lập với giai đoạn. */
  forecast_category?: ForecastCategory;
  /** Đã "Đóng kế hoạch" doanh thu — rút khỏi dự báo (v77). */
  revenue_plan_closed_at?: string | null;
  /** Thời gian lưu tại giai đoạn hiện tại — tính khi đọc (đặc tả 5.5). */
  days_in_stage?: number;
  days_idle?: number;
  last_activity_at?: string | null;
  quotation_count?: number;
  contract_count?: number;
  /* Chấm điểm BANT + 4P (v10) — ô ma trận và cờ veto tính khi đọc qua VIEW. */
  bant_total?: number;
  p4_total?: number;
  score_updated_at?: string | null;
  score_snapshot?: string | null;
  quadrant?: Quadrant;
  score_age_days?: number | null;
  v1_no_event?: number;
  v2_no_economic?: number;
  v3_shaped?: number;
  created_at: string;
  updated_at: string;
}

export interface Contract {
  id: number;
  customer_id: number;
  customer_name?: string;
  deal_id: number | null;
  deal_title?: string | null;
  name: string;
  number: string | null;
  value_vnd: number;
  sign_date: string | null;
  start_date: string | null;
  end_date: string | null;
  status: 'draft' | 'signing' | 'active' | 'expired' | 'terminated';
  payment_terms: string | null;
  renewal_followed: number;
  notes: string;
  /** Dự án triển khai mà hợp đồng này tài trợ (v27). */
  project_id: number | null;
  project_name?: string | null;
  days_left?: number | null;
  document_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Quotation {
  id: number;
  customer_id: number;
  customer_name?: string;
  deal_id: number | null;
  deal_title?: string | null;
  code: string | null;
  version: number;
  quote_date: string | null;
  value_vnd: number;
  valid_until: string | null;
  status: 'draft' | 'sent' | 'reviewing' | 'revision' | 'accepted' | 'rejected';
  notes: string;
  is_expired?: number;
  document_count?: number;
  created_at: string;
  updated_at: string;
}

/* ---------- Dịch vụ sử dụng & doanh thu khách hàng hiện hữu ---------- */

/** Vòng đời một khoản doanh thu tháng — số tiền không nhân đôi, chỉ chuyển giai đoạn. */

/** Danh mục dịch vụ dùng chung — CRM quản lý thêm/sửa tại đây. */
export interface Service {
  id: number;
  name: string;
  code: string | null;
  category: string | null;
  unit: string | null;
  default_price_vnd: number;
  is_active: number;
  notes: string;
  position: number;
  line_count?: number;
  customer_count?: number;
  created_at: string;
  updated_at: string;
}

/** Doanh thu một tháng: số tiền thực tế hiện hành + số dự kiến ban đầu + giai đoạn. */
export interface RevenueCell {
  amount_vnd: number;
  forecast_vnd: number;
  stage: RevenueStage;
  note: string;
}

/** Tổng của một phạm vi: các ô stage_* là số tiền ĐANG NẰM ở từng giai đoạn (rời nhau). */
export interface RevenueTotals {
  amount_vnd: number;
  forecast_vnd: number;
  stage_forecast_vnd: number;
  stage_reconciled_vnd: number;
  stage_invoiced_vnd: number;
  stage_paid_vnd: number;
}

/** Một dòng "khách hàng × dịch vụ" kèm ma trận doanh thu 12 tháng của năm đang xem. */
export interface RevenueLine {
  id: number;
  customer_id: number;
  customer_name: string;
  customer_short_name: string | null;
  service_id: number | null;
  service_name: string | null;
  contract_id: number | null;
  contract_name: string | null;
  contract_number: string | null;
  /** Tên AM dạng chữ (đồng bộ theo người dùng; dữ liệu cũ có thể chưa ghép được). */
  am: string | null;
  /** AM là một người dùng của hệ thống. */
  am_user_id: number | null;
  am_name: string | null;
  contract_kind: ContractKind;
  contract_term: ContractTerm;
  status: ServiceStatus;
  start_date: string | null;
  end_date: string | null;
  notes: string;
  /** Khóa là 'YYYY-MM'. */
  months: Record<string, RevenueCell>;
  /** Tổng năm của dòng — khi xem theo nhóm, chỉ cộng các tháng thuộc nhóm đó. */
  totals: RevenueTotals;
  /** Nhóm của từng tháng trong năm đang xem ('YYYY-MM' → nhóm). */
  groups: Record<string, RevenueGroup>;
  anchor: RevenueAnchor;
  /** TB tháng năm trước nhập tay để so với năm đang xem; null = chưa nhập. */
  baseline_avg_vnd: number | null;
}

/** Doanh thu Mới / Mở rộng (12 tháng đầu kể từ tháng có doanh thu đầu tiên) / Nền. */
export type RevenueGroup = 'new' | 'expansion' | 'base';
export type RevenueAnchorMode = 'auto' | 'manual' | 'base';

/** Mốc phân nhóm của một dòng. */
export interface RevenueAnchor {
  mode: RevenueAnchorMode;
  manual_period: string | null;
  /** Tháng đầu tiên có doanh thu > 0 — mốc tự động. */
  first_period: string | null;
  effective: string | null;
  /** Tháng đầu tiên dòng chuyển sang Nền. */
  base_from: string | null;
}

export interface RevenueAnchorImpact {
  before: RevenueAnchor;
  after: RevenueAnchor;
  moved: { period: string; amount_vnd: number; from: RevenueGroup; to: RevenueGroup }[];
  moved_count: number;
  moved_amount_vnd: number;
  years: number[];
}

export type RevenueProjectionSource =
  'actual' | 'entered' | 'same_period_ratio' | 'average' | 'none';

/** So sánh một dòng với năm trước, chỉ trên các tháng thuộc nhóm đang xem. */
export interface RevenueComparisonLine {
  line_id: number;
  customer_id: number;
  customer_name: string;
  service_name: string | null;
  contract_name: string | null;
  contract_kind: ContractKind;
  status: ServiceStatus;
  anchor: RevenueAnchor;
  groups: Record<string, RevenueGroup>;
  periods: string[];
  months: Record<string, number>;
  prev_months: Record<string, number>;
  baseline_avg_vnd: number | null;
  prev_avg_vnd: number | null;
  prev_avg_source: 'manual' | 'computed' | null;
  prev_same_period: Record<string, { value: number; approx: boolean } | null>;
  projection: Record<string, { value: number; source: RevenueProjectionSource }>;
  ytd_actual_vnd: number;
  projected_total_vnd: number;
  prev_total_vnd: number;
  prev_total_approx: boolean;
}

export interface RevenueComparisonResponse {
  year: number;
  current_period: string;
  /** Tong ca nam tinh san o may chu (1.23.0). */
  totals?: {
    projected_by_group: Record<RevenueGroup, number>;
    projected_total_vnd: number;
    prev_total_vnd: number;
    prev_total_approx: boolean;
  };
  /** Rong khi goi voi `lines=none`. */
  lines: RevenueComparisonLine[];
}

export interface RevenueLinesResponse {
  year: number;
  lines: RevenueLine[];
  /** Chi co khi bang dang tai noi khuc (1.41.0); tong chan bang chua du. */
  progress?: { loaded: number; total: number };
}

export interface RevenueSummary {
  year: number;
  months: ({ period: string } & RevenueTotals)[];
  totals: RevenueTotals;
  line_count: number;
  by_service: ({ name: string; line_count: number } & RevenueTotals)[];
  by_customer: ({ id: number; name: string } & RevenueTotals)[];
  by_group: Record<RevenueGroup, { totals: RevenueTotals; months: Record<string, number> }>;
}

/** Dòng dịch vụ hiển thị trong hồ sơ khách hàng (tổng doanh thu mọi năm). */
interface CustomerService {
  id: number;
  customer_id: number;
  service_id: number | null;
  service_name: string | null;
  contract_id: number | null;
  contract_name: string | null;
  contract_number: string | null;
  am: string | null;
  contract_kind: ContractKind;
  contract_term: ContractTerm;
  status: ServiceStatus;
  start_date: string | null;
  end_date: string | null;
  notes: string;
  amount_vnd: number;
  forecast_vnd: number;
  paid_vnd: number;
}

export interface CrmDocument {
  id: number;
  name: string;
  doc_type: string;
  file_name: string;
  stored_name: string;
  mime: string | null;
  size: number;
  customer_id: number | null;
  customer_name?: string | null;
  contact_id: number | null;
  deal_id: number | null;
  deal_title?: string | null;
  contract_id: number | null;
  contract_name?: string | null;
  quotation_id: number | null;
  quotation_code?: string | null;
  card_id: number | null;
  description: string;
  tags: string;
  owner: string | null;
  effective_date: string | null;
  expires_at: string | null;
  confidentiality: 'public' | 'internal' | 'confidential';
  deleted_at: string | null;
  created_at: string;
  updated_at: string | null;
  owner_contact_id?: number | null;
  /** 1.49.0: 'personal' = tệp nằm trên Google Drive của người tải lên. */
  storage?: 'server' | 'personal';
  /** 1 khi chủ tệp không còn đọc được Drive — người có quyền xem kéo tệp về máy chủ. */
  personal_unavailable?: number;
}

export interface Interaction {
  id: number;
  customer_id: number;
  customer_name?: string;
  contact_id: number | null;
  contact_name?: string | null;
  deal_id: number | null;
  deal_title?: string | null;
  type: InteractionType;
  occurred_at: string;
  summary: string;
  result?: string | null;
}

interface MeetingNoteAttendee {
  contact_id: number;
  full_name: string;
}

export interface MeetingNoteSummary {
  summary: string;
  action_items: { title: string; due_date: string | null }[];
}

/** Ghi chu hop cua mot Co hoi va/hoac Du an — xem MeetingNotesPanel.tsx. */
export interface MeetingNote {
  id: number;
  customer_id: number | null;
  deal_id: number | null;
  project_id: number | null;
  title: string;
  purpose_key: 'blank' | 'meeting' | 'plan' | 'proposal' | 'report' | 'process' | 'decision';
  meeting_at: string | null;
  content_json: string;
  content_text: string;
  ai_summary: MeetingNoteSummary | null;
  ai_summary_at: string | null;
  created_at: string;
  updated_at: string;
  attendees: MeetingNoteAttendee[];
  /** false = nguoi xem chi doc duoc (mo che do chi xem). Thieu = sua duoc (vd. vua tao). */
  can_edit?: boolean;
  /** Chi de hien thi (vd. trang "Ghi chu" liet ke tat ca) — khong dung de loc/ghi. */
  customer_name: string | null;
  deal_title: string | null;
  project_name: string | null;
}

/** Mot dong cua thu vien "Trang tài liệu" (GET /api/meeting-notes/page) — khong kem noi dung. */
export interface MeetingNoteListItem {
  id: number;
  title: string;
  purpose_key: MeetingNote['purpose_key'];
  meeting_at: string | null;
  customer_id: number | null;
  deal_id: number | null;
  project_id: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** 200 ky tu dau cua noi dung. */
  excerpt: string;
  customer_name: string | null;
  deal_title: string | null;
  project_name: string | null;
  owner_name: string | null;
  attendee_count: number;
}

export interface MeetingNoteFacets {
  total: number;
  by_purpose: Partial<Record<MeetingNote['purpose_key'], number>>;
  by_link: { deal: number; project: number; none: number };
}

export type QuickNoteRelationType = 'customer' | 'contact' | 'deal' | 'project';
type QuickNoteReminderStatus = 'pending' | 'triggered' | 'completed' | 'cancelled';
type QuickNoteConvertTarget = 'task' | 'crm_note';
export type QuickNoteColorKey =
  | 'yellow'
  | 'green'
  | 'pink'
  | 'purple'
  | 'blue'
  | 'peach'
  | 'red'
  | 'teal'
  | 'indigo'
  | 'brown'
  | 'gray'
  | 'lime';

export interface QuickNoteRelation {
  id: number;
  object_type: QuickNoteRelationType;
  object_id: number;
  object_label: string | null;
}

/**
 * Ghi chu nhanh (Quick Notes, v32) — module doc lap voi MeetingNote (Ghi chu hop
 * CRM) o tren. Xem QuickNotesBoard.tsx / QuickNoteCard.tsx.
 */
export interface QuickNote {
  id: number;
  title: string;
  content_json: string;
  content_text: string;
  tags: string[];
  is_pinned: number;
  position: number;
  color: QuickNoteColorKey | null;
  reminder_at: string | null;
  reminder_status: QuickNoteReminderStatus | null;
  converted_to_type: QuickNoteConvertTarget | null;
  converted_to_id: number | null;
  archived_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  relations: QuickNoteRelation[];
  attachment_count: number;
}

export interface Reminder {
  id: number;
  title: string;
  note: string;
  due_at: string;
  is_done: number;
  /**
   * Chi co trong `GET /api/reminders?upcoming=1` (v11): danh sach do gop ca
   * nhac hen va lich ca nhan, nen id co the trung giua hai nguon.
   */
  source?: 'reminder' | 'event';
  /** Gio bat dau cua su kien lich — de hien "còn N phút". */
  event_start_at?: string | null;
  card_id: number | null;
  card_title?: string | null;
  customer_id: number | null;
  customer_name?: string | null;
  deal_id: number | null;
  deal_title?: string | null;
}

type NotificationKind = 'reminder' | 'event' | 'task' | 'crm' | 'system' | 'feed';
type NotificationSeverity = 'info' | 'warning' | 'critical';

/** Mot muc da duoc hop nhat tu nhac hen, lich, task hoac canh bao AI/CRM. */
export interface NotificationItem {
  key: string;
  kind: NotificationKind;
  source_id: number;
  title: string;
  body: string;
  due_at: string | null;
  created_at: string;
  link: string | null;
  card_id: number | null;
  customer_id: number | null;
  deal_id: number | null;
  severity: NotificationSeverity;
  is_read: boolean;
  snoozed_until: string | null;
  can_complete: boolean;
  can_undo: boolean;
}

export interface NotificationFeed {
  items: NotificationItem[];
  unread_count: number;
  counts: Record<NotificationKind, number>;
}

export interface TelegramConfig {
  enabled: boolean;
  chat_id: string;
  has_token: boolean;
  token_hint: string | null;
  notify_due_dates: boolean;
  notify_reminders: boolean;
  notify_assignee: boolean;
  notify_feed: boolean;
  backup_enabled: boolean;
  backup_interval_hours: number;
  last_backup_sent_at: string | null;
  next_backup_at: string | null;
  last_test_at: string | null;
  last_error: string | null;
}

export interface CustomerFull extends Customer {
  contacts: Contact[];
  deals: Deal[];
  interactions: Interaction[];
  tasks: TaskRow[];
  reminders: Reminder[];
  boards: { id: number; name: string; color: string }[];
  quotations: Quotation[];
  contracts: Contract[];
  documents: CrmDocument[];
  services: CustomerService[];
}

export interface TaskRow {
  id: number;
  title: string;
  description?: string;
  priority: Priority;
  start_date: string | null;
  due_date: string | null;
  is_done: number;
  list_id: number;
  list_name: string;
  board_id: number;
  board_name: string;
  board_color?: string;
  customer_id: number | null;
  customer_name: string | null;
  deal_id?: number | null;
  deal_title?: string | null;
  parent_id: number | null;
  subtask_total?: number;
  subtask_done?: number;
  /** Quy trình của trạng thái hiện tại (v66). */
  flow_total?: number;
  flow_done?: number;
  label_ids: number[];
  assignee_contact_id: number | null;
  assignee_name: string | null;
  assignee_phone?: string | null;
  assignee_email?: string | null;
  assignee_zalo?: string | null;
  assignee_org_id: number | null;
  assignee_org_name: string | null;
  assignee_org_kind: OrgKind | null;
  status: CardStatus;
  /** Trạng thái cụ thể (v67, cấu hình được). */
  status_key?: string | null;
  blocked_reason: string | null;
  blocked_since: string | null;
  recur_rule: string | null;
  nudge_count: number;
  last_nudged_at: string | null;
  project_id: number | null;
  project_name: string | null;
  baseline_due_date: string | null;
  slip_count: number;
  slip_days: number | null;
  estimate_hours: number | null;
  spent_hours: number;
  is_milestone: number;
  created_at: string;
  updated_at: string;
  creator_contact_id: number | null;
  creator_name: string | null;
  watcher_count: number;
  is_watching: number;
  is_assigned_to_me: number;
  is_created_by_me: number;
}

/** Một lần dời hạn — biến "trượt tiến độ" thành con số đọc được. */
interface CardDueChange {
  id: number;
  card_id: number;
  old_due: string | null;
  new_due: string | null;
  reason: string | null;
  changed_at: string;
}

/** Phụ thuộc finish-to-start; `violated` = việc trước chưa xong mà việc sau đã bắt đầu. */
interface CardDependency {
  id: number;
  title: string;
  is_done: number;
  status: CardStatus;
  due_date?: string | null;
  start_date?: string | null;
  violated?: number;
}

/**
 * Dự án — lớp nhóm bên trên bảng và công việc.
 *
 * Các trường chỉ số (`task_*`, `health`, `progress_pct`, `days_left`) được **tính
 * khi đọc** ở máy chủ, không có cột nào trong CSDL: chúng phụ thuộc vào ngày hôm
 * nay nên một giá trị lưu sẵn sẽ sai ngay hôm sau mà không ai sửa gì.
 */
export interface Project {
  id: number;
  name: string;
  code: string | null;
  customer_id: number | null;
  customer_name: string | null;
  owner_contact_id: number | null;
  owner_name: string | null;
  owner_org_name: string | null;
  owner_org_kind: OrgKind | null;
  status: ProjectStatus;
  plan_start: string | null;
  plan_end: string | null;
  actual_start: string | null;
  actual_end: string | null;
  budget_vnd: number;
  notes: string;
  is_archived: number;
  /** Mô hình triển khai đã chốt (v26); null khi chưa ai quyết. */
  delivery_model: DeliveryModel | null;
  model_reason: string | null;
  acceptance_criteria: string;
  accepted_at: string | null;
  accepted_note: string | null;
  task_total: number;
  task_done: number;
  task_overdue: number;
  task_waiting: number;
  task_unassigned: number;
  people_count: number;
  board_count: number;
  contract_count: number;
  contract_value_vnd: number;
  days_left: number | null;
  health: ProjectHealth;
  progress_pct: number;
  created_at: string;
  updated_at: string;
}

/** Người xuất hiện trong dự án — suy ra từ người phụ trách các công việc. */
interface ProjectPerson {
  contact_id: number;
  full_name: string;
  phone: string | null;
  email: string | null;
  zalo: string | null;
  org_id: number | null;
  org_name: string | null;
  org_kind: OrgKind | null;
  task_total: number;
  open_count: number;
  overdue_count: number;
}

export interface ProjectDetail extends Project {
  boards: {
    id: number;
    name: string;
    background: string;
    is_archived: number;
    card_count: number;
  }[];
  contracts: {
    id: number;
    name: string;
    number: string | null;
    value_vnd: number;
    status: string;
    end_date: string | null;
    customer_name: string | null;
  }[];
  /** Cơ hội nguồn — tối đa một, do ràng buộc duy nhất của v23. */
  deals: {
    id: number;
    title: string;
    stage: Stage;
    value_vnd: number;
    won_value_vnd: number | null;
    handover_ready: number;
    closed_at: string | null;
    customer_name: string | null;
  }[];
  people: ProjectPerson[];
  tasks: TaskRow[];
  changes: ChangeLogEntry[];
  /** Mỗi bảng của dự án là một giai đoạn; trạng thái mốc tính khi đọc (v26). */
  phases: Phase[];
  classification: Classification;
  risks: ProjectRisk[];
}

/** Trạng thái mốc của một giai đoạn — suy ra, không bao giờ lưu. */
export type MilestoneState = 'none' | 'done' | 'overdue' | 'due_soon' | 'on_track';

interface Phase {
  id: number;
  name: string;
  is_archived: number;
  milestone_date: string | null;
  card_total: number;
  card_done: number;
  state: MilestoneState;
  days_left: number | null;
}

interface ClassificationSignal {
  key: string;
  label: string;
  value: number;
  threshold: number;
  crossed: boolean;
}

/**
 * Kết quả phân loại mô hình triển khai (đặc tả 6.3).
 *
 * `suggested` là đề xuất của hệ thống, `chosen` là quyết định của con người.
 * `overridden` bật khi hai cái khác nhau — lúc đó `reason` là bắt buộc.
 */
export interface Classification {
  suggested: DeliveryModel;
  signals: ClassificationSignal[];
  chosen: DeliveryModel | null;
  reason: string | null;
  overridden: boolean;
}

/** Một mục trong sổ rủi ro / vấn đề / Change Request / quyết định (v26). */
export interface ProjectRisk {
  id: number;
  project_id: number;
  kind: RiskKind;
  title: string;
  detail: string;
  severity: RiskSeverity;
  status: RiskStatus;
  owner_contact_id: number | null;
  owner_name: string | null;
  owner_org_name: string | null;
  due_date: string | null;
  resolution: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Cấu hình lớp Delivery — ngưỡng phân loại và bộ mẫu danh sách. */
export interface DeliverySettingsData {
  classification: {
    contract_value_vnd: number;
    duration_days: number;
    phase_count: number;
    team_count: number;
  };
  /** `status` là khoá trạng thái (v67, cấu hình được). */
  boardTemplates: Record<string, { name: string; status: string | null }[]>;
}

/**
 * Một dòng nhật ký thay đổi (v23) — dùng chung cho cơ hội, dự án và hợp đồng.
 *
 * `actor_*` (v24) trỏ tới một người trong sổ danh bạ, **không phải** một tài khoản
 * đăng nhập: hệ thống vẫn không có lớp người dùng. Mặc định là người được đánh dấu
 * `is_me`, và có thể rỗng khi sổ danh bạ chưa đánh dấu ai.
 */
export interface ChangeLogEntry {
  id: number;
  field: string;
  old_value: string | null;
  new_value: string | null;
  note: string | null;
  actor_contact_id: number | null;
  actor_name: string | null;
  changed_at: string;
}

/** Một mục trong checklist bàn giao của một cơ hội (v24). */
export interface HandoverItem {
  id: number;
  deal_id: number;
  content: string;
  /** Chỉ mục bắt buộc mới tính vào `Deal.handover_ready`. */
  is_required: number;
  is_done: number;
  done_at: string | null;
  note: string | null;
  position: number;
}

/** Một mục trong bộ mẫu bàn giao (cấu hình, chưa gắn với cơ hội nào). */
export interface HandoverTemplateItem {
  content: string;
  required: boolean;
}

/**
 * Cấu hình quy trình bàn giao.
 *
 * `templates` luôn có khoá `default` — máy chủ từ chối lưu nếu thiếu, vì đó là
 * bộ rơi về khi cơ hội không khớp loại giải pháp nào.
 */
export interface HandoverSettingsData {
  templates: Record<string, HandoverTemplateItem[]>;
  slaDays: number;
}

/** Phản hồi của mọi endpoint checklist bàn giao. */
export interface HandoverState {
  items: HandoverItem[];
  handover_ready: number;
  sla_days: number;
  /** Tên các bộ mẫu đang cấu hình được, luôn có khoá `default`. */
  templates: string[];
}

/** Loai lich ca nhan (bang calendar_events, v11). */
export type CalEventType =
  'task' | 'meeting' | 'call' | 'reminder' | 'appointment' | 'deadline' | 'other';

export type CalEventStatus = 'pending' | 'done' | 'cancelled';

/**
 * Su kien lich ca nhan — thuc the co that trong CSDL.
 *
 * `start_at`/`end_at` luon dang 'YYYY-MM-DDTHH:mm' gio dia phuong va la
 * NUA KHOANG [start, end): `end_at` la moc LOAI TRU. Su kien ca ngay co ca
 * hai dau mut o 'T00:00'.
 */
export interface CalendarEventRow {
  id: number;
  title: string;
  description: string;
  location: string;
  event_type: CalEventType;
  start_at: string;
  end_at: string;
  all_day: number;
  status: CalEventStatus;
  completed_at: string | null;
  reminder_minutes: number | null;
  recurrence_rule: string | null;
  recurrence_parent_id: number | null;
  original_start_at: string | null;
  created_at: string;
  updated_at: string;
  /** Tinh khi doc o server — khong luu. */
  is_overdue: number;
  reminder_at: string | null;
}

export interface CalendarConflict {
  id: number;
  title: string;
  start_at: string;
  end_at: string;
}

/**
 * Mot muc bat ky hien tren lich: lich ca nhan tu tao, hoac moc sinh ra tu
 * du lieu khac (the, nhac hen, co hoi, hop dong).
 *
 * Truoc day kieu nay ten la `CalendarEvent` — doi ten de danh ten do cho
 * thuc the that su o tren, neu khong hai khai niem se lan lon vinh vien.
 */
export type CalendarItem =
  | ({ kind: 'event' } & CalendarEventRow)
  | {
      kind: 'card';
      id: number;
      title: string;
      date: string;
      priority: Priority;
      is_done: number;
      board_name: string;
      customer_name: string | null;
    }
  | {
      kind: 'reminder';
      id: number;
      title: string;
      date: string;
      time: string;
      is_done: number;
      card_id: number | null;
    }
  | {
      kind: 'deal_close';
      id: number;
      title: string;
      date: string;
      value_vnd: number;
      customer_name: string;
    }
  | {
      kind: 'next_action';
      id: number;
      title: string;
      date: string;
      customer_name: string;
    }
  | {
      kind: 'contract_end';
      id: number;
      title: string;
      date: string;
      value_vnd: number;
      customer_name: string;
    };

export interface TimelineItem {
  id: number;
  title: string;
  start_date: string;
  due_date: string;
  priority: Priority;
  is_done: number;
  /** Tiến độ thật, suy ra từ checklist hoặc việc con; null khi chưa có dữ liệu đo tiến độ. */
  progress: number | null;
  board_name: string;
  customer_name: string | null;
  group_id: number;
  group_name: string;
  status?: CardStatus;
  /** Mốc quan trọng — vẽ thành hình thoi tại ngày hạn thay vì một thanh. */
  is_milestone?: number;
  assignee_name?: string | null;
  assignee_org_kind?: OrgKind | null;
  slip_count?: number;
}

/** Cạnh phụ thuộc giữa hai việc **đang hiện trên trục** — xem /views/timeline. */
export interface TimelineDependency {
  predecessor_id: number;
  successor_id: number;
  /** Việc trước chưa xong mà việc sau đã tới ngày bắt đầu. */
  violated: number;
}

export interface DealsResponse {
  stages: Record<Stage, Deal[]>;
  totals: Record<Stage, { count: number; sum_vnd: number; weighted_vnd: number }>;
}

export type DealsPagedResponse = DealsResponse & { more: Record<Stage, number> };

/* ---------- Chấm điểm cơ hội BANT + 4P (v10) ---------- */

export type Factor =
  'budget' | 'authority' | 'need' | 'timeline' | 'price' | 'relationship' | 'fit' | 'process';

export type Quadrant = 'pursue' | 'reshape' | 'nurture' | 'disqualify';

export type VetoCode = 'V1_NO_COMPELLING_EVENT' | 'V2_NO_ECONOMIC_BUYER' | 'V3_COMPETITOR_SHAPED';

export interface ScoreItem {
  factor: Factor;
  axis: 'bant' | 'p4';
  score: number;
  status: 'suggested' | 'confirmed';
  evidence: string;
  source_type: string | null;
  source_id: number | null;
  verified: number;
  challenge: string;
  scored_at: string | null;
  /** Trần điểm hiện tại theo dữ liệu có thật (BR-SCR-01…08); 3 = không bị chặn. */
  max_allowed: number;
  /** Mã việc cần làm để gỡ trần, tra ở `BLOCKED_REASONS`. */
  blocked_by: string | null;
}

interface Recommendation {
  code: 'veto' | 'lift_factor' | 'reverify';
  factor: Factor | null;
  veto_code: VetoCode | null;
}

export interface Scorecard {
  deal_id: number;
  stage: Stage;
  /** Cơ hội đã chốt thì scorecard chỉ đọc (BR-SCR-10). */
  locked: boolean;
  items: ScoreItem[];
  bant_total: number;
  p4_total: number;
  quadrant: Quadrant;
  /** Khoảng cách tới ngưỡng lật ô — âm là còn thiếu, 0 là đúng ranh giới. */
  distance_to_boundary: { bant: number; p4: number };
  score_age_days: number | null;
  stale: boolean;
  veto: { code: VetoCode; blocking: boolean }[];
  forecast_eligible: boolean;
  scored_count: number;
  verified_count: number;
  confidence: number | null;
  challenge_required: boolean;
  recommendations: Recommendation[];
}

export interface CommitteeMember {
  contact_id: number;
  full_name: string;
  title: string | null;
  role: string | null;
  /** Thái độ 5 bậc (v70): phe đối thủ < không ủng hộ < trung lập < ủng hộ < mentor. */
  stance: 'enemy' | 'opposed' | 'neutral' | 'supporter' | 'mentor' | 'unknown';
  is_champion: number;
  influence: number;
  /** Mức tiếp xúc của ta với người này; null = chưa tiếp xúc. */
  contact_depth: 'brief' | 'multiple' | 'in_depth' | null;
  note: string;
  /** Tính từ lịch sử tương tác, không lưu trong bảng nhóm quyết định. */
  last_contact_at: string | null;
}

/* ---------- Đánh giá cơ hội theo 4 câu hỏi (v70) ---------- */

export type AssessmentCriterion =
  | 'profit'
  | 'follow_on'
  | 'strategic'
  | 'resources'
  | 'delivery_risk'
  | 'financial_health'
  | 'unique_value'
  | 'exec_relationship'
  | 'informal_decision';

export type AssessmentQuestion = 'need' | 'compete' | 'close' | 'worth';
export type DealDecisionKind = 'pursue' | 'pause' | 'withdraw';
export type WorthLevel = 'unknown' | 'low' | 'medium' | 'high';
export type AssessmentVerdict =
  | 'pursue'
  | 'win_not_worth'
  | 'reshape'
  | 'reshape_invest'
  | 'withdraw'
  | 'nurture'
  | 'nurture_strategic'
  | 'deprioritize'
  | 'disqualify';

export interface AssessmentCell {
  no: number;
  question: AssessmentQuestion;
  kind: 'factor' | 'criterion' | 'derived';
  key: string;
  /** Điểm đã xác nhận hoặc suy ra; null = chưa chấm. */
  score: number | null;
  /** Điểm AI đề xuất đang chờ xác nhận. */
  suggested_score: number | null;
  level: 'unknown' | 'weak' | 'strong';
}

export interface AssessmentCriterionRow {
  criterion: AssessmentCriterion;
  score: number;
  status: 'suggested' | 'confirmed';
  note: string;
  updated_at: string;
  updated_by_name: string | null;
}

export interface AiAssessmentReview {
  summary: string;
  recommendation: DealDecisionKind;
  criteria: { key: string; score: number; reason: string }[];
  factors: { key: string; score: number; reason: string }[];
  unknowns: { cell: number; question: string }[];
  risks: string[];
  actions: string[];
}

export interface DealDecisionEntry {
  id: number;
  deal_id: number;
  decision: DealDecisionKind;
  reason: string;
  review_date: string | null;
  author_kind: 'user' | 'ai';
  author_contact_id: number | null;
  author_name: string | null;
  payload: AiAssessmentReview | null;
  created_at: string;
}

export interface DealAssessment {
  deal_id: number;
  locked: boolean;
  quadrant: Quadrant;
  bant_total: number;
  p4_total: number;
  criteria: AssessmentCriterionRow[];
  grid: AssessmentCell[];
  worth_total: number;
  worth_scored: number;
  worth_level: WorthLevel;
  verdict: AssessmentVerdict;
  decisions: DealDecisionEntry[];
}

/* ---------- Đánh giá nhanh 10 câu — chế độ Cơ bản (v71) ---------- */

export type QuickQuestion =
  | 'need'
  | 'budget'
  | 'deadline'
  | 'decision_maker'
  | 'supporter'
  | 'fit'
  | 'advantage'
  | 'process'
  | 'profit'
  | 'future';
export type QuickAnswer = 'yes' | 'unsure' | 'no';
export type QuickVerdict =
  'not_started' | 'go' | 'clarify' | 'build_edge' | 'keep_warm' | 'stop_no_need' | 'stop_not_worth';

export interface QuickAssessmentItem {
  question: QuickQuestion;
  group: 'real' | 'edge' | 'worth';
  /** null = chưa có câu trả lời và không suy ra được. */
  answer: QuickAnswer | null;
  /** 'derived' = gợi ý suy từ đánh giá chi tiết (chế độ Nâng cao), chưa ai trả lời. */
  source: 'user' | 'ai' | 'derived' | null;
  note: string;
  updated_at: string | null;
  updated_by_name: string | null;
  advanced_answer: QuickAnswer | null;
  advanced_updated_at: string | null;
  conflict: boolean;
}

export interface QuickAssessment {
  deal_id: number;
  locked: boolean;
  items: QuickAssessmentItem[];
  counts: { yes: number; unsure: number; no: number };
  verdict: QuickVerdict;
  /** Tối đa 3 câu cần xử lý tiếp, đã xếp theo ưu tiên. */
  next_actions: { question: QuickQuestion; answer: QuickAnswer | null }[];
  answered_at: string | null;
}

/** Kết quả POST /api/ai/assist/deal/:id/quick-assessment — chỉ là gợi ý, chưa lưu. */
export interface QuickAssistResult {
  answers: { question: QuickQuestion; answer: QuickAnswer; reason: string }[];
}

export interface CommitteeResponse {
  members: CommitteeMember[];
  candidates: {
    contact_id: number;
    full_name: string;
    title: string | null;
    role: string | null;
  }[];
}

export interface DealEvent {
  id: number;
  deal_id: number;
  event_type: string;
  description: string;
  event_date: string | null;
  confirmed: number;
  is_primary: number;
}

export interface DealCompetitor {
  id: number;
  deal_id: number;
  name: string;
  incumbent: number;
  shaped_requirements: number;
  price_position: string;
  note: string;
}

export interface EvidenceSource {
  id: number;
  source_type: 'interaction' | 'document';
  kind: string;
  occurred_at: string;
  summary: string;
  result: string | null;
  contact_name: string | null;
}

export interface ScoreHistoryEntry {
  id: number;
  factor: string;
  old_score: number | null;
  new_score: number | null;
  reason: string;
  changed_at: string;
}

export interface ScoringSettings {
  stageGate: Partial<Record<Stage, number>>;
  staleDays: number;
  v3Mode: 'warn' | 'veto';
  challengeThresholdVnd: number;
  winlossMinDeals: number;
}

/** Một tháng KPI doanh thu: chỉ tiêu, ba nguồn ghi nhận và Lost (không trừ KPI). */
export interface RevenueKpiMonth {
  period: string;
  target_vnd: number;
  new_vnd: number;
  expansion_vnd: number;
  base_growth_vnd: number;
  total_vnd: number;
  lost_vnd: number;
  pending_count: number;
  missing_baseline_count: number;
}

export type RevenueKpiStatus = 'counted' | 'base_growth' | 'lost' | 'pending' | 'missing_baseline';

/** Người dùng chọn được làm AM. */
/** Khách hàng chọn được ở bộ lọc cột Khách hàng của bảng doanh thu. */
export interface RevenueCustomerOption {
  id: number;
  name: string;
  line_count: number;
}

export interface RevenueAmOption {
  id: number;
  name: string;
  is_active: number;
}

export interface RevenueKpiEntry {
  line_id: number;
  /** 0 = chưa gán AM. */
  am_user_id: number;
  am_name: string;
  period: string;
  group: RevenueGroup;
  status: RevenueKpiStatus;
  revenue_vnd: number;
  prev_avg_vnd: number | null;
  kpi_vnd: number;
  lost_vnd: number;
  customer_id: number;
  customer_name: string;
  service_name: string | null;
}

/* ---------- Kế hoạch doanh thu của cơ hội & dự báo (v77) — đối chiếu
   server/src/services/dealRevenuePlan.ts và revenueForecast.ts ---------- */

export type ForecastCategory = 'commit' | 'best_case' | 'pipeline' | 'omitted';
export type RevenuePlanStatus = 'open' | 'omitted' | 'won_pending' | 'lost' | 'closed';

export interface DealRevenuePlanLine {
  id: number;
  service_id: number | null;
  service_name: string | null;
  contract_kind: ContractKind;
  note: string;
  months: Record<string, number>;
  total_vnd: number;
  /** Tháng đã có doanh thu thật của cơ hội (qua hợp đồng) — không còn tính vào dự báo. */
  replaced_periods: string[];
}

export interface DealRevenuePlan {
  deal_id: number;
  status: RevenuePlanStatus;
  forecast_category: ForecastCategory;
  revenue_plan_closed_at: string | null;
  probability: number;
  value_vnd: number;
  expected_close_date: string | null;
  lines: DealRevenuePlanLine[];
  plan_total_vnd: number;
  replaced_total_vnd: number;
  contracted_months: Record<string, number>;
  contracted_total_vnd: number;
}

export interface ForecastFigures {
  actual_vnd: number;
  contract_forecast_vnd: number;
  won_pending_vnd: number;
  commit_pipeline_vnd: number;
  weighted_pipeline_vnd: number;
  best_pipeline_vnd: number;
  new_expansion_vnd: number;
  kpi_target_vnd: number;
  commit_vnd: number;
  forecast_vnd: number;
  best_vnd: number;
  kpi_forecast_vnd: number;
}

export interface ForecastDeal {
  id: number;
  title: string;
  customer_id: number;
  customer_name: string;
  stage: string;
  probability: number;
  forecast_category: ForecastCategory;
  status: RevenuePlanStatus;
  expected_close_date: string | null;
  am_user_id: number;
  am_name: string;
  year_plan_vnd: number;
  weighted_vnd: number;
  replaced_vnd: number;
  months: Record<string, number>;
}

export interface ForecastResponse {
  year: number;
  current_period: string;
  months: (ForecastFigures & { period: string })[];
  totals: ForecastFigures;
  by_am: { am_user_id: number; am_name: string; totals: ForecastFigures }[];
  deals: ForecastDeal[];
}

export interface RevenueKpiResponse {
  year: number;
  current_period: string;
  months: RevenueKpiMonth[];
  by_am: { am_user_id: number; am_name: string; months: RevenueKpiMonth[] }[];
  entries: RevenueKpiEntry[];
}

/* ---------- Hồ sơ khách hàng 360° (v54) — đối chiếu server/src/services/customerCare.ts ---------- */

export type CareTier = 'vip' | 'key' | 'standard' | 'low';

export interface CareStatus {
  tier: CareTier;
  cadence_days: number;
  cadence_source: 'tier' | 'custom';
  last_contact_at: string | null;
  next_contact_due: string;
  days_overdue: number;
  state: 'ok' | 'due_soon' | 'overdue' | 'never';
}

export interface CustomerHealth {
  level: 'good' | 'attention' | 'risk' | 'new';
  label: string;
  reason: string;
  care: CareStatus;
}

export interface ChurnRisk {
  score: number;
  level: 'low' | 'medium' | 'high';
  factors: string[];
}

export type SuggestionKind =
  'renewal' | 'cross_sell' | 'reopen_quote' | 'reopen_lost' | 'aftercare';

export interface CustomerSuggestion {
  id: number;
  customer_id: number;
  kind: SuggestionKind;
  key: string;
  title: string;
  reason: string;
  value_vnd: number;
  service_id: number | null;
  contract_id: number | null;
  quotation_id: number | null;
  source_deal_id: number | null;
  customer_service_id: number | null;
  status: 'open' | 'accepted' | 'dismissed';
}

export interface SuggestionStats {
  open: number;
  accepted: number;
  dismissed: number;
  acceptance_rate: number | null;
}

export interface TimelineEntry {
  kind:
    | 'interaction'
    | 'deal_created'
    | 'deal_stage'
    | 'quotation'
    | 'contract'
    | 'task_done'
    | 'document';
  at: string;
  title: string;
  meta: string;
  deal_id: number | null;
  card_id: number | null;
  sub_type: string | null;
}

export interface CustomerOverviewData {
  care: CareStatus;
  health: CustomerHealth;
  churn: ChurnRisk;
  revenue: {
    by_year: { year: string; amount_vnd: number; paid_vnd: number }[];
    won_by_year: { year: string; won_vnd: number; deals: number }[];
    by_service: {
      id: number;
      service_id: number | null;
      service_name: string;
      status: string;
      end_date: string | null;
      amount_vnd: number;
    }[];
  };
  expiring: {
    kind: 'contract' | 'service' | 'quotation';
    id: number;
    name: string;
    end_date: string;
    value_vnd: number;
    days_left: number;
  }[];
  upcoming: {
    kind: 'birthday' | 'contract_anniversary';
    date: string;
    title: string;
    contact_id: number | null;
    contract_id: number | null;
  }[];
  timeline: TimelineEntry[];
  suggestions: CustomerSuggestion[];
  suggestion_stats: SuggestionStats;
}
