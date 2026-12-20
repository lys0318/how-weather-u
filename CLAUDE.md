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
│   ├── HomeScreen.tsx        메인 (날씨/브리핑/메시지/오늘 가기 좋은 곳) ★가장 큼 — 모달 3개는 components/HomeModals.tsx
│   ├── MapScreen.tsx         날씨 맵 (네이버 지도)
│   ├── MessagingScreen.tsx   활동/음식/운세 추천
│   ├── HistoryScreen.tsx     메시지 기록 + 북마크 (로컬 7일 + 클라우드)
│   ├── SettingsScreen.tsx    알림 토글/피드백/로그아웃/탈퇴
│   ├── LoginScreen.tsx       카카오/구글 로그인 + 게스트
│   └── PermissionSetupScreen.tsx  위치/알림 권한 온보딩
├── hooks/            useMessage / useGenerator(활동·음식·운세 공용) / useWeather / useGenerationGate
├── services/         비즈니스 로직
│   ├── weather.ts            날씨 진입점 (KMA 우선 → OpenWeather 폴백)
│   ├── kma.ts                기상청 API (격자 변환 + 실황/예보 파싱)
│   ├── message.ts / recommendation.ts(활동·음식) / fortune.ts   Edge Function 호출 래퍼
│   ├── backend.ts            Edge Function 공통 fetch + LimitExceededError
│   ├── usage.ts              오늘 사용량 조회
│   ├── ads.ts                AdMob 전면광고 (graceful degrade)
│   ├── inAppUpdate.ts        강제 업데이트
│   ├── notification.ts       OS 예약 알림 (스케줄 락 포함)
│   └── bookmarks.ts          북마크 클라우드 동기화
│   ├── tourMap.ts            날씨 맵 데이터·추천 (tour-map 호출, 10분 캐시)
│   └── appEvent.ts           앱 열림·지도 사용 기록 (app_event, 하루 1행)
├── contexts/AuthContext.tsx  구글·카카오 OAuth (PKCE 1.9.3~ — 콜백 URL엔 한 번 쓰는 코드만, 로그엔 값을 지움 + WebBrowser/Linking race). 로그아웃 시 기기 기록·프로필 캐시 삭제
├── constants/weather.ts      WeatherCondition / WeatherInfo / ForecastSlot 타입
├── utils/storage.ts          AsyncStorage (메시지/북마크/설정/알림 플래그)
└── lib/                      supabase.ts(PKCE용 crypto 채움), authCallback.ts(코드→세션 교환 한 번만), sentry.ts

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
- 관심 지역(1.9.0~, 최대 5곳·시군구): 고른 곳(현재 위치/저장한 시군구 = `activePlace`)이 홈·위젯·알림·지도 시작의 기준 — `fetchWeather`·`getLastCoords`가 본다. 바꿀 땐 `changePlace` (모든 탭이 `onPlaceChange`로 다시 읽음). 관심 지역·찜(최대 50)은 기기에 **계정별 키**(`키:userId`)로 저장 — 실계정은 로그아웃해도 남고 게스트는 로그아웃 시 삭제, 게스트→로그인 시 새 계정이 비어 있으면 옮김. 위치 권한이 꺼졌거나 30일 지난 GPS 좌표는 안 씀. 마지막 날씨가 1시간 안이면 먼저 보여줌('N분 전 기준'). 지역을 바꾸면 그 전에 시작한 GPS 응답은 캐시에 안 넣고(`placeGen`을 요청 시작 때 정함), 그 요청을 기다리던 화면에는 새 지역 날씨를 줌(`fetchWeather`). 지도 조회도 마지막에 시작한 것만 화면에 씀(`loadSeq`·`locateSeq`). 확인: `node src/constants/place.check.mjs`, `node src/utils/storage.check.mjs`, `node src/services/weather.check.mjs`
- 계정별 기기 데이터(1.9.1~): 메시지 기록·위젯 고정 메시지·축하 창 본 날짜도 `키:userId` — 로그아웃 버튼이 아닌 경로(세션 만료·계정 변경)로 바뀌어도 이전 계정 것이 안 보임. 예전 공용 키는 지금 계정으로 옮김(`adoptLegacyData` — 주인은 안 따짐. 새 기록은 덮어쓰지 않고, 세션이 null이면 그대로 둠: 오프라인에서 토큰이 만료돼도 null이 옴). 프로필 캐시도 계정 id로 구분. 확인: `node src/services/profile.check.mjs`
- 1.9.2~: 위젯용 마지막 날씨(지역 별칭 포함)도 계정별, 이 계정으로 받은 날씨가 없으면 `pushWidget`이 위젯을 네이티브 기본 문구로 되돌림. 메시지 저장·북마크·정리는 `inMsgOrder`로 차례대로(겹치면 한 건이 사라짐). 탈퇴는 `AsyncStorage.clear()` 대신 `clearDeviceData`(같은 폰의 다른 계정 것은 남김)
- 다시 시도·말투(1.9.0~): 다시 시도는 `runWithGate(…, { noAd: true })` — 서버가 Claude 호출 전에 사용을 기록하므로 광고·생성권 없이. 말투는 메시지만, 서버 `STYLES` 허용 목록 값만 프롬프트에 들어감 (확인: `node src/hooks/useGenerationGate.check.mjs`, `node src/services/backend.check.mjs`)
- 광고·생성 실패(1.9.1~): 모든 광고(배너·네이티브·전면)는 `adsAllowed`(지금 계정의 구독 상태가 확인됐고 구독자가 아님)일 때만 요청·표시 — `runWithGate(cb, { adsAllowed, onCapped })`, `ads.ts`의 `setAdsAllowed`. RevenueCat 계정 연결에 실패하면 구독 안 함이 아니라 '모름'이라 광고 없음(`fetchPremiumStateFor`). 생성 실패는 문구가 아니라 서버 코드·HTTP 상태로 분류(`toGenError` — `LIMIT_EXCEEDED`면 한도). 확인: `node src/services/ads.check.mjs`, `node src/services/purchases.check.mjs`

