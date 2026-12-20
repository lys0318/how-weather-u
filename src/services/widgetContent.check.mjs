// 계정이 바뀌어 보여줄 날씨가 없으면 위젯을 기본 문구로 되돌린다 — 이전 계정의 지역 별칭·메시지가 남지 않게 (1.9.2)
// 실행: node src/services/widgetContent.check.mjs  (Node 23.5+ — 네이티브·저장소는 가짜로 바꿔 끼운다. 계정별 저장은 storage.check)
import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';

const mocks = {
  'react-native': `export const Platform = { OS: 'android' };
    export const NativeModules = { WidgetBridge: { setData: (j) => { globalThis.sent = j; } } };`,
  '../constants/weather': 'export const WeatherInfo = null;',
  '../i18n': 'export const translate = (k) => k;',
  './brief': "export const buildBriefLine = () => '브리핑';",
  './widget': `export const WidgetPayload = null; export { updateWidgetData } from '${new URL('./widget.ts', import.meta.url)}';`,
  '../utils/storage': `export const StoredMessage = null, WidgetChoice = null;
    export const getMessages = async () => [], getWidgetChoice = async () => ({ kind: 'auto' });
    export const getLastWidgetWeather = async () => globalThis.weather;`,
};
registerHooks({
  resolve: (s, c, next) => (mocks[s] ? { url: `mock:${s}`, shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u.startsWith('mock:')
    ? { format: 'module', source: mocks[u.slice(5)], shortCircuit: true }
    : next(u, c)),
});
const { pushWidget } = await import('./widgetContent.ts');

globalThis.weather = { city: '집 · A의 동네', emoji: '☀️', temp: 3, tempMin: 0, tempMax: 5 };
await pushWidget();
assert.match(globalThis.sent, /A의 동네/);

globalThis.weather = null; // 다른 계정 — 아직 받은 날씨가 없다
await pushWidget();
assert.equal(globalThis.sent, '', `이전 계정 내용이 위젯에 남음: ${globalThis.sent}`); // 빈 값 = 네이티브 기본 문구
console.log('widgetContent.check OK');
