import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Archive, Building2, FolderKanban, Plus, Star, X } from 'lucide-react';
import { api } from '../api/client';
import {
  ALL_BACKGROUNDS,
  BOARD_COLORS,
  BOARD_GRADIENTS,
  backgroundStyle,
} from '../lib/backgrounds';
import { Combobox } from '../components/common/Combobox';
import { Popover, usePopover } from '../components/common/Popover';
import { Button, EmptyState, ErrorState, Skeleton, focusRing } from '../components/common/ui';
import { t } from '../i18n/vi';
import { STAR_COLOR } from '../theme/palettes';
import type { Board, Customer } from '../types';
import { PageHeader, PageShell } from '../components/common/PageShell';

export default function BoardsPage() {
  const queryClient = useQueryClient();
  const [showArchived, setShowArchived] = useState(false);
  const create = usePopover();
  const [name, setName] = useState('');
  const [background, setBackground] = useState(ALL_BACKGROUNDS[0]);
  const [customerId, setCustomerId] = useState<string>('');

  const {
    data: boards = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['boards', showArchived],
    queryFn: () => api.get<Board[]>(`/api/boards${showArchived ? '?archived=1' : ''}`),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ['customers', 'select'],
    queryFn: () => api.get<Customer[]>('/api/customers?fields=basic'),
    staleTime: 60_000,
  });

  const createBoard = useMutation({
    mutationFn: () =>
      api.post<Board>('/api/boards', {
        name: name.trim(),
        background,
        customer_id: customerId === '' ? null : Number(customerId),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['boards'] });
      create.close();
      setName('');
      setCustomerId('');
    },
  });

  const patchBoard = useMutation({
    mutationFn: (vars: { id: number; patch: Record<string, unknown> }) =>
      api.patch(`/api/boards/${vars.id}`, vars.patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['boards'] }),
  });

  const starred = boards.filter((b) => b.is_starred && !b.is_archived);
  const others = boards.filter((b) => !b.is_starred || b.is_archived);

  /** Bảng còn lại gom theo dự án; nhóm không thuộc dự án nào xuống cuối. */
  const groupsByProject = useMemo(() => {
    const byProject = new Map<number | null, { title: string; boards: Board[] }>();
    for (const board of others) {
      const key = board.project_id ?? null;
      const bucket = byProject.get(key) ?? {
        title: board.project_name ?? 'Không thuộc dự án nào',
        boards: [],
      };
      bucket.boards.push(board);
      byProject.set(key, bucket);
    }
    return [...byProject.entries()]
      .map(([projectId, group]) => ({ key: String(projectId), projectId, ...group }))
      .sort((a, b) => {
        if (a.projectId === null) return 1;
        if (b.projectId === null) return -1;
        return a.title.localeCompare(b.title, 'vi');
      });
  }, [others]);

  return (
    <PageShell spacing="none">
      <PageHeader
        className="mb-5"
        description="Mỗi luồng việc là một mảng công việc có quy trình (các cột) riêng. Luồng việc có mốc bàn giao là một giai đoạn của dự án."
      />
      <div className="mb-5 flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm text-tr-subtle">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="h-4 w-4 rounded-compact border-tr-border"
          />
          Hiện cả luồng việc {t.board.archived.toLowerCase()}
        </label>
        <button
          onClick={create.toggle}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-control bg-tr-primary px-3 text-sm font-medium text-tr-on-primary transition hover:bg-tr-primary-hover fine:min-h-0 fine:py-1.5 ${focusRing}`}
          aria-haspopup="dialog"
        >
          <Plus size={16} aria-hidden="true" /> {t.board.newBoard}
        </button>
      </div>

      {isLoading ? (
        <div
          role="status"
          aria-label={t.common.loading}
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
        >
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-panel" />
          ))}
        </div>
      ) : error ? (
        <ErrorState onRetry={() => refetch()} />
      ) : boards.length === 0 ? (
        <EmptyState
          message={t.board.noBoards}
          hint={
            showArchived
              ? 'Không có luồng việc nào trong kho lưu trữ.'
              : 'Tạo luồng việc đầu tiên để bắt đầu sắp xếp công việc theo cột.'
          }
          action={
            !showArchived && (
              <Button variant="primary" onClick={create.toggle}>
                <Plus size={16} aria-hidden="true" /> {t.board.newBoard}
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-6">
          {starred.length > 0 && (
            <Section title="Đã gắn sao" icon={<Star size={16} />}>
              {starred.map((board) => (
                <BoardTile
                  key={board.id}
                  board={board}
                  onToggleStar={patchBoard.mutate}
                  onToggleArchive={patchBoard.mutate}
                />
              ))}
            </Section>
          )}
          {/*
            Nhóm theo dự án thay vì một danh sách phẳng.

            Một bảng thuộc dự án nào là thông tin quyết định — từ v19 nó cũng
            quyết định luôn công việc bên trong thuộc dự án nào. Nhóm "Không thuộc
            dự án" đứng cuối vì đó thường là việc cá nhân, không phải cam kết.
          */}
          {groupsByProject.map((group) => (
            <Section
              key={group.key}
              title={group.title}
              icon={group.projectId ? <FolderKanban size={16} /> : undefined}
              action={
                group.projectId ? (
                  <Link
                    to={`/projects/${group.projectId}`}
                    className={`text-xs font-medium text-tr-primary hover:underline ${focusRing}`}
                  >
                    Mở dự án
                  </Link>
                ) : undefined
              }
            >
              {group.boards.map((board) => (
                <BoardTile
                  key={board.id}
                  board={board}
                  onToggleStar={patchBoard.mutate}
                  onToggleArchive={patchBoard.mutate}
                />
              ))}
            </Section>
          ))}

          {/* Nút tạo bảng tách khỏi các nhóm: nó không thuộc dự án nào cho tới
              khi người dùng chọn, nên nằm trong một nhóm cụ thể là nói dối. */}
          <button
            onClick={create.toggle}
            className={`flex h-16 w-full items-center justify-center gap-1.5 rounded-control border border-dashed border-tr-border text-sm text-tr-subtle transition hover:bg-tr-hover ${focusRing}`}
          >
            <Plus size={16} aria-hidden="true" /> {t.board.newBoard}
          </button>
        </div>
      )}

      <Popover
        open={create.open}
        anchor={create.anchor}
        onClose={create.close}
        title="Tạo luồng việc"
        width={304}
      >
        <div className="space-y-3">
          <div
            className="flex h-24 items-center justify-center rounded-control"
            style={backgroundStyle(background)}
          >
            <div className="h-16 w-24 rounded-compact bg-white/25" />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-tr-subtle">Phông nền</span>
            <div className="mb-2 grid grid-cols-4 gap-2">
              {BOARD_GRADIENTS.slice(0, 4).map((bg) => (
                <button
                  key={bg}
                  onClick={() => setBackground(bg)}
                  className={`h-10 rounded-control transition ${background === bg ? 'ring-2 ring-tr-primary ring-offset-1' : ''}`}
                  style={backgroundStyle(bg)}
                />
              ))}
            </div>
            <div className="grid grid-cols-5 gap-2">
              {BOARD_COLORS.map((bg) => (
                <button
                  key={bg}
                  onClick={() => setBackground(bg)}
                  className={`h-8 rounded-control transition ${background === bg ? 'ring-2 ring-tr-primary ring-offset-1' : ''}`}
                  style={backgroundStyle(bg)}
                />
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-tr-subtle">
              {t.board.boardName}
            </span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && name.trim() && createBoard.mutate()}
              className="tr-field-control w-full rounded-control border-2 border-tr-primary px-2.5 py-1.5 outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-tr-subtle">
              {t.board.linkedCustomer}
            </span>
            <Combobox
              value={customerId === '' ? '' : Number(customerId)}
              onChange={(v) => setCustomerId(v === '' ? '' : String(v))}
              options={customers.map((c) => ({ id: c.id, label: c.name }))}
              placeholder={`— ${t.common.none} —`}
              searchPlaceholder="Tìm khách hàng…"
              emptyText="Không tìm thấy khách hàng."
              ariaLabel={t.board.linkedCustomer}
            />
          </label>

          <button
            disabled={!name.trim()}
            onClick={() => createBoard.mutate()}
            className="w-full rounded-compact bg-tr-primary py-1.5 text-sm font-medium text-white transition hover:bg-tr-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Tạo mới
          </button>
        </div>
      </Popover>
    </PageShell>
  );
}

function Section({
  title,
  icon,
  action,
  children,
}: {
  action?: React.ReactNode;
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-tr-subtle">
        {icon}
        {title}
        {action && <span className="ml-auto">{action}</span>}
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {children}
      </div>
    </section>
  );
}

function BoardTile({
  board,
  onToggleStar,
  onToggleArchive,
}: {
  board: Board;
  onToggleStar: (vars: { id: number; patch: Record<string, unknown> }) => void;
  onToggleArchive: (vars: { id: number; patch: Record<string, unknown> }) => void;
}) {
  return (
    <div className="group relative">
      {/* Cao TỐI THIỂU chứ không cố định: tên luồng dài hai dòng từng đẩy dòng khách
          hàng ra khỏi ô cao h-24 và bị overflow-hidden cắt mất. */}
      <Link
        to={`/boards/${board.id}`}
        className="flex min-h-24 flex-col rounded-control p-2.5 pb-3 text-white transition hover:brightness-110"
        style={backgroundStyle(board.background)}
        title={board.customer_name ? `${board.name} · ${board.customer_name}` : board.name}
      >
        <div className="line-clamp-2 pr-6 text-sm font-bold">{board.name}</div>
        <div className="mt-1 text-xs opacity-90">{board.card_count ?? 0} việc đang mở</div>
        {board.customer_name && (
          <div className="mt-0.5 flex min-w-0 items-center gap-1 pr-6 text-xs opacity-90">
            <Building2 size={14} className="shrink-0" aria-hidden="true" />
            <span className="line-clamp-2 min-w-0 break-words">{board.customer_name}</span>
          </div>
        )}
        {!!board.is_archived && (
          <div className="mt-auto self-start rounded-compact bg-black/35 px-1.5 py-0.5 text-xs">
            {t.board.archived}
          </div>
        )}
      </Link>

      <button
        onClick={() => onToggleStar({ id: board.id, patch: { is_starred: !board.is_starred } })}
        className={`absolute top-0 right-0 flex h-11 w-11 items-center justify-center rounded-control text-white transition hover:bg-black/25 fine:top-2 fine:right-2 fine:h-7 fine:w-7 ${
          board.is_starred ? '' : 'hoverable:opacity-0 hoverable:group-hover:opacity-100'
        }`}
        aria-label={board.is_starred ? 'Bỏ gắn sao' : 'Gắn sao'}
        title={board.is_starred ? 'Bỏ gắn sao' : 'Gắn sao'}
      >
        <Star
          size={14}
          fill={board.is_starred ? STAR_COLOR : 'none'}
          color={board.is_starred ? STAR_COLOR : 'currentColor'}
        />
      </button>

      <button
        onClick={() =>
          onToggleArchive({ id: board.id, patch: { is_archived: !board.is_archived } })
        }
        className="absolute right-0 bottom-0 flex h-11 w-11 items-center justify-center rounded-control text-white transition hover:bg-black/25 hoverable:opacity-0 hoverable:group-hover:opacity-100 fine:right-2 fine:bottom-2 fine:h-7 fine:w-7"
        aria-label={board.is_archived ? t.board.unarchive : t.board.archive}
        title={board.is_archived ? t.board.unarchive : t.board.archive}
      >
        {board.is_archived ? <X size={14} /> : <Archive size={14} />}
      </button>
    </div>
  );
}
