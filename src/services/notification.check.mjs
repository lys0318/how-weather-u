// 알림 예약과 취소는 한 줄로 차례대로 — 예약하는 도중 알림을 끄면 끝난 뒤 다시 예약되지 않는다 (1.9.1)
// 실행: node src/services/notification.check.mjs  (Node 23.5+ — 네이티브·화면 모듈은 가짜로 바꿔 끼운다)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

const mocks = {
  'expo-notifications': `
    const list = globalThis.scheduled = [];
    let n = 0;
    export const SchedulableTriggerInputTypes = { DAILY: 'daily' };
    export const getAllScheduledNotificationsAsync = async () => list.slice();
    export const cancelScheduledNotificationAsync = async (id) => {
      const i = list.findIndex((x) => x.identifier === id); if (i >= 0) list.splice(i, 1); };
    export const cancelAllScheduledNotificationsAsync = async () => { list.length = 0; };
    export const scheduleNotificationAsync = async (req) => { list.push({ identifier: 'n' + n++, ...req }); };`,
  'react-native': "export const Platform = { OS: 'android' };",
  '../utils/storage': `
    export const NotifSlot = null, SlotTime = null;
    export const getNotificationsEnabled = async () => globalThis.enabled;
    export const getNotifSlots = async () => ['morning'];
    export const getNotifTimes = async () => globalThis.times ?? {};
    export const getLastCoords = async () => ({ lat: 37.5, lon: 127 });`,
  '../i18n': 'export const translate = (k) => k; export const getCurrentLang = () => "ko";',
  '../constants/weather': `export const WeatherInfo = null, MONTH_EN_SHORT = [];
    export const commuteSlot = () => null, isWetSlot = () => false, isSnowSlot = () => false;`,
  './brief': 'export const buildBriefLine = () => "brief";',
  // 아침 추천 장소 조회를 붙잡아 두었다가 알림을 끈 뒤에 끝낸다
  './tourMap': `export const Recommendation = null, crowdLevel = () => 'unknown', ymdFor = () => '20261218';
    export const fetchTopPick = () => new Promise((r) => { globalThis.releasePick = () => r(null); });`,
};
registerHooks({
  resolve: (s, c, next) => (mocks[s] ? { url: `mock:${s}`, shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u.startsWith('mock:')
    ? { format: 'module', source: mocks[u.slice(5)], shortCircuit: true }
    : next(u, c)),
});
const notif = await import('./notification.ts');
const tick = () => new Promise((r) => setTimeout(r, 10));
const weather = { emoji: '☀️' };

// 날씨 갱신으로 다시 예약하는 중에(추천 장소 기다리는 중) 사용자가 알림을 끈다
globalThis.enabled = true;
const refreshing = notif.refreshNotificationsIfNeeded(weather);
await tick();
globalThis.enabled = false;                 // 설정 화면: setNotificationsEnabled(false)
const cancelling = notif.cancelSlotNotifications();
await tick();
globalThis.releasePick();
await Promise.all([refreshing, cancelling]);
assert.equal(globalThis.scheduled.length, 0, '끈 뒤에 알림이 다시 예약됨');

// 끈 상태에서 줄 서 있던 예약도 건너뛴다
await notif.scheduleSlotNotifications(['morning'], weather).catch(() => {});
assert.equal(globalThis.scheduled.length, 0);

// 켜면 정상 예약 (추천 장소는 바로 응답)
globalThis.enabled = true;
const p = notif.scheduleSlotNotifications(['morning'], weather);
await tick(); globalThis.releasePick();
await p;
assert.equal(globalThis.scheduled.length, 1);

// 아침·점심·저녁 모두 시각을 바꿀 수 있고(1.9.3), 기본 시각은 고를 수 있는 범위 안에 있다
for (const slot of ['morning', 'lunch', 'evening']) {
  const r = notif.SLOT_RANGE[slot], d = notif.SLOT_CONFIG[slot].hour * 60 + notif.SLOT_CONFIG[slot].minute;
  assert.ok(r, `${slot} 시각을 바꿀 수 없음`);
  assert.ok(r.min <= d && d <= r.max && r.min % 30 === 0 && r.max % 30 === 0, `${slot} 범위가 어긋남`);
}
// 바꾼 점심 시각에 예약된다
globalThis.times = { lunch: { hour: 11, minute: 30 } };
await notif.scheduleSlotNotifications(['lunch'], weather);
assert.deepEqual(globalThis.scheduled.map((n) => [n.trigger.hour, n.trigger.minute]), [[11, 30]]);
console.log('notification.check OK');
process.exit(0); // 4초 대기 타이머가 남아도 끝낸다