### 날씨 맵
- `tour-map` 한 함수가 원본 API(관광공사·기상청·서울 도시데이터)를 모두 부르고 DB에 캐시. 앱은 이 함수만 호출
- 혼잡: 관광공사 집중률 예측(시군구·일 단위) + 서울 121곳은 '오늘'이면 실시간(`seoul_area`, 10분 캐시). 장소와는 이름으로 매칭(`nameScore`)
- 홈 '오늘 가기 좋은 곳' 카드·아침 알림 한 줄이 같은 추천(`recommendPlaces`)을 씀. 누르면 지도 탭 `focus` 파라미터로 장소를 연다
- 실사용 측정: `app_event`(KST 하루 1행/이벤트 — open·map, 누른 것: pick=가기 좋은 곳 카드·share·letter=편지 전체 보기·notif=알림으로 열기). AI 생성만 보려면 `usage_log`

### 예보를 이겨라 (내일 낮 최고기온이 예보보다 높다/낮다)
- `forecast-game` 한 함수(state/guess/use_ticket/grade) + `forecast_guess` 표. 앱은 `ForecastGameCard`(홈), 한국만
- 예보·관측 모두 **낮 9~18시 정각 기온의 최댓값**으로 비교. 공식 일최고기온으로 채점하면 '높다'가 76%로 쏠림 (2026-12 실측)
- 기상청 실황은 하루치만 조회됨 → pg_cron(`forecast-game-grade`)이 KST 18:45·19:45·21:45·08:45에 채점. 앱을 열 때도 본인 것은 채점. 끝내 못 받으면 무효(void)
- 채점하면 격자(nx, ny)를 지운다 (개인정보처리방침에 명시)
- 보상 '광고 없이 만들기' 1회(7일): `runWithGate`가 광고가 나올 차례에 자동 사용
- 채점 로직 확인: `node supabase/functions/forecast-game/logic.check.ts`

### 알림
- 고른 시간대(아침 7:00·점심 12:30·저녁 19:00)마다 DAILY 트리거 1개씩 예약 (`scheduleSlotNotifications`), 날씨가 갱신되면 본문을 바꿔 다시 예약
- 시간대마다 설정에서 스위치로 켜고 끄고 시각을 30분 단위로 바꿈 (`getSlotTimes`·`SLOT_RANGE`, 점심은 1.9.3~). 저녁 시각 = 퇴근 시각 — 아침 알림에 그 시각 비·눈 소식 한 줄 (`commuteSlot`, 확인: `node src/constants/commute.check.mjs`). 예보가 ~24h라 전날 퇴근 시각 이후에 다시 예약돼야(백그라운드 1시간 주기·앱 열기) 붙는다
- 예약·취소(게임 결과 포함)는 한 줄로 차례대로(`inOrder`) — 중복 알림 방지 + 예약 중 끄면 다시 살아나지 않음 (확인: `node src/services/notification.check.mjs`)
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
- **DB 마이그레이션**: Supabase Management API 또는 대시보드 SQL Editor (`supabase/migrations/`, 번호 순서대로. 대시보드에서 직접 바꾸면 파일에도 남길 것). 파일 번호는 겹치면 안 됨 — 확인: `node supabase/migrations/migrations.check.mjs`
- **테스트**: `npm test` (모든 `*.check.*`를 한 번에, Node 23.5+). main 푸시·PR마다 GitHub Actions(`.github/workflows/check.yml`)가 타입·lint·테스트를 돌림
- **lint**: `npm run lint` (ESLint 9 flat config `eslint.config.js`, 서식은 prettier 별도). 오류 0 유지, 경고는 any·exhaustive-deps 위주

## 주의사항 (과거 트러블)

