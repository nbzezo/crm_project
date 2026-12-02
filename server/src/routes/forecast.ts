import { Router } from 'express';
import ExcelJS from 'exceljs';
import { requirePermission } from '../middleware/currentUser.ts';
import { cacheResponse } from '../lib/responseCache.ts';
import { revenueForecastReport } from '../services/revenueForecast.ts';

/*
 * Du bao doanh thu cuoi nam (1.46.0). Quyen rieng `report.forecast`: pham vi cua quyen
 * nay loc ca dong doanh thu lan co hoi, nen nguoi xem du bao khong can quyen mo tung
 * co hoi.
 */
const router = Router();

function resolveYear(value: unknown): number {
  const year = Number(value);
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : new Date().getFullYear();
}

router.get('/', requirePermission('report.forecast', 'read'), cacheResponse, (req, res) => {
  res.json(revenueForecastReport(req, resolveYear(req.query.year)));
});

const STATUS_LABEL: Record<string, string> = {
  open: 'Đang theo',
  won_pending: 'Thành công, chờ hợp đồng',
  omitted: 'Loại trừ',
};
const CATEGORY_LABEL: Record<string, string> = {
  commit: 'Cam kết',
  best_case: 'Khả năng cao',
  pipeline: 'Pipeline',
  omitted: 'Loại trừ',
};

router.get('/export.xlsx', requirePermission('report.forecast', 'export'), async (req, res) => {
  const year = resolveYear(req.query.year);
  const report = revenueForecastReport(req, year);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'WorkFlow';
  const money = '#,##0';

  const ws = wb.addWorksheet('Dự báo theo tháng', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Tháng', key: 'period', width: 10 },
    { header: 'Thực tế', key: 'actual_vnd', width: 16 },
    { header: 'Dự kiến theo HĐ', key: 'contract_forecast_vnd', width: 16 },
    { header: 'Thành công, chờ HĐ', key: 'won_pending_vnd', width: 16 },
    { header: 'Pipeline × xác suất', key: 'weighted_pipeline_vnd', width: 18 },
    { header: 'Pipeline toàn bộ', key: 'best_pipeline_vnd', width: 16 },
    { header: 'Cam kết', key: 'commit_vnd', width: 16 },
    { header: 'Dự báo', key: 'forecast_vnd', width: 16 },
    { header: 'Tốt nhất', key: 'best_vnd', width: 16 },
    { header: 'Mới + Mở rộng dự báo', key: 'kpi_forecast_vnd', width: 20 },
    { header: 'Chỉ tiêu KPI', key: 'kpi_target_vnd', width: 16 },
  ];
  for (const m of report.months) ws.addRow(m);
  ws.addRow({ ...report.totals, period: `Năm ${year}` }).font = { bold: true };
  ws.getRow(1).font = { bold: true };
  for (let c = 2; c <= 11; c++) ws.getColumn(c).numFmt = money;

  const am = wb.addWorksheet('Theo AM', { views: [{ state: 'frozen', ySplit: 1 }] });
  am.columns = [
    { header: 'AM', key: 'am_name', width: 24 },
    { header: 'Thực tế', key: 'actual_vnd', width: 16 },
    { header: 'Dự kiến theo HĐ', key: 'contract_forecast_vnd', width: 16 },
    { header: 'Thành công, chờ HĐ', key: 'won_pending_vnd', width: 16 },
    { header: 'Cam kết', key: 'commit_vnd', width: 16 },
    { header: 'Dự báo', key: 'forecast_vnd', width: 16 },
    { header: 'Tốt nhất', key: 'best_vnd', width: 16 },
    { header: 'Chỉ tiêu KPI', key: 'kpi_target_vnd', width: 16 },
  ];
  for (const row of report.by_am)
    am.addRow({ ...row.totals, am_name: row.am_name || 'Chưa gán AM' });
  am.getRow(1).font = { bold: true };
  for (let c = 2; c <= 8; c++) am.getColumn(c).numFmt = money;

  const deals = wb.addWorksheet('Cơ hội', { views: [{ state: 'frozen', ySplit: 1 }] });
  deals.columns = [
    { header: 'Cơ hội', key: 'title', width: 32 },
    { header: 'Khách hàng', key: 'customer_name', width: 28 },
    { header: 'AM', key: 'am_name', width: 20 },
    { header: 'Trạng thái', key: 'status', width: 20 },
    { header: 'Hạng mục', key: 'category', width: 14 },
    { header: 'Xác suất %', key: 'probability', width: 10 },
    { header: 'Kế hoạch trong năm', key: 'year_plan_vnd', width: 18 },
    { header: 'Tính vào Dự báo', key: 'weighted_vnd', width: 18 },
    { header: 'Đã có doanh thu thật', key: 'replaced_vnd', width: 18 },
  ];
  for (const d of report.deals)
    deals.addRow({
      ...d,
      status: STATUS_LABEL[d.status] ?? d.status,
      category: CATEGORY_LABEL[d.forecast_category] ?? d.forecast_category,
    });
  deals.getRow(1).font = { bold: true };
  for (const c of [7, 8, 9]) deals.getColumn(c).numFmt = money;

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename=du-bao-doanh-thu-${year}.xlsx`);
  res.send(buffer);
});

export default router;
