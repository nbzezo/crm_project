import { useId, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { focusRing } from './ui';
import { t } from '../../i18n/vi';

/**
 * Khung "xem nhanh" neo canh phai danh sach (kieu inspector cua macOS) — ban
 * KHONG modal cua `Drawer`: khong lop phu, khong bay focus, khong khoa cuon; trang
 * ben trai van bam/go duoc. Cung API title/children/footer voi Drawer de mot noi
 * dung dung duoc ca hai dang.
 *
 * Dinh (`sticky`) trong vung cuon <main>, cao bang khung nhin tru thanh tren
 * (h-14), le tren/duoi cua PageShell va khoang chua nut "Tạo nhanh"
 * (--tr-fab-clearance) de nut noi khong che day khung. Noi dung tu cuon rieng.
 * Esc chi dong khi focus dang nam trong khung.
 */
export function InspectorPane({
  open,
  onClose,
  title,
  children,
  footer,
  className = 'w-[22rem]',
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  const titleId = useId();
  if (!open) return null;

  return (
    <section
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      className={`tr-anim-fade sticky top-4 flex h-[calc(100dvh_-_3.5rem_-_2rem_-_var(--tr-fab-clearance))] min-h-80 shrink-0 flex-col self-start overflow-hidden rounded-panel border border-tr-border bg-tr-panel shadow-sm ${className}`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-tr-border px-4 py-3">
        <div
          id={titleId}
          className="tr-display min-w-0 flex-1 text-base font-semibold text-tr-text"
        >
          {title}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.common.close}
          title={`${t.common.close} (Esc)`}
          className={`-me-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-tr-muted transition hover:bg-tr-hover hover:text-tr-text fine:h-8 fine:w-8 ${focusRing}`}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="tr-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>

      {footer && (
        <div className="flex flex-wrap gap-2 border-t border-tr-border px-4 py-3">{footer}</div>
      )}
    </section>
  );
}
