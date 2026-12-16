# 하우웨더유 (How Weather You) — 프로젝트 가이드

> 날씨 × AI 감성 메시지 앱. "How are you?"의 are를 weather로 치환한 언어유희.
> AI가 날씨/요일/시간대를 분석해 위로·응원·조언 메시지 + 활동·음식 추천을 제공.

## 기술 스택

- **클라이언트**: React Native + Expo SDK 54 + TypeScript (New Architecture — 1.7.0부터. `app.json`과 `android/gradle.properties`의 `newArchEnabled` 두 곳이 같아야 함. 커스텀 네이티브 모듈 `WidgetBridge`는 레거시 방식이라 interop 레이어로 동작)
- **백엔드**: Supabase (Auth + PostgreSQL + Edge Functions) — project ref `uxjpsnkecvztwlcbwwuq`
- **AI**: Anthropic Claude API (메시지=Sonnet 5.5, 활동/음식/운세=Haiku 5.5, 프롬프트 캐싱). `temperature`를 보내면 400, 응답 첫 블록이 `thinking`일 수 있음 → `_shared/claude.ts`가 처리
- **날씨**: 한국 = 기상청(KMA) 단기예보 API, 해외 = OpenWeatherMap (자동 폴백)
- **광고**: react-native-google-mobile-ads v15 (전면 + 배너·네이티브, 실제 광고 — v20부터)
- **구독**: RevenueCat (`PremiumContext` — 구독자는 광고 없음)
- **모니터링**: Sentry
- **자동 업데이트**: expo-in-app-updates (강제 업데이트)
- **배포**: Google Play Console (비공개 테스트 14일 완료 → 프로덕션 출시 진행)

## 디렉터리 구조

```
src/
├── screens/          화면 컴포넌트
│   ├── HomeScreen.tsx        메인 (날씨/브리핑/메시지/오늘 가기 좋은 곳) ★가장 큼
│   ├── MapScreen.tsx         날씨 맵 (네이버 지도)
│   ├── MessagingScreen.tsx   활동/음식/운세 추천
│   ├── HistoryScreen.tsx     메시지 기록 + 북마크 (로컬 7일 + 클라우드)
│   ├── SettingsScreen.tsx    알림 토글/피드백/로그아웃/탈퇴
│   ├── LoginScreen.tsx       카카오/구글 로그인 + 게스트
│   └── PermissionSetupScreen.tsx  위치/알림 권한 온보딩
├── hooks/            useMessage / useActivity / useFood / useFortune / useWeather / useGenerationGate
├── services/         비즈니스 로직
│   ├── weather.ts            날씨 진입점 (KMA 우선 → OpenWeather 폴백)
│   ├── kma.ts                기상청 API (격자 변환 + 실황/예보 파싱)
│   ├── message/activity/food.ts   Edge Function 호출 래퍼
│   ├── backend.ts            Edge Function 공통 fetch + LimitExceededError
│   ├── usage.ts              오늘 사용량 조회
│   ├── ads.ts                AdMob 전면광고 (graceful degrade)
│   ├── inAppUpdate.ts        강제 업데이트
│   ├── notification.ts       OS 예약 알림 (스케줄 락 포함)
│   └── bookmarks.ts          북마크 클라우드 동기화
│   ├── tourMap.ts            날씨 맵 데이터·추천 (tour-map 호출, 10분 캐시)
│   └── appEvent.ts           앱 열림·지도 사용 기록 (app_event, 하루 1행)
├── contexts/AuthContext.tsx  구글·카카오 OAuth (실제는 implicit — 토큰이 콜백 URL로 옴, 로그엔 값을 지움 + WebBrowser/Linking race). 로그아웃 시 기기 기록·프로필 캐시 삭제
├── constants/weather.ts      WeatherCondition / WeatherInfo / ForecastSlot 타입
├── utils/storage.ts          AsyncStorage (메시지/북마크/설정/알림 플래그)
└── lib/                      supabase.ts, sentry.ts

supabase/functions/    Edge Functions (Deno)
├── _shared/
│   ├── claude.ts             Claude 호출 (MODEL=sonnet, MODEL_HAIKU 옵션)
│   ├── limit.ts              남용 상한(ABUSE_CAP=50/일) + 사용 기록 + KST 자정 계산
│   └── cors.ts
├── generate-message/activity/food/fortune/   AI 생성 (message만 Sonnet, 나머지 Haiku)
├── kma-proxy/                기상청 API 대리 호출 (키는 서버에만)
├── get-usage/                오늘 사용량 조회 (기록 추가 X)
└── delete-account/           계정 영구 삭제 (RevenueCat 고객도 삭제 — secret `revenuecat`, 실패해도 탈퇴는 진행·로그만)
├── forecast-game/            예보를 이겨라 (예보 저장·저녁 채점·연속·생성권)
└── tour-map/                 날씨 맵 (관광공사 장소·집중률 + 서울 실시간 + 격자 날씨, DB 캐시)
```

