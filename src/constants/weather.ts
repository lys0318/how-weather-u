export type WeatherCondition =
  | 'clear'
  | 'clouds'
  | 'rain'
  | 'drizzle'
  | 'thunderstorm'
  | 'snow'
  | 'mist'
  | 'unknown';

export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

export type Preference = 'comfort' | 'cheer' | 'advice';

export const PREFERENCE_KO: Record<Preference, string> = {
  comfort: '위로',
  cheer:   '응원',
  advice:  '조언',
};

export const PREFERENCE_EN: Record<Preference, string> = {
  comfort: 'Comfort',
  cheer:   'Cheer',
  advice:  'Advice',
};

export const PREFERENCE_EMOJI: Record<Preference, string> = {
  comfort: '💖',
  cheer:   '🔥',
  advice:  '💡',
};

export interface ForecastSlot {
  hour: number;           // KST 0~23
  condition: WeatherCondition; // 내부 enum (서버에서 언어별 라벨링)
  conditionKo: string;    // "비", "맑음" 등 (클라 표시용)
  temp: number;
  pop: number;            // 강수 확률 0~1
}

// 1시간 간격 시간별 예보 슬롯
export interface HourlySlot {
  hour: number;           // KST 0~23
  condition: WeatherCondition;
  conditionKo: string;
  temp: number;
  pop: number;            // 0~1
}

// 일별 예보 슬롯 (3~4일)
export interface DailySlot {
  date: string;           // 'YYYYMMDD'
  weekdayIdx: number;     // 0(일)~6(토)
  tempMin: number;
  tempMax: number;
  condition: WeatherCondition;
  conditionKo: string;
  pop: number;            // 0~1, 하루 중 최대
}

export interface WeatherInfo {
  condition: WeatherCondition;
  conditionKo: string;
  emoji: string;
  temp: number;
  feelsLike: number;     // 체감 온도
  tempMin: number;
  tempMax: number;
  humidity: number;      // 습도 (%)
  windSpeed: number;     // 풍속 (m/s)
  city: string;
  description: string;
  // 향후 ~12시간 예보 요약 (활동/음식 추천에 사용) — 3시간 간격 최대 4개
  forecast?: ForecastSlot[];
  // 시간별/주간 예보 (홈 화면 표시용)
  hourly?: HourlySlot[];  // 1h 간격 ~24h (한국), 3h 간격 (해외)
  daily?: DailySlot[];    // 오늘 포함 3~4일
  // ── 추가 지표 (Open-Meteo air-quality + 강수) ──────────────
  uvIndex?: number;      // 자외선 지수 (0~11+)
  pm10?: number;         // 미세먼지 PM10 (㎍/㎥)
  pm25?: number;         // 초미세먼지 PM2.5 (㎍/㎥)
  rainfall?: number;     // 1시간 강수량 (mm)
  lat?: number;          // 위도 (남반구 계절 판별용)
  lon?: number;          // 이 날씨의 경도 (예보 맞히기가 화면과 같은 곳을 묻게)
  tempYesterday?: number; // 어제 같은 시각 기온 (Open-Meteo past_days) — 어제 대비 표시
  // 어제 대비 최저·최고 차이. 절대값은 출처가 달라 어긋나므로 차이만 쓴다.
  vsYesterday?: { minDelta: number; maxDelta: number };
}

// OpenWeatherMap weather ID → 앱 내부 condition 매핑
export function getConditionFromId(weatherId: number): WeatherCondition {
  if (weatherId >= 200 && weatherId < 300) return 'thunderstorm';
  if (weatherId >= 300 && weatherId < 400) return 'drizzle';
  if (weatherId >= 500 && weatherId < 600) return 'rain';
  if (weatherId >= 600 && weatherId < 700) return 'snow';
  if (weatherId >= 700 && weatherId < 800) return 'mist';
  if (weatherId === 800) return 'clear';
  if (weatherId > 800) return 'clouds';
  return 'unknown';
}

