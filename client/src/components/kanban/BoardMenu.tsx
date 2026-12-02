import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ChevronLeft,
  FolderKanban,
  Image,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { Combobox } from '../common/Combobox';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { BOARD_COLORS, BOARD_GRADIENTS, backgroundStyle } from '../../lib/backgrounds';
import { t } from '../../i18n/vi';
import { contrastInk, formatDateTime } from '../../lib/format';
import { LABEL_PALETTE } from '../../theme/palettes';
import type { BoardFull, Label, Project } from '../../types';

type View = 'main' | 'background' | 'labels' | 'archived';

interface ArchivedCard {
  id: number;
  title: string;
  list_name: string;
  updated_at: string;
}

export function BoardMenu({
  board,
  open,
  onClose,
  onRename,
  labelText,
  onToggleLabelText,
  onDeleted,
}: {
  board: BoardFull;
  open: boolean;
  onClose: () => void;
  onRename: () => void;
  labelText: boolean;
  onToggleLabelText: () => void;
  onDeleted: () => void;
}) {
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>('main');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [labelName, setLabelName] = useState('');
  const [labelColor, setLabelColor] = useState<string>(LABEL_PALETTE[0]);

  const { data: labels = [] } = useQuery({
    queryKey: ['labels'],
    queryFn: () => api.get<Label[]>('/api/labels'),
    enabled: open,
  });

  const { data: archivedCards = [], isLoading: archivedLoading } = useQuery({
    queryKey: ['board-archived', board.id],
    queryFn: () => api.get<ArchivedCard[]>(`/api/boards/${board.id}/archived-cards`),
    enabled: open && view === 'archived',
  });

  /* Lưu trữ không xóa gì: khôi phục là đưa công việc về đúng cột cũ. */
  const restoreCard = useMutation({
    mutationFn: (cardId: number) => api.patch(`/api/cards/${cardId}`, { is_archived: false }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['board-archived', board.id] });
      void queryClient.invalidateQueries({ queryKey: ['board', board.id] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['project'] });
    },
  });

  const refreshBoard = () => {
    void queryClient.invalidateQueries({ queryKey: ['board', board.id] });
    void queryClient.invalidateQueries({ queryKey: ['boards'] });
  };

  const setBackground = useMutation({
    mutationFn: (background: string) => api.patch(`/api/boards/${board.id}`, { background }),
    onSuccess: refreshBoard,
  });

  const { data: projects = [] } = useQuery({
    queryKey: ['projects', false],
    queryFn: () => api.get<Project[]>('/api/projects'),
    staleTime: 60_000,
    enabled: open,
  });

  const setProject = useMutation({
    mutationFn: (projectId: number | null) =>
      api.patch(`/api/boards/${board.id}`, { project_id: projectId }),
    onSuccess: () => {
      refreshBoard();
      // Thẻ trong bảng vừa đổi project_id — mọi màn đọc theo dự án phải nạp lại.
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['project'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });

  const addLabel = useMutation({
    mutationFn: () => api.post('/api/labels', { name: labelName.trim(), color: labelColor }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['labels'] });
      refreshBoard();
      setLabelName('');
    },
  });

  const removeLabel = useMutation({
    mutationFn: (id: number) => api.del(`/api/labels/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['labels'] });
      refreshBoard();
    },
  });

  const removeBoard = useMutation({
    mutationFn: () => api.del(`/api/boards/${board.id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['boards'] });
      onDeleted();
    },
  });

  if (!open) return null;

  const titles: Record<View, string> = {
    main: 'Menu luồng việc',
    background: 'Đổi hình nền',
    labels: t.settings.manageLabels,
    archived: 'Công việc đã lưu trữ',
  };

  return (
    <>
      <aside className="tr-popover-shadow absolute inset-0 z-nav-overlay flex h-full w-full flex-col bg-tr-panel sm:inset-y-0 sm:right-0 sm:left-auto sm:w-[min(339px,100vw)]">
        <header className="relative flex min-h-12 shrink-0 items-center justify-center border-b border-tr-border px-12 pt-[env(safe-area-inset-top)] sm:pt-0">
          {view !== 'main' && (
            <button
              onClick={() => setView('main')}
              className="absolute left-1 flex h-11 w-11 items-center justify-center rounded-control text-tr-muted transition hover:bg-tr-hover"
            >
              <ChevronLeft size={16} />
            </button>
          )}
          <span className="text-sm font-semibold text-tr-subtle">{titles[view]}</span>
          <button
            onClick={onClose}
            className="absolute right-1 flex h-11 w-11 items-center justify-center rounded-control text-tr-muted transition hover:bg-tr-hover"
          >
            <X size={16} />
          </button>
        </header>

        <div className="tr-scroll flex-1 overflow-y-auto p-3">
          {view === 'main' && (
            <div className="space-y-1">
              <MenuRow icon={<Pencil size={16} />} label="Đổi tên luồng việc" onClick={onRename} />
              <div className="md:hidden">
                <MenuRow
                  icon={<SlidersHorizontal size={16} />}
                  label={labelText ? 'Thu gọn chữ nhãn' : 'Hiện chữ nhãn'}
                  onClick={onToggleLabelText}
                />
              </div>
              <MenuRow
                icon={
                  <span
                    className="h-6 w-8 rounded-compact"
                    style={backgroundStyle(board.background)}
                  />
                }
                label="Đổi hình nền"
                onClick={() => setView('background')}
              />
              <MenuRow
                icon={<Tag size={16} className="text-tr-subtle" />}
                label={t.settings.manageLabels}
                onClick={() => setView('labels')}
              />
              <MenuRow
                icon={<Archive size={16} className="text-tr-subtle" />}
                label="Công việc đã lưu trữ"
                onClick={() => setView('archived')}
              />

              {/* Gắn bảng vào dự án kéo theo MỌI công việc trong bảng — máy chủ
                  cập nhật cards.project_id cùng lúc để báo cáo dự án không bỏ sót
                  phần việc đã có từ trước. */}
              <label className="block px-2 pt-2">
                <span className="mb-1 flex items-center gap-2 text-xs font-semibold text-tr-subtle">
                  <FolderKanban size={16} aria-hidden="true" /> {t.nav.projects}
                </span>
                <Combobox
                  value={board.project_id ?? ''}
                  onChange={(v) => setProject.mutate(v === '' ? null : v)}
                  options={projects.map((project) => ({ id: project.id, label: project.name }))}
                  placeholder="— Không thuộc dự án nào —"
                  searchPlaceholder="Tìm dự án…"
                  emptyText="Không tìm thấy dự án."
                  ariaLabel={t.nav.projects}
                />
              </label>

              <div className="my-2 border-t border-tr-border" />
              <div className="px-2 py-1 text-xs text-tr-muted">
                Tạo lúc {formatDateTime(board.created_at?.replace(' ', 'T').slice(0, 16))}
              </div>
              <button
                onClick={() => setConfirmDelete(true)}
                className="flex w-full items-center gap-2 rounded-control px-2 py-2 text-left text-sm text-tr-danger transition hover:bg-tr-hover"
              >
                <Trash2 size={16} /> Xóa luồng việc này
              </button>
            </div>
          )}

          {view === 'background' && (
            <div className="space-y-4">
              <div>
                <h3 className="mb-2 text-xs font-semibold text-tr-subtle">Chuyển sắc</h3>
                <div className="grid grid-cols-3 gap-2">
                  {BOARD_GRADIENTS.map((bg) => (
                    <BackgroundTile
                      key={bg}
                      value={bg}
                      active={board.background === bg}
                      onPick={() => setBackground.mutate(bg)}
                    />
                  ))}
                </div>
              </div>
              <div>
                <h3 className="mb-2 text-xs font-semibold text-tr-subtle">Màu đơn</h3>
                <div className="grid grid-cols-5 gap-2">
                  {BOARD_COLORS.map((bg) => (
                    <BackgroundTile
                      key={bg}
                      value={bg}
                      active={board.background === bg}
                      onPick={() => setBackground.mutate(bg)}
                      small
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {view === 'archived' && (
            <div className="space-y-1.5">
              {archivedLoading ? (
                <p className="text-sm text-tr-muted">{t.common.loading}</p>
              ) : archivedCards.length === 0 ? (
                <p className="text-sm text-tr-muted">
                  Chưa có công việc nào bị lưu trữ trong luồng này.
                </p>
              ) : (
                archivedCards.map((card) => (
                  <div
                    key={card.id}
                    className="flex items-center gap-2 rounded-control border border-tr-border px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm text-tr-text" title={card.title}>
                        {card.title}
                      </div>
                      <div className="text-xs text-tr-muted">
                        Cột {card.list_name} · lưu trữ{' '}
                        {formatDateTime(card.updated_at.replace(' ', 'T').slice(0, 16))}
                      </div>
                    </div>
                    <button
                      onClick={() => restoreCard.mutate(card.id)}
                      disabled={restoreCard.isPending}
                      className="inline-flex shrink-0 items-center gap-1 rounded-control px-2 py-1.5 text-xs font-medium text-tr-primary transition hover:bg-tr-hover disabled:opacity-50"
                      aria-label={`Khôi phục ${card.title}`}
                    >
                      <RotateCcw size={14} aria-hidden="true" /> Khôi phục
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {view === 'labels' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                {labels.map((label) => (
                  <div key={label.id} className="flex items-center gap-2">
                    <span
                      className="flex h-8 flex-1 items-center rounded-compact px-3 text-sm font-medium"
                      style={{ backgroundColor: label.color, color: contrastInk(label.color) }}
                    >
                      {label.name}
                    </span>
                    <button
                      onClick={() => removeLabel.mutate(label.id)}
                      className="rounded-control p-1.5 text-tr-muted transition hover:bg-tr-hover hover:text-tr-danger"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
                {labels.length === 0 && <p className="text-sm text-tr-muted">Chưa có nhãn nào.</p>}
              </div>

              <div className="border-t border-tr-border pt-3">
                <input
                  value={labelName}
                  onChange={(e) => setLabelName(e.target.value)}
                  placeholder={t.settings.labelName}
                  onKeyDown={(e) => e.key === 'Enter' && labelName.trim() && addLabel.mutate()}
                  className="tr-field-control w-full rounded-control border border-tr-border px-2.5 py-1.5 outline-none focus:border-tr-primary"
                />
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {LABEL_PALETTE.map((color) => (
                    <button
                      key={color}
                      onClick={() => setLabelColor(color)}
                      className={`h-8 rounded-control transition ${
                        labelColor === color ? 'ring-2 ring-tr-primary ring-offset-1' : ''
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <button
                  disabled={!labelName.trim()}
                  onClick={() => addLabel.mutate()}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-compact bg-tr-primary py-1.5 text-sm font-medium text-tr-on-primary transition hover:bg-tr-primary-hover disabled:opacity-50"
                >
                  <Plus size={16} /> Tạo nhãn
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      <ConfirmDialog
        open={confirmDelete}
        message={`Xóa luồng việc "${board.name}" sẽ xóa toàn bộ cột và công việc bên trong.`}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          removeBoard.mutate();
        }}
      />
    </>
  );
}

function MenuRow({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex min-h-11 w-full items-center gap-3 rounded-control px-2 py-2 text-left text-sm text-tr-text transition hover:bg-tr-hover fine:min-h-0"
    >
      {icon}
      {label}
    </button>
  );
}

function BackgroundTile({
  value,
  active,
  onPick,
  small,
}: {
  value: string;
  active: boolean;
  onPick: () => void;
  small?: boolean;
}) {
  return (
    <button
      onClick={onPick}
      className={`relative rounded-control transition hover:brightness-110 ${small ? 'h-10' : 'h-16'} ${
        active ? 'ring-2 ring-tr-primary ring-offset-2' : ''
      }`}
      style={backgroundStyle(value)}
    >
      {active && (
        <span className="absolute inset-0 flex items-center justify-center text-white">
          <Image size={16} />
        </span>
      )}
    </button>
  );
}
