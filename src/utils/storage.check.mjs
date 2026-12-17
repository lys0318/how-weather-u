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
const { moveScopedData } = await import('./storage.ts');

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

console.log('storage.check OK');
