# 하우웨더유 — Play Store 등록 자료 (v1.9.3)

## 앱 정보
- **패키지명**: com.howweatheryou.app
- **버전**: 1.9.3 (versionCode 86)
- **카테고리**: 날씨 (Weather)
- **콘텐츠 등급**: 만 3세 이상 (전체 이용가)
- **언어**: 한국어 (메인) + 영어 (en-US)
- **광고**: 포함 (AdMob 배너 + 네이티브 + 전면) / 인앱 상품: 광고 제거 월 구독
- **스크린샷**: `store-shots/play-1.9.3/` 1~7번 순서대로 (`python store-shots/make_play_shots.py`로 다시 만듦, git 제외)

글자 수는 앱 이름 30, 짧은 설명 80, 자세한 설명 4000자까지. 고친 뒤 확인: `node docs/store-listing.check.mjs`

---

## 한국어 (ko-KR)

### 앱 이름

```
하우웨더유 - 감성 날씨, 옷차림, 미세먼지, 위젯
```

### 짧은 설명

```
기상청 예보, 기온별 옷차림, 미세먼지, 비 소식을 한눈에. 날씨에 맞춰 AI가 위로와 응원을 건네는 감성 날씨 앱
```

### 자세한 설명

```
🌤️ 오늘 날씨를 다정하게 읽어드려요

하우웨더유(How Weather You)는 오늘 날씨와 옷차림을 한눈에 보여주고, 그 날씨에 어울리는 편지 한 통을 AI가 써주는 감성 날씨 앱이에요.


📍 오늘 날씨, 한 화면에

· 한국은 기상청 단기예보, 해외는 OpenWeather 날씨
· 시간별 예보와 앞으로 며칠 예보
· 체감온도 · 습도 · 바람 · 자외선 · 미세먼지 · 강수량
· "어제 이맘때보다 5° 높아요"처럼 바로 와닿는 비교
· 집, 회사, 부모님 댁까지 관심 지역 최대 5곳
맑음, 노을, 비, 별이 뜬 밤까지 화면 속 하늘도 지금 날씨를 따라 바뀌어요.


🧺 오늘 뭐 입지?

· 아침 · 낮 · 저녁 기온별 옷차림 추천
· 빨래 · 우산 · 마스크 생활지수
· 자전거 · 러닝 · 농구 · 축구 · 등산 스포츠 지수


💌 날씨가 건네는 편지

날씨와 요일, 시간을 읽고 AI가 짧은 편지를 써요.
· 위로, 응원, 조언 중에서 고르고
· 다정한 친구, 감성 시인, 유쾌한 친구, 짧은 한마디로 말투도 바꿔보세요
· 마음에 든 편지는 예쁜 카드로 공유할 수 있어요
메시지 탭에서는 오늘의 활동, 음식, 운세도 날씨에 맞춰 추천해드려요.


🗺️ 어디 갈까? 날씨 지도 (한국)

· 주변 명소의 날씨와 한산 · 보통 · 붐빔을 지도에서 한 번에
· 오늘, 내일, 주말을 골라 미리 보기
· 서울 주요 장소는 실시간 혼잡도로
· 비 오거나 덥고 추운 날엔 실내 위주로 추천
· 가고 싶은 곳은 찜해두고 길찾기까지


🎯 예보를 이겨라 (한국)

내일 낮 최고기온이 예보보다 높을까요, 낮을까요? 하나만 고르면 다음 날 저녁에 결과가 나와요. 맞히면 '광고 없이 만들기' 1회를 드려요.


🏠 홈 화면 위젯

앱을 열지 않아도 지금 기온과 최저 · 최고기온을 볼 수 있어요. 소형(2×2)과 중형(4×2) 중에 고르세요. 중형에는 오늘의 한마디나 날씨 브리핑도 함께 나와요.


🔔 필요한 시간에만 알림

· 아침 · 점심 · 저녁을 따로 켜고 끄고, 시각도 30분 단위로 조절
· 퇴근길에 비나 눈 소식이 있으면 아침 알림에서 미리 알려드려요


💰 무료로 쓰세요

· 하루 첫 편지나 추천은 광고 없이 바로
· 그다음부터는 짧은 광고를 보고 계속 받을 수 있어요
· 광고 없이 쓰고 싶다면 월 구독(₩1,900)으로 모든 광고를 없앨 수 있어요


📜 편지 보관

로그인하면 받은 편지가 폰에 7일간 보관되고, 북마크한 편지는 계속 남아요. 게스트로 둘러볼 때는 저장되지 않아요.


🔒 개인정보

· 위치는 오차 1~2km의 대략적인 위치만 사용하고, 서버에 위치 기록을 남기지 않아요. ('예보를 이겨라'에 참여하면 채점이 끝날 때까지만 약 5km 격자 번호를 보관해요.)
· 위치 권한을 주지 않아도 지역을 직접 골라 쓸 수 있어요.
· 앱의 [설정 → 계정 탈퇴]에서 계정과 데이터를 바로 삭제할 수 있어요.
· 개인정보처리방침: https://how-weather-u.pages.dev/privacy-policy.html


📌 안내

· 편지 · 활동 · 음식 · 운세는 Anthropic의 Claude AI가 만들어요.
· 데이터 출처: 기상청 · 한국관광공사(공공데이터포털 data.go.kr), 서울 열린데이터광장(data.seoul.go.kr), OpenWeather, Open-Meteo
· 하우웨더유는 개인이 만든 앱이며, 기상청을 비롯한 정부 · 공공기관과 관련이 없어요.
· 의료 · 심리 상담을 대신하지 않아요. 힘든 마음이 오래간다면 꼭 전문가와 이야기해보세요.

문의 · 제안: tosca0318@gmail.com

오늘 하루도 수고 많으셨어요. 🌤️
```

