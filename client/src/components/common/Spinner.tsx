import { Loader2, type LucideIcon } from 'lucide-react';

/**
 * Vong xoay dung chung (1.47.0) — thay cho moi `animate-spin` tu dung.
 *
 * - Co `label`: la mot vung `role="status"` doc duoc ("Đang tải thêm…"), dung khi
 *   vong xoay dung mot minh, khong co chu nao khac bao trang thai.
 * - Khong `label`: chi la hinh trang tri (`aria-hidden`), dung trong nut da tu doi
 *   chu ("Đang lưu…", "Đang tính lại…") — de vung status trong nut se lam ten nut
 *   bi doc kem chu "Đang tải".
 * - `icon` + `spinning`: nut "Làm mới" giu nguyen bieu tuong RefreshCw, chi xoay khi
 *   dang chay.
 *
 * Nguoi dung bat "giam chuyen dong" thi khong xoay (`motion-reduce:animate-none`).
 */
export function Spinner({
  size = 16,
  label,
  icon: Icon = Loader2,
  spinning = true,
  className = '',
}: {
  size?: number;
  label?: string;
  icon?: LucideIcon;
  spinning?: boolean;
  className?: string;
}) {
  const glyph = (
    <Icon
      size={size}
      aria-hidden="true"
      className={`shrink-0 ${spinning ? 'animate-spin motion-reduce:animate-none' : ''} ${label ? '' : className}`}
    />
  );
  if (!label) return glyph;
  return (
    <span role="status" className={`inline-flex items-center ${className}`}>
      {glyph}
      <span className="sr-only">{label}</span>
    </span>
  );
}
