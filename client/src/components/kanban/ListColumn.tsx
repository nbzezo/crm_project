import { memo, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDownAZ,
  ArrowLeft,
  ArrowRight,
  ArrowDownWideNarrow,
  CalendarClock,
  ChevronsLeftRight,
  CircleDot,
  Clock3,
  Copy,
  MoreHorizontal,
  GripVertical,
  Plus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { CardItem } from './CardItem';
import { Popover, PopoverItem, usePopover } from '../common/Popover';
import { Button, focusRing } from '../common/ui';
import { t } from '../../i18n/vi';
import { useUiStore } from '../../stores/uiStore';
import { COARSE_QUERY, useMediaQuery } from '../../lib/useMediaQuery';
import { CARD_STATUS_TEXT, CARD_STATUS_TONE } from '../tasks/CardStatusControl';
import { useTaskStatuses } from '../../lib/taskStatuses';
import type { Card, Label, List } from '../../types';

export type SortBy = 'created_desc' | 'created_asc' | 'due' | 'title' | 'priority';

interface Props {
  list: List;
  cards: Card[];
  hiddenCount: number;
  labels: Label[];
  onCardClick: (id: number) => void;
  onAddCard: (listId: number, title: string) => void;
  onRenameList: (listId: number, name: string) => void;
  onDeleteList: (listId: number) => void;
  onCopyList: (listId: number) => void;
  onSortList: (listId: number, by: SortBy) => void;
  onCollapseList: (listId: number, collapsed: boolean) => void;
  /** Khai báo cột này nghĩa là trạng thái nào (v19); `null` = không mang nghĩa. */
  onMapStatus: (listId: number, status: string | null) => void;
  onMoveList: (listId: number, direction: -1 | 1) => void;
  canMoveLeft: boolean;
  canMoveRight: boolean;
}

export const ListColumn = memo(function ListColumn({
  list,
  cards,
  hiddenCount,
  labels,
  onCardClick,
  onAddCard,
  onRenameList,
  onDeleteList,
  onCopyList,
  onSortList,
  onCollapseList,
  onMapStatus,
  onMoveList,
  canMoveLeft,
  canMoveRight,
}: Props) {
  const statuses = useTaskStatuses();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(list.name);
  const menu = usePopover();
  const [sortMenu, setSortMenu] = useState(false);
  const [statusMenu, setStatusMenu] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const openTaskComposer = useUiStore((s) => s.openTaskComposer);
  const coarsePointer = useMediaQuery(COARSE_QUERY);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `list-${list.id}`,
    data: { type: 'list', listId: list.id },
  });

  /* Vung tha rieng cho than cot: cot rong van nhan duoc the, va co the
     to sang vien khi the dang o tren de nguoi dung biet se tha vao dau. */
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `list-drop-${list.id}`,
    data: { type: 'list', listId: list.id },
  });

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  const submitCard = () => {
    const title = draft.trim();
    if (!title) return;
    onAddCard(list.id, title);
    setDraft('');
    // Trello giu composer mo de go tiep the ke tiep
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  if (list.is_collapsed) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="tr-list flex h-full max-h-full w-11 shrink-0 flex-col items-center gap-3 rounded-panel bg-tr-list py-2"
      >
        <button
          type="button"
          {...attributes}
          {...listeners}
          className={`touch-none flex h-11 w-11 cursor-grab items-center justify-center rounded-control text-tr-muted active:cursor-grabbing fine:h-8 ${focusRing}`}
          aria-label={`Di chuyển cột ${list.name}`}
        >
          <GripVertical size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onCollapseList(list.id, false)}
          className="rounded-control p-1.5 text-tr-subtle transition hover:bg-tr-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tr-primary"
          aria-label={`Mở rộng cột ${list.name}`}
        >
          <ChevronsLeftRight size={16} aria-hidden="true" />
        </button>
        <span className="rounded-compact bg-tr-hover px-1.5 text-xs text-tr-subtle">
          {cards.length}
        </span>
        <span
          className="text-sm font-semibold whitespace-nowrap text-tr-text"
          style={{ writingMode: 'vertical-rl' }}
        >
          {list.name}
        </span>
      </div>
    );
  }

  return (
    <>
      <div
        ref={setNodeRef}
        style={style}
        role="group"
        aria-label={`Danh sách ${list.name}`}
        className={`tr-list flex max-h-full w-[min(calc(100vw-3rem),340px)] shrink-0 snap-start flex-col rounded-panel bg-tr-list transition-[box-shadow] md:w-[272px] ${
          isOver ? 'ring-2 ring-tr-primary' : ''
        }`}
      >
        <header className="flex items-start gap-1 px-2 pt-2.5 pb-1.5">
          <button
            type="button"
            {...attributes}
            {...listeners}
            className={`touch-none hidden h-11 w-11 shrink-0 cursor-grab items-center justify-center rounded-control text-tr-muted active:cursor-grabbing hoverable:flex fine:h-8 fine:w-7 ${focusRing}`}
            aria-label={`Di chuyển cột ${list.name}`}
          >
            <GripVertical size={16} aria-hidden="true" />
          </button>
          {editingName ? (
            <input
              autoFocus
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() => {
                setEditingName(false);
                if (nameDraft.trim() && nameDraft !== list.name)
                  onRenameList(list.id, nameDraft.trim());
                else setNameDraft(list.name);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  setNameDraft(list.name);
                  setEditingName(false);
                }
              }}
              aria-label="Tên cột"
              className="w-full rounded-control border-2 border-tr-primary bg-tr-panel px-2 py-1 text-sm font-semibold text-tr-text outline-none"
            />
          ) : coarsePointer ? (
            <span className="tr-list-title flex-1 truncate px-2 py-1 text-sm font-semibold text-tr-text">
              {list.name}{' '}
              <span className="text-xs font-normal text-tr-muted">
                {hiddenCount > 0 ? `${cards.length}/${cards.length + hiddenCount}` : cards.length}
              </span>
              {list.status_mapping && (
                <span
                  className={`ml-1.5 rounded-full bg-tr-panel px-1.5 py-0.5 text-xs ${CARD_STATUS_TEXT[statuses.kind(list.status_mapping)]}`}
                >
                  {statuses.label(list.status_mapping)}
                </span>
              )}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setEditingName(true)}
              aria-label={`Đổi tên cột ${list.name}`}
              className="tr-list-title flex-1 truncate rounded-control px-2 py-1 text-left text-sm font-semibold text-tr-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tr-primary"
            >
              {list.name}
              <span className="ml-1.5 text-xs font-normal text-tr-muted">
                {hiddenCount > 0 ? `${cards.length}/${cards.length + hiddenCount}` : cards.length}
              </span>
              {/* Cột mang nghĩa vòng đời thì nói ra — nếu không, người dùng không
                  có cách nào biết vì sao kéo thẻ vào đây lại đổi trạng thái.

                  Nền ĐỤC (`bg-tr-panel`) chứ không dùng nền bán trong suốt của
                  `CARD_STATUS_TONE`: tiêu đề cột nằm trên màu nền bảng do người
                  dùng chọn, và nền trong suốt làm tương phản tụt dưới ngưỡng AA. */}
              {list.status_mapping && (
                <span
                  className={`ml-1.5 inline-flex items-center rounded-full bg-tr-panel px-1.5 py-0.5 text-xs font-medium ${CARD_STATUS_TEXT[statuses.kind(list.status_mapping)]}`}
                >
                  {statuses.label(list.status_mapping)}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={menu.toggle}
            className="flex h-11 w-11 items-center justify-center rounded-control text-tr-subtle transition hover:bg-tr-hover fine:h-8 fine:w-8 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tr-primary"
            aria-label={`Thao tác với cột ${list.name}`}
            aria-haspopup="dialog"
            aria-expanded={menu.open}
          >
            <MoreHorizontal size={16} aria-hidden="true" />
          </button>
        </header>

        <div
          ref={setDropRef}
          className="tr-scroll min-h-[2.5rem] flex-1 space-y-2 overflow-y-auto px-2 pb-1"
        >
          <SortableContext
            items={cards.map((c) => `card-${c.id}`)}
            strategy={verticalListSortingStrategy}
          >
            {cards.map((card) => (
              <CardItem
                key={card.id}
                card={card}
                labels={labels}
                onClick={() => onCardClick(card.id)}
              />
            ))}
          </SortableContext>

          {adding && (
            <div>
              <textarea
                ref={composerRef}
                autoFocus
                rows={3}
                value={draft}
                placeholder="Nhập tiêu đề cho thẻ này…"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submitCard();
                  }
                  if (e.key === 'Escape') {
                    setDraft('');
                    setAdding(false);
                  }
                }}
                aria-label={t.board.addCard}
                className="tr-card-shadow w-full resize-none rounded-panel border-2 border-tr-primary bg-tr-card px-3 py-2 text-sm text-tr-text outline-none"
              />
              <div className="mt-1 flex items-center gap-1">
                <Button variant="primary" onClick={submitCard}>
                  {t.board.addCard}
                </Button>
                {/* Mo form day du mang theo tieu de dang go — khong bat go lai. */}
                <Button
                  onClick={() => {
                    openTaskComposer({
                      context: {},
                      listId: list.id,
                      draftTitle: draft.trim() || undefined,
                    });
                    setDraft('');
                    setAdding(false);
                  }}
                >
                  Chi tiết…
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setDraft('');
                    setAdding(false);
                  }}
                  aria-label={t.common.cancel}
                  className={`rounded-control p-1.5 text-tr-subtle transition hover:bg-tr-hover ${focusRing}`}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>

        {!adding && (
          <footer className="p-2">
            <button
              type="button"
              onClick={() => setAdding(true)}
              className={`flex min-h-[44px] w-full items-center gap-1.5 rounded-panel px-2 text-sm text-tr-text transition hover:bg-tr-hover fine:min-h-0 fine:py-1.5 ${focusRing}`}
            >
              <Plus size={16} aria-hidden="true" /> {t.board.addCard}
            </button>
          </footer>
        )}
      </div>

      <Popover
        open={menu.open && !sortMenu && !statusMenu}
        anchor={menu.anchor}
        onClose={menu.close}
        title="Thao tác với cột"
      >
        <PopoverItem
          icon={<Pencil size={16} />}
          onClick={() => {
            menu.close();
            setNameDraft(list.name);
            // Popover trả focus về nút mở khi đóng; chờ frame sau rồi mới
            // autoFocus input, nếu không onBlur sẽ đóng editor ngay lập tức.
            requestAnimationFrame(() => setEditingName(true));
          }}
        >
          Đổi tên cột
        </PopoverItem>
        {coarsePointer && (
          <>
            <PopoverItem
              icon={<ArrowLeft size={16} />}
              disabled={!canMoveLeft}
              onClick={() => {
                menu.close();
                onMoveList(list.id, -1);
              }}
            >
              Chuyển sang trái
            </PopoverItem>
            <PopoverItem
              icon={<ArrowRight size={16} />}
              disabled={!canMoveRight}
              onClick={() => {
                menu.close();
                onMoveList(list.id, 1);
              }}
            >
              Chuyển sang phải
            </PopoverItem>
          </>
        )}
        <PopoverItem
          icon={<Plus size={16} />}
          onClick={() => {
            menu.close();
            setAdding(true);
          }}
        >
          {t.board.addCard}
        </PopoverItem>
        <PopoverItem icon={<Copy size={16} />} onClick={() => (menu.close(), onCopyList(list.id))}>
          Sao chép cột
        </PopoverItem>
        <PopoverItem icon={<ArrowDownWideNarrow size={16} />} onClick={() => setSortMenu(true)}>
          Sắp xếp thẻ…
        </PopoverItem>
        <PopoverItem icon={<CircleDot size={16} />} onClick={() => setStatusMenu(true)}>
          Cột này nghĩa là…
        </PopoverItem>
        <PopoverItem
          icon={<ChevronsLeftRight size={16} />}
          onClick={() => (menu.close(), onCollapseList(list.id, true))}
        >
          Thu gọn cột
        </PopoverItem>
        <div className="my-2 border-t border-tr-border" />
        <PopoverItem
          icon={<Trash2 size={16} />}
          danger
          onClick={() => (menu.close(), onDeleteList(list.id))}
        >
          Xóa cột
        </PopoverItem>
      </Popover>

      <Popover
        open={menu.open && sortMenu}
        anchor={menu.anchor}
        onClose={() => (setSortMenu(false), menu.close())}
        onBack={() => setSortMenu(false)}
        title="Sắp xếp thẻ"
      >
        {(
          [
            ['created_desc', 'Ngày tạo (mới nhất trước)', <Clock3 size={16} key="a" />],
            ['created_asc', 'Ngày tạo (cũ nhất trước)', <Clock3 size={16} key="b" />],
            ['due', 'Hạn hoàn thành', <CalendarClock size={16} key="c" />],
            ['title', 'Tên thẻ (A → Z)', <ArrowDownAZ size={16} key="d" />],
            ['priority', 'Mức độ ưu tiên', <ArrowDownWideNarrow size={16} key="e" />],
          ] as [SortBy, string, React.ReactNode][]
        ).map(([by, label, icon]) => (
          <PopoverItem
            key={by}
            icon={icon}
            onClick={() => {
              onSortList(list.id, by);
              setSortMenu(false);
              menu.close();
            }}
          >
            {label}
          </PopoverItem>
        ))}
      </Popover>

      {/*
        Khai báo nghĩa vòng đời của cột (v19).

        Trước đây bốn cột mặc định trùng tên với bốn trạng thái nhưng không liên
        hệ gì với nhau. Ánh xạ ở đây là chỗ duy nhất nối hai bên lại; để trống thì
        cột chỉ là nơi xếp thẻ, kéo vào không đụng trạng thái.
      */}
      <Popover
        open={menu.open && statusMenu}
        anchor={menu.anchor}
        onClose={() => (setStatusMenu(false), menu.close())}
        onBack={() => setStatusMenu(false)}
        title="Cột này nghĩa là"
      >
        <p className="mb-1.5 px-1 text-xs text-tr-muted">
          Kéo thẻ vào cột sẽ đặt trạng thái này, và đổi trạng thái sẽ kéo thẻ về đây.
        </p>
        {statuses.active.map((status) => (
          <PopoverItem
            key={status.key}
            icon={
              status.color ? (
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: status.color }}
                  aria-hidden
                />
              ) : (
                <span
                  className={`h-3 w-3 rounded-full ${CARD_STATUS_TONE[status.kind]}`}
                  aria-hidden
                />
              )
            }
            onClick={() => {
              onMapStatus(list.id, status.key);
              setStatusMenu(false);
              menu.close();
            }}
          >
            <span
              className={list.status_mapping === status.key ? 'font-semibold text-tr-text' : ''}
            >
              {status.label}
            </span>
          </PopoverItem>
        ))}
        <div className="my-2 border-t border-tr-border" />
        <PopoverItem
          icon={<CircleDot size={16} />}
          onClick={() => {
            onMapStatus(list.id, null);
            setStatusMenu(false);
            menu.close();
          }}
        >
          Không mang nghĩa vòng đời
        </PopoverItem>
      </Popover>
    </>
  );
});
