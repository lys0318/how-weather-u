// 생성 실패 분류 — 서버의 LIMIT_EXCEEDED 코드·HTTP 상태로 나눈다 (문구에 '한도'가 들어 있다고 한도 오류로 보지 않는다, 1.9.1)
// 한도 오류에는 '다시 시도'를 보이지 않는다
// 실행: node src/services/backend.check.mjs  (Node 23.5+ — supabase import는 가짜로 바꿔 끼운다)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

registerHooks({
  resolve: (s, c, next) => (s === '../lib/supabase' ? { url: 'mock:supabase', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === 'mock:supabase'
    ? { format: 'module', source: 'export const supabase = { auth: { getSession: async () => ({ data: { session: null } }) } };', shortCircuit: true }
    : next(u, c)),
});
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://x';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon';
const { callFunction, toGenError, isLimitError, prettifyError, LIMIT_ERROR } = await import('./backend.ts');

const reply = (status, body) => { globalThis.fetch = async () => ({ ok: status < 400, status, json: async () => body }); };
const fail = async () => { try { await callFunction('generate-message', {}); } catch (e) { return toGenError(e); } };

// 서버 한도 → 코드·사용량을 지닌 오류 → 'limit'
reply(429, { code: 'LIMIT_EXCEEDED', error: '오늘은 여기까지예요', used: 50, limit: 50 });
assert.equal((await fail()).kind, 'limit');
assert.equal(isLimitError(await fail()), true);
// 429여도 한도 코드가 없으면 너무 빠른 요청
reply(429, { error: 'slow down' });
assert.equal((await fail()).kind, 'tooFast');
// 문구에 '한도'가 있어도 한도 오류가 아니다 → 다시 시도를 막지 않는다
reply(400, { error: '입력 한도(200자)를 넘었어요' });
assert.deepEqual(await fail(), { kind: 'other', message: '입력 한도(200자)를 넘었어요' });
assert.equal(isLimitError(await fail()), false);
// 서버 오류 본문에 상태 숫자가 없어도 상태로 분류
reply(500, { error: 'Claude 호출 실패' });
assert.equal((await fail()).kind, 'server');
reply(401, {});
assert.equal((await fail()).kind, 'auth');
// fetch 자체 실패(오프라인)
globalThis.fetch = async () => { throw new TypeError('Network request failed'); };
assert.equal((await fail()).kind, 'network');

const t = (k) => k;
assert.equal(prettifyError(LIMIT_ERROR, t), 'errors.limit');
assert.equal(prettifyError({ kind: 'server', message: 'x' }, t), 'errors.server');
assert.equal(prettifyError({ kind: 'other', message: '입력이 길어요' }, t), '입력이 길어요');
assert.equal(prettifyError(null, t), null);
assert.equal(isLimitError(null), false);
console.log('backend.check OK');
