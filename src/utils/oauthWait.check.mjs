// 구글 로그인 창을 그냥 닫으면 로그인 버튼이 3분 동안 잠기던 문제 (1.9.3)
// 실행: node --test src/utils/oauthWait.check.mjs  (Node 23.5+)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';

registerHooks({
  resolve: (s, c, next) => (s === 'react-native' ? { url: 'mock:rn', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === 'mock:rn'
    ? { format: 'module', source: 'export const AppState = null, AppStateStatus = null;', shortCircuit: true }
    : next(u, c)),
});
const { waitForLinkOrReturn } = await import('./oauthWait.ts');

const URL = 'howweateryou://?code=x';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** 앱 상태를 손으로 바꾸는 가짜 AppState */
function fakeApp(currentState) {
  const subs = new Set();
  return {
    currentState,
    addEventListener: (_, f) => { subs.add(f); return { remove: () => subs.delete(f) }; },
    go(state) { this.currentState = state; subs.forEach((f) => f(state)); },
  };
}
const never = new Promise(() => {});
const opts = (appState, extra) => ({ appState, returnGraceMs: 40, maxWaitMs: 600, ...extra });
/** 기다림이 ms 안에 끝났는지 */
const within = (p, ms) => Promise.race([p.then((v) => ({ v })), sleep(ms).then(() => 'waiting')]);

test('로그인 창을 닫고 이미 앱에 돌아와 있으면 짧게만 기다린다', async () => {
  const p = waitForLinkOrReturn(never, opts(fakeApp('active'), { browserClosed: true }));
  assert.deepEqual(await within(p, 200), { v: null }, '상한(3분)까지 버튼이 잠김');
});

test('창이 닫힌 직후 늦게 온 로그인 링크는 받는다', async () => {
  const p = waitForLinkOrReturn(sleep(15).then(() => URL), opts(fakeApp('active'), { browserClosed: true }));
  assert.deepEqual(await within(p, 200), { v: URL });
});

test('창은 닫혔지만 아직 다른 앱에 있으면 돌아올 때까지 기다린다', async () => {
  const app = fakeApp('background');
  const p = waitForLinkOrReturn(never, opts(app, { browserClosed: true }));
  assert.equal(await within(p, 120), 'waiting');
  app.go('active');
  assert.deepEqual(await within(p, 200), { v: null });
});

test('카카오: 브라우저로 넘어가기 전 잠깐 앱이 앞에 있어도 끊지 않는다', async () => {
  const app = fakeApp('active');
  const p = waitForLinkOrReturn(never, opts(app));
  assert.equal(await within(p, 120), 'waiting');
  app.go('background');
  app.go('active');
  assert.deepEqual(await within(p, 200), { v: null });
});
