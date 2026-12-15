// 실행: node supabase/functions/forecast-game/logic.check.ts
import assert from 'node:assert';
import { gradeGuess, kstYmd, lastFinishedYmd, streakOf, targetYmd, vilageBase } from './logic.ts';

const kst = (s: string) => Date.parse(`${s}+09:00`);

assert.equal(gradeGuess('up', 7, 7.1), 'win');
assert.equal(gradeGuess('up', 7, 6.9), 'lose');
assert.equal(gradeGuess('down', -3, -3.4), 'win');
assert.equal(gradeGuess('down', -3, -2.9), 'lose');
assert.equal(gradeGuess('up', 7, 7), 'win');
assert.equal(gradeGuess('down', 7, 7), 'win');

assert.equal(kstYmd(1, kst('2026-12-31T00:05')), '2027-01-01');
assert.equal(kstYmd(1, kst('2026-12-14T23:59')), '2026-12-15');
assert.equal(targetYmd(kst('2026-12-15T01:39')), '2026-12-15'); // 새벽엔 오늘
assert.equal(targetYmd(kst('2026-12-15T04:59')), '2026-12-15');
assert.equal(targetYmd(kst('2026-12-15T05:00')), '2026-12-16');
assert.equal(targetYmd(kst('2026-12-15T23:59')), '2026-12-16');
assert.equal(lastFinishedYmd(kst('2026-12-14T18:39')), '2026-12-13');
assert.equal(lastFinishedYmd(kst('2026-12-14T18:40')), '2026-12-14');

const base = (s: string) => Object.values(vilageBase(kst(s))).join(' ');
assert.equal(base('2026-12-14T02:09'), '20261213 2300');
assert.equal(base('2026-12-14T02:10'), '20261214 0200');
assert.equal(base('2026-12-14T00:05'), '20261213 2300');
assert.equal(base('2026-12-14T19:59'), '20261214 1700');
assert.equal(base('2026-12-14T23:10'), '20261214 2300');

const r = (d: number, result: 'win' | 'lose' | 'void' | null) => ({ ymd: `2026-12-${d}`, result });
const T = '2026-12-15';
assert.equal(streakOf([], T), 0);
assert.equal(streakOf([r(15, null), r(14, 'win'), r(13, 'win'), r(12, 'lose'), r(11, 'win')], T), 2);
assert.equal(streakOf([r(14, null), r(13, 'win'), r(12, 'win')], T), 2); // 오늘 결과 전에도 유지
assert.equal(streakOf([r(14, 'win'), r(13, 'void'), r(12, 'win')], T), 2); // 무효는 끊지 않는다
assert.equal(streakOf([r(14, 'win'), r(12, 'win')], T), 1); // 하루 빼먹음
assert.equal(streakOf([r(13, 'win'), r(12, 'win')], T), 0); // 어제 안 골랐음
assert.equal(streakOf([r(14, 'lose'), r(13, 'win')], T), 0);

console.log('logic.check OK');
