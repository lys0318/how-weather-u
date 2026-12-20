import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getNotificationsEnabled, getNotifSlots, NotifSlot, getNotifTimes, SlotTime } from '../utils/storage';
import { translate, getCurrentLang } from '../i18n';
import { WeatherInfo, MONTH_EN_SHORT, commuteSlot, isWetSlot, isSnowSlot } from '../constants/weather';
import { buildBriefLine } from './brief';
import { fetchTopPick, ymdFor, crowdLevel, Recommendation } from './tourMap';
import { getLastCoords } from '../utils/storage';

// 시간대별 기본 발송 시각 — 설정에서 바꿀 수 있다 (getSlotTimes). 저녁 시각 = 퇴근 시각
export const SLOT_CONFIG: Record<NotifSlot, SlotTime> = {
  morning: { hour: 7, minute: 0 },
  lunch: { hour: 12, minute: 30 },
  evening: { hour: 19, minute: 0 },
};
// 설정에서 고를 수 있는 범위 (30분 단위)
export const SLOT_RANGE: Record<NotifSlot, { min: number; max: number }> = {
  morning: { min: 5 * 60, max: 10 * 60 + 30 },
  lunch: { min: 11 * 60, max: 14 * 60 },
  evening: { min: 16 * 60, max: 22 * 60 },
};

export async function getSlotTimes(): Promise<Record<NotifSlot, SlotTime>> {
  return { ...SLOT_CONFIG, ...(await getNotifTimes()) };
}

export const formatSlotTime = (t: SlotTime) =>
  `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;

// 슬롯별 알림 제목/본문 i18n 키
const SLOT_TEXT_KEY: Record<NotifSlot, { title: string; body: string }> = {
  morning: { title: 'notif.morningTitle', body: 'notif.morningBody' },
  lunch: { title: 'notif.lunchTitle', body: 'notif.lunchBody' },
  evening: { title: 'notif.eveningTitle', body: 'notif.eveningBody' },
};

// 날씨 기반 아침 브리핑 본문 (옷차림 + 우산 한 방에) — 본문 로직은 위젯과 공유(brief.ts)
function buildBriefContent(weather: WeatherInfo, hour: number): { title: string; body: string } {
  const title = `${translate('common.appName')} ${weather.emoji}`;
  const body = buildBriefLine(weather, hour);
  return { title, body };
}

/** 아침 알림에 붙일 퇴근길 비·눈 한 줄. 그 시각에 비·눈 소식이 없거나 예보 밖이면 null. */
function commuteLine(weather: WeatherInfo, times: Record<NotifSlot, SlotTime>): string | null {
  const slots = (weather.hourly?.length ? weather.hourly : weather.forecast) ?? [];
  const d = new Date();
  const s = commuteSlot(slots, { hour: d.getHours(), minute: d.getMinutes() }, times.morning, times.evening);
  if (!s || !isWetSlot(s)) return null;
  const pct = Math.round(s.pop * 100);
  const key = isSnowSlot(s) ? 'notif.commuteSnow' : 'notif.commuteRain';
  return translate(pct > 0 ? key : `${key}NoPct`, { time: formatSlotTime(times.evening), pct });
}

/**
 * 아침 알림에 붙일 '가기 좋은 곳' — 알림이 나갈 날 기준으로 고른다.
 * 백그라운드 갱신 시간이 짧아 4초 안에 못 받으면 빼고 예약한다.
 */
async function morningPick({ hour, minute }: SlotTime): Promise<Recommendation | null> {
  try {
    const c = await getLastCoords();
    if (!c) return null;
    const now = new Date();
    const passed = now.getHours() * 60 + now.getMinutes() >= hour * 60 + minute;
    return await Promise.race([
      fetchTopPick(c.lat, c.lon, ymdFor(passed ? 'tomorrow' : 'today')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
  } catch {
    return null;
  }
}

function pickLine(pick: Recommendation): string {
  const level = crowdLevel(pick.place.crowdRate);
  return level === 'unknown'
    ? translate('notif.pickLine', { name: pick.place.title })
    : translate('notif.pickLineCrowd', { name: pick.place.title, crowd: translate(`map.${level}`) });
}

export async function requestNotificationPermission(): Promise<boolean> {
  const { status: existingStatus } = await Notifications.getPermissionsAsync();

  if (existingStatus === 'granted') return true;

  const { status } = await Notifications.requestPermissionsAsync();

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('weather-messages', {
      name: translate('notif.channelName'),
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250],
      lightColor: '#FFFFFF',
    });
  }

  return status === 'granted';
}

export async function sendLocalNotification(message: string, emoji: string): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${translate('common.appName')} ${emoji}`,
      body: message,
      sound: false,
    },
    trigger: null, // 즉시 발송
  });
}

