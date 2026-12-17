import AsyncStorage from '@react-native-async-storage/async-storage';
import { GeneratedMessage } from '../services/message';
import { GenPrefs, DEFAULT_GEN_PREFS, WeatherInfo, MessageStyle, MESSAGE_STYLES } from '../constants/weather';
import * as Location from 'expo-location';
import { ActivePlace, FavPlace, GpsCoords, SavedRegion, UsableCoords, pickCoords } from '../constants/place';

// 키 상수
const KEYS = {
  ONBOARDED: 'hasOnboarded',
  PREFERENCE: 'preference',
  INTERVAL_HOURS: 'intervalHours',
  DO_NOT_DISTURB_ENABLED: 'dndEnabled',
  DO_NOT_DISTURB_START: 'dndStart', // 방해금지 시작 시각 (0~23)
  DO_NOT_DISTURB_END: 'dndEnd',     // 방해금지 종료 시각 (0~23)
  MESSAGES: 'messages',                           // 메시지 기록 (계정별, 1.9.1~)
  BOOKMARKS: 'bookmarks',                         // 안 쓰는 옛 키 — 남아 있으면 지운다
  NOTIFICATIONS_ENABLED: 'notificationsEnabled', // 푸시 알림 켬/끔
  NOTIF_SLOTS: 'notifSlots',                     // 받을 시간대 (아침/점심/저녁)
  NOTIF_TIMES: 'notifTimes',                     // 사용자가 바꾼 알림 시각 (아침·저녁=퇴근)
  GUIDE_DISMISSED: 'guideDismissedDate',         // 사용 안내 '오늘 하루 안 보기' 날짜
  GEN_PREFS: 'genPrefs',                          // 생성 시 칩 선택 기본값 (실내외/혼자같이/요리종류)
  PROFILE_PROMPTED: 'profilePrompted',            // 로그인 후 프로필 작성 1회 유도 여부
  WIDGET_MSG: 'widgetMsgChoice',                  // 홈위젯에 표시할 메시지 선택 (계정별, 1.9.1~)
  WIDGET_WEATHER: 'widgetWeather',                // 위젯 즉시 갱신용 마지막 날씨 캐시
  LAST_COORDS: 'lastCoords',                      // 위젯 백그라운드 갱신용 마지막 좌표
  GEN_COUNT: 'genCount',                          // 누적 생성 횟수 (인앱 리뷰 트리거)
  REVIEW_PROMPTED: 'reviewPrompted',              // 인앱 리뷰 노출 완료 여부
  TODAY_PICK: 'todayPick',                        // 홈 '오늘 가기 좋은 곳' 마지막 추천 (서버 응답 전에 먼저 보여주기용)
  GAME_SEEN: 'gameSeenResult',                    // '예보를 이겨라' 축하 창을 본 마지막 날짜 (계정별, 1.9.1~)
  REGIONS: 'savedRegions',                        // 관심 지역 (계정별 — `${KEY}:${userId}`)
  ACTIVE_PLACE: 'activePlace',                    // 고른 지역: 현재 위치 or 저장한 지역 (계정별)
  FAVS: 'favPlaces',                              // 찜한 장소 (계정별)
  MSG_STYLE: 'msgStyle',                          // 마지막에 고른 메시지 말투 (계정 무관)
  LOC_PERM: 'locPermGranted',                     // 앱에서 마지막으로 확인한 위치 권한 ('1'/'0') — 백그라운드 대체값
} as const;

// ─── 로그인 후 프로필 작성 유도 (1회) ───────────────────────
export async function isProfilePrompted(userId: string): Promise<boolean> {
  return (await AsyncStorage.getItem(`${KEYS.PROFILE_PROMPTED}:${userId}`)) === '1';
}
export async function setProfilePrompted(userId: string): Promise<void> {
  await AsyncStorage.setItem(`${KEYS.PROFILE_PROMPTED}:${userId}`, '1').catch(() => {});
}

