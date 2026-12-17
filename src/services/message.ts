import {
  WeatherCondition,
  TimeOfDay,
  Preference,
  MessageStyle,
} from '../constants/weather';
import { callFunction } from './backend';
import { getCurrentLang } from '../i18n';
import { sanitizeFreeText } from './sanitizeInput';
import { getCachedProfile } from './profile';

export interface MessageContext {
  condition: WeatherCondition;
  timeOfDay: TimeOfDay;
  dayOfWeek: number;
  preference: Preference;
  mood?: string;
  situation?: string;
  style?: MessageStyle;
  tomorrow?: { condition: WeatherCondition; tempMin: number; tempMax: number };
}

export interface GeneratedMessage {
  text: string;
  generatedAt: Date;
  context: MessageContext;
  used?: number;
  limit?: number;
}

export async function generateMessage(ctx: MessageContext): Promise<GeneratedMessage> {
  // 구글 프로필(있으면) — 캐시 조회, 게스트/미작성이면 null
  const profile = await getCachedProfile();
  // 날씨/시간/요일은 enum·숫자로 전달하고, 라벨링은 서버가 lang에 맞춰 처리
  const res = await callFunction('generate-message', {
    condition: ctx.condition,
    timeOfDay: ctx.timeOfDay,
    dayOfWeek: ctx.dayOfWeek,
    preference: ctx.preference,
    mood: sanitizeFreeText(ctx.mood),
    situation: sanitizeFreeText(ctx.situation),
    tomorrow: ctx.tomorrow,
    // 기본 말투는 보내지 않는다 — 서버 이전 버전과도 같은 요청
    ...(ctx.style && ctx.style !== 'default' ? { style: ctx.style } : {}),
    profile: profile ?? undefined,
    lang: getCurrentLang(),
  });

  return {
    text: res.text,
    generatedAt: new Date(),
    context: ctx,
    used: res.used,
    limit: res.limit,
  };
}
