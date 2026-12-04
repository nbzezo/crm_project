import { create } from 'zustand';
import type { AiPageContext } from '../../ai/types';

/**
 * Cau hoi dat san cho bang Tro ly nhanh (1.52.0) — vd. "Hỏi trợ lý AI về «Vĩnh
 * Phát»" trong Ctrl/⌘+K. Chi DIEN vao o nhap, KHONG tu gui: nguoi dung doc lai,
 * sua neu muon roi moi nhan Enter.
 *
 * `context` thay cho ban ghi doc tu duong dan (pageContextOf) trong luc bang
 * dang mo: hoi ve mot khach hang tu trang khac van gui kem ho so cua dung khach
 * do. Bang dong thi xoa `context`, lan mo sau quay ve ngu canh theo trang.
 */
interface AssistantPrefillState {
  /** Tang moi lan dat — AssistantChat dien lai ca khi cau hoi trung lan truoc. */
  seq: number;
  prompt: string | null;
  context: AiPageContext | null;
  prefill: (prompt: string, context?: AiPageContext | null) => void;
  /** AssistantChat goi sau khi da dien vao o nhap. */
  consumePrompt: () => void;
  clearContext: () => void;
}

export const useAssistantPrefill = create<AssistantPrefillState>((set) => ({
  seq: 0,
  prompt: null,
  context: null,
  prefill: (prompt, context = null) => set((s) => ({ seq: s.seq + 1, prompt, context })),
  consumePrompt: () => set({ prompt: null }),
  clearContext: () => set({ context: null }),
}));
