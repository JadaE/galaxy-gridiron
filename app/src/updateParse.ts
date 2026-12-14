// JC-418: pure version.json validation (testable in Node). update.ts wires in the site origin and platform.
import { parseSha256 } from './apkIntegrity';

export type UpdateInfo = { versionCode: number; versionName: string; apkUrl: string; notes: string; sha256?: string };
export type ValidOpts = {
  /** Download origin with a trailing slash, e.g. https://<slug>.here.now/ */
  site: string;
  /** Android store builds: the APK hash is required, or the release is not installable (JC-37 spec section 3). */
  requireSha256: boolean;
  /** Local web screenshots only: also accept http://localhost APK links. */
  allowLocalApk?: boolean;
};

/** SL round 1: parsed, not prefix-matched: http(s) only, host exactly localhost or 127.0.0.1, no user/password part. */
export function isLocalApk(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && (u.hostname === 'localhost' || u.hostname === '127.0.0.1') && !u.username && !u.password;
  } catch { return false; }
}

export function validUpdate(j: any, o: ValidOpts): UpdateInfo | null {
  if (!j || typeof j !== 'object' || !Number.isInteger(j.versionCode) || typeof j.apkUrl !== 'string' || typeof j.versionName !== 'string') return null;
  if (!j.apkUrl.startsWith(o.site) && !(o.allowLocalApk && isLocalApk(j.apkUrl))) return null; // only ever our own download site
  const sha256 = parseSha256(j.sha256);
  if (j.sha256 !== undefined && !sha256) return null; // a malformed hash is never ignored
  if (o.requireSha256 && !sha256) return null;
  const out: UpdateInfo = { versionCode: j.versionCode, versionName: j.versionName.slice(0, 20), apkUrl: j.apkUrl, notes: String(j.notes || '').slice(0, 400) };
  if (sha256) out.sha256 = sha256;
  return out;
}

/**
 * JC-418 (P3-5): the ?updurl= screenshot override is honored only when the page itself runs on localhost and the
 * override also points at localhost (any port; the screenshot tools serve the JSON from their own port). On the hosted
 * site it is ignored, so a crafted link can't swap in someone else's banner text.
 */
export function updOverride(loc: { hostname: string; origin: string; search: string } | null | undefined): string | null {
  if (!loc) return null;
  if (loc.hostname !== 'localhost' && loc.hostname !== '127.0.0.1') return null;
  const raw = new URLSearchParams(loc.search).get('updurl');
  if (!raw) return null;
  try {
    const u = new URL(raw, loc.origin);
    if (!isLocalApk(u.href)) return null;
    return u.href;
  } catch { return null; }
}
