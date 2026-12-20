# 하우웨더유 (How Weather You) 🌤️

> 오늘의 날씨가 당신에게 건네는 한마디.
> 날씨 × 시간대를 분석해 AI가 위로·응원·조언 메시지와 활동·음식 추천을 들려주는 감성 앱입니다.
> "How **are** you?"의 are를 **weather**로 치환한 언어유희에서 출발했어요.

---

## 둘러보기

랜딩페이지 : https://how-weather-u.pages.dev/

---

## 시작하기

플레이스토어에서 하우웨더유 검색 후 다운 
https://play.google.com/store/apps/details?id=com.howweatheryou.app

---


## ✨ 주요 기능

- **AI 감성 메시지** — 현재 날씨/요일/시간대에 맞춘 위로·응원·조언 메시지 (Claude AI)
- **활동·음식·운세 추천** — 날씨와 향후 예보를 반영한 맞춤 추천 ("비 올 예정이니 따끈한 국물요리 어때요?")
- **정확한 날씨** — 한국은 기상청(KMA) 공식 단기예보(대략적인 위치, 5km 격자), 해외는 OpenWeather
- **날씨 맵** — 주변 관광지의 날씨와 붐비는 정도(관광공사 집중률 예측 + 서울 실시간), 홈의 '오늘 가기 좋은 곳'
- **예보를 이겨라** — 내일 낮 최고기온이 예보보다 높을지 낮을지 맞히는 게임, 맞히면 '광고 없이 만들기' 1회
- **메시지 기록 & 북마크** — 로컬 7일 자동 보관 + 마음에 든 메시지는 클라우드에 영구 보관
- **공유 카드** — 받은 메시지를 1080×1080 감성 카드 이미지로 SNS 공유
- **알림** — 아침·점심·저녁 브리핑, 시각 직접 설정(30분 단위), 아침 알림에 퇴근길 비·눈 소식
- **홈 화면 위젯** — 작은·중간 크기 날씨 위젯
- **사용량** — 하루 횟수 제한 없음. 하루 첫 생성은 광고 없이, 이후 전면 광고. 구독하면 광고 없음

---

## 🛠️ 기술 스택

### 클라이언트 (모바일 앱)
| 분류 | 기술 |
|---|---|
| 프레임워크 | React Native + Expo SDK 54 |
| 언어 | TypeScript |
| 내비게이션 | React Navigation (Native Stack + Bottom Tabs) |
| 상태/저장 | React Hooks + AsyncStorage |
| 인증 | Supabase Auth (카카오·구글 OAuth) + 게스트(익명) |
| 위치/날씨 | expo-location(대략적인 위치) + 기상청 API / OpenWeatherMap |
| 지도 | 네이버 지도 (@mj-studio/react-native-naver-map) |
| 알림 | expo-notifications (OS AlarmManager 기반 예약) |
| 광고 | react-native-google-mobile-ads (전면 + 배너·네이티브) |
| 구독 | RevenueCat (react-native-purchases) |
| 자동 업데이트 | expo-in-app-updates |
| 이미지 공유 | react-native-view-shot + expo-sharing |
| 모니터링 | Sentry |

### 백엔드 (서버리스)
| 분류 | 기술 |
|---|---|
| BaaS | Supabase (PostgreSQL + Auth + Edge Functions) |
| 서버 로직 | Deno 기반 Edge Functions |
| AI | Anthropic Claude API (프롬프트 캐싱) |
| 보안 | Row-Level Security (RLS), API 키는 서버에만 보관 |

### 배포
- Google Play Console (Android)
- 업로드 키스토어 + Google Play App Signing

---

## 🏗️ 아키텍처

```
[React Native 앱]
      │
      │ (Supabase Auth - 카카오·구글 OAuth / 게스트)
      ▼
[Supabase Edge Functions (Deno)]
      │  ├─ generate-message / activity / food / fortune → Claude API 호출
      │  ├─ kma-proxy        → 기상청 API 대리 호출 (키는 서버에만)
      │  ├─ tour-map         → 관광공사·기상청·서울 도시데이터 → 날씨 맵 (DB 캐시)
      │  ├─ forecast-game    → 예보를 이겨라 (예측 저장·채점, pg_cron으로 저녁 채점)
      │  ├─ get-usage        → 오늘 사용량
      │  └─ delete-account   → 계정 영구 삭제 (RevenueCat 고객도 삭제)
      ▼
[PostgreSQL]  usage_log / bookmarks / profiles / forecast_guess / app_event (RLS 보호)
              tour_place / tour_region / tour_crowd / grid_weather / region_code / seoul_area (함수 전용 캐시)

[날씨]  앱 → 기상청(kma-proxy 경유, 한국) 또는 OpenWeather(해외)
[광고]  앱 → Google AdMob      [구독] 앱 → RevenueCat
```

핵심 설계 포인트:
- **API 키 보호**: Claude API 키는 Edge Function 환경변수로만 사용, 클라이언트에 노출 없음
- **비용 통제**: 남용 방지 상한(하루 50회) + 프롬프트 캐싱 + 가벼운 작업은 Haiku
- **graceful degrade**: 광고/모니터링 모듈이 없어도 앱이 정상 동작

---

## 📁 프로젝트 구조

```
src/
├── screens/      Home · Map · Messaging · History · Settings · Login · PermissionSetup
├── components/   홈 카드들 (브리핑·시간별 예보·예보 게임·오늘 가기 좋은 곳 ...)
├── hooks/        useMessage · useActivity · useFood · useFortune · useWeather · useGenerationGate
├── services/     weather · kma · tourMap · ads · notification · usage · backend ...
├── contexts/     AuthContext (카카오·구글 OAuth) · PremiumContext (RevenueCat)
├── constants/    날씨 타입·테마
├── utils/        storage (AsyncStorage)
└── lib/          supabase · sentry

android/              네이티브 코드 (위젯·네이버 지도·R8 규칙 등, 직접 수정 — prebuild 금지)
supabase/functions/   Edge Functions (Deno)
supabase/migrations/  DB 구조 (번호 순서대로 실행)
docs/                 개인정보처리방침 · 스토어 등록 자료
```

> 더 자세한 개발 가이드는 [`CLAUDE.md`](./CLAUDE.md) 참고.

---

## 🚀 빌드

```bash
npm install
npx expo install --check        # 의존성 버전 정합성 확인

# Android 빌드
cd android
./gradlew bundleRelease          # AAB (Play Store 업로드용)
./gradlew assembleRelease        # APK (직접 설치/테스트용)
```

환경변수(`.env`)는 `EXPO_PUBLIC_` 접두사로 관리하며, 민감 키(Claude API 등)는
Supabase secret으로만 보관합니다. (`.env`, `*.jks`는 git 추적 제외)

릴리스 서명 비밀번호(`MYAPP_UPLOAD_*`)는 저장소가 아니라 `~/.gradle/gradle.properties`에 둡니다.

```bash
# 점검 스크립트
node src/constants/commute.check.mjs              # 퇴근길 예보 칸 찾기
node src/hooks/useGenerationGate.check.mjs        # 광고·생성권 순서
node supabase/functions/forecast-game/logic.check.ts  # 예보 게임 채점
```

---

## 📄 개인정보처리방침

https://how-weather-u.pages.dev/privacy-policy.html

---

## 📬 문의

tosca0318@gmail.com

---

*Built with React Native, Supabase, and Claude AI.*
