/* v77 (1.46.0): ke hoach doanh thu theo thang cua co hoi — nen cua du bao doanh thu
   cuoi nam.

   KE HOACH CHI LA DU KIEN. Co hoi chuyen Thang KHONG tu sinh dong doanh thu
   (`customer_services`) hay o doanh thu (`service_revenues`): doanh thu that van chi nhap
   theo hop dong ky thuc te. Hai bang duoi day khong bao gio duoc ghi sang bang doanh thu.

   - deal_revenue_lines: moi co hoi co mot hoac nhieu dong ke hoach, MOI DONG MOT DICH VU
     (khop nhom Moi / Mo rong va bao cao theo dich vu ben Doanh thu).
   - deal_revenue_forecasts: so tien du kien cua dong theo thang (period 'YYYY-MM'). Cung
     hinh voi service_revenues de man du bao cong hai ben theo cung mot truc thang.
   - deals.forecast_category: hang muc du bao do nguoi ban chon — Cam ket / Kha nang cao /
     Pipeline / Loai tru. Doc lap voi giai doan; con so "Du bao" van dung xac suat.
   - deals.revenue_plan_closed_at: "Dong ke hoach" bang tay khi hop dong that khong noi duoc
     ve co hoi (contracts.deal_id trong) ma doanh thu da nhap ben Doanh thu.

   Ke hoach TU RUT khoi du bao o thang ma da co doanh thu that cua chinh co hoi do: dong
   doanh thu -> hop dong -> contracts.deal_id = co hoi, cung dich vu, amount_vnd > 0. Suy ra
   luc doc, khong luu — sua hop dong hay doanh thu thi du bao tu dung theo. */

CREATE TABLE deal_revenue_lines (
  id INTEGER PRIMARY KEY,
  deal_id INTEGER NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
  contract_kind TEXT NOT NULL DEFAULT 'new' CHECK (contract_kind IN ('new','expansion')),
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  position REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX idx_deal_revenue_lines_deal ON deal_revenue_lines(deal_id, position);

CREATE TABLE deal_revenue_forecasts (
  line_id INTEGER NOT NULL REFERENCES deal_revenue_lines(id) ON DELETE CASCADE,
  period TEXT NOT NULL CHECK (period GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]'),
  amount_vnd INTEGER NOT NULL DEFAULT 0 CHECK (amount_vnd >= 0),
  PRIMARY KEY (line_id, period)
) WITHOUT ROWID;
CREATE INDEX idx_deal_revenue_forecasts_period ON deal_revenue_forecasts(period);

ALTER TABLE deals ADD COLUMN forecast_category TEXT NOT NULL DEFAULT 'pipeline'
  CHECK (forecast_category IN ('commit','best_case','pipeline','omitted'));
ALTER TABLE deals ADD COLUMN revenue_plan_closed_at TEXT;

/* Quyen moi `report.forecast` (Xem / Xuat). Luu thua: vi tri nao khong co dong la CAM —
   chi Quan tri he thong va Tong giam doc duoc cap san, con lai quan tri tu gan o
   Cai dat -> Vi tri & phan quyen. */
INSERT OR IGNORE INTO position_permissions (position_id, resource, action, scope)
SELECT p.id, 'report.forecast', a.action, 'all'
  FROM positions p
  CROSS JOIN (SELECT 'read' AS action UNION ALL SELECT 'export') a
 WHERE p.code IN ('system_admin', 'ceo');
