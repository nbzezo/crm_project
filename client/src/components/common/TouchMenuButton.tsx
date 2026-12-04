import type { SyntheticEvent } from 'react';
import { Ellipsis } from 'lucide-react';
import { t } from '../../i18n/vi';
import { focusRing } from './ui';

const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * Nut "…" mo menu ngu canh tren man cam ung (con tro chinh `coarse`).
 *
 * Tren the keo-tha, TouchSensor cua dnd-kit bat keo truoc khi cham giu 500ms kip
 * mo menu, nen iOS (khong ban `contextmenu`) khong co cach nao mo menu — nut nay
 * la loi vao hien ro. Con tro chinh xac (chuot/trackpad) thi an han (`display:
 * none`, ra khoi cay truy cap): da co chuot phai va Shift+F10.
 *
 * Chan lan truyen pointer/touch/mouse/click/phim de khong kich hoat keo-tha, cham
 * giu hay onClick/Enter cua the cha. Vung cham 44×44, bieu tuong nho ben trong.
 */
export function TouchMenuButton({
  title,
  onOpen,
  className = '',
}: {
  /** Ten doi tuong, dung cho nhan "Thao tác cho <title>". */
  title: string;
  onOpen: (anchor: HTMLButtonElement) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={t.contextMenu.actionsFor(title)}
      aria-haspopup="menu"
      onPointerDown={stop}
      onTouchStart={stop}
      onMouseDown={stop}
      onKeyDown={stop}
      onContextMenu={stop}
      onClick={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onOpen(event.currentTarget);
      }}
      className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-control text-tr-muted pointer-coarse:flex ${focusRing} ${className}`}
    >
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-tr-hover text-tr-subtle">
        <Ellipsis size={16} aria-hidden="true" />
      </span>
    </button>
  );
}