## 핵심 동작 규칙

### 생성 횟수 & 광고
- 하루 횟수 제한 없음. 스크립트 남용 방지용 상한만 있음 (`limit.ts`의 `ABUSE_CAP = 50`, KST 자정 기준)
- `useGenerationGate.ts`: 하루 첫 생성(메시지+활동+음식+운세 통틀어)은 광고 없이, 그다음부터는 전면 광고 후 생성. 구독자는 항상 광고 없음
- 광고 ID: `ads.ts`의 `USE_TEST_ADS = false` (실제 광고). 앱 ID `ca-app-pub-8051681065734198~5789260751` (manifest+app.json). 개발 테스트 시 임시 true로.

### 날씨
- `weather.ts.fetchWeather()`가 진입점. 한국(`isInKorea`)이면 기상청, 아니면 OpenWeather
- 최저/최고 기온 = 향후 24시간 예보 범위 (밤에도 의미 있게)
- 10분 인메모리 캐시. 앱이 앞으로 돌아오면 `useWeather`가 다시 읽는다 (메모리에 살아 있던 앱이 어제 날씨를 보여주던 문제)
- 위치는 **대략적인 위치**만 사용 (1.8.10부터, 오차 1~2km). 거리는 "약 Nkm"로만 표시(`distanceLabel`). 정확한 위치를 다시 넣으면 Play Console 신고 대상(2027-01-27 시행)
- 눈/비 안내 구분은 `isSnowSlot` (눈 예보, 또는 영하인데 강수확률만 있는 경우)

### 날씨 맵
- `tour-map` 한 함수가 원본 API(관광공사·기상청·서울 도시데이터)를 모두 부르고 DB에 캐시. 앱은 이 함수만 호출
- 혼잡: 관광공사 집중률 예측(시군구·일 단위) + 서울 121곳은 '오늘'이면 실시간(`seoul_area`, 10분 캐시). 장소와는 이름으로 매칭(`nameScore`)
- 홈 '오늘 가기 좋은 곳' 카드·아침 알림 한 줄이 같은 추천(`recommendPlaces`)을 씀. 누르면 지도 탭 `focus` 파라미터로 장소를 연다
- 실사용 측정: `app_event`(open/map, KST 하루 1행). AI 생성만 보려면 `usage_log`

### 예보를 이겨라 (내일 낮 최고기온이 예보보다 높다/낮다)
- `forecast-game` 한 함수(state/guess/use_ticket/grade) + `forecast_guess` 표. 앱은 `ForecastGameCard`(홈), 한국만
- 예보·관측 모두 **낮 9~18시 정각 기온의 최댓값**으로 비교. 공식 일최고기온으로 채점하면 '높다'가 76%로 쏠림 (2026-12 실측)
- 기상청 실황은 하루치만 조회됨 → pg_cron(`forecast-game-grade`)이 KST 18:45·19:45·21:45·08:45에 채점. 앱을 열 때도 본인 것은 채점. 끝내 못 받으면 무효(void)
- 채점하면 격자(nx, ny)를 지운다 (개인정보처리방침에 명시)
- 보상 '광고 없이 만들기' 1회(7일): `runWithGate`가 광고가 나올 차례에 자동 사용
- 채점 로직 확인: `node supabase/functions/forecast-game/logic.check.ts`

