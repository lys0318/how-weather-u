// 전면 광고는 '광고 허용'(구독자 아님이 이 계정으로 확인됨)일 때만 요청·표시한다 (1.9.1)
// 실행: node src/services/ads.check.mjs  (Node 23.5+ — react-native·AdMob 모듈은 가짜로 바꿔 끼운다)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

registerHooks({
  resolve: (s, c, next) => (s === 'react-native' ? { url: 'mock:rn', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === 'mock:rn'
    ? { format: 'module', shortCircuit: true,
        source: "export const AppState = { currentState: 'active', addEventListener: () => ({ remove() {} }) };" }
    : next(u, c)),
});
const count = { create: 0, show: 0 };
const fakeAd = () => {
  const ls = {};
  return {
    addAdEventListener: (t, fn) => { (ls[t] ??= []).push(fn); return () => {}; },
    load: () => setTimeout(() => ls.loaded?.forEach((f) => f())),
    show: () => { count.show++; setTimeout(() => ls.closed?.forEach((f) => f())); },
  };
};
// 전역 타입을 건드리지 않게 Reflect.set으로 (프로젝트 tsc가 .mjs도 읽는다)
Reflect.set(globalThis, 'require', () => ({
  default: () => ({ initialize: async () => {} }),
  AdEventType: { LOADED: 'loaded', ERROR: 'error', CLOSED: 'closed' },
  TestIds: {},
  InterstitialAd: { createForAdRequest: () => { count.create++; return fakeAd(); } },
}));
const ads = await import('./ads.ts');
const runs = () => new Promise((done) => ads.showInterstitialThenRun(() => done(true), false));

await ads.initAds();
// 구독 상태 확인 전: 광고를 요청하지도 띄우지도 않고 바로 만든다
assert.equal(await runs(), true);
assert.deepEqual(count, { create: 0, show: 0 });

ads.setAdsAllowed(true);
assert.equal(await runs(), true);
assert.equal(count.show, 1);

// 계정이 바뀌었거나 구독자로 확인됨 → 다시 막는다
ads.setAdsAllowed(false);
assert.equal(await runs(), true);
assert.equal(count.show, 1);

// 광고를 준비하며 기다리는 사이 허용이 풀리면 요청 자체를 보내지 않는다 (1.9.2)
await new Promise((r) => setTimeout(r, 700)); // 앞에서 시작한 준비가 끝나기를 기다린다
const before = count.create;
ads.setAdsAllowed(true);
ads.setAdsAllowed(false);
await new Promise((r) => setTimeout(r, 700));
assert.equal(count.create, before, '허용이 풀린 뒤 광고를 요청함');
console.log('ads.check OK');
process.exit(0); // 광고 로딩 대기 타이머가 남아 있어도 끝낸다