// koAdj: '~ 날씨'처럼 문장 안에서 꾸미는 꼴
export const CONDITION_META: Record<WeatherCondition, { ko: string; koAdj: string; en: string; emoji: string }> = {
  clear: { ko: '맑음', koAdj: '맑은', en: 'Clear', emoji: '☀️' },
  clouds: { ko: '흐림', koAdj: '흐린', en: 'Cloudy', emoji: '☁️' },
  rain: { ko: '비', koAdj: '비 오는', en: 'Rain', emoji: '🌧️' },
  drizzle: { ko: '이슬비', koAdj: '이슬비 내리는', en: 'Drizzle', emoji: '🌦️' },
  thunderstorm: { ko: '천둥번개', koAdj: '천둥번개 치는', en: 'Thunderstorm', emoji: '⛈️' },
  snow: { ko: '눈', koAdj: '눈 오는', en: 'Snow', emoji: '❄️' },
  mist: { ko: '안개', koAdj: '안개 낀', en: 'Mist', emoji: '🌫️' },
  unknown: { ko: '알 수 없음', koAdj: '알 수 없는', en: 'Unknown', emoji: '🌡️' },
};

export function getTimeOfDay(hour: number): TimeOfDay {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'night';
}

export const TIME_OF_DAY_KO: Record<TimeOfDay, string> = {
  morning: '아침',
  afternoon: '오후',
  evening: '저녁',
  night: '밤',
};

export const TIME_OF_DAY_EN: Record<TimeOfDay, string> = {
  morning: 'morning',
  afternoon: 'afternoon',
  evening: 'evening',
  night: 'night',
};

export const DAY_OF_WEEK_KO = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

export const DAY_OF_WEEK_EN = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

// 홈 화면 날짜 표기용 짧은 영어 라벨
export const DAY_OF_WEEK_EN_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTH_EN_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

// ── 자외선 지수 단계 (WHO/기상청 기준) ──────────────────────
export interface Graded { level: number; ko: string; en: string }

export function uvGrade(uv: number): Graded {
  if (uv < 3)  return { level: 0, ko: '낮음', en: 'Low' };
  if (uv < 6)  return { level: 1, ko: '보통', en: 'Moderate' };
  if (uv < 8)  return { level: 2, ko: '높음', en: 'High' };
  if (uv < 11) return { level: 3, ko: '매우 높음', en: 'Very high' };
  return { level: 4, ko: '위험', en: 'Extreme' };
}

// ── 미세먼지 단계 (한국 환경부 4단계, PM10/PM2.5 중 나쁜 쪽) ──
const PM_LABELS: Graded[] = [
  { level: 0, ko: '좋음', en: 'Good' },
  { level: 1, ko: '보통', en: 'Moderate' },
  { level: 2, ko: '나쁨', en: 'Unhealthy' },
  { level: 3, ko: '매우 나쁨', en: 'Very unhealthy' },
];

function pm10Level(v: number): number {
  if (v <= 30) return 0;
  if (v <= 80) return 1;
  if (v <= 150) return 2;
  return 3;
}
function pm25Level(v: number): number {
  if (v <= 15) return 0;
  if (v <= 35) return 1;
  if (v <= 75) return 2;
  return 3;
}

/** PM10/PM2.5 중 더 나쁜 등급을 반환. 둘 다 없으면 null. */
export function airQualityGrade(pm10?: number, pm25?: number): Graded | null {
  const levels: number[] = [];
  if (typeof pm10 === 'number') levels.push(pm10Level(pm10));
  if (typeof pm25 === 'number') levels.push(pm25Level(pm25));
  if (levels.length === 0) return null;
  return PM_LABELS[Math.max(...levels)];
}

// ── 생활지수 헬퍼 ────────────────────────────────────────────

export interface UmbrellaInfo {
  needed: boolean;
  raining: boolean;       // 지금 비(snow면 눈)가 오는 중
  snow: boolean;          // 비가 아니라 눈
  hoursUntil: number | null; // 비까지 남은 시간 (0=곧, null=불필요)
  pop: number;            // 해당 시점 강수 확률 0~1
}

/** 비가 아니라 눈으로 안내할 시간대 — 눈 예보거나, 영하인데 강수확률만 있는 경우 */
export function isSnowSlot(s: { condition: WeatherCondition; temp: number }): boolean {
  return s.condition === 'snow' || (s.temp <= 0 && !['rain', 'drizzle', 'thunderstorm'].includes(s.condition));
}

