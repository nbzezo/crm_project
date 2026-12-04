import { lazy, Suspense, useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { useInspectorMode } from '../../lib/inspector';
import { useUiStore } from '../../stores/uiStore';
import { cardIdFromSearch } from './taskRowActions';

/* Cung chunk voi ban toan cuc o App (CardModal da lazy) — khong keo vao chunk trang. */
const CardModal = lazy(() =>
  import('../kanban/CardModal').then((module) => ({ default: module.CardModal }))
);

/**
 * Khung chi tiet cong viec neo ben phai trang Cong viec (che do inspector,
 * >= 1280px). Ve chung noi dung voi ngan keo (CardModal `docked`), chi khac vo.
 *
 * - Tat inspector / thu hep cua so khi khung dang mo: chuyen sang ngan keo, khong
 *   mat the dang xem.
 * - Roi trang: dong the dang neo, de no khong "mo ngam" o trang khac.
 */
export function TaskInspectorDock({ className }: { className?: string }) {
  const inspector = useInspectorMode();
  const openCardId = useUiStore((state) => state.openCardId);
  const presentation = useUiStore((state) => state.cardPresentation);

  useEffect(() => {
    if (!inspector && presentation === 'docked' && openCardId !== null)
      useUiStore.getState().openCard(openCardId, 'drawer');
  }, [inspector, presentation, openCardId]);

  useEffect(
    () => () => {
      const ui = useUiStore.getState();
      if (ui.cardPresentation === 'docked' && ui.openCardId !== null) ui.closeCard();
    },
    []
  );

  if (!inspector || presentation !== 'docked' || openCardId === null) return null;
  return (
    <Suspense fallback={null}>
      <CardModal docked dockedClassName={className} />
    </Suspense>
  );
}

/**
 * Lien ket "Sao chép liên kết" cua cong viec (`/tasks?card=12`): mo the trong
 * ngan keo roi bo tham so khoi URL (tai lai trang khong mo lai lan nua).
 */
export function useCardDeepLink(): void {
  const [params, setParams] = useSearchParams();
  const raw = params.get('card');
  useEffect(() => {
    if (raw === null) return;
    const id = cardIdFromSearch(`?card=${raw}`);
    if (id !== null) useUiStore.getState().openCard(id, 'drawer');
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('card');
        return next;
      },
      { replace: true }
    );
  }, [raw, setParams]);
}
