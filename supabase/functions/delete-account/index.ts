// 계정 탈퇴 Edge Function
// 사용자 JWT를 검증한 뒤 본인 계정을 영구 삭제
// auth.users.id가 삭제되면 usage_log는 FK ON DELETE CASCADE로 자동 정리됨
// RevenueCat 고객(앱이 logIn한 Supabase user id)도 지운다 — 개인정보처리방침에 적은 대로

import { corsHeaders } from '../_shared/cors.ts';
import { requireUser, supabaseAdmin } from '../_shared/limit.ts';

const RC_PROJECT_ID = 'proj5a230892';

/** RevenueCat 고객 삭제. 기록이 없는 사용자는 404라 지울 게 없는 것으로 본다. */
async function deleteRevenueCatCustomer(userId: string): Promise<void> {
  // 대시보드에 소문자 이름으로 저장돼 있음 (V2 secret key, Customer information 읽기·쓰기)
  const key = Deno.env.get('revenuecat');
  if (!key) throw new Error('secret revenuecat 없음');
  const res = await fetch(
    `https://api.revenuecat.com/v2/projects/${RC_PROJECT_ID}/customers/${encodeURIComponent(userId)}`,
    { method: 'DELETE', headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10000) },
  );
  console.log('[delete-account] RevenueCat', res.status); // 404가 계속 보이면 프로젝트 ID부터 의심
  if (!res.ok && res.status !== 404) {
    throw new Error(`RevenueCat ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // 1. 인증된 사용자 확인 (본인만 삭제 가능)
    const user = await requireUser(req);

    // 2. RevenueCat 구독 정보 삭제 — 실패해도 탈퇴는 막지 않고 기록을 남긴다
    // shortcut: 실패 건은 로그에만 남음, 실패가 보이면 그 user id를 RevenueCat에서 직접 삭제 (잦으면 재시도 표로)
    await deleteRevenueCatCustomer(user.id).catch((e) =>
      console.error('[delete-account] RevenueCat 삭제 실패', user.id, e instanceof Error ? e.message : e)
    );

    // 3. Supabase Auth에서 사용자 영구 삭제
    //    → auth.users 행 삭제 → 연쇄로 usage_log 등 관련 데이터 모두 삭제
    const { error } = await supabaseAdmin.auth.admin.deleteUser(user.id);
    if (error) throw error;

    return new Response(
      JSON.stringify({ success: true, deletedUserId: user.id }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return new Response(
      JSON.stringify({ error: msg }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
