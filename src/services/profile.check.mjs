// 프로필 캐시는 계정별 — 세션이 바뀌면 이전 계정의 호칭·고민이 새 계정 메시지에 쓰이지 않는다 (1.9.1)
// 실행: node src/services/profile.check.mjs  (Node 23.5+ — supabase import는 가짜로 바꿔 끼운다)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

const mock = `
  export const supabase = {
    auth: { getSession: async () => ({ data: { session: globalThis.uid ? { user: { id: globalThis.uid } } : null } }) },
    from: () => {
      let uid;
      const q = { select: () => q, eq: (_c, v) => { uid = v; return q; },
        maybeSingle: async () => ({ data: { nickname: 'nick-' + uid }, error: null }) };
      return q;
    },
  };`;
registerHooks({
  resolve: (s, c, next) => (s === '../lib/supabase' ? { url: 'mock:supabase', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === 'mock:supabase' ? { format: 'module', source: mock, shortCircuit: true } : next(u, c)),
});
const { getCachedProfile } = await import('./profile.ts');

globalThis.uid = 'A';
assert.equal((await getCachedProfile())?.nickname, 'nick-A');
globalThis.uid = 'B'; // 로그아웃 없이 세션이 바뀜 (만료 후 다른 계정 로그인 등)
assert.equal((await getCachedProfile())?.nickname, 'nick-B');
globalThis.uid = null;
assert.equal(await getCachedProfile(), null);
console.log('profile.check OK');
