import type { ReactNode } from 'react';

/**
 * Huy hieu theo NGHIA (1.47.0). Mot trong hai ho huy hieu con lai:
 *  - `ColorBadge` (ui.tsx): mau DU LIEU nguoi dung cau hinh (nhan, giai doan, uu tien).
 *  - `Badge` (file nay): trang thai co nghia co dinh — nen tint, chu dam.
 *
 * Cap chu/nen cua moi tone deu duoc check-contrast.mjs khoa >= 4,5:1 o 4 theme
 * (`/15` cua token, va `--tr-subtle` tren `--tr-hover-strong`). `review` la ngoai
 * le co ten: tim "Đang review"/ben cung cap dung cap `--tr-review-*` dac.
 */
export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'review';

export const BADGE_TONE: Record<BadgeTone, string> = {
  neutral: 'bg-tr-hover-strong text-tr-subtle',
  info: 'bg-tr-primary/15 text-tr-primary',
  success: 'bg-tr-success/15 text-tr-success',
  warning: 'bg-tr-warning/15 text-tr-warning',
  danger: 'bg-tr-danger/15 text-tr-danger',
  review: 'bg-tr-review-bg text-tr-review-fg',
};

export function Badge({
  tone = 'neutral',
  dot = false,
  title,
  label,
  className = '',
  children,
}: {
  tone?: BadgeTone;
  /** Cham tron dau huy hieu (mau theo chu) — cho trang thai hoat dong/tam dung… */
  dot?: boolean | ReactNode;
  title?: string;
  /** Ten truy cap day du khi chu hien thi rut gon (vd. "Rủi ro: 30 ngày không liên hệ"). */
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      aria-label={label}
      className={`inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${BADGE_TONE[tone]} ${className}`}
    >
      {dot === true ? (
        <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
      ) : (
        dot || null
      )}
      {children}
    </span>
  );
}