### 알림
- 고른 시간대(아침 7:00·점심 12:30·저녁 19:00)마다 DAILY 트리거 1개씩 예약 (`scheduleSlotNotifications`), 날씨가 갱신되면 본문을 바꿔 다시 예약
- 동시 호출 방지 락(`schedulingLock`)으로 중복 알림 버그 방지
- `notificationsEnabled` 플래그 false면 자동 재예약 안 함

## 빌드 & 배포

```bash
# 의존성 버전 정합성 (중요! 추가 설치 후 항상 실행)
npx expo install --check

# AAB (Play Store 업로드용)
cd android && ./gradlew bundleRelease
# → android/app/build/outputs/bundle/release/app-release.aab

# APK (폰 직접 테스트용, ADB)
cd android && ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk

# 네이티브 의존성 추가했으면 clean 먼저
cd android && ./gradlew clean bundleRelease
```

- **버전 올릴 때**: `android/app/build.gradle`의 versionCode/versionName + `app.json`의 version/versionCode + `SettingsScreen.tsx` 표시 버전, 3곳 동시
- **Edge Function 배포**: `SUPABASE_ACCESS_TOKEN=... npx supabase functions deploy <name> --project-ref uxjpsnkecvztwlcbwwuq --no-verify-jwt`
- **DB 마이그레이션**: Supabase Management API 또는 대시보드 SQL Editor (`supabase/migrations/`)

## 주의사항 (과거 트러블)

- **패키지 추가 시 버전 충돌 주의**: `@expo/vector-icons` 설치가 `expo-font@56`(SDK56용)을 끌어와 앱이 시작 시 크래시한 적 있음 → `expo install --fix` + expo-font를 SDK54용 `~14.0.12`로 고정해 해결. **새 패키지 설치 후 `npx expo install --check` 필수.**
- **config plugin 없는 expo-module**: `expo-in-app-updates`는 app.json plugins 배열에 넣으면 안 됨 (autolinking으로 자동 연결). 넣으면 SyntaxError.
- **AdMob manifest 충돌**: `tools:replace="android:value"`로 라이브러리 기본값 덮어씀.
- **크래시 디버깅**: 네이티브 초기 크래시는 Sentry로 안 잡힘(JS 로드 전). ADB logcat 사용:
  `adb logcat -d | grep -A 20 "FATAL EXCEPTION"`
- **네이버 지도 네이티브 설정은 android/에만 있음(gitignore)**: 새로 클론하면 두 곳을 직접 넣어야 함.
  `android/build.gradle`의 allprojects에 `maven { url 'https://repository.map.naver.com/archive/maven' }`,
  `AndroidManifest.xml`에 `<meta-data android:name="com.naver.maps.map.NCP_KEY_ID" android:value="qrrdxohhkv"/>`
  (NCP Maps Application의 Client ID. 패키지명 `com.howweatheryou.app`로 제한되는 공개 식별자)
