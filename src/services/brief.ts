import {
  WeatherInfo,
  CONDITION_META,
  outfitFor,
  computeUmbrella,
  pickDayParts,
  pickDayPartSlots,
  dominantCondition,
  humidityLevel,
  isWideTempRange,
  collectAlerts,
  findTomorrow,
  tomorrowSlots,
  isSnowSlot,
} from '../constants/weather';
import { translate, getCurrentLang } from '../i18n';

// ── 문구 조립 (판정 로직은 constants/weather.ts) ──────────────

export type BriefLine = { kind: 'temp' | 'rain' | 'alert'; text: string };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * 오늘의 요약 브리핑 — 시간대별 기온 / 비 / 주의 항목.
 * 홈은 전체를, 알림·위젯은 buildBriefLine으로 앞 2줄만 쓴다.
 */
export function buildDailySummary(weather: WeatherInfo, currentHour: number): BriefLine[] {
  const lines: BriefLine[] = [];
  const en = getCurrentLang() === 'en';

  // 1) 시간대별 기온 흐름. 남은 시간대가 없으면(늦은 밤) 오늘 범위로 폴백.
  const parts = pickDayParts(weather, currentHour);
  if (parts.length > 0) {
    const text = parts
      .map((p) => {
        const o = outfitFor(p.temp);
        return translate(`brief.part${cap(p.key)}`, {
          temp: p.temp,
          mood: en ? o.en.name : o.ko.name,
        });
      })
      .join(' · ');
    lines.push({ kind: 'temp', text });
  } else {
    lines.push({
      kind: 'temp',
      text: translate('brief.range', { min: weather.tempMin, max: weather.tempMax }),
    });
  }

  // 2) 비 — 우산 판정은 기존 computeUmbrella 재사용(홈 배너와 동일 임계).
  const u = computeUmbrella(weather, currentHour);
  const wet = u.snow ? 'snow' : 'rain';
  if (u.raining) {
    lines.push({ kind: 'rain', text: translate(`brief.${wet}Now`) });
  } else if (u.needed) {
    const pct = Math.round(u.pop * 100);
    const h = u.hoursUntil ?? 0;
    const absHour = currentHour + h;
    if (h >= 1 && absHour <= 23) {
      // 오늘 안이면 "15시부터", 자정을 넘으면 아래 "곧/시간 뒤" 표현으로
      lines.push({
        kind: 'rain',
        text: pct > 0
          ? translate(`brief.${wet}From`, { hour: absHour, pct })
          : translate(`brief.${wet}FromNoPct`, { hour: absHour }),
      });
    } else {
      lines.push({
        kind: 'rain',
        text: pct > 0 ? translate(`brief.${wet}Soon`, { pct }) : translate(`brief.${wet}SoonNoPct`),
      });
    }
  }

  // 3) 주의 항목 (자외선/미세먼지/바람)
  const alerts = collectAlerts(weather);
  if (alerts.length > 0) {
    const list = alerts.map((a) => translate(`brief.alert${cap(a)}`)).join(' · ');
    lines.push({ kind: 'alert', text: translate('brief.alertLine', { list }) });
  }

  return lines;
}

/** 알림·위젯용 한 줄 요약 — 기온 흐름 + 비 소식까지만 (주의 항목은 길어서 제외) */
export function buildBriefLine(weather: WeatherInfo, currentHour: number): string {
  return buildDailySummary(weather, currentHour)
    .filter((l) => l.kind !== 'alert')
    .map((l) => l.text)
    .join(' · ');
}

// ── 홈 화면용 상세 브리핑 (기상캐스터 톤) ─────────────────────

export type CasterLine = { kind: 'temp' | 'sky' | 'rain' | 'air' | 'closing'; text: string };

/**
 * 문장형 브리핑. 시각·기온을 짚어주고 하늘/습도/주의사항까지 이어서 말한다.
 * 알림·위젯은 여전히 buildBriefLine(축약형)을 쓴다.
 */
