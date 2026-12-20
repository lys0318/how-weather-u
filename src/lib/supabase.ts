import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

// 폰의 JS 엔진에는 crypto가 없다. 없으면 PKCE가 약한 방식(plain + Math.random)으로 떨어진다
if (!globalThis.crypto?.subtle) {
  Reflect.set(globalThis, 'crypto', { getRandomValues: Crypto.getRandomValues, subtle: { digest: Crypto.digest } });
}

// 라이브러리는 세션을 저장할 때마다 PKCE 확인값도 지운다 → 로그인하러 브라우저에 간 사이
// 게스트 토큰이 갱신되면 로그인이 실패한다. 그래서 확인값은 지우지 않는다 (다음 로그인 때 덮어써지고, 코드 없이는 쓸모없다)
const storage = {
  ...AsyncStorage,
  removeItem: (key: string) => (key.endsWith('-code-verifier') ? Promise.resolve() : AsyncStorage.removeItem(key)),
};

// React Native 환경용 Supabase 클라이언트
// 세션을 AsyncStorage에 영구 저장 (앱 재시작 후에도 로그인 유지)
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false, // RN에서는 URL 자동 감지 안 함
    flowType: 'pkce', // 로그인 후 돌아오는 주소에 토큰 대신 한 번 쓰는 코드만 실린다
  },
});
