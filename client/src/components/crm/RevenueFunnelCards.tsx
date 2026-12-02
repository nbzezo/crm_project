import { ChevronRight } from 'lucide-react';
import { REVENUE_STAGE_COLORS, t } from '../../i18n/vi';
import { formatShare, formatVND, formatVNDShort } from '../../lib/format';
import type { RevenueStage } from '../../types';
import { StatTile } from '../common/StatTile';

interface RevenueFunnelTotal {
  amount: number;
  forecast: number;
  reconciled: number;
  invoiced: number;
  paid: number;
}

interface RevenueFunnelCardsProps {
  total: RevenueFunnelTotal;
  detailed?: boolean;
  lineCount?: number;
  year?: number;
}

/** Thẻ KPI phễu doanh thu dùng chung cho tổng quan và hồ sơ khách hàng. */
export function RevenueFunnelCards({
  total,
  detailed = false,
  lineCount = 0,
  year,
}: RevenueFunnelCardsProps) {
  const variance = total.amount - total.forecast;
  const remaining = Math.max(total.amount - total.paid, 0);

  const stageCards: {
    key: RevenueStage | 'amount';
    label: string;
    value: number;
    color?: string;
    hint?: string;
  }[] = [
    { key: 'amount', label: t.revenueFunnel.amount ?? '', value: total.amount },
    {
      key: 'reconciled',
      label: t.revenueFunnel.reconciled ?? '',
      value: total.reconciled,
      color: REVENUE_STAGE_COLORS.reconciled,
      hint: t.revenueFunnelHint.reconciled,
    },
    {
      key: 'invoiced',
      label: t.revenueFunnel.invoiced ?? '',
      value: total.invoiced,
      color: REVENUE_STAGE_COLORS.invoiced,
      hint: t.revenueFunnelHint.invoiced,
    },
    {
      key: 'paid',
      label: t.revenueFunnel.paid ?? '',
      value: total.paid,
      color: REVENUE_STAGE_COLORS.paid,
    },
  ];

  if (!detailed) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stageCards.map((card) => (
          <StatTile
            key={card.key}
            size="sm"
            label={<SwatchLabel color={card.color}>{card.label}</SwatchLabel>}
            value={formatVND(card.value)}
            sub={
              card.key === 'amount'
                ? `${t.revenue.forecast} ${formatVNDShort(total.forecast)}`
                : undefined
            }
          />
        ))}
      </div>
    );
  }

  /** Doanh thu → đối soát → xuất hóa đơn → thu tiền → còn phải thu, thể hiện như một tiến trình. */
  const cards: {
    key: RevenueStage | 'amount' | 'remaining';
    label: string;
    value: number;
    color?: string;
    hint?: string;
  }[] = [...stageCards, { key: 'remaining', label: t.revenue.remaining, value: remaining }];

  return (
    <div>
      <div className="mb-2 text-xs text-tr-muted">
        {lineCount} dòng dịch vụ{year ? ` · năm ${year}` : ''}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {cards.map((card, i) => {
          const isAmount = card.key === 'amount';
          const isRemaining = card.key === 'remaining';
          return (
            <StatTile
              key={card.key}
              size="sm"
              className="relative"
              title={card.hint}
              tone={isRemaining ? 'warning' : 'neutral'}
              label={
                <SwatchLabel color={card.color} warning={isRemaining}>
                  {card.label}
                </SwatchLabel>
              }
              value={formatVND(card.value)}
              sub={
                isAmount ? (
                  <>
                    {variance !== 0 && (
                      <span
                        className={`block ${variance > 0 ? 'text-tr-success' : 'text-tr-danger'}`}
                      >
                        {variance > 0 ? '↑' : '↓'} {formatVND(Math.abs(variance))} so với kế hoạch
                      </span>
                    )}
                    <span className="block">Kế hoạch: {formatVND(total.forecast)}</span>
                  </>
                ) : isRemaining ? (
                  `${formatShare(remaining, total.amount)} doanh thu chưa thu`
                ) : (
                  `${formatShare(card.value, total.amount)} tổng doanh thu`
                )
              }
            >
              {i < cards.length - 1 && (
                <ChevronRight
                  size={14}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 -right-[9px] z-10 hidden -translate-y-1/2 text-tr-muted/40 lg:block"
                />
              )}
            </StatTile>
          );
        })}
      </div>
    </div>
  );
}

/** Nhan o KPI kem o mau giai doan (mau du lieu, giong chu giai bieu do). */
function SwatchLabel({
  color,
  warning = false,
  children,
}: {
  color?: string;
  warning?: boolean;
  children: string;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {warning ? (
        <span
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-compact bg-tr-warning"
          aria-hidden="true"
        />
      ) : (
        color && (
          <span
            className="inline-block h-2.5 w-2.5 shrink-0 rounded-compact"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
        )
      )}
      <span className="truncate">{children}</span>
    </span>
  );
}