- **패키지 추가 시 버전 충돌 주의**: `@expo/vector-icons` 설치가 `expo-font@56`(SDK56용)을 끌어와 앱이 시작 시 크래시한 적 있음 → `expo install --fix` + expo-font를 SDK54용 `~14.0.12`로 고정해 해결. **새 패키지 설치 후 `npx expo install --check` 필수.**
- **config plugin 없는 expo-module**: `expo-in-app-updates`는 app.json plugins 배열에 넣으면 안 됨 (autolinking으로 자동 연결). 넣으면 SyntaxError.
- **AdMob manifest 충돌**: `tools:replace="android:value"`로 라이브러리 기본값 덮어씀.
- **PKCE (1.9.3~)**: `lib/supabase.ts`의 crypto 채움과 `-code-verifier` 삭제 막기를 지우지 말 것 — 없으면 약한 plain 방식으로 떨어지거나, 로그인 중 토큰이 갱신될 때 로그인이 실패한다. 확인: `node src/lib/authCallback.check.mjs`
- **크래시 디버깅**: 네이티브 초기 크래시는 Sentry로 안 잡힘(JS 로드 전). ADB logcat 사용:
  `adb logcat -d | grep -A 20 "FATAL EXCEPTION"`
- **`android/`는 저장소에 포함 (2026-12부터)**: 위젯·네이버 지도·R8·화면 방향·위치 권한 등 네이티브 커스텀이 모두 여기 있다.
  **서명 비밀번호(`MYAPP_UPLOAD_*` 4줄)는 `~/.gradle/gradle.properties`에만** 두고 키스토어(`*.jks`)는 git 제외 — 저장소가 공개라 `android/gradle.properties`에 다시 넣지 말 것. 키스토어·비밀번호는 git 밖에 다중 백업.
  - 네이버 지도: `android/build.gradle`의 maven 저장소 + manifest `NCP_KEY_ID` (패키지명으로 제한되는 공개 식별자)
  - R8(1.8.6~, Play 'DEX 난독화 2%' 경고 대응): `proguard-rules.pro` 규칙을 지우면 실제로 깨졌던 것 — 위젯 클래스, `apploader`(백그라운드 위젯·알림 갱신), Serializable(알림 예약 전부 실패), `expo.modules.notifications`(기존 예약 알림 읽기). 새 네이티브 라이브러리를 넣으면 R8 빌드로 에뮬레이터에서 알림 예약·발송, 날씨, 지도, 광고를 꼭 확인할 것.
  - 화면 방향(1.8.8~, Play 대형 화면 권장): `MainActivity.kt`에서 `smallestScreenWidthDp < 600`일 때만 세로 고정, `styles.xml`에 `statusBarColor` 없음. 본문 폭은 `theme.ts`의 `WIDE` — 새 화면 본문에도 넣을 것.
  - 정확한 위치 권한 제거(1.8.10~): `expo-location`이 넣는 `ACCESS_FINE_LOCATION`을 manifest에서 `tools:node="remove"`로 뺌 (`app.json`의 `blockedPermissions`는 prebuild용).
  - 백업(1.9.3~): 로그인 세션이 AsyncStorage DB(`RKStorage`)에 있어 구글 백업은 화면 잠금으로 암호화될 때만 올린다 — `res/xml/data_extraction_rules.xml`(12+), `xml-v28/backup_rules.xml`(9~11), `xml/backup_rules.xml`(8.1 이하는 DB 제외). 폰끼리 직접 옮기기는 9 이상에서 유지 (게스트는 다시 로그인할 수 없어 DB를 통째로 빼면 계정을 잃음)
- **`npm audit fix` 금지**: `react-native` 안에 다른 버전(0.89)의 react-native를 하나 더 설치함 (2026-12 확인). 패치는 `npx expo install --fix`로만.
- **prebuild 주의**: android 폴더에 커스텀(AdMob meta-data, AD_ID 권한, 인텐트 필터) 있어서 `expo prebuild` 재실행 시 덮어쓰기 위험. 직접 수정 선호.

## 알려진 개선 여지 (출시 후 정리 권장)

- 구글 로그인 → 네이티브 `@react-native-google-signin`으로 UX 개선
- 네이버 지도 라이브러리 크래시(`getChildAt` IndexOutOfBounds): Play 테스트 로봇에서만 2회, 최신 2.11.1에도 같은 코드라 업데이트로 해결 안 됨

## 보안 (절대 클라이언트 노출 금지)

- Claude API 키 → Supabase secret (`CLAUDE_API_KEY`)만
- 업로드 키스토어(`android/app/upload-keystore.jks`) + 비번 → 분실 시 앱 업데이트 영구 불가, 다중 백업 필수
- `.env`의 키들은 `EXPO_PUBLIC_` = 클라이언트 번들 포함됨 (OpenWeather/KMA/Supabase anon은 공개 가능 키라 OK)
