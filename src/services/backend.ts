// Supabase Edge Function 호출 공통 헬퍼

import { supabase } from '../lib/supabase';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** 서버가 실패로 답한 경우 — HTTP 상태와 서버 오류 코드를 그대로 지닌다 */
export class HttpError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

export class LimitExceededError extends HttpError {
  used: number;
  limit: number;
  constructor(message: string, used: number, limit: number) {
    super(message, 429, 'LIMIT_EXCEEDED');
    this.name = 'LimitExceededError';
    this.used = used;
    this.limit = limit;
  }
}

/** 생성 실패 종류 — 화면 문구와 '다시 시도' 노출을 정한다 */
export type GenErrorKind = 'limit' | 'network' | 'auth' | 'tooFast' | 'server' | 'other';
export interface GenError {
  kind: GenErrorKind;
  message: string;
}
/** 서버에 가기 전에 하루 상한을 확인했을 때 (runWithGate의 onCapped) */
export const LIMIT_ERROR: GenError = { kind: 'limit', message: 'LIMIT_EXCEEDED' };

/** 잡은 오류를 종류로 나눈다 — 문구가 아니라 서버 오류 코드·HTTP 상태로 (instanceof는 번들 조합에 따라 깨질 수 있어 필드로 본다) */
export function toGenError(e: unknown): GenError {
  const message = e instanceof Error ? e.message : String(e ?? '');
  const { status, code } = (e ?? {}) as { status?: unknown; code?: unknown };
  if (code === 'LIMIT_EXCEEDED') return { kind: 'limit', message };
  if (typeof status === 'number') {
    if (status === 401 || status === 403) return { kind: 'auth', message };
    if (status === 429) return { kind: 'tooFast', message };
    if (status >= 500) return { kind: 'server', message };
    return { kind: 'other', message };
  }
  if (e instanceof TypeError) return { kind: 'network', message }; // fetch가 서버에 닿지 못함 (오프라인 등)
  return { kind: 'other', message };
}

/** 하루 남용 상한에 걸린 실패인지 — 이때는 '다시 시도'를 보이지 않는다 */
export function isLimitError(e: GenError | null): boolean {
  return e?.kind === 'limit';
}

const ERROR_TEXT: Partial<Record<GenErrorKind, string>> = {
  limit: 'errors.limit',
  network: 'errors.network',
  auth: 'errors.auth',
  tooFast: 'errors.tooFast',
  server: 'errors.server',
};

/** 생성 실패를 사용자에게 보여줄 안내 문구로 바꾼다 (홈·메시지 탭 공용). 그 밖의 오류는 서버가 준 문구 그대로 */
export function prettifyError(
  e: GenError | null,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string | null {
  if (!e) return null;
  const key = ERROR_TEXT[e.kind];
  return key ? t(key) : e.message || t('common.genError');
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

    throw new HttpError(errBody?.error ?? `요청 실패 (${res.status})`, res.status, errBody?.code);
  }

  return (await res.json()) as T;
}