/**
 * 날씨 알림 예약·취소는 한 줄로 차례대로 돈다 (module-level).
 * SettingsScreen 토글 + HomeScreen 마운트 + 백그라운드 갱신이 겹쳐도 중복 예약이 없고,
 * 예약하는 도중 알림을 끄면 그 예약이 끝난 뒤 취소가 돌아 다시 살아나지 않는다.
 */
let notifQueue: Promise<unknown> = Promise.resolve();
function inOrder<T>(job: () => Promise<T>): Promise<T> {
  const run = notifQueue.then(job);
  notifQueue = run.catch(() => {});
  return run;
}

export function cancelAllNotifications(): Promise<void> {
  return inOrder(() => Notifications.cancelAllScheduledNotificationsAsync());
}

// ── 구독 갱신 안내 (첫 갱신 2일 전 1회) ─────────────────────
// 날씨 알림과 달리 결제 관련 안내라, 날씨 알림을 끄거나 재예약해도 지워지지 않게 식별자로 분리한다.
const RENEWAL_ID = 'renewal-reminder';
// '예보를 이겨라' 결과 안내 — 날씨가 갱신돼 날씨 알림을 다시 예약해도 지워지지 않게 따로 둔다
const GAME_ID = 'forecast-game-result';
const KEEP_IDS = [RENEWAL_ID, GAME_ID];
const DAY_MS = 24 * 60 * 60 * 1000;

/** 날씨 알림만 취소 (갱신 안내·예보 맞히기 결과는 유지) — 진행 중인 예약이 끝난 뒤에 돈다 */
export function cancelSlotNotifications(): Promise<void> {
  return inOrder(cancelSlotsNow);
}
async function cancelSlotsNow(): Promise<void> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter((n) => !KEEP_IDS.includes(n.identifier))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/** 첫 갱신 2일 전 오전 10시 발송 시각. 보낼 상황이 아니면 null. */
export function renewalReminderAt(
  state: { isPremium: boolean; expiresAt: number | null; willRenew: boolean; firstPeriod: boolean },
  now = Date.now(),
): Date | null {
  // 해지했거나(willRenew=false) 이미 한 번 갱신된 구독엔 보내지 않는다 — 매달 알리면 이탈만 늘어남
  if (!state.isPremium || !state.willRenew || !state.firstPeriod || state.expiresAt === null) return null;
  const at = new Date(state.expiresAt - 2 * DAY_MS);
  at.setHours(10, 0, 0, 0);
  return at.getTime() > now ? at : null; // 이미 지났으면 늦게 보내지 않음
}

/**
 * 구독 상태가 바뀔 때마다(앱 실행·구매·해지 감지) 호출.
 * 항상 기존 예약을 지우고 다시 판단하므로, 해지가 확인되면 안내도 사라진다.
 * ponytail: 앱을 안 열고 스토어에서 해지하면 예약이 남아 있을 수 있음 → 문구를 "구독 중이라면"으로 완곡하게.
 * 서버 푸시(RevenueCat 웹훅)로 옮기면 해결되며, 구독자가 늘면 그때 전환.
 */
export async function syncRenewalReminder(
  state: Parameters<typeof renewalReminderAt>[0],
): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(RENEWAL_ID);
    const at = renewalReminderAt(state);
    if (!at || state.expiresAt === null) return;
    const renew = new Date(state.expiresAt);
    const date = getCurrentLang() === 'en'
      ? `${MONTH_EN_SHORT[renew.getMonth()]} ${renew.getDate()}`
      : `${renew.getMonth() + 1}월 ${renew.getDate()}일`;
    await Notifications.scheduleNotificationAsync({
      identifier: RENEWAL_ID,
      content: {
        title: translate('notif.renewalTitle'),
        body: translate('notif.renewalBody', { date }),
        sound: false,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
    });
  } catch (e) {
    console.warn('[syncRenewalReminder] skip', e);
  }
}

/** 예보 맞히기 결과 알림 — 맞힐 날(ymd, KST) 저녁 7시에 한 번. 알림을 꺼둔 사람에겐 보내지 않는다. */
export function scheduleGameResult(ymd: string): Promise<void> {
  return inOrder(async () => {
    try {
      if (!(await getNotificationsEnabled())) return;
      await Notifications.scheduleNotificationAsync({
        identifier: GAME_ID,
        content: { title: translate('game.notifTitle'), body: translate('game.notifBody'), sound: false },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(`${ymd}T19:00:00+09:00`) },
      });
    } catch (e) {
      console.warn('[scheduleGameResult] skip', e);
    }
  });
}