export function buildCasterBrief(weather: WeatherInfo, currentHour: number): CasterLine[] {
  const lines: CasterLine[] = [];
  const en = getCurrentLang() === 'en';

  // 1) 시간대별 기온 — "아침 8시에는 22도로 선선하고,"
  const slots = pickDayPartSlots(weather, currentHour);
  if (slots.length > 0) {
    const parts = slots.map((s, i) => {
      const o = outfitFor(s.temp);
      const mood = en ? o.en.name.toLowerCase() : o.ko.phrase; // '{mood}가' — 이름('더움')을 그대로 넣으면 '더움가'가 된다
      // 마지막 조각만 문장을 맺는 어미를 쓴다
      const last = i === slots.length - 1;
      const text = translate(`caster.part${cap(s.key)}${last ? 'End' : ''}`, {
        hour: s.hour,
        temp: s.temp,
        mood,
      });
      return en && last && i > 0 ? `and ${text}` : text;
    });
    lines.push({ kind: 'temp', text: cap(parts.join(' ')) });
  } else {
    lines.push({
      kind: 'temp',
      text: translate('caster.rangeOnly', { min: weather.tempMin, max: weather.tempMax }),
    });
  }

  // 일교차가 크면 한마디 덧붙임
  if (isWideTempRange(weather)) {
    lines.push({
      kind: 'temp',
      text: translate('caster.wideRange', { min: weather.tempMin, max: weather.tempMax }),
    });
  }

  // 어제 대비 최저·최고. 1도 미만 차이는 노이즈라 말하지 않는다.
  // 절대값 대신 차이만 — 어제 기온은 Open-Meteo, 화면의 오늘 기온은 기상청이라 섞으면 어긋난다.
  const vy = weather.vsYesterday;
  if (vy) {
    const deg = (d: number) =>
      translate(d > 0 ? 'caster.degUp' : 'caster.degDown', { deg: Math.abs(d) });
    const hi = Math.abs(vy.maxDelta) >= 1;
    const lo = Math.abs(vy.minDelta) >= 1;
    if (hi && lo) {
      lines.push({
        kind: 'temp',
        text: translate('caster.vsYesterdayBoth', { max: deg(vy.maxDelta), min: deg(vy.minDelta) }),
      });
    } else if (hi) {
      lines.push({ kind: 'temp', text: translate('caster.vsYesterdayMax', { phrase: deg(vy.maxDelta) }) });
    } else if (lo) {
      lines.push({ kind: 'temp', text: translate('caster.vsYesterdayMin', { phrase: deg(vy.minDelta) }) });
    }
  }

  // 2) 하늘 상태 — 오늘 대부분을 차지하는 컨디션
  const dom = dominantCondition(weather, currentHour);
  const meta = CONDITION_META[dom.condition];
  const u = computeUmbrella(weather, currentHour);
  const wet = u.snow ? 'snow' : 'rain';
  // 70% 이상이면 "하루 종일", 아니면 "대체로".
  // 단, 비가 예보돼 있는데 "하루 종일 맑음"이라고 하면 틀린 말이 되니 "대체로"로 낮춘다.
  const allDay = dom.ratio >= 0.7 && ([...RAINY, 'snow'].includes(dom.condition) || !u.needed);
  lines.push({
    kind: 'sky',
    text: cap(translate(allDay ? 'caster.skyAllDay' : 'caster.skyMostly', {
      sky: en ? meta.en.toLowerCase() : meta.koAdj,
    })),
  });

  // 3) 비 — 시각을 명시
  if (u.raining) {
    lines.push({ kind: 'rain', text: translate(`caster.${wet}Now`) });
  } else if (u.needed) {
    const pct = Math.round(u.pop * 100);
    const h = u.hoursUntil ?? 0;
    const absHour = currentHour + h;
    if (h >= 1 && absHour <= 23) {
      lines.push({ kind: 'rain', text: translate(`caster.${wet}From`, { hour: absHour, pct }) });
    } else {
      lines.push({ kind: 'rain', text: translate(`caster.${wet}Soon`, { pct }) });
    }
  }

  // 4) 습도 — 체감에 영향이 큰 구간만 언급
  const hl = humidityLevel(weather.humidity);
  if (hl !== 1) {
    const key = hl === 0 ? 'humidDry' : hl === 2 ? 'humidMuggy' : 'humidVery';
    lines.push({ kind: 'air', text: translate(`caster.${key}`, { pct: weather.humidity }) });
  }

  // 5) 주의 항목 (자외선/미세먼지/바람)
  const alerts = collectAlerts(weather);
  if (alerts.length > 0) {
    const list = alerts.map((a) => translate(`brief.alert${cap(a)}`)).join(', ');
    lines.push({ kind: 'air', text: translate('caster.alertLine', { list }) });
  }

  // 6) 마무리 — 옷차림 한마디
  const o = outfitFor(weather.feelsLike);
  lines.push({
    kind: 'closing',
    text: translate('caster.closing', { advice: en ? o.en.desc : o.ko.desc }),
  });

  return lines;
}

