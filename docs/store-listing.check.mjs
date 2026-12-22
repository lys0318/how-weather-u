// 스토어 문구 글자 수 확인 — node docs/store-listing.check.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const md = readFileSync(new URL('./store-listing.md', import.meta.url), 'utf8');
const LIMITS = { '앱 이름': 30, 'App name': 30, '짧은 설명': 80, 'Short description': 80, '자세한 설명': 4000, 'Full description': 4000 };
for (const [title, max] of Object.entries(LIMITS)) {
  const body = md.match(new RegExp(`### ${title}\\r?\\n\\r?\\n\`\`\`\\r?\\n([\\s\\S]*?)\\r?\\n\`\`\``))?.[1];
  assert(body, `${title} 칸을 못 찾음`);
  assert(body.length <= max, `${title} ${body.length}자 > ${max}자`);
  console.log(`${title}: ${body.length}/${max}`);
}