export function cancelGameResult(): Promise<void> {
  return inOrder(() => Notifications.cancelScheduledNotificationAsync(GAME_ID));
}

// 아침 브리핑 미리보기 — 현재 날씨로 브리핑 알림 즉시 발송 (테스트/확인용)
export async function sendBriefPreview(weather?: WeatherInfo): Promise<void> {
  const h = new Date().getHours();
  const slot: NotifSlot = h < 11 ? 'morning' : h < 16 ? 'lunch' : 'evening';
  const content = weather
    ? buildBriefContent(weather, h)
    : { title: `${translate('common.appName')} 🌤️`, body: translate('notif.testBody') };
  // 아침 알림 미리보기엔 퇴근길 줄도 (그 시각에 비·눈 소식이 있을 때만)
  const commute = slot === 'morning' && weather ? commuteLine(weather, await getSlotTimes()) : null;
  await Notifications.scheduleNotificationAsync({
    content: { title: content.title, body: commute ? `${content.body}\n${commute}` : content.body, sound: false },
    trigger: null, // 즉시
  });
}

export async function sendTestNotification(): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${translate('common.appName')} 🌤️`,
      body: translate('notif.testBody'),
      sound: false,
    },
    trigger: null,
  });
}

/**
 * 선택된 시간대(slots)에 매일 반복되는 알림 예약.
 * - DAILY 트리거를 사용해 매일 자동 반복 (앱 종료 상태에서도 OS가 띄움)
 * - 호출 전 기존 예약은 모두 취소
 */
export function scheduleSlotNotifications(slots: NotifSlot[], weather?: WeatherInfo): Promise<void> {
  // 겹치면 앞 작업이 끝난 뒤 차례로 돈다 — 건너뛰면 시각을 연달아 바꿀 때 마지막 값이 예약되지 않음.
  // 한 번에 하나만 돌고 매번 다 지운 뒤 예약하므로 중복 알림은 생기지 않는다.
  return inOrder(async () => {
    const times = await getSlotTimes();
    // 추천을 먼저 받는다 — 지운 뒤 기다리다 백그라운드 작업이 끊기면 알림이 비어버린다
    const pick = slots.includes('morning') ? await morningPick(times.morning) : null;
    await cancelSlotsNow();
    // 기다리는 사이 알림을 껐으면 예약하지 않는다 (켤 때는 켬 플래그를 먼저 저장하고 부른다)
    if (slots.length === 0 || !(await getNotificationsEnabled())) return;

    for (const slot of slots) {
      const cfg = times[slot];
      if (!cfg) continue;
      // 날씨 있으면 옷차림+우산 브리핑, 없으면 기존 정적 문구
      const content = weather
        ? buildBriefContent(weather, cfg.hour)
        : { title: translate(SLOT_TEXT_KEY[slot].title), body: translate(SLOT_TEXT_KEY[slot].body) };
      const withPick = slot === 'morning' && pick;
      const commute = slot === 'morning' && weather ? commuteLine(weather, times) : null;
      const body = [content.body, commute, withPick ? pickLine(pick) : null].filter(Boolean).join('\n');
      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: content.title,
            body,
            sound: false,
            // 누르면 지도 탭에서 이 장소를 연다 (App.tsx)
            data: withPick ? { screen: 'Map', focus: pick.place } : {},
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour: cfg.hour,
            minute: cfg.minute,
          },
        });
      } catch (err) {
        console.warn('[scheduleSlotNotifications] skip', slot, err);
      }
    }
  });
}

/**
 * 앱 실행/포커스 시 호출. 알림이 켜져 있고 슬롯이 있는데
 * 실제 예약된 게 없거나 부족하면 자동으로 재예약.
 * (사용자가 끈 상태면 건너뜀)
 */
export async function refreshNotificationsIfNeeded(weather?: WeatherInfo): Promise<void> {
  const enabled = await getNotificationsEnabled();
  if (!enabled) return;

  const slots = await getNotifSlots();
  if (slots.length === 0) return;

  // 날씨가 있으면 최신 날씨로 브리핑 본문 갱신 재예약. 없으면 개수 부족 시에만 보충.
  if (weather) {
    await scheduleSlotNotifications(slots, weather);
    return;
  }
  const scheduled = (await Notifications.getAllScheduledNotificationsAsync())
    .filter((n) => !KEEP_IDS.includes(n.identifier)); // 날씨 알림만 센다
  if (scheduled.length < slots.length) {
    await scheduleSlotNotifications(slots);
  }
}
