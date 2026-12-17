// 구글 프로필 (스펙 B) — 메시지 개인화용
// Supabase RLS로 본인 1행만 접근. 전부 선택 항목. 인메모리 캐시(저장 시 갱신).

import { supabase } from '../lib/supabase';

export interface Profile {
  nickname?: string;     // 호칭
  ageBand?: string;      // '10s'|'20s'|'30s'|'40s'|'50s'|'private'
  occupation?: string;   // 'student'|'worker'|'homemaker'|'jobseeker'|'etc'
  interests?: string;    // 관심사·취미 (자유)
  concern?: string;      // 요즘 고민·위로받고싶은 주제 (자유)
  // 운세 개인화용 — 생년월일 대신 12개 중 선택 (개인 식별성 낮음)
  zodiacAnimal?: string; // 'rat'|'ox'|...|'pig'
  starSign?: string;     // 'aries'|'taurus'|...|'pisces'
}

// 어느 계정 것인지 같이 둔다 — 로그아웃 없이 세션이 바뀌어도(만료 후 다른 계정 로그인 등) 이전 계정 프로필을 쓰지 않게.
// null = 아직 조회 안 함. p가 null이면 조회했으나 없음
let _cache: { uid: string; p: Profile | null } | null = null;

function rowToProfile(r: Record<string, unknown>): Profile {
  return {
    nickname: (r.nickname as string) ?? undefined,
    ageBand: (r.age_band as string) ?? undefined,
    occupation: (r.occupation as string) ?? undefined,
    interests: (r.interests as string) ?? undefined,
    concern: (r.concern as string) ?? undefined,
    zodiacAnimal: (r.zodiac_animal as string) ?? undefined,
    starSign: (r.star_sign as string) ?? undefined,
  };
}

/** 본인 프로필 조회 (없거나 게스트/에러 → null) */
export async function getMyProfile(): Promise<Profile | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return null;
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', session.user.id)
      .maybeSingle();
    if (error) {
      console.warn('[profile] fetch error:', error.message);
      return null;
    }
    const p = data ? rowToProfile(data as Record<string, unknown>) : null;
    _cache = { uid: session.user.id, p };
    return p;
  } catch (e) {
    console.warn('[profile] fetch exception:', e);
    return null;
  }
}

/** 캐시 우선 조회 (생성 시 사용 — 매번 네트워크 X) */
export async function getCachedProfile(): Promise<Profile | null> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  if (_cache?.uid === session.user.id) return _cache.p;
  return getMyProfile();
}

/** 본인 프로필 저장(upsert) + 캐시 갱신 */
export async function upsertMyProfile(p: Profile): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('not signed in');
  const row = {
    user_id: session.user.id,
    nickname: p.nickname?.trim() || null,
    age_band: p.ageBand || null,
    occupation: p.occupation || null,
    interests: p.interests?.trim() || null,
    concern: p.concern?.trim() || null,
    zodiac_animal: p.zodiacAnimal || null,
    star_sign: p.starSign || null,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('profiles').upsert(row, { onConflict: 'user_id' });
  if (error) throw new Error(error.message);
  _cache = { uid: session.user.id, p };
}

export function invalidateProfileCache(): void {
  _cache = null;
}
