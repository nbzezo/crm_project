import type { ForecastCategory, RevenuePlanStatus } from '../types';

/** Hạng mục dự báo do người bán chọn — độc lập với giai đoạn (v77). */
export const FORECAST_CATEGORY_LABEL: Record<ForecastCategory, string> = {
  commit: 'Cam kết',
  best_case: 'Khả năng cao',
  pipeline: 'Pipeline',
  omitted: 'Loại trừ',
};

export const FORECAST_CATEGORY_HINT: Record<ForecastCategory, string> = {
  commit: 'Chắc chắn ký trong kỳ — tính đủ vào con số "Cam kết".',
  best_case: 'Nhiều khả năng ký — chỉ tính vào "Dự báo" (× xác suất) và "Tốt nhất".',
  pipeline: 'Đang theo — chỉ tính vào "Dự báo" (× xác suất) và "Tốt nhất".',
  omitted: 'Không tính vào bất kỳ con số dự báo nào.',
};

export const FORECAST_CATEGORY_ORDER: ForecastCategory[] = [
  'commit',
  'best_case',
  'pipeline',
  'omitted',
];

export const PLAN_STATUS_LABEL: Record<RevenuePlanStatus, string> = {
  open: 'Đang theo',
  omitted: 'Loại trừ',
  won_pending: 'Thành công, chờ hợp đồng',
  lost: 'Thất bại',
  closed: 'Đã đóng kế hoạch',
};

export const PLAN_STATUS_HINT: Record<RevenuePlanStatus, string> = {
  open: 'Kế hoạch được tính vào dự báo theo xác suất của cơ hội.',
  omitted: 'Cơ hội xếp hạng "Loại trừ" — kế hoạch không tính vào dự báo.',
  won_pending:
    'Cơ hội đã Thành công nhưng chưa có doanh thu thật — kế hoạch tính 100% vào dự báo. Hệ thống KHÔNG tự tạo dòng doanh thu: nhập doanh thu theo hợp đồng ký thực tế ở màn Doanh thu.',
  lost: 'Cơ hội Thất bại — kế hoạch không tính vào dự báo.',
  closed: 'Đã đóng kế hoạch bằng tay — không tính vào dự báo.',
};
