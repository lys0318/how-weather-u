// 구독 상태는 이 계정으로 연결된 뒤에만 '확인됨' — 연결에 실패하면 이전 계정 상태 대신 모름(null) (1.9.2)
// 실행: node src/services/purchases.check.mjs  (Node 23.5+ — react-native·RevenueCat 모듈은 가짜로 바꿔 끼운다)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

const mocks = {
  'react-native': "export const Platform = { OS: 'android' };",
  '../lib/sentry': 'export const captureMessage = () => {};',
};
registerHooks({
  resolve: (s, c, next) => (mocks[s] ? { url: `mock:${s}`, shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u.startsWith('mock:')
    ? { format: 'module', source: mocks[u.slice(5)], shortCircuit: true }
    : next(u, c)),
});
process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY = 'test';
// 서버에는 sub만 구독자. current는 RevenueCat이 지금 보고 있는 계정
const rc = { current: 'free', offline: false };
const ent = { willRenew: true, expirationDateMillis: 1, latestPurchaseDateMillis: 0, originalPurchaseDateMillis: 0 };
// 전역 타입을 건드리지 않게 Reflect.set으로 (프로젝트 tsc가 .mjs도 읽는다)
Reflect.set(globalThis, 'require', () => ({
  default: {
    configure: async () => {},
    logIn: async (id) => { if (rc.offline) throw new Error('network'); rc.current = id; },
    logOut: async () => { if (rc.offline) throw new Error('network'); rc.current = 'anon'; },
    getCustomerInfo: async () => ({ entitlements: { active: rc.current === 'sub' ? { premium: ent } : {} } }),
  },
}));
const { fetchPremiumStateFor } = await import('./purchases.ts');

assert.equal((await fetchPremiumStateFor('free'))?.isPremium, false); // 연결됨 + 구독 안 함
rc.offline = true;
assert.equal(await fetchPremiumStateFor('sub'), null);                // 연결 실패 ≠ 구독 안 함
assert.equal(await fetchPremiumStateFor(null), null);
rc.offline = false;
assert.equal((await fetchPremiumStateFor('sub'))?.isPremium, true);
assert.equal((await fetchPremiumStateFor(null))?.isPremium, false);
console.log('purchases.check OK');
