// Past-week report card opens that week's matchup, not the current week.
// Mock data only. Run: npx tsx --require ./tests/rn-shim.cjs tests/reportCardWeek.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initialMatchupWeek, matchupWeekRequest, parseWeek } from '../src/matchupWeek';

let pass = 0, fail = 0;
const t = async (n: string, f: () => any) => { try { await f(); pass++; console.log('  ✓', n); } catch (e: any) { fail++; console.log('  ✗', n, '\n     ', e.message); } };
const src = (f: string) => fs.readFileSync(__dirname + '/../' + f, 'utf8');

(async () => {
  console.log('Report card week (past week opens that week\'s game)');

  await t('parseWeek keeps a real week and drops missing or invalid values', () => {
    assert.equal(parseWeek(12), 12);
    assert.equal(parseWeek('7'), 7);
    assert.equal(parseWeek(0), 0);
    assert.equal(parseWeek(-1), 0);
    assert.equal(parseWeek(undefined), 0);
    assert.equal(parseWeek(null), 0);
    assert.equal(parseWeek(NaN), 0);
    assert.equal(parseWeek('week'), 0);
  });

  await t('a report-card tap requests that week; a bare open does not', () => {
    assert.equal(matchupWeekRequest(12), 12);
    assert.equal(matchupWeekRequest(1), 1);
    assert.equal(matchupWeekRequest(undefined), null);
    assert.equal(matchupWeekRequest(null), null);
    assert.equal(matchupWeekRequest(0), null);
  });

  await t('clicking last week\'s report card opens that week\'s game, not this week', () => {
    // Team teaser is week 12 (last scored); current week is 13
    assert.equal(initialMatchupWeek(12, null, 13), 12);
    assert.equal(initialMatchupWeek(7, 13, 13), 7);
  });

  await t('Matchup tab or live CTA with no request stays on the current week', () => {
    assert.equal(initialMatchupWeek(null, null, 13), 13);
    assert.equal(initialMatchupWeek(undefined, undefined, 13), 13);
  });

  await t('a web ?week= link still opens that week when nothing was requested', () => {
    assert.equal(initialMatchupWeek(null, 6, 13), 6);
    // a report-card request wins over the URL
    assert.equal(initialMatchupWeek(12, 6, 13), 12);
  });

  await t('GradeTeaser on Team passes the teaser week into go(Matchup, week)', () => {
    const card = src('src/screens/ReportCard.tsx');
    assert.match(card, /go\('Matchup',\s*week\)/);
    assert.match(src('src/screens/Home.tsx'), /GradeTeaser week=\{b\.lastScored\}/);
  });

  await t('the live "players on the field" CTA still opens the current week', () => {
    const home = src('src/screens/Home.tsx');
    assert.match(home, /Your players are on the field/);
    assert.match(home, /go\('Matchup'\)/);
    assert.doesNotMatch(home, /go\('Matchup',/);
  });

  await t('Matchup mounts with the requested week, then the URL, then the current week', () => {
    const m = src('src/screens/Matchup.tsx');
    assert.match(m, /requestedWeek/);
    assert.match(m, /initialMatchupWeek\(requestedWeek,\s*urlWeek,\s*b\.week\)/);
    assert.match(m, /<ReportCard week=\{week\} \/>/);
  });

  await t('App wires the requested week and the Matchup tab clears it', () => {
    const app = src('App.tsx');
    assert.match(app, /go: \(next: string, week\?: number\)/);
    assert.match(app, /if \(next === 'Matchup'\) setMatchupWeekReq\(matchupWeekRequest\(week\)\)/);
    assert.match(app, /requestedWeek=\{matchupWeekReq\}/);
    assert.match(app, /if \(t\.k === 'Matchup'\) setMatchupWeekReq\(null\)/);
  });

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
