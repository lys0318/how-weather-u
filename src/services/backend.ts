// Supabase Edge Function 호출 공통 헬퍼

import { supabase } from '../lib/supabase';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export class LimitExceededError extends Error {
  used: number;
  limit: number;
  constructor(message: string, used: number, limit: number) {
    super(message);
    this.name = 'LimitExceededError';
    this.used = used;
    this.limit = limit;
  }
}

/** 하루 남용 상한에 걸린 실패인지 — 이때는 '다시 시도'를 보이지 않는다 */
export function isLimitError(raw: string | null): boolean {
  return !!raw && (raw.includes('한도') || raw.includes('LIMIT') || raw.includes('limit'));
}

/** 생성 실패 원문을 사용자에게 보여줄 안내 문구로 바꾼다 (홈·메시지 탭 공용) */
export function prettifyError(
  raw: string | null,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string | null {
  if (!raw) return null;
  if (isLimitError(raw)) return t('errors.limit');
  if (raw.includes('Network') || raw.includes('네트워크') || raw.includes('fetch')) return t('errors.network');
  if (raw.includes('401') || raw.includes('인증')) return t('errors.auth');
  if (raw.includes('429')) return t('errors.tooFast');
  if (raw.includes('500') || raw.includes('Claude') || raw.includes('서버')) return t('errors.server');
  return raw;
}

export interface BackendResponse {
  text: string;
  used?: number;
  limit?: number;
}

// 응답 형태가 { text } 가 아닌 함수(kma-proxy 등)도 있으므로 T에 제약을 두지 않는다.
export async function callFunction<T = BackendResponse>(
  functionName: string,
  payload: Record<string, unknown>,
): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Supabase 환경변수가 설정되지 않았습니다.');
  }

  const { data: { session } } = await supabase.auth.getSession();
  const authToken = session?.access_token ?? SUPABASE_ANON_KEY;

  const res = await fetch(`${SUPABASE_URL}/functions/v1/${functionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let errBody: any = {};
    try { errBody = await res.json(); } catch {}

    // 한도 초과
    if (res.status === 429 && errBody?.code === 'LIMIT_EXCEEDED') {
      throw new LimitExceededError(
        errBody.error ?? '오늘의 한도를 모두 사용했어요.',
        errBody.used ?? 0,
        errBody.limit ?? 5,
      );
    }

    throw new Error(errBody?.error ?? `요청 실패 (${res.status})`);
  }

  return (await res.json()) as T;
}
