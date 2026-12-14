// "Update available" check. Reads version.json from the app's public update channel on here.now (same site as the
// download pages; nothing secret). GET only.
import { Platform, Linking } from 'react-native';
import { VERSION_CODE } from './version';
import { saveSetting, loadSetting, HOUR } from './api';
import { isHostedPwa, PWA_BASE } from './web';
import { SITE_ORIGIN, PUBLIC_UPDATE_PATH } from './config';
import { validUpdate, updOverride, type UpdateInfo } from './updateParse';
import { downloadAndInstall, MSG } from './apkInstall';
import { loadGgApkUpdater } from '../modules/gg-apk-updater';

// v0.0.12 store version: the PUBLIC update channel (a plain, non-secret folder on the site). The private family channel
// is no longer compiled in.
export const UPDATE_URL = `${SITE_ORIGIN}/${PUBLIC_UPDATE_PATH}/version.json`;
const SITE = `${SITE_ORIGIN}/`;
export type { UpdateInfo };
export const APP_PACKAGE = 'com.jcaipps.galaxygridiron';
// web screenshots only: ?updurl=<json> overrides the channel, and only when the page runs on localhost (JC-418 P3-5)
const qpUrl = Platform.OS === 'web' && typeof window !== 'undefined' ? updOverride(window.location) : null;

// JC-418: Android needs a well-formed sha256 in version.json (cached copies too), or the update isn't offered.
const valid = (j: any): UpdateInfo | null => validUpdate(j, { site: SITE, requireSha256: Platform.OS === 'android', allowLocalApk: !!qpUrl });

/** Returns the newer release if one exists, else null. Throttled to once per 6h unless force. Throws only when force. */
export async function checkForUpdate(force = false): Promise<{ info: UpdateInfo | null; latest: UpdateInfo | null; checkedAt: number }> {
  const last = Number((await loadSetting('upd:lastCheck')) || 0);
  if (!force && Date.now() - last < (isHostedPwa() ? HOUR : 6 * HOUR)) {
    let c: UpdateInfo | null = null;
    try { c = valid(JSON.parse((await loadSetting('upd:latest')) || 'null')); } catch {}
    return { info: c && c.versionCode > VERSION_CODE ? c : null, latest: c, checkedAt: last };
  }
  try {
    // iPhone web app: its own same-site channel; "update" = reload the page
    const chan = qpUrl || (isHostedPwa() ? `${PWA_BASE}/pwa-version.json` : UPDATE_URL);
    const r = await fetch(chan + '?t=' + Date.now(), { method: 'GET', headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = valid(await r.json());
    if (!j) throw new Error('Bad version file');
    const now = Date.now();
    await saveSetting('upd:lastCheck', String(now)); await saveSetting('upd:latest', JSON.stringify(j));
    return { info: j.versionCode > VERSION_CODE ? j : null, latest: j, checkedAt: now };
  } catch (e) {
    if (force) throw e;
    return { info: null, latest: null, checkedAt: last };
  }
}
export const isWebApp = () => Platform.OS === 'web' && isHostedPwa();
/** Returns null when the installer opened (or the web app reloaded), else a short message to show. */
export const openDownload = async (u: UpdateInfo): Promise<string | null> => {
  if (isWebApp()) { try { (window as any).location.replace(window.location.pathname + '?v=' + u.versionCode); } catch { (window as any).location.reload(); } return null; }
  if (Platform.OS !== 'android') { Linking.openURL(u.apkUrl); return null; } // dev web preview only; no install there
  // JC-418 (P2-2): download into the app, check the SHA-256 and signing cert, then hand the file to the system installer.
  const n = await loadGgApkUpdater();
  if (!n) return MSG.unverified;
  const r = await downloadAndInstall(u, {
    site: SITE, expectedPackage: APP_PACKAGE,
    download: (url, name) => n.download(url, name), sha256File: (p) => n.sha256File(p),
    archiveSigningInfo: (p) => n.archiveSigningInfo(p), selfSigningInfo: () => n.selfSigningInfo(),
    installApk: (p) => n.installApk(p), deleteFile: (p) => n.deleteFile(p), clearUpdates: () => n.clearUpdates(),
    log: (e, d) => console.warn('[update]', e, d || ''),
  });
  return r.ok ? null : r.message;
};
export async function dismissed() { return Number((await loadSetting('upd:dismissed')) || 0); }
export async function dismiss(code: number) { await saveSetting('upd:dismissed', String(code)); }
