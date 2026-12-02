import { t } from '../../i18n/vi';
import type { ProjectHealth } from '../../types';
import { Badge, type BadgeTone } from '../common/Badge';

/** Màu sức khỏe — đỏ/vàng/xanh, đọc được trong một cái liếc mắt qua danh sách. */
const HEALTH_TONE: Record<ProjectHealth, BadgeTone> = {
  unknown: 'neutral',
  green: 'success',
  amber: 'warning',
  red: 'danger',
};

/**
 * Nhan suc khoe du an.
 *
 * Tach rieng khoi ProjectsPage vi DealDetailPage cung dung: nhap tu trang do keo
 * ca chunk route ProjectsPage (kem Modal, AssigneePicker…) ve chi de ve mot nhan
 * chin dong.
 */
export function HealthBadge({ health }: { health: ProjectHealth }) {
  return <Badge tone={HEALTH_TONE[health]}>{t.projectHealth[health]}</Badge>;
}
