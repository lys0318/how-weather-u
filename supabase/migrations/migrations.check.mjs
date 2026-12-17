// 마이그레이션 파일 확인 (1.9.1)
// 1) 버전(파일 이름 앞 숫자)이 겹치지 않는다 — Supabase CLI는 숫자 부분을 버전으로 쓴다 (004_…가 둘이면 충돌)
// 2) usage_log 기능 제약이 서버가 기록하는 기능(_shared/limit.ts의 Feature)을 모두 허용한다
// 실행: node supabase/migrations/migrations.check.mjs
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const dir = new URL('.', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

const seen = new Map();
for (const f of files) {
  const m = /^(\d+)_/.exec(f);
  assert.ok(m, `버전 숫자로 시작하지 않음: ${f}`);
  const v = Number(m[1]);
  assert.ok(!seen.has(v), `버전 ${m[1]} 중복: ${seen.get(v)} / ${f}`);
  seen.set(v, f);
}

const limit = readFileSync(new URL('../functions/_shared/limit.ts', import.meta.url), 'utf8');
const features = [.../export type Feature = ([^;]+);/.exec(limit)[1].matchAll(/'(\w+)'/g)].map((x) => x[1]);
// 파일 순서대로 실행했을 때 마지막으로 정해진 usage_log.feature 허용 목록
let allowed = null;
for (const f of files) {
  const sql = readFileSync(new URL(f, dir), 'utf8');
  const m = /feature\s+TEXT[^\n]*CHECK\s*\(feature IN \(([^)]*)\)\)/i.exec(sql)
    ?? /usage_log_feature_check\s+check\s*\(feature in \(([^)]*)\)\)/i.exec(sql);
  if (m) allowed = [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]);
}
for (const ft of features) assert.ok(allowed?.includes(ft), `usage_log 제약에 '${ft}' 없음 (허용: ${allowed})`);
console.log('migrations.check OK');
