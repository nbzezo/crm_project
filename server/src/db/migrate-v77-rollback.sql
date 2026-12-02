/* Quay ve v76: bo ke hoach doanh thu cua co hoi, hai cot du bao tren deals va quyen
   report.forecast. Doanh thu that (customer_services / service_revenues) khong bi dong toi. */
DROP TABLE IF EXISTS deal_revenue_forecasts;
DROP TABLE IF EXISTS deal_revenue_lines;
ALTER TABLE deals DROP COLUMN revenue_plan_closed_at;
ALTER TABLE deals DROP COLUMN forecast_category;
DELETE FROM position_permissions WHERE resource = 'report.forecast';
