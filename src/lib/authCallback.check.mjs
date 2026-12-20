// 구글·카카오 로그인(PKCE) 확인 — 주소에는 한 번 쓰는 코드만 실리고, 같은 코드가 두 번 들어와도 로그인은 한 번에 끝난다 (1.9.3)
// 실행: node src/lib/authCallback.check.mjs  (Node 23.5+ — Supabase 라이브러리는 진짜, 폰 전용 모듈과 서버 응답만 가짜)
import { registerHooks } from 'node:module';
import { webcrypto } from 'node:crypto';
import assert from 'node:assert/strict';

// 폰의 JS 엔진에는 crypto가 없다 → 없애고 시작해야 lib/supabase.ts가 채워 주는지 확인된다
globalThis.expoCrypto = { digest: (a, d) => webcrypto.subtle.digest(a, d), getRandomValues: (a) => webcrypto.getRandomValues(a) };
Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true, writable: true });

const mocks = {
  'react-native-url-polyfill/auto': 'export {};',
  'expo-crypto': 'export const { digest, getRandomValues } = globalThis.expoCrypto;',
  '@react-native-async-storage/async-storage': `
    const m = new Map();
    export default { getItem: async (k) => m.get(k) ?? null, setItem: async (k, v) => { m.set(k, v); }, removeItem: async (k) => { m.delete(k); } };`,
};
const real = { './supabase': './supabase.ts', 'expo-auth-session/build/QueryParams': 'expo-auth-session/build/QueryParams.js' };
registerHooks({
  resolve: (s, c, next) => (mocks[s] ? { url: `mock:${s}`, shortCircuit: true } : next(real[s] ?? s, c)),
  load: (u, c, next) => (u.startsWith('mock:')
    ? { format: 'module', source: mocks[u.slice(5)], shortCircuit: true }
    : next(u, c)),
});
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://x.supabase.co';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon';

// 서버 흉내: 처음 보낸 S256 값과 맞는 verifier일 때만, 코드마다 한 번만 세션을 준다
const used = new Set();
let challenge = '';
let calls = 0;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
Reflect.set(globalThis, 'fetch', async (url, init) => {
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const session = (id) => ({ access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: id, exp })}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id } });
  if (String(url).includes('grant_type=refresh_token')) return json(200, session('guest'));
  if (!String(url).includes('grant_type=pkce')) return json(500, {});
  calls++;
  const { auth_code, code_verifier } = JSON.parse(init.body);
  const hash = Buffer.from(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(code_verifier))).toString('base64url');
  if (used.has(auth_code) || hash !== challenge) return json(400, { code: 'flow_state_not_found', message: 'invalid flow state' });
  used.add(auth_code);
  return json(200, session('me'));
});

const { supabase } = await import('./supabase.ts');
const { createSessionFromUrl } = await import('./authCallback.ts');

const { data } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: 'howweateryou://', skipBrowserRedirect: true } });
const q = new URL(data.url).searchParams;
assert.equal(q.get('code_challenge_method'), 's256', 'PKCE가 꺼져 있거나 약한 plain 방식');
challenge = q.get('code_challenge');

// 주소에 실린 토큰은 받지 않는다 — 다른 앱이 보낸 주소로 남의 계정에 로그인되지 않게
assert.equal(await createSessionFromUrl('howweateryou://#access_token=a&refresh_token=b'), null);
assert.equal((await supabase.auth.getSession()).data.session, null);

// 브라우저에 다녀오는 사이 게스트 토큰이 갱신돼도 로그인이 이어진다 (라이브러리는 이때 확인값을 지운다)
await supabase.auth.refreshSession({ refresh_token: 'g' });
assert.equal((await supabase.auth.getSession()).data.session?.user.id, 'guest');

// 돌아온 주소는 전역 리스너와 로그인 흐름 양쪽에 온다 → 둘 다 성공하고 서버에는 한 번만 묻는다
const back = 'howweateryou://?code=abc';
const [a, b] = await Promise.all([createSessionFromUrl(back), createSessionFromUrl(back)]);
assert.equal(a?.user.id, 'me');
assert.equal(b?.user.id, 'me');
assert.equal((await createSessionFromUrl(back))?.user.id, 'me'); // 조금 늦게 와도
assert.equal(calls, 1);
assert.equal((await supabase.auth.getSession()).data.session?.user.id, 'me');
console.log('authCallback.check OK');
process.exit(0); // 토큰 자동 갱신 타이머가 남아 있어도 끝낸다
