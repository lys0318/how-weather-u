// 고른 지역을 바꾸면, 바꾸기 전에 시작한 현재 위치(GPS) 요청이 늦게 끝나도 새 지역 캐시를 덮어쓰지 않는다 (1.9.1)
// 실행: node src/services/weather.check.mjs  (Node 23.5+ — 네이티브·네트워크 모듈은 가짜로 바꿔 끼운다)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

const mocks = {
  'expo-location': `
    export const Accuracy = { Balanced: 3 };
    export const getForegroundPermissionsAsync = async () => ({ status: 'granted', canAskAgain: true });
    export const requestForegroundPermissionsAsync = async () => ({ status: 'granted', canAskAgain: true });
    // GPS는 붙잡아 두었다가 지역을 바꾼 뒤에 응답한다
    export const getLastKnownPositionAsync = () => new Promise((r) => {
      globalThis.releaseGps = () => r({ coords: { latitude: 37.0, longitude: 127.0 } }); });
    export const getCurrentPositionAsync = () => new Promise(() => {});
    export const reverseGeocodeAsync = async () => [];`,
  '@react-native-async-storage/async-storage': 'export default { getItem: async () => null, setItem: async () => {} };',
  '../constants/weather': `export const WeatherInfo = null, ForecastSlot = null, HourlySlot = null, DailySlot = null;
    export const getConditionFromId = () => 'clear', CONDITION_META = {};`,
  './kma': `export const isInKorea = () => true, takeKmaFail = () => null;
    export const fetchKmaWeather = async (lat, lon) => ({ city: 'kma', temp: lat, condition: 'clear', emoji: '☀️' });`,
  '../lib/sentry': 'export const captureMessage = () => {};',
  '../i18n': 'export const translate = (k) => k;',
  '../utils/storage': `
    export const setLastCoords = async () => {}, getSavedGps = async () => null, setLocPermGranted = async () => {};
    export const getActivePlace = async () => globalThis.active;
    export const getRegions = async () => [{ cd: 'R', name: '제주시', lat: 33.5, lon: 126.5 }];
    export const setActivePlace = async (p) => { globalThis.active = p; };`,
  '../constants/place': 'export const ActivePlace = null; export const regionLabel = (r) => r.name;',
};
registerHooks({
  resolve: (s, c, next) => (mocks[s] ? { url: `mock:${s}`, shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u.startsWith('mock:')
    ? { format: 'module', source: mocks[u.slice(5)], shortCircuit: true }
    : next(u, c)),
});
globalThis.fetch = async () => { throw new TypeError('offline'); }; // 미세먼지·어제 기온 등 보조 조회는 실패해도 된다
const w = await import('./weather.ts');
const tick = () => new Promise((r) => setTimeout(r, 10));

globalThis.active = { kind: 'current' };
const old = w.fetchWeather();             // 현재 위치: GPS 기다리는 중
await tick();
await w.changePlace({ kind: 'region', cd: 'R' }); // 그 사이 홈에서 제주시로 바꾼다
globalThis.releaseGps();                  // 이전 GPS 응답이 늦게 도착
// 이전 요청을 기다리던 화면(앱 복귀 새로고침 등)에도 새 지역 날씨를 준다 — 이전 지역이 화면을 덮지 않게 (1.9.2)
const late = await old;
assert.equal(late.city, '제주시', `늦게 온 이전 위치 날씨가 화면에 전달됨: ${late.city}`);
const now = await w.fetchWeather();
assert.equal(now.city, '제주시', `새 지역 대신 이전 위치 날씨가 캐시됨: ${now.city}`);
console.log('weather.check OK');
process.exit(0);