/**
 * 아침 알림에 붙일 '퇴근길' 예보 칸 — 다음 아침 알림이 나가는 날의 퇴근 시각 슬롯.
 * 슬롯엔 시(hour)만 있어 '지금 시각부터 몇 시간 뒤'로 찾는다. 예보(~24h) 밖이면 null.
 * 3시간 간격(해외)이면 1시간 안쪽의 가장 가까운 칸.
 */
type HM = { hour: number; minute: number };
export function commuteSlot<T extends { hour: number }>(slots: T[], now: HM, morning: HM, commute: HM): T | null {
  const min = (t: HM) => t.hour * 60 + t.minute;
  const toMorning = (min(morning) - min(now) + 1440) % 1440 || 1440; // 지금이 알림 시각이면 다음 날 것
  const toCommute = toMorning + ((min(commute) - min(morning) + 1440) % 1440);
  const target = Math.floor((toCommute + now.minute) / 60); // now.hour 기준 몇 시간 뒤 칸
  if (target > 23) return null;
  let best: T | null = null;
  let bestGap = 2;
  for (const s of slots) {
    const gap = Math.abs((s.hour - now.hour + 24) % 24 - target);
    if (gap < bestGap) { best = s; bestGap = gap; }
  }
  return best;
}

/** 비·눈 소식으로 칠 칸인지 — 우산 판정(computeUmbrella)과 같은 기준 */
export function isWetSlot(s: { condition: WeatherCondition; pop: number }): boolean {
  return ['rain', 'drizzle', 'thunderstorm', 'snow'].includes(s.condition) || s.pop >= 0.3;
}

/** 우산 필요 여부 — 지금 비·눈/향후 12시간 예보 기반 (hourly 1h 우선, forecast 폴백) */
export function computeUmbrella(weather: WeatherInfo, currentHour: number): UmbrellaInfo {
  // 1) 지금 비·눈이 오는 중
  if (['rain', 'drizzle', 'thunderstorm', 'snow'].includes(weather.condition)) {
    return { needed: true, raining: true, snow: weather.condition === 'snow', hoursUntil: 0, pop: 1 };
  }
  // 2) 향후 예보 스캔 — 1시간 간격(hourly) 우선, 없으면 3시간(forecast)
  // 최소 12시간, 그리고 오늘 끝(23시)까지는 본다. 12시간만 보면 새벽에 열었을 때
  // 저녁 비를 놓치고 '하루 종일 맑음'이라고만 하던 문제가 있었다 (04시 → 16시까지만 확인).
  const horizon = Math.max(12, 23 - currentHour);
  const slots = (weather.hourly?.length ? weather.hourly : weather.forecast) ?? [];
  for (const slot of slots) {
    let h = slot.hour - currentHour;
    if (h < 0) h += 24;
    if (h > horizon) break; // 그 너머는 우산 알림 의미 없음 (슬롯은 시간순)
    const wet = ['rain', 'drizzle', 'thunderstorm', 'snow'].includes(slot.condition);
    if (wet || slot.pop >= 0.3) {
      return { needed: true, raining: false, snow: isSnowSlot(slot), hoursUntil: h, pop: slot.pop };
    }
  }
  return { needed: false, raining: false, snow: false, hoursUntil: null, pop: 0 };
}

/** 빨래 지수 0~2 (0=좋음, 1=보통, 2=나쁨). reason = i18n 키(life.l*) */
export type LaundryReason = 'rainSnow' | 'humid' | 'good';
export function laundryIndex(weather: WeatherInfo): { level: number; reason: LaundryReason } {
  const rain = ['rain', 'drizzle', 'thunderstorm', 'snow'].includes(weather.condition);
  if (rain) return { level: 2, reason: 'rainSnow' };
  if (weather.humidity > 75) return { level: 1, reason: 'humid' };
  return { level: 0, reason: 'good' };
}

/** 마스크 필요도 0~2 (미세먼지 기반). reason = i18n 키(life.m*) */
export type MaskReason = 'must' | 'rec' | 'no' | 'nodata';
export function maskIndex(weather: WeatherInfo): { level: number; reason: MaskReason } {
  const aq = airQualityGrade(weather.pm10, weather.pm25);
  if (!aq) return { level: 0, reason: 'nodata' };
  if (aq.level >= 3) return { level: 2, reason: 'must' };
  if (aq.level >= 2) return { level: 1, reason: 'rec' };
  return { level: 0, reason: 'no' };
}

