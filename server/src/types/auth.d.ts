import 'express-session';
import type { CurrentUser } from '../middleware/currentUser.ts';

declare module 'express-session' {
  interface SessionData {
    userId?: number;
    username?: string;
    /** Chong CSRF cho luong dang nhap Google o routes/email.ts. Dung mot lan. */
    googleOAuthState?: string;
    /** Nhu tren, cho luong dang nhap Google cua sao luu Drive (routes/driveBackup.ts). */
    driveOAuthState?: string;
    /** Nhu tren, cho luong ket noi danh ba Google cua tung nhan vien (routes/myContacts.ts). */
    contactsOAuthState?: string;
    /** Nhu tren, cho luong ket noi Google Drive ca nhan (routes/personalDrive.ts, v79). */
    personalDriveOAuthState?: string;
  }
}

declare global {
  namespace Express {
    interface Request {
      /*
       * Gan boi middleware/currentUser.ts, luon co mat o moi route duoi /api.
       * Van khai bao tuy chon vi middleware nam sau mot so route cong khai
       * (/api/health, /api/auth/*) va vi chinh Express khong bao dam duoc thu tu.
       */
      currentUser?: CurrentUser;
    }
  }
}
