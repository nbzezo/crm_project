import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { db } from '../db/connection.ts';
import { crmBaseUrl } from '../lib/requestBaseUrl.ts';
import { HttpError } from '../lib/validate.ts';
import { accessOf } from '../middleware/currentUser.ts';
import { buildGoogleAuthUrl, exchangeGoogleCode } from '../services/email/googleMail.ts';
import { DRIVE_FILE_SCOPE, DRIVE_SCOPES } from '../services/backup/driveApi.ts';
import { driveClientOf } from '../services/backup/driveBackup.ts';
import {
  disconnectUserDrive,
  personalDriveAvailable,
  personalDriveStatus,
  saveUserDriveConnection,
} from '../services/backup/personalDrive.ts';

/*
 * Google Drive CA NHAN cua nguoi dang nhap (v79). Moi nguoi tu ket noi, khong can quyen
 * gi them: chi dung de chuyen tep CUA CHINH HO len Drive cua ho. Dung chung OAuth client
 * voi sao luu Drive cua quan tri (Cai dat -> Sao luu) — quan tri can them redirect URI
 * cua route nay vao OAuth client tren Google Cloud.
 */

const router = Router();

function userIdOf(req: Request): number {
  const id = accessOf(req).userId;
  if (!id) throw new HttpError(400, 'Cần đăng nhập để kết nối Google Drive');
  return id;
}

export function personalRedirectUri(req: Request): string {
  return `${crmBaseUrl(db, req)}/api/personal-drive/oauth/callback`;
}

/* Ket noi nam trong hop thoai Tai khoan (menu avatar): `account=drive` mo lai hop thoai. */
function backToProfile(req: Request, params: Record<string, string>): string {
  return `${crmBaseUrl(db, req)}/?${new URLSearchParams({ account: 'drive', ...params })}`;
}

router.get('/status', (req, res) => {
  res.json(personalDriveStatus(db, userIdOf(req)));
});

router.get('/oauth/start', (req, res, next) => {
  userIdOf(req);
  const client = driveClientOf(db);
  if (!client || !personalDriveAvailable(db)) {
    res.redirect(
      backToProfile(req, {
        drive_error: 'Quản trị viên chưa bật lưu trữ Google Drive cho CRM.',
      })
    );
    return;
  }
  /* `state` gan voi phien, dung mot lan — chan ke dua `code` cua tai khoan Google KHAC
     vao callback, khien tep cua ban len Drive cua ho. */
  const state = crypto.randomBytes(24).toString('base64url');
  req.session.personalDriveOAuthState = state;
  req.session.save((error) => {
    if (error) {
      next(error);
      return;
    }
    res.redirect(
      buildGoogleAuthUrl({
        clientId: client.clientId,
        redirectUri: personalRedirectUri(req),
        state,
        scopes: DRIVE_SCOPES,
      })
    );
  });
});

router.get('/oauth/callback', async (req, res) => {
  const expected = req.session.personalDriveOAuthState;
  delete req.session.personalDriveOAuthState;
  const fail = (message: string) =>
    res.redirect(backToProfile(req, { drive_error: message.slice(0, 300) }));

  const userId = accessOf(req).userId;
  const { code, state, error } = req.query;
  if (typeof error === 'string') {
    fail(error === 'access_denied' ? 'Bạn đã hủy đăng nhập Google.' : `Google báo lỗi: ${error}`);
    return;
  }
  if (!userId || !expected || typeof state !== 'string' || state !== expected) {
    fail('Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn — hãy bấm kết nối lại.');
    return;
  }
  const client = driveClientOf(db);
  if (typeof code !== 'string' || !client) {
    fail('Thiếu mã xác nhận từ Google — hãy bấm kết nối lại.');
    return;
  }
  try {
    const connection = await exchangeGoogleCode(client, code, personalRedirectUri(req), {
      scope: DRIVE_FILE_SCOPE,
      missingMessage:
        'Bạn chưa cho phép quyền tạo và sửa tệp trên Google Drive — hãy kết nối lại và giữ dấu tick đó.',
    });
    saveUserDriveConnection(db, userId, connection);
    res.redirect(backToProfile(req, { drive: 'connected' }));
  } catch (caught) {
    fail(caught instanceof Error ? caught.message : String(caught));
  }
});

router.post('/disconnect', async (req, res) => {
  const userId = userIdOf(req);
  const result = await disconnectUserDrive(db, userId);
  res.json({ ...personalDriveStatus(db, userId), returned: result.returned });
});

export default router;