// ── 옷차림 추천 (기상청 체감온도 기준, 8단계) ─────────────────
export interface Outfit {
  emoji: string;
  /** phrase: 문장 속에 넣을 때 쓰는 말 ('더움가'가 되지 않게 — '더운 날씨가') */
  ko: { name: string; phrase: string; desc: string; items: string[] };
  en: { name: string; desc: string; items: string[] };
}

// 더운 쪽(0) → 추운 쪽(끝) 순. 각 구간 minTemp 이상이면 매칭.
const OUTFIT_TABLE: { min: number; outfit: Outfit }[] = [
  { min: 28, outfit: { emoji: '🥵',
    ko: { name: '무더위', phrase: '무더위', desc: '가볍고 통풍 좋은 옷이 좋아요', items: ['민소매', '반팔', '반바지', '린넨'] },
    en: { name: 'Sweltering', desc: 'Light, breezy clothes are best', items: ['Tank top', 'Tee', 'Shorts', 'Linen'] } } },
  { min: 23, outfit: { emoji: '👕',
    ko: { name: '더움', phrase: '더운 날씨', desc: '가볍게 입기 좋은 날이에요', items: ['반팔', '얇은 셔츠', '반바지', '면바지'] },
    en: { name: 'Warm', desc: 'A good day to dress light', items: ['Tee', 'Light shirt', 'Shorts', 'Chinos'] } } },
  { min: 20, outfit: { emoji: '🧣',
    ko: { name: '따뜻', phrase: '따뜻한 날씨', desc: '얇은 겉옷 하나면 충분해요', items: ['긴팔', '얇은 가디건', '면바지', '청바지'] },
    en: { name: 'Mild', desc: 'A light layer is enough', items: ['Long sleeve', 'Cardigan', 'Chinos', 'Jeans'] } } },
  { min: 17, outfit: { emoji: '🧶',
    ko: { name: '선선', phrase: '선선한 날씨', desc: '살짝 도톰하게 입어요', items: ['니트', '맨투맨', '가디건', '청바지'] },
    en: { name: 'Cool', desc: 'Go a little cozy', items: ['Knit', 'Sweatshirt', 'Cardigan', 'Jeans'] } } },
  { min: 12, outfit: { emoji: '🧥',
    ko: { name: '쌀쌀', phrase: '쌀쌀한 날씨', desc: '겉옷을 꼭 챙기세요', items: ['자켓', '야상', '후드', '청바지'] },
    en: { name: 'Chilly', desc: 'Bring a jacket', items: ['Jacket', 'Field coat', 'Hoodie', 'Jeans'] } } },
  { min: 9, outfit: { emoji: '🧥',
    ko: { name: '추움', phrase: '추운 날씨', desc: '두툼한 겉옷이 필요해요', items: ['코트', '트렌치', '니트', '청바지'] },
    en: { name: 'Cold', desc: 'A warm coat is needed', items: ['Coat', 'Trench', 'Knit', 'Jeans'] } } },
  { min: 5, outfit: { emoji: '🧣',
    ko: { name: '꽤 추움', phrase: '꽤 추운 날씨', desc: '단단히 챙겨 입어요', items: ['두꺼운 코트', '히트텍', '목도리', '기모'] },
    en: { name: 'Very cold', desc: 'Layer up well', items: ['Heavy coat', 'Thermal', 'Scarf', 'Fleece'] } } },
  { min: -100, outfit: { emoji: '🥶',
    ko: { name: '매우 추움', phrase: '매서운 추위', desc: '꽁꽁 싸매고 나가세요', items: ['패딩', '목도리', '장갑', '기모'] },
    en: { name: 'Freezing', desc: 'Bundle up tight', items: ['Puffer', 'Scarf', 'Gloves', 'Fleece'] } } },
];

/** 체감/기온(℃) → 옷차림 추천 */
export function outfitFor(tempC: number): Outfit {
  for (const entry of OUTFIT_TABLE) {
    if (tempC >= entry.min) return entry.outfit;
  }
  return OUTFIT_TABLE[OUTFIT_TABLE.length - 1].outfit;
}

// ── 스포츠 지수 (야외 운동 적합도) ──────────────────────────
export type SportKey = 'cycling' | 'running' | 'basketball' | 'soccer' | 'hiking';
export const SPORT_KEYS: SportKey[] = ['cycling', 'running', 'basketball', 'soccer', 'hiking'];
export const SPORT_EMOJI: Record<SportKey, string> = {
  cycling: '🚴', running: '🏃', basketball: '🏀', soccer: '⚽', hiking: '🥾',
};

