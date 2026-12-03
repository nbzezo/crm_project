import { t } from '../i18n/vi';
import { useUiStore } from '../stores/uiStore';
import { copyText } from './share';

/**
 * Sao chep duong dan TUYET DOI cua mot trang trong app (vd `/deals/12`) va bao
 * bang toast. Dung cho muc "Sao chép liên kết" o menu chuot phai.
 */
export async function copyAppLink(path: string): Promise<void> {
  const url = new URL(path, window.location.origin).toString();
  const ok = await copyText(url).catch(() => false);
  const { pushToast } = useUiStore.getState();
  if (ok) pushToast(t.contextMenu.linkCopied, 'success');
  else pushToast(t.contextMenu.copyFailed, 'error');
}
