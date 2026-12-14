// JC-418: updater hash check (P2-2 / JC-37 spec) and ?updurl= restriction (P3-5).
// Run: npx tsx --require ./tests/rn-shim.cjs tests/update.test.ts
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { parseSha256, timingSafeEqualHex } from '../src/apkIntegrity';
import { validUpdate, updOverride } from '../src/updateParse';
import { downloadAndInstall, MSG, type InstallDeps } from '../src/apkInstall';
let pass = 0, fail = 0;
const tests: [string, () => any][] = [];
const t = (n: string, f: () => any) => tests.push([n, f]);

const SITE = 'https://mock-site.here.now/';
const BYTES = Buffer.from('not a real apk, just fixture bytes');
const HEX = crypto.createHash('sha256').update(BYTES).digest('hex');
const OTHER = crypto.createHash('sha256').update('something else').digest('hex');
const CERT = 'ab'.repeat(32), CERT2 = 'cd'.repeat(32);
const PKG = 'com.jcaipps.galaxygridiron';
const info = (o: object = {}) => ({ versionCode: 21, versionName: '0.0.21', apkUrl: SITE + 'store/GalaxyGridiron-v0.0.21.apk', notes: 'n', sha256: HEX, ...o });

console.log('parseSha256 / timingSafeEqualHex');
t('bare hex and sha256sum lines parse; uppercase is normalized', () => {
  assert.equal(parseSha256(HEX), HEX);
  assert.equal(parseSha256(HEX.toUpperCase()), HEX);
  assert.equal(parseSha256(HEX + '  GalaxyGridiron.apk\n'), HEX);
  assert.equal(parseSha256(HEX + ' *GalaxyGridiron.apk'), HEX);
  assert.equal(parseSha256(HEX + '  a.apk\n' + HEX + '  a.apk\n'), HEX);
});
t('malformed hashes are rejected', () => {
  for (const bad of ['', '   ', HEX.slice(1), HEX + 'a', 'g' + HEX.slice(1), '  GalaxyGridiron.apk', null, undefined, 42, { x: HEX }]) assert.equal(parseSha256(bad as any), null, String(bad));
  assert.equal(parseSha256(HEX + '  a.apk\n' + OTHER + '  b.apk'), null, 'two different hashes');
});
t('constant-time compare: case-insensitive, rejects length/format mismatch', () => {
  assert.equal(timingSafeEqualHex(HEX, HEX.toUpperCase()), true);
  assert.equal(timingSafeEqualHex(HEX, OTHER), false);
  assert.equal(timingSafeEqualHex(HEX, HEX.slice(2)), false);
  assert.equal(timingSafeEqualHex('', ''), false);
});

console.log('validUpdate (version.json)');
t('Android requires a well-formed sha256; missing or malformed -> not installable', () => {
  const o = { site: SITE, requireSha256: true };
  assert.deepEqual(validUpdate(info(), o)?.sha256, HEX);
  assert.equal(validUpdate(info({ sha256: undefined }), o), null);
  assert.equal(validUpdate({ versionCode: 21, versionName: '0.0.21', apkUrl: SITE + 'x.apk', notes: '' }, o), null, 'old cached object without sha256 is dropped');
  assert.equal(validUpdate(info({ sha256: HEX.slice(1) }), o), null);
  assert.equal(validUpdate(info({ sha256: HEX.toUpperCase() }), o)?.sha256, HEX);
});
t('web PWA channel may omit sha256, but a present malformed one is still rejected', () => {
  const o = { site: SITE, requireSha256: false };
  assert.ok(validUpdate(info({ sha256: undefined }), o));
  assert.equal(validUpdate(info({ sha256: 'nope' }), o), null);
});
t('apkUrl must stay on our own site (allow-list unchanged)', () => {
  const o = { site: SITE, requireSha256: true };
  assert.equal(validUpdate(info({ apkUrl: 'https://evil.example/x.apk' }), o), null);
  assert.equal(validUpdate(info({ apkUrl: 'https://mock-site.here.now.evil.example/x.apk' }), o), null);
  assert.equal(validUpdate(info({ apkUrl: 'http://localhost:8081/x.apk' }), o), null);
  assert.ok(validUpdate(info({ apkUrl: 'http://localhost:8081/x.apk' }), { ...o, allowLocalApk: true }));
  assert.ok(validUpdate(info({ apkUrl: 'http://127.0.0.1:8081/x.apk' }), { ...o, allowLocalApk: true }));
  for (const bad of ['http://localhost.evil.com/x.apk', 'http://localhost@evil.com/x.apk', 'http://evil.com@localhost/x.apk', 'ftp://localhost/x.apk', 'http://localhostevil.com/x.apk']) {
    assert.equal(validUpdate(info({ apkUrl: bad }), { ...o, allowLocalApk: true }), null, bad);
  }
});

