import { Fragment, useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { focusRing } from './ui';

interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
  icon?: ReactNode;
  /** Tiêu đề nhóm hiện ngay trên mục này. Chỉ dùng ở hướng dọc. */
  group?: string;
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
  ariaLabel,
  idPrefix,
  children,
  className = '',
  panelClassName = '',
  orientation = 'horizontal',
  mobileListMode,
  actions,
  activation = 'auto',
  before,
  listTarget,
}: {
  value: T;
  onChange: (value: T) => void;
  items: TabItem<T>[];
  ariaLabel: string;
  idPrefix: string;
  children: ReactNode;
  className?: string;
  panelClassName?: string;
  /**
   * `vertical` dùng cho màn có quá nhiều mục để xếp một hàng ngang.
   *
   * Một dải tab ngang chỉ chứa được chừng sáu mục trước khi phải cuộn, và một
   * dải cuộn không có dấu hiệu gì thì các mục phía sau coi như không tồn tại với
   * người dùng. Cột dọc có chỗ cho nhãn đầy đủ, cho tiêu đề nhóm, và trả lại
   * chiều rộng cho nội dung.
   */
  orientation?: 'horizontal' | 'vertical';
  /** Settings: tren dien thoai chi hien danh sach hoac panel dang chon. */
  mobileListMode?: 'list' | 'panel';
  /** Nut thao tac chinh dat cuoi hang tab (chi huong ngang), vd. "Tạo trang". */
  actions?: ReactNode;
  /**
   * `manual`: phim mui ten chi doi tieu diem, Enter/Space moi mo muc. Dung cho
   * cot Cai dat — moi muc la mot trang nang, va doi muc co the hoi "con thay
   * doi chua luu"; lot qua tung muc bang mui ten khong duoc kich hoat ca hai.
   */
  activation?: 'auto' | 'manual';
  /** Noi dung dat tren danh sach tab o huong doc (vd. o tim cai dat). */
  before?: ReactNode;
  /**
   * Thanh cong cu hop nhat (1.52.0): dai tab (dang Segmented, van role=tab) duoc
   * portal vao phan tu nay tren thanh tren; panel van o cho cu. Chi huong ngang.
   */
  listTarget?: Element | null;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  /* Dai tab ngang tran (dien thoai): mo thang mot tab nam ngoai mep — vd.
     /revenue/base — thi keo tab dang chon vao tam nhin, khong de nguoi dung
     tuong man hinh dang xem la tab dau. */
  useEffect(() => {
    const list = listRef.current;
    if (orientation === 'vertical' || !list || list.scrollWidth <= list.clientWidth) return;
    const tab = list.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!tab) return;
    /* Chi chinh scrollLeft cua chinh dai tab — scrollIntoView se cuon ca trang
       theo chieu doc neu dai tab dang nam ngoai man hinh. */
    const left =
      tab.getBoundingClientRect().left - list.getBoundingClientRect().left + list.scrollLeft;
    const right = left + tab.offsetWidth;
    if (left < list.scrollLeft) list.scrollLeft = left;
    else if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth;
  }, [value, orientation]);
  const panelId = `${idPrefix}-panel`;
  const vertical = orientation === 'vertical';
  const segmented = !vertical && Boolean(listTarget);

  const moveFocus = (event: KeyboardEvent<HTMLButtonElement>, nextIndex: number) => {
    event.preventDefault();
    const next = items[nextIndex];
    if (!next) return;
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[nextIndex]?.focus();
    if (activation === 'auto') onChange(next.value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'Home') return moveFocus(event, 0);
    if (event.key === 'End') return moveFocus(event, items.length - 1);
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      return moveFocus(event, (index + 1) % items.length);
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      return moveFocus(event, (index - 1 + items.length) % items.length);
    }
  };

  const list = (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      aria-orientation={vertical ? 'vertical' : undefined}
      className={
        segmented
          ? `tr-segmented inline-flex rounded-control border border-tr-border bg-tr-panel p-1 shadow-sm ${className}`
          : vertical
            ? `tr-tabs flex flex-col gap-0.5 ${className}`
            : `tr-tabs tr-scroll tr-scroll-x-fade flex flex-nowrap gap-1 overflow-x-auto border-b border-tr-border ${className}`
      }
    >
      {items.map((item, index) => {
        const selected = value === item.value;
        const button = (
          <button
            key={item.value}
            type="button"
            role="tab"
            id={`${idPrefix}-${item.value}`}
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={
              segmented
                ? `tr-segmented-option inline-flex items-center gap-1.5 rounded-control-inner px-3 py-1 text-sm whitespace-nowrap transition ${focusRing} ${
                    selected
                      ? 'bg-tr-primary font-medium text-tr-on-primary'
                      : 'text-tr-subtle hover:bg-tr-hover'
                  }`
                : vertical
                  ? `tr-tab flex min-h-[44px] w-full items-center gap-2 rounded-control px-2.5 text-left text-sm font-medium transition fine:min-h-9 ${focusRing} ${
                      selected
                        ? 'bg-tr-surface text-tr-primary'
                        : 'text-tr-subtle hover:bg-tr-hover hover:text-tr-text'
                    }`
                  : `tr-tab -mb-px inline-flex min-h-[44px] shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm font-medium transition fine:min-h-0 sm:py-2 ${focusRing} ${
                      selected
                        ? 'border-tr-primary text-tr-primary'
                        : 'border-transparent text-tr-subtle hover:text-tr-text'
                    }`
            }
          >
            {item.icon}
            <span className={vertical ? 'min-w-0 truncate' : undefined}>{item.label}</span>
            {item.count ? ` (${item.count})` : ''}
          </button>
        );

        /* Tiêu đề nhóm là phần tử ANH EM của nút, không bọc nút vào một thẻ
           khác: `role="tablist"` đòi các `role="tab"` là con trực tiếp, lồng
           thêm một lớp div sẽ làm trình đọc màn hình mất quan hệ đó. */
        if (vertical && item.group) {
          return (
            <Fragment key={item.value}>
              <div
                role="presentation"
                className="mt-3 px-2.5 pb-1 text-xs font-semibold text-tr-muted first:mt-0"
              >
                {item.group}
              </div>
              {button}
            </Fragment>
          );
        }
        return button;
      })}
    </div>
  );

  const panel = (
    <div
      id={panelId}
      role="tabpanel"
      aria-labelledby={`${idPrefix}-${value}`}
      className={`${mobileListMode === 'list' ? 'max-md:hidden' : ''} ${panelClassName}`}
    >
      {children}
    </div>
  );

  if (segmented && listTarget) {
    return (
      <>
        {createPortal(list, listTarget)}
        {panel}
      </>
    );
  }

  if (!vertical) {
    return (
      <>
        {actions ? (
          <div className="flex items-end gap-3 border-b border-tr-border">
            {/* Vach day cua hang thuoc khung ngoai; dai tab ben trong bo vach rieng
                de khong ve hai lan. */}
            <div className="min-w-0 flex-1 [&>.tr-tabs]:border-b-0">{list}</div>
            <div className="shrink-0 pb-1.5">{actions}</div>
          </div>
        ) : (
          list
        )}
        {panel}
      </>
    );
  }

  /* Dưới md: cột nhóm xếp TRÊN nội dung thay vì quay lại kiểu cuộn ngang — màn
     hẹp chính là nơi dải tab ngang hỏng nặng nhất. */
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] md:gap-6">
      <div
        className={`${mobileListMode === 'panel' ? 'max-md:hidden' : ''} md:sticky md:top-4 md:self-start`}
      >
        {before}
        {list}
      </div>
      {panel}
    </div>
  );
}