- **R8(난독화·최적화) 켜져 있음 — 1.8.6부터, android/에만 있음(gitignore)**: Play Console 'DEX 코드 최적화 기준점 미만(난독화 2%)' 경고 대응.
  새로 클론하면 직접 넣어야 함:
  `android/gradle.properties`에 `android.enableMinifyInReleaseBuilds=true`,
  `android/app/proguard-rules.pro`에 아래 규칙 (빠지면 실제로 깨졌던 것들):
  ```
  -keep class com.howweatheryou.app.** { *; }                      # 위젯·WidgetBridge (manifest/RN이 이름으로 찾음)
  -keepattributes SourceFile,LineNumberTable
  -keep class expo.modules.adapters.react.apploader.** { *; }      # 지우면 백그라운드 위젯/알림 갱신 불가 (ClassNotFound)
  -keepclassmembers class * implements java.io.Serializable {      # 지우면 expo 알림 예약 전부 실패 (NotSerializableException)
      static final long serialVersionUID;
      private static final java.io.ObjectStreamField[] serialPersistentFields;
      private void writeObject(java.io.ObjectOutputStream);
      private void readObject(java.io.ObjectInputStream);
      java.lang.Object writeReplace();
      java.lang.Object readResolve();
  }
  -keep class expo.modules.notifications.** { *; }                  # 기기에 직렬화 저장된 예약 알림을 업데이트 후에도 읽기 위해
  ```
  새 네이티브 라이브러리를 넣으면 R8 빌드로 에뮬레이터에서 알림 예약·발송, 날씨, 지도, 광고를 꼭 확인할 것.
- **화면 방향·상태바 설정도 android/에만 있음(gitignore) — 1.8.8부터**: Play Console '대형 화면 방향 제한 삭제'·'지원 중단된 더 넓은 화면 API' 권장 대응.
  새로 클론하면 `AndroidManifest.xml`의 MainActivity에서 `android:screenOrientation`을 빼고 configChanges에 `smallestScreenSize`를 넣고,
  `styles.xml`의 `android:statusBarColor`를 지우고, `MainActivity.kt`의 `onCreate`/`onConfigurationChanged`에서
  `smallestScreenWidthDp < 600`일 때만 `requestedOrientation = SCREEN_ORIENTATION_PORTRAIT`(아니면 `UNSPECIFIED`)로 둔다.
  본문 폭은 `theme.ts`의 `WIDE`로 제한 — 새 화면을 만들면 본문 컨테이너에 같이 넣을 것.
- **정확한 위치 권한 제거도 android/에만 있음(gitignore) — 1.8.10부터**: `expo-location`이 자기 매니페스트로 `ACCESS_FINE_LOCATION`을 넣으므로 줄을 지우는 것만으로는 안 빠진다.
  `AndroidManifest.xml`에 `<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" tools:node="remove"/>` 필요 (`app.json`의 `blockedPermissions`는 prebuild용).
- **`npm audit fix` 금지**: `react-native` 안에 다른 버전(0.89)의 react-native를 하나 더 설치함 (2026-12 확인). 패치는 `npx expo install --fix`로만.
- **prebuild 주의**: android 폴더에 커스텀(AdMob meta-data, AD_ID 권한, 인텐트 필터) 있어서 `expo prebuild` 재실행 시 덮어쓰기 위험. 직접 수정 선호.

## 알려진 개선 여지 (출시 후 정리 권장)

- 중복: `useActivity`≈`useFood`, `activity.ts`≈`food.ts` → 제네릭 팩토리로 통합 가능
- `HomeScreen.tsx`(1200줄대) → 공유/모달 분리
- ESLint v9 flat config 마이그레이션 (현재 lint 미작동)
- 구글 로그인 → 네이티브 `@react-native-google-signin`으로 UX 개선
- 네이버 지도 라이브러리 크래시(`getChildAt` IndexOutOfBounds): Play 테스트 로봇에서만 2회, 최신 2.11.1에도 같은 코드라 업데이트로 해결 안 됨

## 보안 (절대 클라이언트 노출 금지)

- Claude API 키 → Supabase secret (`CLAUDE_API_KEY`)만
- 업로드 키스토어(`android/app/upload-keystore.jks`) + 비번 → 분실 시 앱 업데이트 영구 불가, 다중 백업 필수
- `.env`의 키들은 `EXPO_PUBLIC_` = 클라이언트 번들 포함됨 (OpenWeather/KMA/Supabase anon은 공개 가능 키라 OK)
