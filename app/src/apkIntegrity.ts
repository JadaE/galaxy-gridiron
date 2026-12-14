// JC-418 (P2-2, JC-37 spec): pure SHA-256 parse/compare for update APKs. No React Native imports.
// Do NOT use picks/sha256.ts for APKs (that hashes UTF-8 strings in JS); the APK is hashed on disk natively.

const HEX64 = /^[0-9a-f]{64}$/;

/** Accepts a bare 64-hex value or a sha256sum line ("<hex>  name" / "<hex> *name"). Lowercases. Null if malformed. */
export function parseSha256(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;
  let found: string | null = null;
  for (const line of lines) {
    const first = line.split(/\s+/)[0].toLowerCase();
    if (!HEX64.test(first)) return null;
    if (found && found !== first) return null; // two different hashes in one file
    found = first;
  }
  return found;
}

/** Constant-time compare of two 64-hex digests (case-insensitive). Length/format mismatch = false. */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = a.toLowerCase(), y = b.toLowerCase();
  if (!HEX64.test(x) || !HEX64.test(y)) return false;
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/** Short prefix for logs only (never log a full hash). */
export const hashPrefix = (h: string) => (typeof h === 'string' ? h.slice(0, 8) : '');
