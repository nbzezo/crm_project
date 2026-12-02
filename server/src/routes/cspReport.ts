import express, { Router } from 'express';
import { createLimiter } from '../lib/rateLimit.ts';

/*
 * Nhan bao cao vi pham Content-Security-Policy (1.45.0).
 *
 * nginx gui header `Content-Security-Policy-Report-Only` kem `report-uri /api/csp-report`: trinh
 * duyet KHONG chan gi, chi bao lai nhung gi se bi chan neu bat CSP that. Ghi ra `docker logs`
 * duoi nhan `[csp]` de doi chieu truoc khi chuyen sang che do chan (xem docs/RUNBOOK-VAN-HANH.md).
 *
 * Cong khai (trinh duyet gui khong kem cookie dang nhap), nen:
 *  - gioi han toc do theo IP;
 *  - moi loai vi pham (chi thi + nguon bi chan) chi ghi MOT lan moi tien trinh, toi da
 *    MAX_DISTINCT loai — khong de ai do lam ngap log;
 *  - chi ghi duong dan trang, bo query string (co the chua tu khoa tim kiem, ten khach).
 */

const MAX_DISTINCT = 200;
const seen = new Set<string>();
const limiter = createLimiter(30, 60_000);

const router = Router();

router.post(
  '/',
  express.json({
    limit: '16kb',
    type: ['application/csp-report', 'application/reports+json', 'application/json'],
  }),
  (req, res) => {
    res.status(204).end();
    if (!limiter.hit(req.ip ?? 'unknown')) return;
    for (const report of normalize(req.body)) {
      const key = `${report.directive} ${report.blocked}`;
      if (seen.has(key) || seen.size >= MAX_DISTINCT) continue;
      seen.add(key);
      console.warn(`[csp] ${report.directive} chan "${report.blocked}" tai ${report.page}`);
    }
  }
);

interface CspViolation {
  directive: string;
  blocked: string;
  page: string;
}

function text(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function pathOnly(value: unknown): string {
  const raw = text(value, 500);
  try {
    return new URL(raw).pathname;
  } catch {
    return raw.split('?')[0] ?? '';
  }
}

/** Gom hai dinh dang: `report-uri` cu ({"csp-report": {...}}) va Reporting API (mang). */
export function normalize(body: unknown): CspViolation[] {
  const items: unknown[] = Array.isArray(body) ? body.slice(0, 20) : [body];
  const out: CspViolation[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const legacy = record['csp-report'];
    const r = (legacy && typeof legacy === 'object' ? legacy : (record.body ?? record)) as Record<
      string,
      unknown
    >;
    const directive = text(
      r['effective-directive'] ??
        r.effectiveDirective ??
        r['violated-directive'] ??
        r.violatedDirective
    );
    if (!directive) continue;
    out.push({
      directive,
      blocked: pathOrSource(r['blocked-uri'] ?? r.blockedURL),
      page: pathOnly(r['document-uri'] ?? r.documentURL),
    });
  }
  return out;
}

/** Nguon bi chan: giu nguyen tu khoa ('inline', 'eval'...), voi URL chi giu origin + duong dan. */
function pathOrSource(value: unknown): string {
  const raw = text(value, 500);
  try {
    const url = new URL(raw);
    return url.protocol === 'data:' || url.protocol === 'blob:'
      ? url.protocol
      : `${url.origin}${url.pathname}`;
  } catch {
    return raw.slice(0, 100);
  }
}

export default router;
