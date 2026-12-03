import type { ReactNode } from 'react';
import { ChartColumnBig } from 'lucide-react';

/**
 * Cho trong thay cho bieu do doanh thu khi moi gia tri deu bang 0.
 *
 * Truoc day Recharts van ve khung truc 0–4 trong rong — trong nhu bieu do hong
 * chu khong noi "chua co so lieu". Giu nguyen chieu cao cua bieu do (`className`)
 * de bo cuc khong nhay khi du lieu ve hoac khi doi bo loc.
 */
export function RevenueChartEmpty({
  message,
  hint,
  actions,
  className = 'h-48',
}: {
  message: string;
  hint?: string;
  /** Thao tac go bi trang thai trong (Nhập Excel, Thêm doanh thu…). */
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-2 rounded-control border border-dashed border-tr-border bg-tr-surface/60 px-4 py-4 text-center ${className}`}
    >
      <ChartColumnBig size={28} className="text-tr-muted" aria-hidden="true" />
      <p className="text-sm font-medium text-tr-text">{message}</p>
      {hint && <p className="max-w-md text-xs text-tr-muted">{hint}</p>}
      {actions && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{actions}</div>
      )}
    </div>
  );
}
