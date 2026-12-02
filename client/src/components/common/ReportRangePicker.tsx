import { t } from '../../i18n/vi';
import type { RangeKey } from '../../lib/reportRange';
import { DateInput, Segmented } from './ui';

/** Bo chon khoang thoi gian dung chung cho trang Báo cáo và Hiệu suất. */
export function ReportRangePicker({
  rangeKey,
  onRangeKeyChange,
  customFrom,
  onCustomFromChange,
  customTo,
  onCustomToChange,
}: {
  rangeKey: RangeKey;
  onRangeKeyChange: (key: RangeKey) => void;
  customFrom: string;
  onCustomFromChange: (value: string) => void;
  customTo: string;
  onCustomToChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        label="Khoảng thời gian"
        value={rangeKey}
        onChange={onRangeKeyChange}
        options={[
          { value: 'month', label: t.reports.thisMonth },
          { value: 'quarter', label: t.reports.thisQuarter },
          { value: 'six', label: t.reports.sixMonths },
          { value: 'custom', label: t.reports.custom },
        ]}
      />
      {rangeKey === 'custom' && (
        <div className="flex items-center gap-2 text-sm">
          <div className="w-40">
            <DateInput
              value={customFrom || null}
              onChange={(value) => onCustomFromChange(value ?? '')}
              aria-label="Từ ngày"
            />
          </div>
          <span className="text-tr-muted" aria-hidden="true">
            →
          </span>
          <div className="w-40">
            <DateInput
              value={customTo || null}
              onChange={(value) => onCustomToChange(value ?? '')}
              aria-label="Đến ngày"
            />
          </div>
        </div>
      )}
    </div>
  );
}
