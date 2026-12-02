import type { ComponentType, ReactNode } from 'react';
import { Link } from 'react-router';
import { focusRing } from './ui';

export type StatTone = 'neutral' | 'success' | 'warning' | 'danger' | 'muted';

const VALUE_TONE: Record<StatTone, string> = {
  neutral: 'text-tr-text',
  muted: 'text-tr-muted',
  success: 'text-tr-success',
  warning: 'text-tr-warning',
  danger: 'text-tr-danger',
};

/* Tone canh bao to ca o (nen tint /10, chu cung mau) — kieu cua o "Quá hạn" o
   Tong quan. Cap chu tren nen /10 duoc check-contrast.mjs khoa. */
const FRAME_TONE: Record<StatTone, string> = {
  neutral: 'bg-tr-panel',
  muted: 'bg-tr-panel',
  success: 'bg-tr-panel',
  warning: 'bg-tr-warning/10 text-tr-warning',
  danger: 'bg-tr-danger/10 text-tr-danger',
};

/**
 * O so lieu KPI dung chung (1.47.0): nhan, gia tri, dong phu, icon tuy chon.
 * Thay bon kieu tu dung (Metric o Tong quan, dai chi so Khach hang, so tron o Co
 * hoi, the Doanh thu). Giu moc `tr-kpi`/`data-tone`/`tr-kpi-value` cho theme Don
 * sac (docs/DESIGN-SYSTEM.md): tone `danger`/`warning` dao nen den o theme do.
 *
 * Co `onClick` -> la nut (vd. loc nhanh theo chi so); `active` danh dau dang loc.
 * Co `href` thi noi goi tu boc bang Link — o day chi lo hinh thuc.
 */
export function StatTile({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'neutral',
  highlight = false,
  onClick,
  to,
  active,
  title,
  ariaLabel,
  size = 'md',
  className = '',
  children,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean | 'true' }>;
  /** `tone` to mau gia tri; `highlight` to ca o (chi voi warning/danger). */
  tone?: StatTone;
  highlight?: boolean;
  onClick?: () => void;
  /** Duong dan khi bam (o KPI dan sang trang chi tiet). */
  to?: string;
  active?: boolean;
  title?: string;
  ariaLabel?: string;
  /** `sm`: o gon trong dai chi so (Co hoi, Khach hang); `md`: o KPI lon (Tong quan). */
  size?: 'sm' | 'md';
  className?: string;
  /** Noi dung them duoi gia tri (vd. thanh tien do). */
  children?: ReactNode;
}) {
  const alarm = highlight && (tone === 'warning' || tone === 'danger');
  const body = (
    <>
      <span
        className={`flex min-w-0 items-center gap-2 text-xs font-medium ${alarm ? '' : 'text-tr-muted'}`}
      >
        {Icon && (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tr-hover">
            <Icon size={14} aria-hidden="true" />
          </span>
        )}
        <span className="min-w-0 truncate">{label}</span>
      </span>
      <span
        className={`tr-kpi-value mt-1 block truncate font-semibold tabular-nums ${size === 'md' ? 'text-2xl' : 'text-lg'} ${VALUE_TONE[tone]}`}
      >
        {value}
      </span>
      {sub && (
        <span className={`mt-0.5 block truncate text-xs ${alarm ? '' : 'text-tr-muted'}`}>
          {sub}
        </span>
      )}
      {children}
    </>
  );
  const frame = `tr-kpi flex min-w-0 flex-col rounded-panel border text-left ${alarm ? FRAME_TONE[tone] : 'bg-tr-panel'} ${
    size === 'md' ? 'p-4' : 'px-3 py-2'
  } ${active ? 'border-tr-primary ring-1 ring-tr-primary' : 'border-tr-border'} ${className}`;

  const interactive = `${frame} transition hover:border-tr-primary/40 hover:bg-tr-hover ${focusRing}`;
  if (to) {
    return (
      <Link to={to} title={title} aria-label={ariaLabel} data-tone={tone} className={interactive}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        aria-label={ariaLabel}
        aria-pressed={active}
        data-tone={tone}
        className={interactive}
      >
        {body}
      </button>
    );
  }
  return (
    <div title={title} aria-label={ariaLabel} data-tone={tone} className={frame}>
      {body}
    </div>
  );
}
