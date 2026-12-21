#!/usr/bin/env node
// Discovers and runs every tests/*.test.ts file via tsx with the RN shim.
// Runs all files even if one fails, reports per-file pass/fail counts, and exits non-zero on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, '..');
const testsDir = __dirname;

const files = fs.readdirSync(testsDir)
  .filter(f => f.endsWith('.test.ts'))
  .sort();

if (files.length === 0) {
  console.error('No *.test.ts files found in', testsDir);
  process.exit(1);
}

const tsxBin = path.join(appDir, 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx');
const cmd = fs.existsSync(tsxBin) ? tsxBin : 'tsx';

let totalPassed = 0;
let totalFailed = 0;
let failedFiles = 0;
const results = [];

for (const file of files) {
  const rel = path.join('tests', file);
  const res = spawnSync(cmd, ['--require', './tests/rn-shim.cjs', rel], {
    cwd: appDir,
    encoding: 'utf8',
    env: process.env,
  });
  const out = (res.stdout || '') + (res.stderr || '');
  // Match lines like "15 passed, 0 failed"
  let p = 0, f = 0;
  for (const m of out.matchAll(/(\d+)\s+passed,\s+(\d+)\s+failed/gi)) {
    p += Number(m[1]);
    f += Number(m[2]);
  }
  const ok = res.status === 0 && f === 0;
  totalPassed += p;
  totalFailed += f;
  if (!ok) failedFiles++;
  results.push({ file, ok, p, f, status: res.status, out });
  const skipped = ok && p === 0 && f === 0 && /SKIPPED/i.test(out);
  const mark = !ok ? '✗' : skipped ? '–' : '✓';
  const detail = skipped ? 'skipped (live Sleeper test)' : `${p} passed, ${f} failed${res.status !== 0 ? ` (exit ${res.status})` : ''}`;
  console.log(`${mark} ${file.padEnd(28)} ${detail}`);
  if (!ok) {
    console.log(out.trim().split('\n').map(l => '    ' + l).join('\n'));
  }
}

console.log(`\nTotal: ${files.length} files (${files.length - failedFiles} passed, ${failedFiles} failed) · ${totalPassed} passed, ${totalFailed} failed`);
if (failedFiles > 0 || totalFailed > 0) process.exit(1);
