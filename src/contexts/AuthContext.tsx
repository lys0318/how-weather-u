import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { Session, User } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import * as AuthSession from 'expo-auth-session';
import * as QueryParams from 'expo-auth-session/build/QueryParams';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { cancelAllNotifications } from '../services/notification';
import { setUserContext, captureMessage } from '../lib/sentry';
import { waitForLinkOrReturn } from '../utils/oauthWait';
import { clearAccountData, setStorageUser, hasScopedData, moveScopedData, removeScopedData, adoptLegacyData } from '../utils/storage';
import { AuthUser, shouldMoveGuestData } from '../constants/place';
import { resetPlaceState } from '../services/weather';
import { invalidateProfileCache } from '../services/profile';
import { pushWidget } from '../services/widgetContent';

WebBrowser.maybeCompleteAuthSession();

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  isGuest: boolean; // 익명(로그인 없이 둘러보기) 세션 여부
  signInWithGoogle: () => Promise<void>;
  signInWithKakao: () => Promise<void>;
  signInAsGuest: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  getDebug: () => string;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth는 AuthProvider 안에서 사용해야 합니다.');
  return ctx;
}

// 로그인 기록(실패하면 Sentry로도 감)에 토큰·코드 값이 남지 않게 지운다
const redactUrl = (u: string) =>
  u.replace(/([?#&](?:access_token|refresh_token|provider_token|provider_refresh_token|code)=)[^&#]+/g, '$1…');

async function createSessionFromUrl(url: string): Promise<Session | null> {
  const { params, errorCode } = QueryParams.getQueryParams(url);
  if (errorCode) throw new Error(`OAuth 에러: ${errorCode}`);

  const { access_token, refresh_token, code } = params;

  // PKCE 플로우 (Supabase v2 기본): ?code=xxx
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return data.session;
  }

  // Implicit 플로우: #access_token=xxx
  if (access_token && refresh_token) {
    const { data, error } = await supabase.auth.setSession({
      access_token,
      refresh_token,
    });
    if (error) throw error;
    return data.session;
  }

  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  // useRef로 디버그 로그 — 항상 최신 값을 read 가능 (state 비동기 이슈 회피)
  const debugRef = useRef<string>('');

  const log = useCallback((msg: string) => {
    debugRef.current += `\n${msg}`;
    console.log('[Auth]', msg);
  }, []);

  // 관심 지역·찜은 폰 안에 계정별로 둔다 → 계정이 바뀔 때마다 어느 계정 것을 읽을지 바꾼다.
  // 이벤트가 겹쳐 와도 순서대로 처리되게 한 줄로 잇는다.
  // 메시지 기록·프로필도 계정별이라, 로그아웃 버튼이 아닌 경로(세션 만료·SIGNED_OUT·계정 변경)로 바뀌어도 여기서 함께 바뀐다.
  const userRef = useRef<AuthUser | null>(null);
  const userChain = useRef<Promise<void>>(Promise.resolve());
  const restored = useRef(false);
  const applyUser = useCallback((s: Session | null) => {
    const next: AuthUser | null = s?.user ? { id: s.user.id, anon: s.user.is_anonymous ?? false } : null;
    const run = async () => {
      // 처음 복원한 세션 = 1.9.0까지 계정 구분 없이 둔 기록의 주인
      if (!restored.current) {
        restored.current = true;
        await adoptLegacyData(next?.id ?? null);
      }
      const prev = userRef.current;
      if (prev?.id === next?.id) return; // 토큰 갱신 등 같은 계정
      // 게스트가 구글·카카오로 로그인하면 새 계정이 된다 — 새 계정이 비어 있을 때만 게스트 것을 옮긴다
      if (next && shouldMoveGuestData(prev, next, false) && !(await hasScopedData(next.id))) {
        await moveScopedData(prev!.id, next.id);
      }
      userRef.current = next;
      setStorageUser(next?.id ?? null);
      invalidateProfileCache();
      resetPlaceState(); // 이전 계정 지역의 날씨가 남지 않게
      if (prev) pushWidget().catch(() => {}); // 위젯의 이전 계정 고정 메시지를 내린다
    };
    userChain.current = userChain.current.then(run).catch(() => {});
    return userChain.current;
  }, []);

  useEffect(() => {
    debugRef.current = '[mount]';

    supabase.auth.getSession().then(async ({ data }) => {
      log(`[getSession] ${!!data.session}`);
      await applyUser(data.session); // 화면이 날씨를 읽기 전에 계정을 정한다
      setSession(data.session);
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      log(`[evt] ${event} session=${!!newSession}`);
      applyUser(newSession).finally(() => setSession(newSession));
      // Sentry에도 사용자 컨텍스트 전달 (에러 발생 시 어떤 사용자인지 보임)
      setUserContext(newSession?.user?.id ?? null, newSession?.user?.email);
    });

    const linkingSub = Linking.addEventListener('url', ({ url }) => {
      log(`[link] ${redactUrl(url).slice(0, 120)}`);
      if (url.includes('access_token') || url.includes('code=') || url.includes('error')) {
        createSessionFromUrl(url)
          .then((s) => log(`[link-session] ${!!s}`))
          .catch((err) => log(`[link-err] ${err.message}`));
      }
    });

    Linking.getInitialURL().then((url) => {
      if (url) {
        log(`[init-url] ${redactUrl(url).slice(0, 100)}`);
        if (url.includes('access_token') || url.includes('code=') || url.includes('error')) {
          createSessionFromUrl(url).catch(() => {});
        }
      }
    });

    return () => {
      sub.subscription.unsubscribe();
      linkingSub.remove();
    };
  }, [log, applyUser]);

  const runOAuthFlow = useCallback(async (provider: 'google' | 'kakao') => {
    const redirectUrl = AuthSession.makeRedirectUri({
      scheme: 'howweateryou',
    });
    log(`[start:${provider}] redirect=${redirectUrl}`);

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: redirectUrl,
        skipBrowserRedirect: true,
      },
    });
    if (error) {
      log(`[oauth-err:${provider}] ${error.message}`);
      throw error;
    }
    if (!data?.url) throw new Error('OAuth URL 생성 실패');

    log(`[oauth-url-len:${provider}] ${data.url.length}`);

    // Linking 리스너 promise (브라우저 닫기 전에 deep link로 들어올 수도)
    let linkResolve: ((url: string) => void) | null = null;
    const linkPromise = new Promise<{ source: 'link'; url: string }>((resolve) => {
      linkResolve = (url) => resolve({ source: 'link', url });
    });
    const tempLinkSub = Linking.addEventListener('url', ({ url }) => {
      if (
        (url.includes('code=') || url.includes('access_token') || url.includes('error')) &&
        linkResolve
      ) {
        log(`[link-race-hit:${provider}] ${redactUrl(url).slice(0, 80)}`);
        linkResolve(url);
        linkResolve = null;
      }
    });

    // 로그인이 끝내 안 됐을 때의 공통 처리.
    // extra로 보낸 값은 Sentry 스크러빙에 통째로 [Filtered] 되므로(reason·diag·trail 모두
    // 확인됨) 흔적을 메시지 본문에 싣는다. 그룹핑은 스택트레이스 기준이라 이슈가 쪼개지지 않는다.
    const giveUp = (): never => {
      log(`[gave-up:${provider}]`);
      const trail = debugRef.current.replace(/\s*\n\s*/g, ' ').slice(-400);
      captureMessage(`OAuth dismiss: ${provider} | ${trail}`.slice(0, 500), { trail }, {
        key: `oauth-dismiss:${provider}`,
        throttleMs: 60 * 1000,
      });
      throw new Error('로그인이 완료되지 않았어요. 잠시 후 다시 시도해주세요.');
    };

    // ── 카카오: 시스템 브라우저로 연다 ──────────────────────────
    // 카카오톡이 설치돼 있으면 인증 페이지가 뜨자마자 카카오톡으로 전환되는데,
    // 앱에 붙은 인증 탭(openAuthSessionAsync)은 그 순간 닫혀버려 돌아올 세션이
    // 사라진다. 그래서 카카오톡에서 승인해도 딥링크가 오지 않았다.
    // 크롬을 별도 앱으로 띄우면 우리 앱이 백그라운드로 가도 세션이 살아 있어,
    // 카카오톡을 다녀온 뒤 리다이렉트가 정상적으로 이어진다.
    // 구글은 앱 전환이 없어 기존 방식이 잘 동작하므로 건드리지 않는다.
    if (provider === 'kakao') {
      log(`[opening system browser:${provider}]`);
      await Linking.openURL(data.url);
      const url = await waitForLinkOrReturn(linkPromise.then((r) => r.url));
      tempLinkSub.remove();
      if (!url) giveUp();
      log(`[sysbrowser-link-caught:${provider}]`);
      const sess = await createSessionFromUrl(url as string);
      log(`[sysbrowser-session:${provider}] ${!!sess}`);
      return;
    }

    // WebBrowser promise
    const browserPromise = WebBrowser.openAuthSessionAsync(data.url, redirectUrl).then(
      (r) => ({ source: 'browser' as const, result: r }),
    );

    log(`[opening browser:${provider}]`);
    const winner = (await Promise.race([browserPromise, linkPromise])) as
      | { source: 'browser'; result: WebBrowser.WebBrowserAuthSessionResult }
      | { source: 'link'; url: string };

    if (winner.source === 'link') {
      tempLinkSub.remove();
      log(`[winner=link:${provider}]`);
      // dismissAuthSession은 iOS 전용 — Android에서 호출하면 throw
      // Android는 deep link 시 브라우저가 자동으로 닫히므로 명시적 호출 불필요
      try { WebBrowser.dismissAuthSession(); } catch {}
      const sess = await createSessionFromUrl(winner.url);
      log(`[link-result-session:${provider}] ${!!sess}`);
      return;
    }

    log(`[winner=browser:${provider}] type=${winner.result.type}` + ('url' in winner.result ? ` url=${redactUrl(winner.result.url ?? '').slice(0, 80)}` : ''));

    if (winner.result.type === 'success' && winner.result.url) {
      tempLinkSub.remove();
      const sess = await createSessionFromUrl(winner.result.url);
      log(`[browser-result-session:${provider}] ${!!sess}`);
    } else if (winner.result.type === 'cancel') {
      tempLinkSub.remove();
      return;
    } else if (winner.result.type === 'dismiss') {
      // 카카오톡이 설치돼 있으면 카카오 인증 페이지가 뜨자마자 카카오톡 앱으로
      // 전환된다. 그 순간 Custom Tab은 dismiss로 응답하지만 로그인은 진행 중이다.
      //
      // 예전엔 여기서 3초만 기다렸는데, 사용자가 카카오톡에서 승인 버튼을 누르기엔
      // 턱없이 짧아 매번 우리가 먼저 포기했다(Supabase에 콜백이 아예 안 남음).
      // 고정 타이머 대신 "사용자가 우리 앱으로 돌아왔는가"를 기준으로 판단한다.
      // - 승인하면 딥링크가 들어온다 → 성공
      // - 취소하고 직접 돌아오면 앱이 active가 된다 → 그때부터 짧은 유예 후 실패
      log(`[dismiss-wait-return:${provider}]`);
      const outcome = await waitForLinkOrReturn(linkPromise.then((r) => r.url));
      tempLinkSub.remove();
      if (outcome) {
        log(`[dismiss-link-caught:${provider}]`);
        const sess = await createSessionFromUrl(outcome);
        log(`[dismiss-link-session:${provider}] ${!!sess}`);
        return;
      }
      giveUp();
    } else {
      tempLinkSub.remove();
      throw new Error(`로그인 실패: ${winner.result.type}`);
    }
  }, [log]);

  const signInWithGoogle = useCallback(() => runOAuthFlow('google'), [runOAuthFlow]);
  const signInWithKakao = useCallback(() => runOAuthFlow('kakao'), [runOAuthFlow]);

  // 게스트(익명) 로그인 — Supabase Anonymous Auth
  // ⚠️ Supabase 대시보드에서 Authentication → Anonymous sign-ins 활성화 필요
  const signInAsGuest = useCallback(async () => {
    log('[guest] signInAnonymously');
    const { error } = await supabase.auth.signInAnonymously();
    if (error) {
      log(`[guest-err] ${error.message}`);
      throw error;
    }
  }, [log]);

  const signOut = useCallback(async () => {
    // 게스트는 로그아웃하면 다시 들어올 수 없어 그 계정의 관심 지역·찜도 지운다 (로그인 계정은 남긴다)
    const u = userRef.current;
    if (u?.anon) await removeScopedData(u.id);
    await supabase.auth.signOut();
    // 로그아웃 버튼으로 나가면 그 계정의 메시지 기록도 지운다 (다른 경로로 나가도 계정별 키라 다음 사람에게는 안 보인다)
    invalidateProfileCache();
    if (u) { try { await clearAccountData(u.id); } catch {} }
    pushWidget().catch(() => {});
  }, []);

  /**
   * 계정 영구 탈퇴
   * 1) 서버: Edge Function 호출 → auth.users 삭제 (usage_log 등 cascade)
   * 2) 로컬: AsyncStorage 비우기 + 예약 알림 모두 취소
   * 3) 클라이언트 세션 정리 (signOut)
   */
  const deleteAccount = useCallback(async () => {
    const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
    const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;
    const { data: { session: sess } } = await supabase.auth.getSession();
    if (!sess) throw new Error('로그인된 사용자가 없습니다.');

    const res = await fetch(`${SUPABASE_URL}/functions/v1/delete-account`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sess.access_token}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      let errMsg = `탈퇴 실패 (${res.status})`;
      try {
        const errData = await res.json();
        if (errData?.error) errMsg = errData.error;
      } catch {}
      throw new Error(errMsg);
    }

    // 로컬 데이터 정리
    try { await cancelAllNotifications(); } catch {}
    // 위젯(네이티브 저장소)에 메시지가 남지 않게 날씨 브리핑으로 바꿔 둔 뒤 전부 지운다
    try { await clearAccountData(sess.user.id); await pushWidget(); } catch {}
    try { await AsyncStorage.clear(); } catch {}
    invalidateProfileCache();

    // 서버 세션도 만료시키고 클라이언트 상태 클리어
    await supabase.auth.signOut();
  }, []);

  const getDebug = useCallback(() => debugRef.current, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        loading,
        isGuest: session?.user?.is_anonymous ?? false,
        signInWithGoogle,
        signInWithKakao,
        signInAsGuest,
        signOut,
        deleteAccount,
        getDebug,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