const RAINY = ['rain', 'drizzle', 'thunderstorm'];

/**
 * 저녁용 내일 브리핑 — 기온 흐름 / 하늘 / 챙길 것(우산) / 옷차림.
 * 내일 예보가 없으면 빈 배열(호출부가 오늘 브리핑으로 폴백).
 */
export function buildTomorrowBrief(weather: WeatherInfo, now: Date): CasterLine[] {
  const day = findTomorrow(weather, now);
  if (!day) return [];
  const en = getCurrentLang() === 'en';
  const slots = tomorrowSlots(weather, now.getHours());
  const near = (hour: number) => {
    let best: (typeof slots)[number] | undefined;
    for (const s of slots) {
      if (Math.abs(s.hour - hour) <= 3 && (!best || Math.abs(s.hour - hour) < Math.abs(best.hour - hour))) best = s;
    }
    return best;
  };
  const lines: CasterLine[] = [];

  // 1) 기온 — 아침·낮 시각이 있으면 짚고, 없으면 범위만
  const am = near(8);
  const pm = near(14);
  lines.push({
    kind: 'temp',
    text: am && pm
      ? translate('tomorrow.parts', { amHour: am.hour, am: am.temp, pmHour: pm.hour, pm: pm.temp, min: day.tempMin, max: day.tempMax })
      : translate('tomorrow.range', { min: day.tempMin, max: day.tempMax }),
  });
  if (day.tempMax - day.tempMin >= 10) {
    lines.push({ kind: 'temp', text: translate('tomorrow.wideRange') });
  }

  // 2) 하늘 — 내일 낮 시간 슬롯의 최빈값(daily.condition은 밤 슬롯에 쏠림), 없으면 daily
  let sky = day.condition;
  if (slots.length > 0) {
    const count = new Map<string, number>();
    for (const s of slots) count.set(s.condition, (count.get(s.condition) ?? 0) + 1);
    sky = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0] as typeof sky;
  }
  const meta = CONDITION_META[sky];
  lines.push({ kind: 'sky', text: translate('tomorrow.sky', { sky: en ? meta.en.toLowerCase() : meta.koAdj, emoji: meta.emoji }) });

  // 3) 챙길 것 — 비 시각을 알면 시각까지, 아니면 하루 최대 강수확률
  // 눈이 끼면 강수확률이 높아도 "비"가 아니라 눈 안내
  const rainSlot = slots.find((s) => RAINY.includes(s.condition) || s.pop >= 0.3);
  if (day.condition === 'snow' || slots.some((s) => s.condition === 'snow') || (rainSlot && isSnowSlot(rainSlot))) {
    lines.push({ kind: 'rain', text: translate('tomorrow.snow') });
  } else if (rainSlot) {
    lines.push({ kind: 'rain', text: translate('tomorrow.rainFrom', { hour: rainSlot.hour, pct: Math.round(rainSlot.pop * 100) }) });
  } else if (day.pop >= 0.3 || RAINY.includes(day.condition)) {
    lines.push({ kind: 'rain', text: translate('tomorrow.rainChance', { pct: Math.round(day.pop * 100) }) });
  }

  // 4) 옷차림 — 낮 기온 기준
  const o = outfitFor(pm?.temp ?? day.tempMax);
  const oo = en ? o.en : o.ko;
  lines.push({
    kind: 'closing',
    text: translate('tomorrow.outfit', { advice: oo.desc, items: oo.items.slice(0, 3).join(en ? ', ' : '·') }),
  });

  return lines;
}
