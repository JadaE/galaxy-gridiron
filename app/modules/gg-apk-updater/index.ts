// JC-418: thin JS wrapper over the native updater module. Loaded lazily at tap time (Android only), so web builds and
// Node tests never import native code. Returns null when the native module isn't in this build.
export type DownloadResult = { path: string; size: number; contentLength: number };
export type SigningInfo = { packageName: string; certs: string[] };
export type GgApkUpdaterNative = {
  download(url: string, fileName: string): Promise<DownloadResult>;
  sha256File(path: string): Promise<string>;
  archiveSigningInfo(path: string): Promise<SigningInfo>;
  selfSigningInfo(): Promise<SigningInfo>;
  installApk(path: string): Promise<void>;
  deleteFile(path: string): Promise<boolean>;
  clearUpdates(): Promise<number>;
};
export async function loadGgApkUpdater(): Promise<GgApkUpdaterNative | null> {
  try {
    const m = await import('expo-modules-core');
    return m.requireOptionalNativeModule<GgApkUpdaterNative>('GgApkUpdater');
  } catch { return null; }
}
