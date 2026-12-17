// 게스트 → 로그인 때 관심 지역·찜 옮기기 확인 — 새 계정에 쓰지 못하면 게스트 것을 지우지 않는다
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
      multiRemove: async (ks) => { ks.forEach((k) => m.delete(k)); },
    };`,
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
  adoptLegacyData, clearAccountData } = await import('./storage.ts');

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
// 복원된 계정이 없으면(세션 만료) 주인을 알 수 없어 지운다
legacy();
await adoptLegacyData(null);
assert.equal(globalThis.store.has('messages'), false);
assert.equal(globalThis.store.has('widgetMsgChoice'), false);
// 옮기다 실패하면 옛 키를 남긴다
legacy(); globalThis.failSet = true;
await adoptLegacyData('A');
assert.equal(globalThis.store.has('messages'), true);
globalThis.failSet = false;

console.log('storage.check OK');
