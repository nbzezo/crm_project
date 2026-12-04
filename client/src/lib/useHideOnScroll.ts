import { useEffect, useState } from 'react';

/** Cuon xuong it nhat bang nay (px) moi an — tranh nhap nhay khi rung nhe touchpad. */
const HIDE_DELTA = 8;
/** Dung cuon bang nay (ms) thi hien lai. */
const IDLE_MS = 700;

/**
 * Quyet dinh an/hien sau MOT lan cuon doc: xuong du xa thi an, len thi hien,
 * nho hon nguong thi giu nguyen. Tach rieng de test khong can DOM.
 */
export function nextHidden(hidden: boolean, deltaY: number): boolean {
  if (deltaY >= HIDE_DELTA) return true;
  if (deltaY <= -HIDE_DELTA) return false;
  return hidden;
}

/**
 * An mot phan tu noi (nut "Tạo nhanh") khi nguoi dung dang cuon xuong, hien lai
 * khi cuon len hoac dung cuon — nut khong che cot so lieu ben phai trong luc doc
 * bang. Nghe `scroll` o pha capture tren document nen bat duoc moi vung cuon
 * (<main>, bang Kanban, danh sach Cong viec) ma khong can biet truoc vung nao.
 * Chi tinh cuon DOC; cuon ngang (Kanban) khong an nut.
 */
export function useHideOnScroll(enabled: boolean): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const lastTop = new WeakMap<EventTarget, number>();
    let idle: number | undefined;

    const onScroll = (event: Event) => {
      const target = event.target;
      const el =
        target instanceof Element ? target : target === document ? document.scrollingElement : null;
      if (!el) return;
      const top = el.scrollTop;
      /* Lan cuon dau cua mot vung chua co moc: coi nhu bat dau tu 0 (mot nac banh xe
         chi ban MOT su kien). Vung duoc khoi phuc vi tri luc chuyen trang co the lam
         nut an thoang qua roi hien lai sau IDLE_MS — chap nhan duoc. */
      const prev = lastTop.get(el) ?? 0;
      lastTop.set(el, top);
      const deltaY = top - prev;
      if (deltaY === 0) return; // cuon ngang
      setHidden((value) => nextHidden(value, deltaY));
      window.clearTimeout(idle);
      idle = window.setTimeout(() => setHidden(false), IDLE_MS);
    };

    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.clearTimeout(idle);
    };
  }, [enabled]);

  return enabled && hidden;
}