// ─── 사용 안내 모달: 오늘 하루 안 보기 ───────────────────────
function kstTodayStr(): string {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10); // YYYY-MM-DD (KST)
}
export async function isGuideDismissedToday(): Promise<boolean> {
  const v = await AsyncStorage.getItem(KEYS.GUIDE_DISMISSED);
  return v === kstTodayStr();
}
export async function dismissGuideToday(): Promise<void> {
  await AsyncStorage.setItem(KEYS.GUIDE_DISMISSED, kstTodayStr());
}

// ─── 알림 활성화 (사용자 의도) ───────────────────────────
// 기본값 false: 사용자가 설정에서 직접 켜야 알림이 옴.
export async function getNotificationsEnabled(): Promise<boolean> {
  const v = await AsyncStorage.getItem(KEYS.NOTIFICATIONS_ENABLED);
  return v === 'true';
}
export async function setNotificationsEnabled(value: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.NOTIFICATIONS_ENABLED, value ? 'true' : 'false');
}
// 알림 on/off가 한 번이라도 지정된 적 있는지(첫 허용 자동 활성화 판단용)
export async function isNotificationsEnabledSet(): Promise<boolean> {
  return (await AsyncStorage.getItem(KEYS.NOTIFICATIONS_ENABLED)) !== null;
}

// ─── 알림 시간대 선택 (아침/점심/저녁) ───────────────────
export type NotifSlot = 'morning' | 'lunch' | 'evening';
const DEFAULT_SLOTS: NotifSlot[] = ['morning', 'lunch', 'evening'];

export async function getNotifSlots(): Promise<NotifSlot[]> {
  const v = await AsyncStorage.getItem(KEYS.NOTIF_SLOTS);
  if (!v) return DEFAULT_SLOTS; // 처음 켤 때 기본은 셋 다
  try {
    const arr = JSON.parse(v) as NotifSlot[];
    const valid = arr.filter((s) => s === 'morning' || s === 'lunch' || s === 'evening');
    return valid;
  } catch {
    return DEFAULT_SLOTS;
  }
}
export async function setNotifSlots(slots: NotifSlot[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.NOTIF_SLOTS, JSON.stringify(slots));
}

// 시간대별 알림 시각 — 바꾼 것만 저장, 나머지는 기본값(notification.ts의 SLOT_CONFIG)
export type SlotTime = { hour: number; minute: number };
export async function getNotifTimes(): Promise<Partial<Record<NotifSlot, SlotTime>>> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(KEYS.NOTIF_TIMES)) ?? '{}');
    const out: Partial<Record<NotifSlot, SlotTime>> = {};
    for (const s of DEFAULT_SLOTS) {
      const t = v?.[s];
      if (Number.isInteger(t?.hour) && t.hour >= 0 && t.hour <= 23 && (t.minute === 0 || t.minute === 30)) {
        out[s] = { hour: t.hour, minute: t.minute };
      }
    }
    return out;
  } catch {
    return {};
  }
}
export async function setNotifTime(slot: NotifSlot, time: SlotTime): Promise<void> {
  const cur = await getNotifTimes();
  await AsyncStorage.setItem(KEYS.NOTIF_TIMES, JSON.stringify({ ...cur, [slot]: time }));
}

// ─── 온보딩 ────────────────────────────────────────────
export async function getHasOnboarded(): Promise<boolean> {
  const v = await AsyncStorage.getItem(KEYS.ONBOARDED);
  return v === 'true';
}
export async function setHasOnboarded(value: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.ONBOARDED, value ? 'true' : 'false');
}

// ─── 취향 ──────────────────────────────────────────────
export async function getPreference(): Promise<'comfort' | 'cheer'> {
  const v = await AsyncStorage.getItem(KEYS.PREFERENCE);
  return v === 'cheer' ? 'cheer' : 'comfort';
}
export async function setPreference(value: 'comfort' | 'cheer'): Promise<void> {
  await AsyncStorage.setItem(KEYS.PREFERENCE, value);
}