export type SportReason =
  | 'good' | 'rain' | 'thunder' | 'snow' | 'hot' | 'cold' | 'wind' | 'dust' | 'uv';
export interface SportEval { level: 0 | 1 | 2; reason: SportReason }

// 한 종목 평가 — 여러 악조건 후보 중 가장 나쁜 것을 채택(동점이면 우선순위 먼저).
function evalSport(sport: SportKey, w: WeatherInfo): SportEval {
  const cands: SportEval[] = [{ level: 0, reason: 'good' }];
  const c = w.condition;
  if (c === 'thunderstorm') cands.push({ level: 2, reason: 'thunder' });
  if (c === 'snow') cands.push({ level: 2, reason: 'snow' });
  if (c === 'rain' || c === 'drizzle' || (w.rainfall ?? 0) > 0)
    cands.push({ level: 2, reason: 'rain' });

  const aq = airQualityGrade(w.pm10, w.pm25);
  if (aq) {
    if (aq.level >= 3) cands.push({ level: 2, reason: 'dust' });
    else if (aq.level >= 2) cands.push({ level: 1, reason: 'dust' });
  }

  const f = w.feelsLike;
  if (f >= 32) cands.push({ level: 2, reason: 'hot' });
  else if (f >= 29) cands.push({ level: 1, reason: 'hot' });
  if (f <= -1) cands.push({ level: 2, reason: 'cold' });
  else if (f <= 3) cands.push({ level: 1, reason: 'cold' });

  // 바람: 자전거가 가장 민감. m/s 기준.
  const windBad = sport === 'cycling' ? 9 : 11;
  const windOk = sport === 'cycling' ? 6 : 8;
  if (w.windSpeed >= windBad) cands.push({ level: 2, reason: 'wind' });
  else if (w.windSpeed >= windOk) cands.push({ level: 1, reason: 'wind' });

  if (w.uvIndex !== undefined && uvGrade(w.uvIndex).level >= 4)
    cands.push({ level: 1, reason: 'uv' });

  // 가장 나쁜 레벨 채택. reduce는 strict > 라 동점 시 먼저 push된 후보(우선순위) 유지.
  return cands.reduce((a, b) => (b.level > a.level ? b : a));
}

/** 5개 야외 종목별 적합도 (좋음0 / 보통1 / 나쁨2) */
export function sportsIndex(w: WeatherInfo): Record<SportKey, SportEval> {
  const out = {} as Record<SportKey, SportEval>;
  for (const k of SPORT_KEYS) out[k] = evalSport(k, w);
  return out;
}

// ── 오늘의 브리핑 판정 (문구 조립은 services/brief.ts) ───────

/** 오늘 남은 시간대의 시간별 슬롯 (현재 시각 포함, 자정 넘어가면 제외) */
export function todaySlots(weather: WeatherInfo, currentHour: number): HourlySlot[] {
  return (weather.hourly ?? []).filter((s) => {
    const offset = (s.hour - currentHour + 24) % 24;
    return currentHour + offset <= 23;
  });
}

/** 자정을 넘긴(=내일) 시간별 슬롯 — 저녁에 받은 hourly는 내일 오후쯤까지 담고 있음 */
export function tomorrowSlots(weather: WeatherInfo, currentHour: number): HourlySlot[] {
  return (weather.hourly ?? []).filter((s) => currentHour + ((s.hour - currentHour + 24) % 24) > 23);
}

/** daily에서 내일(기기 날짜 기준) 항목 */
export function findTomorrow(weather: WeatherInfo, now: Date): DailySlot | undefined {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const key = `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}`;
  return weather.daily?.find((d) => d.date === key);
}

export type DayPartKey = 'morning' | 'afternoon' | 'night';
const DAY_PARTS: { key: DayPartKey; hour: number }[] = [
  { key: 'morning', hour: 8 },
  { key: 'afternoon', hour: 14 },
  { key: 'night', hour: 21 },
];

/**
 * 아침/낮/밤 대표 기온. 이미 지난 시간대는 빼서 "남은 하루"만 알려줌.
 * 해외는 예보가 3시간 간격이라 최대 3시간 오차까지 대표값으로 인정.
 */
