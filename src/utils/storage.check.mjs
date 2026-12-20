// 폰에 두는 계정별 데이터 확인 — 옮기기·계정 구분·동시 저장·탈퇴 정리에서 기록이 사라지거나 섞이지 않는다
// 실행: node src/utils/storage.check.mjs  (Node 23.5+ — .ts를 그대로 읽고 import를 가짜로 바꿔 끼운다)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

const mocks = {
  '@react-native-async-storage/async-storage': `
    const m = globalThis.store = new Map();
    export default {
      getItem: async (k) => m.get(k) ?? null,
      setItem: async (k, v) => { m.set(k, v); },
      multiGet: async (ks) => ks.map((k) => [k, m.get(k) ?? null]),
      multiSet: async (ps) => { if (globalThis.failSet) throw new Error('disk full'); ps.forEach(([k, v]) => m.set(k, v)); },
      multiRemove: async (ks) => { if (globalThis.failRemove) throw new Error('disk error'); ks.forEach((k) => m.delete(k)); },
      getAllKeys: async () => [...m.keys()],
    };`,
  '../services/bookmarks': 'export const uploadBookmark = async () => {}, deleteCloudBookmark = async () => {};',
  'expo-location': 'export const getForegroundPermissionsAsync = async () => ({ status: "granted" });',
  '../services/message': 'export const GeneratedMessage = null;',
  '../constants/weather': `export const GenPrefs = null, WeatherInfo = null, MessageStyle = null,
    DEFAULT_GEN_PREFS = {}, MESSAGE_STYLES = ['default'];`,
  '../constants/place': `export const ActivePlace = null, FavPlace = null, GpsCoords = null, SavedRegion = null,
    UsableCoords = null, pickCoords = () => null;`,
};
registerHooks({
  resolve: (s, c, next) => (mocks[s] ? { url: `mock:${s}`, shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u.startsWith('mock:')
    ? { format: 'module', source: mocks[u.slice(5)], shortCircuit: true }
    : next(u, c)),
});
const { moveScopedData, setStorageUser, saveEntry, getMessages, getWidgetChoice, setWidgetChoice,
  adoptLegacyData, clearAccountData, clearDeviceData, toggleBookmark, setLastWidgetWeather, getLastWidgetWeather,
} = await import('./storage.ts');

const fill = () => {
  globalThis.store.clear();
  globalThis.store.set('savedRegions:guest', '[{"cd":"1"}]');
  globalThis.store.set('favPlaces:guest', '[{"id":"p"}]');
};

// 정상: 새 계정으로 옮기고 게스트 것은 지운다
fill(); globalThis.failSet = false;
await moveScopedData('guest', 'me');
assert.equal(globalThis.store.get('savedRegions:me'), '[{"cd":"1"}]');
assert.equal(globalThis.store.get('favPlaces:me'), '[{"id":"p"}]');
assert.equal(globalThis.store.has('savedRegions:guest'), false);

// 쓰기 실패: 게스트 것을 남긴다 (지우면 관심 지역·찜이 사라진다)
fill(); globalThis.failSet = true;
await moveScopedData('guest', 'me');
assert.equal(globalThis.store.get('savedRegions:guest'), '[{"cd":"1"}]');
assert.equal(globalThis.store.get('favPlaces:guest'), '[{"id":"p"}]');

// 메시지 기록은 계정별 — 세션이 만료되거나 다른 계정으로 바뀌어도 이전 계정 것이 안 보인다 (1.9.1)
globalThis.store.clear(); globalThis.failSet = false;
setStorageUser('A');
await saveEntry('A의 기록', '☀️', 'clear', 'activity');
await setWidgetChoice({ kind: 'message', id: 'x', text: 'A의 고정 메시지' });
setStorageUser('B');
assert.deepEqual(await getMessages(), []);
assert.deepEqual(await getWidgetChoice(), { kind: 'auto' });
setStorageUser(null);
assert.deepEqual(await getMessages(), []);
setStorageUser('A');
assert.equal((await getMessages())[0].text, 'A의 기록');

// 명시적 로그아웃은 그 계정 기록만 지운다
await clearAccountData('A');
assert.deepEqual(await getMessages(), []);

// 1.9.0까지의 계정 구분 없는 키 → 앱이 복원한 계정 것으로 옮기고 옛 키는 지운다
const legacy = () => {
  globalThis.store.clear();
  globalThis.store.set('messages', JSON.stringify([{ id: '1', text: 'old', generatedAt: new Date().toISOString(), isBookmarked: false }]));
  globalThis.store.set('widgetMsgChoice', '{"kind":"brief"}');
  globalThis.store.set('gameSeenResult', '2026-12-17');
};
legacy();
await adoptLegacyData('A');
setStorageUser('A');
assert.equal((await getMessages())[0].text, 'old');
assert.deepEqual(await getWidgetChoice(), { kind: 'brief' });
assert.equal(globalThis.store.get('gameSeenResult:A'), '2026-12-17');
assert.equal(globalThis.store.has('messages'), false);
// 세션이 없으면 그대로 둔다 — 오프라인에서 토큰이 만료돼도 null이 오므로 지우면 곧 돌아올 계정의 기록이 사라진다 (1.9.2)
legacy();
await adoptLegacyData(null);
assert.equal(globalThis.store.has('messages'), true);
const texts = async () => (await getMessages()).map((m) => m.text);

// 옮기다 실패하면 옛 키를 남기고, 다시 옮길 때 그 사이 새로 쌓인 기록을 덮어쓰지 않는다 (1.9.2)
legacy(); globalThis.failSet = true;
await adoptLegacyData('A');
assert.equal(globalThis.store.has('messages'), true);
globalThis.failSet = false;
await saveEntry('새 기록', '☀️', 'clear', 'food');
await setWidgetChoice({ kind: 'auto' });
await adoptLegacyData('A');
assert.deepEqual(await texts(), ['새 기록', 'old']);
assert.deepEqual(await getWidgetChoice(), { kind: 'auto' });
assert.equal(globalThis.store.has('messages'), false);

// 옮겼는데 옛 키를 못 지운 경우: 다음 실행에서 다시 옮겨도 겹치거나 덮어쓰지 않는다 (1.9.2)
legacy(); globalThis.failRemove = true;
await adoptLegacyData('A');
globalThis.failRemove = false;
await saveEntry('새 기록', '☀️', 'clear', 'food');
await adoptLegacyData('A');
assert.deepEqual(await texts(), ['새 기록', 'old']);

// 거의 동시에 저장해도, 저장과 북마크가 겹쳐도 하나도 안 사라진다 (1.9.2)
globalThis.store.clear();
const [first] = await Promise.all([saveEntry('활동', '☀️', 'clear', 'activity'), saveEntry('음식', '☀️', 'clear', 'food')]);
assert.equal((await getMessages()).length, 2);
await Promise.all([toggleBookmark(first.id), saveEntry('운세', '☀️', 'clear', 'fortune')]);
assert.equal((await getMessages()).length, 3);
assert.equal((await getMessages()).find((m) => m.id === first.id).isBookmarked, true);

// 위젯용 마지막 날씨에는 직접 지은 지역 별칭이 들어간다 → 계정별 (1.9.2)
await setLastWidgetWeather({ city: '집 · A의 동네' });
setStorageUser('B');
assert.equal(await getLastWidgetWeather(), null);

// 탈퇴: 그 계정과 기기 공용 데이터는 지우고, 같은 폰의 다른 계정 것은 남긴다 (1.9.2)
globalThis.store.clear();
for (const id of ['A', 'B']) for (const k of ['savedRegions', 'favPlaces', 'messages', 'profilePrompted']) globalThis.store.set(`${k}:${id}`, '[]');
globalThis.store.set('lastCoords', '{}');
globalThis.store.set('notificationsEnabled', 'true');
await clearDeviceData('B');
assert.deepEqual([...globalThis.store.keys()].sort(), ['favPlaces:A', 'messages:A', 'profilePrompted:A', 'savedRegions:A']);

console.log('storage.check OK');
