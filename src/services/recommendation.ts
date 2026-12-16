import { WeatherInfo, getTimeOfDay, Place, Social, Cuisine } from '../constants/weather';
import { callFunction } from './backend';
import { getCurrentLang } from '../i18n';

export interface Recommendation {
  text: string;
  generatedAt: Date;
  used?: number;
  limit?: number;
}

/** 활동·음식 추천 — 보내는 날씨는 같고 고른 취향만 다르다 */
async function recommend(
  fn: 'generate-activity' | 'generate-food',
  weather: WeatherInfo,
  prefs?: { place?: Place; social?: Social; cuisine?: Cuisine },
): Promise<Recommendation> {
  const hour = new Date().getHours();
  // 향후 12시간 예보 요약 — condition enum으로 전달 (서버가 언어별 라벨링)
  const forecastPayload = (weather.forecast ?? []).map((f) => ({
    hour: f.hour,
    condition: f.condition,
    temp: f.temp,
    popPercent: Math.round(f.pop * 100),
  }));

  const res = await callFunction(fn, {
    condition: weather.condition,
    timeOfDay: getTimeOfDay(hour),
    hour,
    temp: weather.temp,
    tempMin: weather.tempMin,
    tempMax: weather.tempMax,
    forecast: forecastPayload,
    uvIndex: weather.uvIndex,
    pm10: weather.pm10,
    pm25: weather.pm25,
    rainfall: weather.rainfall,
    place: prefs?.place,
    social: prefs?.social,
    cuisine: prefs?.cuisine,
    tzOffsetMinutes: -new Date().getTimezoneOffset(), // 현지 UTC offset(분), KST=540
    southern: typeof weather.lat === 'number' ? weather.lat < 0 : false, // 남반구 계절 반전
    lang: getCurrentLang(),
  });

  return { text: res.text, generatedAt: new Date(), used: res.used, limit: res.limit };
}

export const generateActivity = (weather: WeatherInfo, prefs?: { place: Place; social: Social }) =>
  recommend('generate-activity', weather, prefs);

export const generateFood = (weather: WeatherInfo, prefs?: { cuisine: Cuisine }) =>
  recommend('generate-food', weather, prefs);