console.log('updOverride (?updurl=)');
const loc = (origin: string, search: string) => ({ origin, hostname: new URL(origin).hostname, search });
t('ignored on the hosted site', () => {
  assert.equal(updOverride(loc('https://mock-site.here.now', '?updurl=https://evil.example/v.json')), null);
  assert.equal(updOverride(loc('https://mock-site.here.now', '?updurl=/shots/v.json')), null);
});
t('localhost page: localhost overrides only (any port, as the screenshot tools use)', () => {
  assert.equal(updOverride(loc('http://localhost:8081', '?updurl=http://localhost:8095/version.json')), 'http://localhost:8095/version.json');
  assert.equal(updOverride(loc('http://localhost:8081', '?updurl=javascript:alert(1)')), null);
  assert.equal(updOverride(loc('http://localhost:8081', '?updurl=http://localhost.evil.example/v.json')), null);
  assert.equal(updOverride(loc('http://localhost:8081', '?updurl=http://evil.com@localhost/v.json')), null);
  assert.equal(updOverride(loc('http://localhost:8081', '?updurl=/shots/v.json')), 'http://localhost:8081/shots/v.json');
  assert.equal(updOverride(loc('http://127.0.0.1:8081', '?updurl=http://127.0.0.1:8081/v.json')), 'http://127.0.0.1:8081/v.json');
  assert.equal(updOverride(loc('http://localhost:8081', '?updurl=https://evil.example/v.json')), null);
  assert.equal(updOverride(loc('http://localhost:8081', '?updurl=//evil.example/v.json')), null);
  assert.equal(updOverride(loc('http://localhost:8081', '')), null);
  assert.equal(updOverride(null), null);
});

console.log('downloadAndInstall');
function deps(o: Partial<InstallDeps> & { bytes?: Buffer; contentLength?: number } = {}) {
  const calls: string[] = [];
  const bytes = o.bytes ?? BYTES;
  const d: InstallDeps = {
    site: SITE, expectedPackage: PKG,
    download: async (url, name) => { calls.push('download:' + name); return { path: '/cache/gg-updates/' + name, size: bytes.length, contentLength: o.contentLength ?? bytes.length }; },
    sha256File: async () => { calls.push('hash'); return crypto.createHash('sha256').update(bytes).digest('hex'); },
    archiveSigningInfo: async () => ({ packageName: PKG, certs: [CERT] }),
    selfSigningInfo: async () => ({ packageName: PKG, certs: [CERT] }),
    installApk: async () => { calls.push('install'); },
    deleteFile: async () => { calls.push('delete'); return true; },
    clearUpdates: async () => { calls.push('clear'); return 0; },
    ...o,
  };
  return { d, calls };
}
t('match: hashes the downloaded file, checks certs, opens the installer, keeps the file', async () => {
  const { d, calls } = deps();
  assert.deepEqual(await downloadAndInstall(info(), d), { ok: true });
  assert.deepEqual(calls, ['clear', 'download:update-21.apk', 'hash', 'install']);
});
t('uppercase published hash still matches', async () => {
  const { d } = deps();
  assert.equal((await downloadAndInstall(info({ sha256: HEX.toUpperCase() }), d)).ok, true);
});
t('mismatch: file deleted, installer never called, security message', async () => {
  const { d, calls } = deps({ bytes: Buffer.from('tampered') });
  const r = await downloadAndInstall(info(), d);
  assert.deepEqual(r, { ok: false, reason: 'security', message: MSG.security });
  assert.ok(calls.includes('delete') && !calls.includes('install'));
});
t('missing or malformed sha256, or a foreign URL: nothing downloaded', async () => {
  for (const bad of [info({ sha256: undefined }), info({ sha256: 'zz' }), info({ apkUrl: 'https://evil.example/x.apk' })]) {
    const { d, calls } = deps();
    const r = await downloadAndInstall(bad as any, d);
    assert.equal(r.ok, false); assert.equal((r as any).reason, 'unverified');
    assert.equal(calls.length, 0);
  }
});
t('partial download (size != Content-Length): deleted, not hashed or installed', async () => {
  const { d, calls } = deps({ contentLength: BYTES.length + 10 });
  const r = await downloadAndInstall(info(), d);
  assert.equal((r as any).reason, 'download');
  assert.ok(calls.includes('delete') && !calls.includes('hash') && !calls.includes('install'));
});
t('network failure: retryable download message, no install', async () => {
  const { d, calls } = deps({ download: async () => { throw new Error('offline'); } });
  const r = await downloadAndInstall(info(), d);
  assert.deepEqual(r, { ok: false, reason: 'download', message: MSG.download });
  assert.ok(!calls.includes('install'));
});
t('wrong package name or a different signing cert: deleted, no install', async () => {
  for (const o of [
    { archiveSigningInfo: async () => ({ packageName: 'com.evil.app', certs: [CERT] }) },
    { archiveSigningInfo: async () => ({ packageName: PKG, certs: [CERT2] }) },
    { archiveSigningInfo: async () => ({ packageName: PKG, certs: [CERT, CERT2] }) },
    { archiveSigningInfo: async () => ({ packageName: PKG, certs: [] }), selfSigningInfo: async () => ({ packageName: PKG, certs: [] }) },
  ]) {
    const { d, calls } = deps(o);
    const r = await downloadAndInstall(info(), d);
    assert.equal((r as any).reason, 'security');
    assert.ok(calls.includes('delete') && !calls.includes('install'));
  }
});
t('a native error while verifying fails closed', async () => {
  const { d, calls } = deps({ sha256File: async () => { throw new Error('io'); } });
  assert.equal(((await downloadAndInstall(info(), d)) as any).reason, 'security');
  assert.ok(!calls.includes('install'));
});

(async () => {
  for (const [n, f] of tests) {
    try { await f(); pass++; console.log('  ✓', n); } catch (e: any) { fail++; console.log('  ✗', n, '\n     ', e.message); }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
