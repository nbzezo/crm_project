import { CalendarDays, ChevronDown, GanttChartSquare, Table2, Trello } from 'lucide-react';
import { Popover, PopoverItem, usePopover } from '../common/Popover';
import { t } from '../../i18n/vi';
import { focusRing } from '../common/ui';

export type BoardViewMode = 'board' | 'calendar' | 'timeline' | 'table';

export interface BoardViewOption {
  value: BoardViewMode;
  label: string;
  icon: typeof Trello;
}

export const BOARD_VIEWS: BoardViewOption[] = [
  { value: 'board', label: 'Kanban', icon: Trello },
  { value: 'calendar', label: t.nav.calendar, icon: CalendarDays },
  { value: 'timeline', label: t.nav.timeline, icon: GanttChartSquare },
  { value: 'table', label: 'Bảng tính', icon: Table2 },
];

/**
 * Chip đổi dạng xem cạnh tên bảng — chuyển ngay trong bảng hiện tại,
 * không điều hướng sang trang khác.
 */
export function BoardViewChip({
  value,
  onChange,
  views = BOARD_VIEWS,
}: {
  value: BoardViewMode;
  onChange: (mode: BoardViewMode) => void;
  /** Nơi hiển thị dạng 'board' khác Kanban (tab Công việc của dự án) tự đặt nhãn. */
  views?: BoardViewOption[];
}) {
  const pop = usePopover();
  const current = views.find((v) => v.value === value)!;
  const Icon = current.icon;

  return (
    <>
      <button
        onClick={pop.toggle}
        className="inline-flex items-center gap-1.5 rounded-control px-2 py-1.5 text-sm font-medium text-white transition hover:bg-white/20"
        title="Đổi dạng xem của luồng việc này"
      >
        <Icon size={16} />
        {current.label}
        <ChevronDown size={14} />
      </button>
      <Popover open={pop.open} anchor={pop.anchor} onClose={pop.close} title="Dạng xem" width={240}>
        {views.map(({ value: mode, label, icon: ItemIcon }) => (
          <PopoverItem
            key={mode}
            icon={<ItemIcon size={16} />}
            onClick={() => {
              onChange(mode);
              pop.close();
            }}
          >
            <span className={mode === value ? 'font-semibold text-tr-primary' : ''}>{label}</span>
          </PopoverItem>
        ))}
      </Popover>
    </>
  );
}

export function BoardViewSegmented({
  value,
  onChange,
}: {
  value: BoardViewMode;
  onChange: (mode: BoardViewMode) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Dạng xem"
      className="flex w-full gap-1 rounded-panel bg-white/10 p-1"
    >
      {BOARD_VIEWS.map(({ value: mode, label, icon: Icon }) => {
        const active = mode === value;
        return (
          <button
            key={mode}
            type="button"
            aria-pressed={active}
            aria-label={label}
            onClick={() => onChange(mode)}
            className={`flex h-11 min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-control text-sm font-semibold whitespace-nowrap transition ${focusRing} ${active ? 'flex-[2.4] bg-tr-panel text-tr-primary' : 'flex-1 text-white hover:bg-white/15'}`}
          >
            <Icon size={16} aria-hidden="true" />
            {active && <span className="truncate">{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