// ─── 알림 주기 ─────────────────────────────────────────
export async function getIntervalHours(): Promise<1 | 2 | 3> {
  const v = await AsyncStorage.getItem(KEYS.INTERVAL_HOURS);
  const n = Number(v);
  if (n === 1 || n === 2 || n === 3) return n;
  return 2; // 기본값
}
export async function setIntervalHours(value: 1 | 2 | 3): Promise<void> {
  await AsyncStorage.setItem(KEYS.INTERVAL_HOURS, String(value));
}

// ─── 방해금지 시간대 ────────────────────────────────────
export async function getDndEnabled(): Promise<boolean> {
  const v = await AsyncStorage.getItem(KEYS.DO_NOT_DISTURB_ENABLED);
  return v !== 'false'; // 기본값 true
}
export async function setDndEnabled(value: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.DO_NOT_DISTURB_ENABLED, value ? 'true' : 'false');
}

export async function getDndRange(): Promise<{ enabled: boolean; start: number; end: number }> {
  const [enabled, s, e] = await Promise.all([
    AsyncStorage.getItem(KEYS.DO_NOT_DISTURB_ENABLED),
    AsyncStorage.getItem(KEYS.DO_NOT_DISTURB_START),
    AsyncStorage.getItem(KEYS.DO_NOT_DISTURB_END),
  ]);
  const startNum = s !== null ? Number(s) : 1;
  const endNum   = e !== null ? Number(e) : 6;
  return {
    enabled: enabled !== 'false',
    // 0~23 범위 밖(구버전 -1 등)이면 기본값으로 복구
    start: startNum >= 0 && startNum <= 23 ? startNum : 1,
    end:   endNum   >= 0 && endNum   <= 23 ? endNum   : 6,
  };
}
export async function setDndRange(enabled: boolean, start: number, end: number): Promise<void> {
  await Promise.all([
    AsyncStorage.setItem(KEYS.DO_NOT_DISTURB_ENABLED, enabled ? 'true' : 'false'),
    AsyncStorage.setItem(KEYS.DO_NOT_DISTURB_START, String(start)),
    AsyncStorage.setItem(KEYS.DO_NOT_DISTURB_END, String(end)),
  ]);
}

// ─── 메시지 히스토리 ────────────────────────────────────
export type EntryKind = 'message' | 'activity' | 'food' | 'fortune';

export interface StoredMessage {
  id: string;
  text: string;
  generatedAt: string; // ISO string
  weatherCondition: string;
  weatherEmoji: string;
  isBookmarked: boolean;
  kind?: EntryKind; // 없으면 'message'로 간주 (구버전 호환)
  mood?: string;       // 생성 시 입력한 기분 (로컬 전용, 메시지에만)
  situation?: string;  // 생성 시 입력한 상황 (로컬 전용, 메시지에만)
}

// 메시지 자동 보존 기간: 7일 (북마크된 메시지는 무기한 보존)
const MESSAGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

// 메시지 기록은 계정별 키에 둔다 — 로그아웃 없이 세션이 끝나거나 계정이 바뀌어도 이전 계정 것이 안 보인다.
// 읽고 다시 쓰는 사이에 계정이 바뀌어도 엉뚱한 계정에 쓰지 않게 키를 처음에 한 번만 정한다.
const msgKey = () => scoped(KEYS.MESSAGES);

export async function getMessages(): Promise<StoredMessage[]> {
  return readMessages(msgKey());
}
async function readMessages(k: string | null): Promise<StoredMessage[]> {
  if (!k) return [];
  const v = await AsyncStorage.getItem(k);
  if (!v) return [];
  try {
    const all = JSON.parse(v) as StoredMessage[];
    const cutoff = Date.now() - MESSAGE_RETENTION_MS;
    // 북마크 OR 7일 이내 메시지만 유지
    const filtered = all.filter(m => {
      if (m.isBookmarked) return true;
      const t = new Date(m.generatedAt).getTime();
      return !isNaN(t) && t >= cutoff;
    });
    // 줄어든 만큼 저장소에도 반영 (다음 읽기 시 빠르게)
    if (filtered.length !== all.length) {
      AsyncStorage.setItem(k, JSON.stringify(filtered)).catch(() => {});
    }
    return filtered;
  } catch {
    return [];
  }
}

