// runWithGate 확인 — 생성권은 만들기에 성공했을 때만 쓰는지
// 실행: node src/hooks/useGenerationGate.check.mjs  (Node 23.5+ — .ts를 그대로 읽고 import를 가짜로 바꿔 끼운다)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

const mocks = {
  '../services/usage': 'export const fetchTodayUsage = async () => globalThis.usage;',
  '../services/ads': 'export async function showInterstitialThenRun(cb, noAd) { globalThis.noAd = noAd; cb(); }',
  '../services/forecastGame': 'export async function spendTicket() { globalThis.spent++; return true; }',
};
registerHooks({
  resolve: (s, c, next) => (mocks[s] ? { url: `mock:${s}`, shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u.startsWith('mock:')
    ? { format: 'module', source: mocks[u.slice(5)], shortCircuit: true }
    : next(u, c)),
});
const { runWithGate } = await import('./useGenerationGate.ts');

async function run({ used = 1, tickets = 0, premium = false, result = true, noAd = false }) {
  globalThis.usage = { used, limit: 50, tickets };
  globalThis.spent = 0;
  globalThis.noAd = undefined;
  await runWithGate(async () => {
    if (result === 'throw') throw new Error('x');
    return result;
  }, undefined, premium, noAd);
  return { noAd: globalThis.noAd, spent: globalThis.spent };
}

assert.deepEqual(await run({ tickets: 1 }), { noAd: true, spent: 1 });                   // 성공 → 1장 씀
assert.deepEqual(await run({ tickets: 1, result: false }), { noAd: true, spent: 0 });    // 실패 → 그대로
assert.deepEqual(await run({ tickets: 1, result: 'throw' }), { noAd: true, spent: 0 });  // 예외도 끝까지 기다림
assert.deepEqual(await run({ tickets: 0 }), { noAd: false, spent: 0 });                  // 생성권 없음 → 광고
assert.deepEqual(await run({ used: 0, tickets: 1 }), { noAd: true, spent: 0 });          // 오늘 첫 생성은 무료
assert.deepEqual(await run({ tickets: 1, premium: true }), { noAd: true, spent: 0 });    // 구독자는 안 씀
assert.deepEqual(await run({ tickets: 2, noAd: true }), { noAd: true, spent: 0 });        // 실패 후 다시 시도 → 광고·생성권 없이
console.log('gate.check OK');
