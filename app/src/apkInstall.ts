// JC-418 (P2-2, JC-37 spec section 2/3): download -> verify -> install. Pure orchestration with injected native steps,
// so it runs in Node tests. Never falls back to opening the APK URL in a browser.
import { parseSha256, timingSafeEqualHex, hashPrefix } from './apkIntegrity';
import type { UpdateInfo } from './updateParse';

export type InstallDeps = {
  site: string;
  expectedPackage: string;
  download(url: string, fileName: string): Promise<{ path: string; size: number; contentLength: number }>;
  sha256File(path: string): Promise<string>;
  archiveSigningInfo(path: string): Promise<{ packageName: string; certs: string[] }>;
  selfSigningInfo(): Promise<{ packageName: string; certs: string[] }>;
  installApk(path: string): Promise<void>;
  deleteFile(path: string): Promise<unknown>;
  clearUpdates(): Promise<unknown>;
  log?(event: string, detail?: string): void;
};
export type InstallResult = { ok: true } | { ok: false; reason: 'unverified' | 'security' | 'download'; message: string };

export const MSG = {
  unverified: "This update couldn't be verified. Try again later.",
  security: 'This update failed a security check and was discarded. It was not installed.',
  download: 'Download failed. Check your connection and try again.',
};

const sameCerts = (a: string[], b: string[]) => {
  if (!a.length || a.length !== b.length) return false;
  const x = [...a].map((s) => s.toLowerCase()).sort(), y = [...b].map((s) => s.toLowerCase()).sort();
  return x.every((v, i) => timingSafeEqualHex(v, y[i]));
};

export async function downloadAndInstall(info: UpdateInfo, d: InstallDeps): Promise<InstallResult> {
  const log = d.log || (() => {});
  const want = parseSha256(info.sha256);
  if (!want || typeof info.apkUrl !== 'string' || !info.apkUrl.startsWith(d.site) || !Number.isInteger(info.versionCode) || info.versionCode < 1) {
    log('apk_hash_missing');
    return { ok: false, reason: 'unverified', message: MSG.unverified };
  }
  try { await d.clearUpdates(); } catch {}
  let path = '';
  try {
    const r = await d.download(info.apkUrl, `update-${info.versionCode}.apk`);
    path = r.path;
    if (!(r.size > 0) || (r.contentLength > 0 && r.size !== r.contentLength)) {
      log('apk_download_incomplete');
      await d.deleteFile(path).catch(() => {});
      return { ok: false, reason: 'download', message: MSG.download };
    }
  } catch {
    log('apk_download_failed');
    if (path) await d.deleteFile(path).catch(() => {});
    return { ok: false, reason: 'download', message: MSG.download };
  }
  try {
    const got = (await d.sha256File(path)).toLowerCase();
    if (!timingSafeEqualHex(got, want)) {
      log('apk_hash_mismatch', hashPrefix(want) + ' vs ' + hashPrefix(got));
      await d.deleteFile(path).catch(() => {});
      return { ok: false, reason: 'security', message: MSG.security };
    }
    const [apk, self] = await Promise.all([d.archiveSigningInfo(path), d.selfSigningInfo()]);
    if (apk.packageName !== d.expectedPackage || self.packageName !== d.expectedPackage || !sameCerts(apk.certs, self.certs)) {
      log('apk_cert_mismatch');
      await d.deleteFile(path).catch(() => {});
      return { ok: false, reason: 'security', message: MSG.security };
    }
    log('apk_hash_ok');
    await d.installApk(path); // the user still confirms the system install dialog; the file is cleared on the next update
    return { ok: true };
  } catch {
    log('apk_verify_failed');
    await d.deleteFile(path).catch(() => {});
    return { ok: false, reason: 'security', message: MSG.security };
  }
}
