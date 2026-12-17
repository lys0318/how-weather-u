// isLimitError 확인 — 한도 오류에는 '다시 시도'를 보이지 않는다
// 실행: node src/services/backend.check.mjs  (Node 23.5+ — supabase import는 가짜로 바꿔 끼운다)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

registerHooks({
  resolve: (s, c, next) => (s === '../lib/supabase' ? { url: 'mock:supabase', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === 'mock:supabase'
    ? { format: 'module', source: 'export const supabase = {};', shortCircuit: true }
    : next(u, c)),
});
const { isLimitError } = await import('./backend.ts');

assert.equal(isLimitError('하루 한도 초과'), true);
assert.equal(isLimitError('LIMIT_EXCEEDED'), true);
assert.equal(isLimitError('500 server'), false);
assert.equal(isLimitError(null), false);
console.log('backend.check OK');