// 최대 100개 유지. 계정이 없으면(로그아웃 중) 저장하지 않는다
async function prependMessage(stored: StoredMessage): Promise<void> {
  const k = msgKey();
  if (!k) return;
  const existing = await readMessages(k);
  await AsyncStorage.setItem(k, JSON.stringify([stored, ...existing].slice(0, 100)));
}

export async function saveMessage(
  msg: GeneratedMessage,
  emoji: string,
  extras?: { mood?: string; situation?: string },
): Promise<StoredMessage> {
  const stored: StoredMessage = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: msg.text,
    generatedAt: msg.generatedAt.toISOString(),
    weatherCondition: msg.context.condition,
    weatherEmoji: emoji,
    isBookmarked: false,
    kind: 'message',
    mood: extras?.mood?.trim() || undefined,
    situation: extras?.situation?.trim() || undefined,
  };

  await prependMessage(stored);
  return stored;
}

// ─── 생성 칩 선호 (로컬 기본값) ──────────────────────────────
export async function getGenPrefs(): Promise<GenPrefs> {
  try {
    const v = await AsyncStorage.getItem(KEYS.GEN_PREFS);
    if (!v) return DEFAULT_GEN_PREFS;
    const p = JSON.parse(v) as Partial<GenPrefs>;
    return { ...DEFAULT_GEN_PREFS, ...p };
  } catch {
    return DEFAULT_GEN_PREFS;
  }
}

export async function setGenPrefs(p: GenPrefs): Promise<void> {
  await AsyncStorage.setItem(KEYS.GEN_PREFS, JSON.stringify(p)).catch(() => {});
}

// ─── 홈위젯 표시 메시지 선택 ───────────────────────────────
export type WidgetChoice =
  | { kind: 'auto' }                                // 오늘 생성된 최신 메시지, 없으면 브리핑
  | { kind: 'brief' }                               // 항상 날씨 브리핑
  | { kind: 'message'; id: string; text: string };  // 고정 메시지(오늘/히스토리)

// 고정 메시지는 본문을 담고 있어 계정별로 둔다
export const getWidgetChoice = () => readScoped<WidgetChoice>(KEYS.WIDGET_MSG, { kind: 'auto' });
export const setWidgetChoice = (c: WidgetChoice) => writeScoped(KEYS.WIDGET_MSG, c);

// 위젯을 앱 밖(설정/히스토리)에서 즉시 갱신하려면 마지막 날씨가 필요 → 캐시.
// 받은 시각도 남긴다 — 앱을 다시 열 때 1시간 이내면 먼저 보여주기 위해 (1.9.0~)
export async function setLastWidgetWeather(w: WeatherInfo): Promise<void> {
  await AsyncStorage.setItem(KEYS.WIDGET_WEATHER, JSON.stringify({ w, savedAt: Date.now() })).catch(() => {});
}

// 1.9.0 이전엔 WeatherInfo를 그대로 저장했다 → 두 형식 모두 읽는다 (예전 값은 savedAt 없음)
export async function getLastWidgetWeatherStamped(): Promise<{ w: WeatherInfo; savedAt?: number } | null> {
  try {
    const v = await AsyncStorage.getItem(KEYS.WIDGET_WEATHER);
    if (!v) return null;
    const o = JSON.parse(v);
    if (o && typeof o === 'object' && 'w' in o) return { w: o.w as WeatherInfo, savedAt: typeof o.savedAt === 'number' ? o.savedAt : undefined };
    return { w: o as WeatherInfo };
  } catch {
    return null;
  }
}

export async function getLastWidgetWeather(): Promise<WeatherInfo | null> {
  return (await getLastWidgetWeatherStamped())?.w ?? null;
}

