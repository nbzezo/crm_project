import type { HTMLAttributes, ReactNode } from 'react';
import { useMatches } from 'react-router';

type PageWidth = 'default' | 'wide' | 'content' | 'narrow';
type PageSpacing = 'none' | 'sm' | 'md' | 'lg';

const WIDTHS: Record<PageWidth, string> = {
  default: '',
  wide: 'mx-auto w-full max-w-[112rem]',
  content: 'mx-auto w-full max-w-[1400px]',
  narrow: 'mx-auto w-full max-w-4xl',
};

const SPACING: Record<PageSpacing, string> = {
  none: '',
  sm: 'space-y-3',
  md: 'space-y-4',
  lg: 'space-y-5',
};

export function PageShell({
  width = 'default',
  spacing = 'md',
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  width?: PageWidth;
  spacing?: PageSpacing;
}) {
  return (
    /* Khoang chua cho nut "Tạo nhanh" (truoc la md:pb-28 o day) nay do <main> lo
       qua --tr-fab-clearance (App.tsx), de trang khong dung PageShell cung duoc. */
    <div
      {...props}
      className={`${WIDTHS[width]} ${SPACING[spacing]} p-4 pb-6 md:p-6 ${className}`}
    />
  );
}

/**
 * Co chu DUY NHAT cua <h1> cap trang (1.47.0): 20px tren mobile, 24px/600 tu md.
 * PageHeader, DetailHeader, Tong quan, chi tiet du an, Cong viec, Tro ly AI… deu
 * dung hang nay thay vi tu dat co (truoc co 16/18/20/24/30px).
 * `tr-display`/`tr-display-page`: moc theme Don sac (xem docs/DESIGN-SYSTEM.md).
 */
export const PAGE_TITLE_CLASS =
  'tr-display tr-display-page text-xl font-semibold tracking-tight text-tr-text md:text-2xl';

/**
 * Tieu de trang dung chung. Bo `title` thi tu lay ten tu `handle.title` cua
 * route dang mo — cung mot nguon voi sidebar va document.title, nen khong the
 * lech nhau nhu truoc.
 */
export function PageHeader({
  title,
  description,
  actions,
  align = 'start',
  className = '',
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  align?: 'start' | 'center';
  className?: string;
}) {
  const matches = useMatches();
  const routeTitle = [...matches]
    .reverse()
    .map((match) => (match.handle as { title?: string } | undefined)?.title)
    .find(Boolean);

  const shownTitle = title ?? routeTitle;
  /* Duoi md thanh tren cung da hien ten route: tieu de trung ten thi chi con cho
     trinh doc man hinh (.tr-title-dup trong index.css). Tieu de rieng (ten ban ghi,
     "Trợ lý công việc & CRM"…) van hien. */
  const duplicatesTopbar = title === undefined || title === routeTitle;

  return (
    <header
      className={`${actions ? `flex flex-wrap justify-between gap-4 ${align === 'center' ? 'items-center' : 'items-start'}` : ''} ${className}`}
    >
      {/* basis 12rem chu khong phai 0: voi `flex-1` (basis 0) flex-wrap khong bao gio
          day nhom nut xuong dong, nen o man hep tieu de bi bop con mot chu moi
          dong (vd. /projects: o loc luu tru + nut "Dự án mới"). */}
      <div className="min-w-0 flex-[1_1_12rem]">
        {/* tr-display / tr-rule: moc cho theme Don sac, khong co style o theme khac */}
        <h1 className={`${PAGE_TITLE_CLASS} ${duplicatesTopbar ? 'tr-title-dup' : ''}`}>
          {shownTitle}
        </h1>
        <span className="tr-rule" aria-hidden="true" />
        {description && <p className="mt-1 text-sm text-tr-muted">{description}</p>}
      </div>
      {actions}
    </header>
  );
}
