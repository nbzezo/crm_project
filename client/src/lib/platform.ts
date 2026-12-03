/**
 * Phim bo tro theo he dieu hanh, de goi y phim tat hien dung ky hieu: "⌘" tren
 * macOS/iOS, "Ctrl" o noi khac. Cac listener van nhan ca ctrlKey lan metaKey nen
 * chi phan HIEN THI can doi.
 */
function detectApple(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

export const IS_APPLE = detectApple();

/** "⌘" hoac "Ctrl". */
export const MOD_KEY = IS_APPLE ? '⌘' : 'Ctrl';

/** Goi y phim tat dang "Ctrl ⇧ N" / "⌘ ⇧ N": `shortcutHint('⇧', 'N')`. */
export function shortcutHint(...keys: string[]): string {
  return [MOD_KEY, ...keys].join(' ');
}
