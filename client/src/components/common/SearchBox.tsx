import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import {
  ListTodo,
  Lock,
  Palette,
  PanelRight,
  Search,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { api, qs } from '../../api/client';
import { t } from '../../i18n/vi';
import { formatVND } from '../../lib/format';
import { useUiStore } from '../../stores/uiStore';
import { useDialog } from './useDialog';
import { focusRing } from './ui';
import type { Priority, Stage } from '../../types';
import { pickLabel, stageLabel } from '../../lib/crmConfig';
import { usePermissionCheck } from '../../lib/permissions';
import { searchSettings, visibleSettingsTabs } from '../../lib/settingsNav';
import { searchGuideMeta, visibleGuideArticles } from '../../lib/guideNav';
import { normalizeSearchText } from '../../lib/text';
import { IS_APPLE, MOD_KEY, shortcutHint } from '../../lib/platform';
import { useInspectorStore } from '../../lib/inspector';
import { useLockStore } from '../../stores/lockStore';
import { useQuickCreateActions } from '../layout/quickCreate';
import { useAccountMenuRequest } from '../layout/AccountMenu';
import { useThemeLabel } from '../layout/ThemeToggle';
import { useCanOpenAssistant } from '../layout/AssistantLauncher';
import { useAssistantPrefill } from '../ai/assistantPrefill';
import {
  assistantPrefillFor,
  contextCommandsFor,
  inspectorCommandLabel,
  matchContextShortcut,
  paletteKeyHints,
  taskComposerFor,
  topResultEntity,
  type ContextCommandId,
  type PaletteEntity,
} from './paletteContext';

const KEY_HINTS = paletteKeyHints(IS_APPLE);

/** Mot dong trong nhom "Lệnh" (kieu Spotlight): chay ngay, khong mo trang ket qua. */
interface PaletteCommand {
  id: string;
  label: string;
  hint?: string;
  keywords?: string;
  icon: LucideIcon;
  shortcut?: string;
  run: () => void;
}

/**
 * Danh sach lenh cua Ctrl/⌘+K. Hanh dong tao lay tu quickCreate.ts — cung nguon
 * voi nut "Tạo" va tab "Tạo" — nen khong nhan ban logic.
 */
function usePaletteCommands(): PaletteCommand[] {
  const allowed = usePermissionCheck();
  const lock = useLockStore((s) => s.lock);
  const requestTheme = useAccountMenuRequest((s) => s.requestTheme);
  const themeLabel = useThemeLabel();
  const inspectorEnabled = useInspectorStore((s) => s.enabled);
  const create = useQuickCreateActions()
    .filter((action) => !action.permission || allowed(action.permission))
    .map((action) => ({
      id: `create:${action.id}`,
      label: action.command,
      keywords: `${action.label} ${action.keywords ?? ''}`,
      icon: action.icon,
      shortcut: action.shortcut,
      run: action.run,
    }));
  return [
    ...create,
    {
      id: 'lock',
      label: t.toolbar.lock,
      keywords: 'lock',
      icon: Lock,
      shortcut: shortcutHint('⇧', 'L'),
      run: lock,
    },
    {
      id: 'theme',
      label: t.toolbar.changeTheme,
      hint: `${t.toolbar.currentTheme}: ${themeLabel}`,
      keywords: 'theme sáng tối dark light màu',
      icon: Palette,
      run: requestTheme,
    },
    /* Cung cong tac voi phim ⌥⌘I / Ctrl+Alt+I (lib/inspector.ts). */
    {
      id: 'inspector',
      label: inspectorCommandLabel(inspectorEnabled),
      keywords: 'bật tắt khung chi tiết inspector xem nhanh panel',
      icon: PanelRight,
      shortcut: KEY_HINTS.inspector,
      run: () => useInspectorStore.getState().toggle(),
    },
  ];
}

interface SearchResults {
  cards: {
    id: number;
    title: string;
    priority: Priority;
    board_name: string;
    customer_name: string | null;
  }[];
  customers: { id: number; name: string; industry: string | null; phone: string | null }[];
  contacts: {
    id: number;
    customer_id: number;
    full_name: string;
    title: string | null;
    customer_name: string;
  }[];
  deals: { id: number; title: string; stage: Stage; value_vnd: number; customer_name: string }[];
  contracts: {
    id: number;
    name: string;
    number: string | null;
    customer_name: string;
    end_date: string | null;
  }[];
  documents: { id: number; name: string; doc_type: string; customer_name: string | null }[];
  quickNotes: { id: number; title: string; updated_at: string }[];
  /* Bang tin (1.34.0) — may chu chi tra bai cua nhom minh xem duoc. */
  posts?: {
    id: number;
    excerpt: string;
    kind: string;
    created_at: string;
    group_name: string;
    author_name: string | null;
  }[];
}

interface RecentResult {
  kind: 'card' | 'quickNote' | 'path';
  id: number | string;
  title: string;
  meta: string;
}
const RECENT_KEY = 'workflow-search-recent-v1';
function loadRecent(): RecentResult[] {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(value)
      ? value
          .filter((item) => item && typeof item.title === 'string' && typeof item.kind === 'string')
          .slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

export function SearchBox() {
  const open = useUiStore((s) => s.searchOpen);
  const setOpen = useUiStore((s) => s.setSearchOpen);
  const openCard = useUiStore((s) => s.openCard);
  const openQuickNotesBoard = useUiStore((s) => s.openQuickNotesBoard);
  const openTaskComposer = useUiStore((s) => s.openTaskComposer);
  const setAssistantPanelOpen = useUiStore((s) => s.setAssistantPanelOpen);
  const canOpenAssistant = useCanOpenAssistant();
  const contextHintId = useId();
  /* Ket qua dang chon: `undefined` = tieu diem o o nhap (lay dong dau, kieu
     Spotlight); `null` = dang o mot dong khong phai khach hang/co hoi. */
  const [rowEntity, setRowEntity] = useState<PaletteEntity | null | undefined>(undefined);
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');
  const [recent, setRecent] = useState<RecentResult[]>(loadRecent);
  const remember = (item: RecentResult) => {
    const next = [
      item,
      ...recent.filter((entry) => entry.kind !== item.kind || entry.id !== item.id),
    ].slice(0, 5);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      /* Private mode */
    }
  };
  const openRecent = (item: RecentResult) => {
    if (item.kind === 'card') openCard(Number(item.id));
    else if (item.kind === 'quickNote') openQuickNotesBoard({ focusId: Number(item.id) });
    else void navigate(String(item.id));
    close();
  };

  useEffect(() => {
    const id = setTimeout(() => setDebounced(term), 250);
    return () => clearTimeout(id);
  }, [term]);

  // Escape do useDialog xu ly (chi dong lop tren cung); o day chi mo bang Ctrl/Cmd+K.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [setOpen]);

  const { data } = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.get<SearchResults>(`/api/search${qs({ q: debounced })}`),
    enabled: open && debounced.trim().length > 0,
  });

  const close = () => {
    setOpen(false);
    setTerm('');
    setRowEntity(undefined);
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog({ open, onClose: () => closeRef.current(), containerRef: panelRef });

  const allowed = usePermissionCheck();
  /* 1.32.0: Ctrl+K tim ca trang Cai dat — loc tai cho, khong goi may chu. */
  const settingsHits = term.trim()
    ? searchSettings(visibleSettingsTabs(allowed), term)
        .filter((tab) => tab.key !== 'overview')
        .slice(0, 4)
    : [];
  /* 1.40.0: tim luon bai huong dan. Chi quet ten va tu khoa (searchGuideMeta)
     — ban quet ca noi dung Markdown nam trong chunk cua trang Huong dan. */
  const guideHits = term.trim()
    ? searchGuideMeta(visibleGuideArticles(allowed), term).slice(0, 4)
    : [];
  /* Nhom "Lệnh": o nhap rong thi hien het (kieu Spotlight); dang go thi chi giu
     lenh khop nhan/tu khoa, khong phan biet dau, va xep DUOI ket qua du lieu. */
  const commands = usePaletteCommands();
  const needle = normalizeSearchText(term.trim());
  const commandHits = needle
    ? commands.filter((command) =>
        normalizeSearchText(`${command.label} ${command.keywords ?? ''}`).includes(needle)
      )
    : commands;
  /* 1.52.0: lenh theo ngu canh cho khach hang/co hoi dang chon (paletteContext.ts). */
  const firstCustomer = data?.customers[0];
  const firstDeal = data?.deals[0];
  const topEntity = topResultEntity([
    { count: term.trim() ? 0 : recent.length },
    { count: settingsHits.length },
    { count: guideHits.length },
    { count: data?.cards.length ?? 0 },
    {
      count: data?.customers.length ?? 0,
      first: firstCustomer && { kind: 'customer', id: firstCustomer.id, name: firstCustomer.name },
    },
    { count: data?.contacts?.length ?? 0 },
    {
      count: data?.deals.length ?? 0,
      first: firstDeal && { kind: 'deal', id: firstDeal.id, name: firstDeal.title },
    },
  ]);
  const activeEntity = rowEntity === undefined ? topEntity : rowEntity;
  const contextIds = contextCommandsFor(activeEntity, {
    createTask: allowed('tasks:create'),
    askAssistant: canOpenAssistant,
  });
  const isTopRow = (kind: PaletteEntity['kind'], id: number) =>
    rowEntity === undefined && topEntity?.kind === kind && topEntity.id === id;
  const runContext = (id: ContextCommandId) => {
    if (!activeEntity) return;
    const entity = activeEntity;
    close();
    if (id === 'createTask') {
      openTaskComposer(taskComposerFor(entity));
    } else {
      const { prompt, context } = assistantPrefillFor(entity);
      setAssistantPanelOpen(true);
      useAssistantPrefill.getState().prefill(prompt, context);
    }
  };
  const contextDescribedBy = contextIds.length > 0 ? contextHintId : undefined;

  const total =
    (data ? Object.values(data).reduce((n, list) => n + (list?.length ?? 0), 0) : 0) +
    settingsHits.length +
    guideHits.length +
    (needle ? commandHits.length : 0);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`tr-search-trigger max-md:hidden flex h-11 w-full max-w-lg items-center gap-2 rounded-control border border-tr-border bg-tr-panel px-3 text-sm text-tr-muted shadow-sm transition hover:border-tr-primary/20 hover:text-tr-text fine:h-8 ${focusRing}`}
      >
        <Search size={16} aria-hidden="true" />
        <span className="flex-1 truncate text-left">{t.search.placeholder}</span>
        <kbd className="hidden rounded-full border border-tr-border bg-tr-list px-2 py-0.5 text-xs text-tr-muted fine:inline">
          {MOD_KEY} K
        </kbd>
      </button>

      {open && (
        <div
          className="tr-anim-fade fixed inset-0 z-modal flex items-stretch justify-center bg-tr-overlay p-0 sm:items-start sm:p-4 sm:pt-24"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={t.search.placeholder}
            onKeyDown={(event) => {
              /* ⌘↵ / Ctrl+↵ va ⌥↵ / Alt+↵ — chay ca khi tieu diem o o nhap lan o
                 mot dong. preventDefault de nut dang focus khong "mo" ket qua. */
              const id = matchContextShortcut({
                key: event.key,
                metaKey: event.metaKey,
                ctrlKey: event.ctrlKey,
                altKey: event.altKey,
                shiftKey: event.shiftKey,
                isComposing: event.nativeEvent.isComposing,
              });
              if (!id || !contextIds.includes(id)) return;
              event.preventDefault();
              event.stopPropagation();
              runContext(id);
            }}
            className="tr-search-dialog tr-anim-pop flex h-[100dvh] w-full max-w-none flex-col overflow-hidden rounded-none bg-tr-panel shadow-2xl sm:h-auto sm:max-w-xl sm:rounded-modal"
          >
            <div className="flex items-center gap-2 border-b border-tr-border px-4 pt-[env(safe-area-inset-top)] sm:pt-0">
              <Search size={16} className="text-tr-muted" aria-hidden="true" />
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                onFocus={() => setRowEntity(undefined)}
                aria-describedby={contextDescribedBy}
                onKeyDown={(event) => {
                  /* Enter tron mo dong dau (dong dang to sang) — chi khi ket qua da
                     theo kip chu vua go, tranh mo nham ket qua cua tu cu. */
                  if (
                    event.key === 'Enter' &&
                    !event.ctrlKey &&
                    !event.metaKey &&
                    !event.altKey &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing &&
                    term.trim() &&
                    debounced === term
                  ) {
                    const first = Array.from(
                      panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []
                    ).find((row) => row.offsetParent !== null);
                    if (first) {
                      event.preventDefault();
                      first.click();
                    }
                    return;
                  }
                  /* ArrowDown/Up tu o nhap di thang xuong danh sach ket qua.
                     Truoc day chi Tab moi xuong duoc, va cac hang deu bi gan cung
                     `aria-selected={false}` nen trinh doc man hinh khong bao gio
                     biet dang o muc nao. */
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  const rows =
                    panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
                  if (!rows?.length) return;
                  event.preventDefault();
                  (event.key === 'ArrowDown' ? rows[0] : rows[rows.length - 1])?.focus();
                }}
                placeholder={t.search.placeholder}
                aria-label={t.search.placeholder}
                className="tr-field-control w-full bg-transparent py-3.5 text-tr-text outline-none"
              />
              <button
                type="button"
                onClick={close}
                className={`min-h-11 px-2 text-sm font-medium text-tr-primary sm:hidden ${focusRing}`}
              >
                {t.common.cancel}
              </button>
            </div>

            <div
              className="tr-scroll min-h-0 flex-1 overflow-y-auto sm:max-h-96 sm:flex-none"
              role="listbox"
              aria-label="Kết quả"
            >
              {total > 0 && (
                <p className="sr-only" aria-live="polite">
                  {`${total} kết quả`}
                </p>
              )}
              {debounced && total === 0 && (
                <p className="px-4 py-8 text-center text-sm text-tr-muted">{t.search.noResults}</p>
              )}
              {!term.trim() && recent.length > 0 && (
                <div className="md:hidden">
                  <div className="flex items-center justify-between px-4 pt-4 pb-2">
                    <h3 className="text-sm font-semibold text-tr-muted">Gần đây</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setRecent([]);
                        try {
                          localStorage.removeItem(RECENT_KEY);
                        } catch {
                          /* Private mode */
                        }
                      }}
                      className="min-h-11 px-2 text-sm text-tr-primary"
                    >
                      Xóa
                    </button>
                  </div>
                  {recent.map((item) => (
                    <button
                      type="button"
                      role="option"
                      aria-selected="false"
                      key={`${item.kind}:${item.id}`}
                      onFocus={() => setRowEntity(null)}
                      onClick={() => openRecent(item)}
                      className="flex min-h-14 w-full items-center gap-3 px-4 text-left hover:bg-tr-hover"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-tr-primary/10 text-tr-primary">
                        <Search size={16} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-tr-text">{item.title}</span>
                        <span className="block truncate text-xs text-tr-muted">{item.meta}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {settingsHits.length > 0 && (
                <Group title="Cài đặt">
                  {settingsHits.map((tab) => (
                    <Row
                      key={tab.key}
                      onFocusRow={() => setRowEntity(null)}
                      onClick={() => {
                        void navigate(`/settings?tab=${tab.key}`);
                        close();
                      }}
                      primary={tab.label}
                      secondary={`${tab.group} · ${tab.description}`}
                    />
                  ))}
                </Group>
              )}

              {guideHits.length > 0 && (
                <Group title={t.nav.guide}>
                  {guideHits.map((article) => (
                    <Row
                      key={article.slug}
                      onFocusRow={() => setRowEntity(null)}
                      onClick={() => {
                        void navigate(`/huong-dan?bai=${article.slug}`);
                        close();
                      }}
                      primary={article.title}
                      secondary={`${article.chapter} · ${article.summary}`}
                    />
                  ))}
                </Group>
              )}

              {data && data.cards.length > 0 && (
                <Group title={t.search.cards}>
                  {data.cards.map((c) => (
                    <Row
                      key={c.id}
                      onFocusRow={() => setRowEntity(null)}
                      onClick={() => {
                        remember({ kind: 'card', id: c.id, title: c.title, meta: c.board_name });
                        openCard(c.id);
                        close();
                      }}
                      primary={c.title}
                      secondary={[c.board_name, c.customer_name].filter(Boolean).join(' · ')}
                    />
                  ))}
                </Group>
              )}

              {data && data.customers.length > 0 && (
                <Group title={t.search.customers}>
                  {data.customers.map((c) => (
                    <Row
                      key={c.id}
                      onFocusRow={() => setRowEntity({ kind: 'customer', id: c.id, name: c.name })}
                      active={isTopRow('customer', c.id)}
                      describedBy={contextDescribedBy}
                      onClick={() => {
                        remember({
                          kind: 'path',
                          id: `/customers/${c.id}`,
                          title: c.name,
                          meta: 'Khách hàng',
                        });
                        void navigate(`/customers/${c.id}`);
                        close();
                      }}
                      primary={c.name}
                      secondary={[c.industry, c.phone].filter(Boolean).join(' · ')}
                    />
                  ))}
                </Group>
              )}

              {data && data.contacts?.length > 0 && (
                <Group title="Người liên hệ">
                  {data.contacts.map((c) => (
                    <Row
                      key={c.id}
                      onFocusRow={() => setRowEntity(null)}
                      onClick={() => {
                        remember({
                          kind: 'path',
                          id: `/customers/${c.customer_id}?contact=${c.id}`,
                          title: c.full_name,
                          meta: c.customer_name,
                        });
                        void navigate(`/customers/${c.customer_id}?contact=${c.id}`);
                        close();
                      }}
                      primary={c.full_name}
                      secondary={[c.title, c.customer_name].filter(Boolean).join(' · ')}
                    />
                  ))}
                </Group>
              )}

              {data && data.deals.length > 0 && (
                <Group title={t.search.deals}>
                  {data.deals.map((d) => (
                    <Row
                      key={d.id}
                      onFocusRow={() => setRowEntity({ kind: 'deal', id: d.id, name: d.title })}
                      active={isTopRow('deal', d.id)}
                      describedBy={contextDescribedBy}
                      onClick={() => {
                        remember({
                          kind: 'path',
                          id: `/deals/${d.id}`,
                          title: d.title,
                          meta: d.customer_name,
                        });
                        void navigate(`/deals/${d.id}`);
                        close();
                      }}
                      primary={d.title}
                      secondary={`${d.customer_name} · ${stageLabel(d.stage)} · ${formatVND(d.value_vnd)}`}
                    />
                  ))}
                </Group>
              )}

              {data && data.contracts?.length > 0 && (
                <Group title="Hợp đồng">
                  {data.contracts.map((c) => (
                    <Row
                      key={c.id}
                      onFocusRow={() => setRowEntity(null)}
                      onClick={() => {
                        remember({
                          kind: 'path',
                          id: `/contracts?focus=${c.id}`,
                          title: c.name,
                          meta: 'Hợp đồng',
                        });
                        void navigate(`/contracts?focus=${c.id}`);
                        close();
                      }}
                      primary={c.name}
                      secondary={[c.customer_name, c.number && `Số ${c.number}`]
                        .filter(Boolean)
                        .join(' · ')}
                    />
                  ))}
                </Group>
              )}

              {data && data.documents?.length > 0 && (
                <Group title="Tài liệu">
                  {data.documents.map((d) => (
                    <Row
                      key={d.id}
                      onFocusRow={() => setRowEntity(null)}
                      onClick={() => {
                        remember({
                          kind: 'path',
                          id: `/documents?tab=files&focus=${d.id}`,
                          title: d.name,
                          meta: 'Tài liệu',
                        });
                        void navigate(`/documents?tab=files&focus=${d.id}`);
                        close();
                      }}
                      primary={d.name}
                      secondary={[pickLabel('doc_type', d.doc_type), d.customer_name]
                        .filter(Boolean)
                        .join(' · ')}
                    />
                  ))}
                </Group>
              )}

              {data && (data.posts?.length ?? 0) > 0 && (
                <Group title="Bảng tin">
                  {data.posts!.map((p) => {
                    const title = p.excerpt.split('\n')[0] || 'Bài viết';
                    return (
                      <Row
                        key={p.id}
                        onFocusRow={() => setRowEntity(null)}
                        onClick={() => {
                          remember({
                            kind: 'path',
                            id: `/feed/posts/${p.id}`,
                            title,
                            meta: 'Bảng tin',
                          });
                          void navigate(`/feed/posts/${p.id}`);
                          close();
                        }}
                        primary={title}
                        secondary={[p.group_name, p.author_name].filter(Boolean).join(' · ')}
                      />
                    );
                  })}
                </Group>
              )}

              {data && data.quickNotes?.length > 0 && (
                <Group title="Ghi chú nhanh">
                  {data.quickNotes.map((n) => (
                    <Row
                      key={n.id}
                      onFocusRow={() => setRowEntity(null)}
                      onClick={() => {
                        remember({
                          kind: 'quickNote',
                          id: n.id,
                          title: n.title || 'Ghi chú không tiêu đề',
                          meta: 'Ghi chú nhanh',
                        });
                        openQuickNotesBoard({ focusId: n.id });
                        close();
                      }}
                      primary={n.title || 'Ghi chú không tiêu đề'}
                    />
                  ))}
                </Group>
              )}

              {activeEntity && contextIds.length > 0 && (
                <Group title={t.paletteContext.groupTitle(activeEntity.name)}>
                  {contextIds.map((id) => (
                    <Row
                      key={id}
                      icon={id === 'createTask' ? ListTodo : Sparkles}
                      shortcut={id === 'createTask' ? KEY_HINTS.createTask : KEY_HINTS.askAssistant}
                      onClick={() => runContext(id)}
                      primary={
                        id === 'createTask'
                          ? t.paletteContext.createTask(activeEntity.name)
                          : t.paletteContext.askAssistant(activeEntity.name)
                      }
                    />
                  ))}
                </Group>
              )}

              {commandHits.length > 0 && (
                <Group title={t.toolbar.commands}>
                  {commandHits.map((command) => (
                    <Row
                      key={command.id}
                      onFocusRow={() => setRowEntity(null)}
                      icon={command.icon}
                      shortcut={command.shortcut}
                      onClick={() => {
                        close();
                        command.run();
                      }}
                      primary={command.label}
                      secondary={command.hint}
                    />
                  ))}
                </Group>
              )}
            </div>
            {/* Goi y phim: truoc day khong co dau hieu nao cho biet dieu huong
                duoc bang ban phim, nguoi dung nang phai tu mo. */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-tr-border px-4 py-2 text-xs text-tr-muted">
              <span>
                <kbd className="rounded-compact border border-tr-border px-1">↑</kbd>{' '}
                <kbd className="rounded-compact border border-tr-border px-1">↓</kbd> chọn
              </span>
              <span>
                <kbd className="rounded-compact border border-tr-border px-1">↵</kbd> mở
              </span>
              <span>
                <kbd className="rounded-compact border border-tr-border px-1">esc</kbd> đóng
              </span>
              {contextIds.length > 0 && (
                <span id={contextHintId}>
                  {contextIds.map((id, index) => (
                    <span key={id}>
                      {index > 0 && ' · '}
                      <kbd className="rounded-compact border border-tr-border px-1">
                        {id === 'createTask' ? KEY_HINTS.createTask : KEY_HINTS.askAssistant}
                      </kbd>{' '}
                      {id === 'createTask'
                        ? t.paletteContext.hintCreateTask
                        : t.paletteContext.hintAskAssistant}
                    </span>
                  ))}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-1">
      <div className="px-4 py-1 text-xs font-semibold text-tr-muted">{title}</div>
      {children}
    </div>
  );
}

function Row({
  primary,
  secondary,
  icon: Icon,
  shortcut,
  onClick,
  onFocusRow,
  active = false,
  describedBy,
}: {
  primary: string;
  secondary?: string;
  /** Chi dong Lệnh co icon + phim tat; dong ket qua du lieu giu nguyen hai dong chu. */
  icon?: LucideIcon;
  shortcut?: string;
  onClick: () => void;
  /** Bao SearchBox dong nay dang duoc chon (lenh theo ngu canh doc tu day). */
  onFocusRow?: () => void;
  /** Dong dau dang "duoc chon" trong khi tieu diem con o o nhap (kieu Spotlight). */
  active?: boolean;
  /** Goi y phim cua lenh theo ngu canh, de trinh doc man hinh doc kem. */
  describedBy?: string;
}) {
  const [focused, setFocused] = useState(false);

  return (
    <button
      type="button"
      role="option"
      aria-selected={focused || active}
      aria-describedby={describedBy}
      onFocus={() => {
        setFocused(true);
        onFocusRow?.();
      }}
      onBlur={() => setFocused(false)}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const rows = Array.from(
          event.currentTarget
            .closest('[role="listbox"]')
            ?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? []
        );
        const at = rows.indexOf(event.currentTarget);
        const next = event.key === 'ArrowDown' ? at + 1 : at - 1;
        rows[(next + rows.length) % rows.length]?.focus();
      }}
      onClick={onClick}
      className={`flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left transition hover:bg-tr-hover ${active ? 'bg-tr-hover' : ''} focus-visible:bg-tr-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tr-primary fine:min-h-0`}
    >
      {Icon && (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-tr-primary/10 text-tr-primary">
          <Icon size={16} aria-hidden="true" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col items-start">
        <span className="max-w-full truncate text-sm text-tr-text">{primary}</span>
        {secondary && (
          <span className="max-w-full truncate text-xs text-tr-muted">{secondary}</span>
        )}
      </span>
      {shortcut && (
        <kbd className="hidden shrink-0 rounded-compact border border-tr-border px-1.5 py-0.5 text-xs text-tr-muted fine:inline-block">
          {shortcut}
        </kbd>
      )}
    </button>
  );
}
