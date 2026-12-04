import { t } from '../../i18n/vi';
import type { TaskComposerState } from '../../stores/uiStore';
import type { AiPageContext } from '../../ai/types';

/**
 * Lenh theo ngu canh cua Ctrl/⌘+K (1.52.0): khi ket qua dang chon la mot khach
 * hang hay co hoi, hien them "Tạo việc cho «tên»" (⌘↵ / Ctrl+↵) va "Hỏi trợ lý
 * AI về «tên»" (⌥↵ / Alt+↵). Phan quyet dinh o day la ham thuan de test duoc;
 * SearchBox chi noi chung vao giao dien.
 */
export type PaletteEntity =
  { kind: 'customer'; id: number; name: string } | { kind: 'deal'; id: number; name: string };

export type ContextCommandId = 'createTask' | 'askAssistant';

/** Lenh ngu canh ap dung cho ket qua dang chon, theo thu tu hien thi. */
export function contextCommandsFor(
  entity: PaletteEntity | null,
  can: { createTask: boolean; askAssistant: boolean }
): ContextCommandId[] {
  if (!entity) return [];
  const ids: ContextCommandId[] = [];
  if (can.createTask) ids.push('createTask');
  if (can.askAssistant) ids.push('askAssistant');
  return ids;
}

interface ShortcutEvent {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
}

/**
 * ⌘↵ (Mac) / Ctrl+↵ -> tao viec; ⌥↵ / Alt+↵ -> hoi AI. Nhan ca metaKey lan
 * ctrlKey nhu moi listener khac trong ung dung (platform.ts chi doi phan HIEN
 * THI). Bo qua luc dang go bang bo go tieng Viet: Enter khi do la chon tu.
 */
export function matchContextShortcut(event: ShortcutEvent): ContextCommandId | null {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return null;
  const mod = event.metaKey || event.ctrlKey;
  if (mod && !event.altKey) return 'createTask';
  if (event.altKey && !mod) return 'askAssistant';
  return null;
}

/**
 * Ket qua "dang chon" khi tieu diem con o o nhap: dong dau tien cua danh sach
 * (kieu Spotlight). `groups` theo DUNG thu tu hien thi; nhom khong phai khach
 * hang/co hoi de `first` trong.
 */
export function topResultEntity(
  groups: { count: number; first?: PaletteEntity | null }[]
): PaletteEntity | null {
  const top = groups.find((group) => group.count > 0);
  return top?.first ?? null;
}

/** Mo form tao viec gan san ban ghi. Co hoi chi can deal_id: may chu tu suy ra khach hang. */
export function taskComposerFor(entity: PaletteEntity): TaskComposerState {
  return entity.kind === 'customer'
    ? { context: { customer_id: entity.id } }
    : { context: { deal_id: entity.id } };
}

/** Cau hoi dat san va ngu canh gui kem cho Tro ly. */
export function assistantPrefillFor(entity: PaletteEntity): {
  prompt: string;
  context: AiPageContext;
} {
  return {
    prompt:
      entity.kind === 'customer'
        ? t.paletteContext.customerPrompt(entity.name)
        : t.paletteContext.dealPrompt(entity.name),
    context: { type: entity.kind, id: entity.id },
  };
}

/** Nhan lenh bat/tat khung chi tiet phan anh trang thai hien tai. */
export function inspectorCommandLabel(enabled: boolean): string {
  return enabled ? t.paletteContext.hideInspector : t.paletteContext.showInspector;
}

/** Ky hieu phim cho goi y: ⌥⌘I tren Mac, Ctrl Alt I noi khac. */
export function paletteKeyHints(isApple: boolean): {
  createTask: string;
  askAssistant: string;
  inspector: string;
} {
  return isApple
    ? { createTask: '⌘ ↵', askAssistant: '⌥ ↵', inspector: '⌥ ⌘ I' }
    : { createTask: 'Ctrl ↵', askAssistant: 'Alt ↵', inspector: 'Ctrl Alt I' };
}