// 백그라운드(위젯 갱신)에선 위치 API 호출 불가 → 포그라운드에서 잡은 마지막 좌표 재사용.
export async function setLastCoords(lat: number, lon: number): Promise<void> {
  // savedAt을 같이 남긴다 — 위치 권한이 꺼지면 이 좌표를 무기한 재사용하게 되는데,
  // 얼마나 오래된 좌표로 돌고 있는지 알 수 없으면 "엉뚱한 지역 날씨"를 진단할 방법이 없다.
  await AsyncStorage.setItem(
    KEYS.LAST_COORDS,
    JSON.stringify({ lat, lon, savedAt: Date.now() }),
  ).catch(() => {});
}
// 마지막으로 저장한 GPS 좌표 그대로 (진단용). savedAt은 구버전에 저장된 값엔 없으므로 optional
export async function getSavedGps(): Promise<GpsCoords | null> {
  try {
    const v = await AsyncStorage.getItem(KEYS.LAST_COORDS);
    const c = v ? (JSON.parse(v) as GpsCoords) : null;
    return c && typeof c.lat === 'number' && typeof c.lon === 'number' ? c : null;
  } catch {
    return null;
  }
}

export async function setLocPermGranted(ok: boolean): Promise<void> {
  await AsyncStorage.setItem(KEYS.LOC_PERM, ok ? '1' : '0').catch(() => {});
}

/**
 * 위젯·알림·지도·'가기 좋은 곳'이 쓸 좌표 (1.9.0~).
 * 고른 지역이 있으면 그 지역, 아니면 위치 권한이 켜져 있고 30일 이내인 GPS 좌표만 (place.ts pickCoords).
 * 백그라운드에선 권한 조회가 실패할 수 있어 앱에서 마지막으로 본 권한 상태를 대신 쓴다.
 */
export async function getLastCoords(): Promise<UsableCoords | null> {
  const [gps, active, regions] = await Promise.all([getSavedGps(), getActivePlace(), getRegions()]);
  let granted: boolean;
  try {
    granted = (await Location.getForegroundPermissionsAsync()).status === 'granted';
  } catch {
    granted = (await AsyncStorage.getItem(KEYS.LOC_PERM).catch(() => null)) === '1';
  }
  return pickCoords(active, regions, gps, granted, Date.now());
}

// ─── 계정별로 폰에 두는 것: 관심 지역·고른 지역·찜 ─────────────
// 같은 폰에서 다시 로그인하면 그대로 나오고, 다른 계정에는 안 보인다. 서버로는 보내지 않는다.
// shortcut: 90일 미사용으로 서버가 지운 게스트의 계정별 키는 폰에 남음, 쌓이는 게 보이면 로그인 시 정리
const SCOPED = [KEYS.REGIONS, KEYS.ACTIVE_PLACE, KEYS.FAVS];
// 메시지 기록·위젯 고정 메시지·축하 창 본 날짜도 계정별 (1.9.1~). 게스트는 메시지를 저장하지 않아 옮기지 않는다
const HISTORY = [KEYS.MESSAGES, KEYS.WIDGET_MSG, KEYS.GAME_SEEN];
let storageUser: string | null = null;
export function setStorageUser(id: string | null): void {
  storageUser = id;
}
const scoped = (key: string, id = storageUser) => (id ? `${key}:${id}` : null);