export function pickDayParts(
  weather: WeatherInfo,
  currentHour: number,
): { key: DayPartKey; temp: number }[] {
  const slots = todaySlots(weather, currentHour);
  const out: { key: DayPartKey; temp: number }[] = [];
  for (const part of DAY_PARTS) {
    if (part.hour < currentHour) continue; // 이미 지난 시간대
    let best: HourlySlot | null = null;
    let bestDist = Infinity;
    for (const s of slots) {
      const d = Math.abs(s.hour - part.hour);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    if (best && bestDist <= 3) out.push({ key: part.key, temp: best.temp });
  }
  return out;
}

/** 시간대별 대표 슬롯 — 브리핑에서 "아침 8시 22°"처럼 시각까지 말할 때 사용 */
export function pickDayPartSlots(
  weather: WeatherInfo,
  currentHour: number,
): { key: DayPartKey; hour: number; temp: number }[] {
  const slots = todaySlots(weather, currentHour);
  const out: { key: DayPartKey; hour: number; temp: number }[] = [];
  for (const part of DAY_PARTS) {
    if (part.hour < currentHour) continue;
    let best: HourlySlot | null = null;
    let bestDist = Infinity;
    for (const s of slots) {
      const d = Math.abs(s.hour - part.hour);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    if (best && bestDist <= 3) out.push({ key: part.key, hour: best.hour, temp: best.temp });
  }
  return out;
}

/** 하루 전반의 하늘 상태 — 시간별 예보에서 가장 잦은 컨디션 */
export function dominantCondition(
  weather: WeatherInfo,
  currentHour: number,
): { condition: WeatherCondition; ratio: number } {
  const slots = todaySlots(weather, currentHour);
  if (slots.length === 0) return { condition: weather.condition, ratio: 1 };
  const count = new Map<WeatherCondition, number>();
  for (const s of slots) count.set(s.condition, (count.get(s.condition) ?? 0) + 1);
  let top: WeatherCondition = weather.condition;
  let max = 0;
  for (const [c, n] of count) {
    if (n > max) {
      max = n;
      top = c;
    }
  }
  return { condition: top, ratio: max / slots.length };
}

/** 습도 체감 단계 — 0 건조 / 1 쾌적 / 2 다소습함 / 3 매우습함 */
export function humidityLevel(humidity: number): 0 | 1 | 2 | 3 {
  if (humidity < 30) return 0;
  if (humidity < 60) return 1;
  if (humidity < 80) return 2;
  return 3;
}

/** 하루 기온 폭이 큰지 (일교차 주의) */
export function isWideTempRange(weather: WeatherInfo): boolean {
  return weather.tempMax - weather.tempMin >= 10;
}

export type AlertKey = 'uv' | 'dust' | 'wind';

/** 임계를 넘은 주의 항목만. 평범한 날엔 빈 배열(노이즈 방지). */
export function collectAlerts(weather: WeatherInfo): AlertKey[] {
  const out: AlertKey[] = [];
  if (weather.uvIndex !== undefined && uvGrade(weather.uvIndex).level >= 2) out.push('uv');
  const aq = airQualityGrade(weather.pm10, weather.pm25);
  if (aq && aq.level >= 2) out.push('dust');
  if (weather.windSpeed >= 8) out.push('wind');
  return out;
}

// 생성 시 개인화 입력 (스펙 A)
export type Place = 'indoor' | 'outdoor' | 'random';
export type Social = 'solo' | 'group';
export type Cuisine = 'korean' | 'japanese' | 'chinese' | 'western';

export interface GenPrefs {
  place: Place;
  social: Social;
  cuisine: Cuisine;
}

export const DEFAULT_GEN_PREFS: GenPrefs = {
  place: 'random',
  social: 'solo',
  cuisine: 'korean',
};

// 메시지(하늘 편지) 말투 — 기본은 지금의 존댓말 편지. 마지막에 고른 것을 기억한다 (1.9.0~)
export type MessageStyle = 'default' | 'friend' | 'poet' | 'playful' | 'short';
export const MESSAGE_STYLES: MessageStyle[] = ['default', 'friend', 'poet', 'playful', 'short'];

export interface MsgInputs {
  mood?: string;
  situation?: string;
  style?: MessageStyle;
}