---

## English (en-US)

### App name

```
How Weather You: What to Wear
```

### Short description

```
Forecast, what to wear, air quality & widgets, plus a kind AI note for your day
```

### Full description

```
🌤️ Today's weather, told kindly

How Weather You shows today's weather and what to wear at a glance, then an AI writes you a short letter to match the sky outside.


📍 Your weather on one screen

· KMA short-term forecasts in Korea, OpenWeather everywhere else
· Hourly forecast and the days ahead
· Feels-like, humidity, wind, UV, fine dust and rainfall
· Easy comparisons, like "5° warmer than this time yesterday"
· Save up to 5 regions in Korea, such as home or work
The sky in the app changes with the weather too: sun, sunset, rain or a starry night.


🧺 What to wear today?

· Outfit tips for morning, afternoon and evening temperatures
· Laundry, umbrella and mask indexes
· Sports index for cycling, running, basketball, soccer and hiking


💌 A letter from the weather

The AI reads the weather, the day and the time, then writes you a short letter.
· Choose comfort, cheer or advice
· Change the voice: warm friend, poet, playful friend or just a short line
· Share the ones you like as a card
The Messages tab also suggests an activity, a meal and a fortune to suit the weather.


🗺️ Weather map (Korea only)

· See the weather and how busy nearby sights are: quiet, moderate or crowded
· Check today, tomorrow or the weekend
· Live crowd levels for major spots in Seoul
· Indoor picks on rainy, very hot or very cold days
· Save places you like and get directions


🎯 Beat the forecast (Korea only)

Will tomorrow's daytime high be above or below the forecast? Pick one and see the result the next evening. Get it right and your next creation is ad-free.


🏠 Home screen widgets

See the temperature and the day's low and high without opening the app. Choose small (2×2) or medium (4×2). The medium one also shows today's line or a weather brief.


🔔 Alerts when you want them

· Turn morning, lunch and evening on or off, and set each time in 30-minute steps
· If rain or snow is coming on your way home, the morning alert tells you ahead


💰 Free to use

· Your first letter or suggestion each day has no ad
· After that, watch a short ad to get more
· Prefer no ads? A monthly subscription removes them all


📜 Keeping your letters

Sign in and your letters stay on your phone for 7 days. Bookmarked ones stay for good. Nothing is saved while you browse as a guest.


🔒 Privacy

· Only your approximate location (within 1–2 km) is used, and no location history is kept on our server. (If you play Beat the forecast, a grid number covering about 5 km is kept until your guess is scored.)
· Delete your account and data any time in Settings → Delete account.
· Privacy policy: https://how-weather-u.pages.dev/privacy-policy.html


📌 Good to know

· Letters, activities, meals and fortunes are written by Anthropic's Claude AI.
· Data sources: Korea Meteorological Administration and Korea Tourism Organization (data.go.kr), Seoul Open Data Plaza (data.seoul.go.kr), OpenWeather, Open-Meteo
· This app is made by an individual developer and is not affiliated with any government agency.
· It does not replace medical or psychological care.

Questions and ideas: tosca0318@gmail.com
```

---

## 주변에 보낼 소개 글

스토어 링크: https://play.google.com/store/apps/details?id=com.howweatheryou.app

카톡용:

```
나 날씨 앱 만들었어 🌤️ 이름은 하우웨더유!
오늘 뭐 입을지 알려주고, 날씨에 맞춰서 짧은 편지도 써줘. 한산한 데 찾아주는 지도도 있어.
무료니까 한번 써보고 불편한 거 있으면 편하게 말해줘!
(안드로이드만 돼)
https://play.google.com/store/apps/details?id=com.howweatheryou.app
```

커뮤니티 · SNS용:

```
혼자 만든 날씨 앱 '하우웨더유'를 소개합니다.
"How are you?"의 are를 weather로 바꾼 이름이에요. 날씨로 안부를 묻는 앱을 만들고 싶었어요.

· 기상청 예보와 기온별 옷차림
· 날씨에 맞춰 AI가 써주는 위로 · 응원 편지
· 근처에서 한산한 곳을 찾아주는 날씨 지도
· 내일 기온이 예보보다 높을지 낮을지 맞히는 작은 게임

안드로이드에서 무료로 쓸 수 있고, 광고가 들어 있어요. 써보시고 아쉬운 점을 알려주시면 고치는 데 큰 도움이 됩니다.
https://play.google.com/store/apps/details?id=com.howweatheryou.app
```

---

## 데이터 안전 신고 (Play Console)

| 데이터 | 수집 | 공유 | 목적 | 선택 가능 |
|---|---|---|---|---|
| 이메일 주소 | ✅ | ❌ | 계정 식별 | 필수 |
| 이름 | ✅ | ❌ | 표시 | 필수 |
| 대략적인 위치 | ✅ | ❌ | 날씨 조회·장소 추천 (저장 X, 예보를 이겨라 참여 시 채점까지 5km 격자 보관) | 선택 |
| 앱 활동 (사용 횟수) | ✅ | ❌ | 남용 방지 | 필수 |
| 광고 ID | ✅ | ✅ (AdMob) | 광고 표시 | 필수 |

- 광고: AdMob **배너 + 네이티브 + 전면** — 모두 광고 ID(Advertising ID) 사용. 수집 항목 변동 없음(기존과 동일).
- 1.8.10부터 **대략적인 위치**만 사용. 단, 정확한 위치를 쓰는 이전 버전이 어느 트랙에든 남아 있는 동안은 **"정확한 위치"도 함께** 신고.
- 전체 암호화: ✅ HTTPS / 삭제 요청: ✅ 앱 내 [계정 탈퇴]
