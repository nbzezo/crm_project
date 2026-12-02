import { Lock } from 'lucide-react';
import { useLockStore } from '../../stores/lockStore';
import { topbarIconBase, topbarIconIdle } from '../layout/topbarStyles';

/** Nut khoa man hinh tren thanh tren, nhom he thong (sau Cai dat). */
export function LockButton({ className = '' }: { className?: string }) {
  const lock = useLockStore((s) => s.lock);
  return (
    <button
      type="button"
      onClick={lock}
      aria-label="Khóa màn hình"
      title="Khóa màn hình (Ctrl + Shift + L)"
      className={`${topbarIconBase} ${topbarIconIdle} ${className}`}
    >
      <Lock size={20} aria-hidden="true" />
    </button>
  );
}