async function readScoped<T>(key: string, fallback: T): Promise<T> {
  const k = scoped(key);
  if (!k) return fallback;
  try {
    const v = await AsyncStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
async function writeScoped(key: string, value: unknown): Promise<void> {
  const k = scoped(key);
  if (k) await AsyncStorage.setItem(k, JSON.stringify(value)).catch(() => {});
}

export const getRegions = () => readScoped<SavedRegion[]>(KEYS.REGIONS, []);
export const setRegions = (list: SavedRegion[]) => writeScoped(KEYS.REGIONS, list);
export const getActivePlace = () => readScoped<ActivePlace>(KEYS.ACTIVE_PLACE, { kind: 'current' });
export const setActivePlace = (p: ActivePlace) => writeScoped(KEYS.ACTIVE_PLACE, p);
export const getFavs = () => readScoped<FavPlace[]>(KEYS.FAVS, []);
export const setFavs = (list: FavPlace[]) => writeScoped(KEYS.FAVS, list);

export async function hasScopedData(id: string): Promise<boolean> {
  const vals = await AsyncStorage.multiGet(SCOPED.map((k) => `${k}:${id}`)).catch(() => []);
  return vals.some(([, v]) => v !== null);
}
export async function moveScopedData(fromId: string, toId: string): Promise<void> {
  const vals = await AsyncStorage.multiGet(SCOPED.map((k) => `${k}:${fromId}`)).catch(() => []);
  const pairs = vals
    .map(([, v], i) => [`${SCOPED[i]}:${toId}`, v] as [string, string | null])
    .filter((p): p is [string, string] => p[1] !== null);
  try {
    if (pairs.length) await AsyncStorage.multiSet(pairs);
  } catch {
    return; // 새 계정에 못 썼으면 게스트 것을 지우지 않는다 — 지우면 되살릴 곳이 없다
  }
  await removeScopedData(fromId);
}
export async function removeScopedData(id: string): Promise<void> {
  await AsyncStorage.multiRemove([...SCOPED, ...HISTORY].map((k) => `${k}:${id}`)).catch(() => {});
}

/**
 * 1.9.0까지 계정 구분 없이 둔 기록을 앱이 처음 복원한 계정 것으로 옮긴다 (그때는 로그아웃하면 지웠으니 지금 계정 것).
 * 복원된 계정이 없으면(세션 만료) 주인을 알 수 없어 지운다. 옮기기에 실패하면 옛 키를 남겨 다음에 다시 한다.
 */
export async function adoptLegacyData(userId: string | null): Promise<void> {
  const vals = await AsyncStorage.multiGet(HISTORY).catch(() => null);
  if (!vals) return;
  if (vals.every(([, v]) => v === null)) {
    await AsyncStorage.multiRemove([KEYS.BOOKMARKS]).catch(() => {});
    return;
  }
  if (userId) {
    const pairs = vals
      .filter(([, v]) => v !== null)
      .map(([k, v]) => [`${k}:${userId}`, v] as [string, string]);
    try {
      await AsyncStorage.multiSet(pairs);
    } catch {
      return;
    }
  }
  await AsyncStorage.multiRemove([...HISTORY, KEYS.BOOKMARKS]).catch(() => {});
}

// 마지막에 고른 메시지 말투 — 개인 정보가 아니라 계정과 무관하게 하나만 둔다
export async function getMsgStyle(): Promise<MessageStyle> {
  const v = await AsyncStorage.getItem(KEYS.MSG_STYLE).catch(() => null);
  return MESSAGE_STYLES.includes(v as MessageStyle) ? (v as MessageStyle) : 'default';
}
export async function setMsgStyle(s: MessageStyle): Promise<void> {
  await AsyncStorage.setItem(KEYS.MSG_STYLE, s).catch(() => {});
}

// ─── 홈 '오늘 가기 좋은 곳' — 마지막 추천을 두었다가 서버 응답 전에 먼저 보여준다 ──
// 오늘(KST) 같은 동네(약 5km 안)에서 받은 것만 쓴다.
export async function getCachedPick<T>(lat: number, lon: number): Promise<T | null> {
  try {
    const v = await AsyncStorage.getItem(KEYS.TODAY_PICK);
    const c = v ? JSON.parse(v) : null;
    if (!c || c.day !== kstTodayStr()) return null;
    if (Math.abs(c.lat - lat) > 0.05 || Math.abs(c.lon - lon) > 0.05) return null;
    return c.pick as T;
  } catch {
    return null;
  }
}
export async function setCachedPick(lat: number, lon: number, pick: unknown): Promise<void> {
  await AsyncStorage.setItem(KEYS.TODAY_PICK, JSON.stringify({ day: kstTodayStr(), lat, lon, pick })).catch(() => {});
}

// ─── 예보를 이겨라: 축하 창은 결과마다 한 번만 ──────────────
export async function getSeenGameResult(): Promise<string | null> {
  const k = scoped(KEYS.GAME_SEEN);
  return k ? AsyncStorage.getItem(k) : null;
}
export async function setSeenGameResult(ymd: string): Promise<void> {
  const k = scoped(KEYS.GAME_SEEN);
  if (k) await AsyncStorage.setItem(k, ymd).catch(() => {});
}

// ─── 인앱 리뷰 (누적 생성 N회 도달 시 1회 노출) ──────────────
export async function bumpGenCount(): Promise<number> {
  const n = Number(await AsyncStorage.getItem(KEYS.GEN_COUNT)) || 0;
  const next = n + 1;
  await AsyncStorage.setItem(KEYS.GEN_COUNT, String(next)).catch(() => {});
  return next;
}
export async function isReviewPrompted(): Promise<boolean> {
  return (await AsyncStorage.getItem(KEYS.REVIEW_PROMPTED)) === '1';
}
export async function setReviewPrompted(): Promise<void> {
  await AsyncStorage.setItem(KEYS.REVIEW_PROMPTED, '1').catch(() => {});
}

/**
 * 활동/음식 추천 텍스트를 히스토리에 저장
 */
export async function saveEntry(
  text: string,
  emoji: string,
  weatherCondition: string,
  kind: EntryKind,
): Promise<StoredMessage> {
  const stored: StoredMessage = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text,
    generatedAt: new Date().toISOString(),
    weatherCondition,
    weatherEmoji: emoji,
    isBookmarked: false,
    kind,
  };
  await prependMessage(stored);
  return stored;
}

/**
 * current: 화면에 보이는 지금 북마크 상태. 다른 폰에서 저장해 이 폰엔 없는(서버에만 있는)
 * 북마크도 해제할 수 있게 화면 기준으로 뒤집는다.
 */
export async function toggleBookmark(id: string, current?: boolean): Promise<void> {
  const k = msgKey();
  const messages = await readMessages(k);
  const target = messages.find((m) => m.id === id);
  const newState = !(current ?? target?.isBookmarked ?? false);
  if (!target && newState) return; // 이 폰에 없는 메시지는 올릴 내용이 없다

  if (target) {
    const updated = messages.map((m) =>
      m.id === id ? { ...m, isBookmarked: newState } : m
    );
    // 로컬 즉시 반영 (낙관적 업데이트)
    if (k) await AsyncStorage.setItem(k, JSON.stringify(updated));
  }

  // 클라우드 동기화 (실패해도 로컬은 유지됨)
  try {
    // 순환 import 방지 위해 동적 require
    const { uploadBookmark, deleteCloudBookmark } = await import('../services/bookmarks');
    if (newState && target) {
      await uploadBookmark({ ...target, isBookmarked: true });
    } else {
      await deleteCloudBookmark(id);
    }
  } catch (e) {
    console.warn('[bookmark cloud sync] failed:', e);
  }
}

/**
 * 로그아웃할 때 그 계정의 메시지 기록·위젯 고정 메시지를 지운다 (관심 지역·찜은 남긴다 — 게스트는 removeScopedData).
 * 알림·방해금지 같은 기기 설정과 위젯용 마지막 날씨·좌표는 기기 것이라 남긴다 (탈퇴 때는 전부 삭제).
 */
export async function clearAccountData(id: string): Promise<void> {
  await AsyncStorage.multiRemove(HISTORY.map((k) => `${k}:${id}`));
}

export async function getBookmarks(): Promise<StoredMessage[]> {
  const messages = await getMessages();
  return messages.filter((m) => m.isBookmarked);
}
