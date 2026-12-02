import { Badge, type BadgeTone } from '../common/Badge';
import type { CustomerHealth } from '../../types';

/** Muc suc khoe khach hang -> tone y nghia. Mot noi duy nhat cho bang, the va Drawer. */
export const CUSTOMER_HEALTH_TONE: Record<CustomerHealth['level'], BadgeTone> = {
  good: 'success',
  attention: 'warning',
  risk: 'danger',
  new: 'neutral',
};

/**
 * Nhan suc khoe khach hang (1.47.0). Truoc day co hai ban tu dung — `HealthBadge`
 * o CustomersPage (o hai dong nen tint) va `HealthPill` o CustomerDrawer — nay
 * cung la `Badge`. `showReason` hien ly do ngay duoi nhan (bang/the danh sach);
 * khong hien thi ly do van nam trong `title` va ten truy cap.
 */
export function CustomerHealthBadge({
  health,
  showReason = false,
}: {
  health: Pick<CustomerHealth, 'level' | 'label' | 'reason'>;
  showReason?: boolean;
}) {
  const badge = (
    <Badge
      tone={CUSTOMER_HEALTH_TONE[health.level]}
      title={health.reason}
      label={showReason ? undefined : `${health.label}: ${health.reason}`}
    >
      {health.label}
    </Badge>
  );
  if (!showReason) return badge;
  return (
    <span className="inline-flex max-w-full flex-col items-start gap-1">
      {badge}
      <span className="max-w-full truncate text-xs text-tr-muted" title={health.reason}>
        {health.reason}
      </span>
    </span>
  );
}
