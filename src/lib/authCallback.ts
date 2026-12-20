import type { Session } from '@supabase/supabase-js';
import * as QueryParams from 'expo-auth-session/build/QueryParams';
import { supabase } from './supabase';

let last: { code: string; session: Promise<Session | null> } | null = null;

/**
 * 로그인 후 돌아온 주소(?code=…)로 세션을 만든다.
 * 같은 주소가 전역 리스너와 로그인 흐름 양쪽에 오는데 코드는 한 번만 쓸 수 있어, 교환은 한 번만 하고 결과를 나눠 쓴다.
 * 주소에 실린 토큰(#access_token=…)은 받지 않는다 — 다른 앱이 보낸 주소로 남의 계정에 로그인될 수 있다.
 */
export async function createSessionFromUrl(url: string): Promise<Session | null> {
  const { params, errorCode } = QueryParams.getQueryParams(url);
  if (errorCode) throw new Error(`OAuth 에러: ${errorCode}`);

  const { code } = params;
  if (!code) return null;
  if (last?.code !== code) {
    last = {
      code,
      session: supabase.auth.exchangeCodeForSession(code).then(({ data, error }) => {
        if (error) throw error;
        return data.session;
      }),
    };
  }
  return last.session;
}
