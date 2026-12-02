import { focusRing } from '../common/ui';

/**
 * Kieu chung cho nut bieu tuong tren thanh tren (1.x): mot hinh dang (vuong bo
 * goc), mot kich thuoc, khong vien — truoc day 8 nut tron lan vuong, 32px lan
 * 36px, nut nao cung co vien nen thanh tren nang ne. Vung cham 44px tren man
 * cam ung, 32px voi chuot.
 */
export const topbarIconBase = `relative h-11 w-11 shrink-0 items-center justify-center rounded-control transition fine:h-8 fine:w-8 ${focusRing}`;

export const topbarIconIdle = 'text-tr-muted hover:bg-tr-hover hover:text-tr-text';

export const topbarIconActive = 'bg-tr-hover text-tr-text';

export const topbarIconButton = `flex ${topbarIconBase} ${topbarIconIdle}`;
