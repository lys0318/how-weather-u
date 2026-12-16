// 예보를 이겨라 — 내일(새벽엔 오늘) 낮 최고기온이 예보보다 높을지 낮을지 고르고, 다음 날 저녁 채점한다
//
// 예보도 관측도 '낮 9~18시 정각 기온의 최댓값'으로 비교한다. 기상청 공식 일최고기온은 정각 값보다
// 평균 0.5도 높아서 그걸로 채점하면 '높다'가 76%로 쏠린다 (2026-12 실측 49건, 정각끼리는 거의 반반).
//
// action: state(내 상태) / guess(고르기) / use_ticket(생성권 쓰기) / grade(pg_cron이 저녁마다 호출)

import { corsHeaders } from '../_shared/cors.ts';
import { requireUser, supabaseAdmin } from '../_shared/limit.ts';
import { openTickets } from '../_shared/ticket.ts';
import { gradeGuess, Guess, kstYmd, lastFinishedYmd, streakOf, targetYmd, vilageBase } from './logic.ts';

const DAY_HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** 앱 날씨 화면과 같은 요청이라 대개 kma-proxy 캐시에서 바로 나온다 */
async function kma(endpoint: string, base: { base_date: string; base_time: string }, nx: number, ny: number): Promise<any[]> {
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/kma-proxy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint, ...base, nx, ny, numOfRows: 1000, pageNo: 1 }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error ?? `kma-proxy ${res.status}`);
  return body.items;
}

/** 그날 낮 정각 예보기온의 최댓값. 최신 발표가 아직 없으면 직전 발표로. */
async function forecastHigh(nx: number, ny: number, ymd: string): Promise<number | null> {
  const day = ymd.replace(/-/g, '');
  for (const hoursBack of [0, 3]) {
    try {
      const items = await kma('getVilageFcst', vilageBase(Date.now() - hoursBack * 3600e3), nx, ny);
      const temps = items
        .filter((i) => i.category === 'TMP' && i.fcstDate === day && DAY_HOURS.includes(Number(i.fcstTime) / 100))
        .map((i) => Number(i.fcstValue));
      if (temps.length) return Math.round(Math.max(...temps));
    } catch (e) {
      console.warn('[forecast-game] 예보 조회 실패', e instanceof Error ? e.message : e);
    }
  }
  return null;
}

/** 그날 낮 정각 관측기온의 최댓값. 빠진 시각이 많으면 최고기온을 놓쳤을 수 있어 null. */
async function observedHigh(nx: number, ny: number, ymd: string): Promise<number | null> {
  const base_date = ymd.replace(/-/g, '');
  const temps = (await Promise.all(DAY_HOURS.map(async (h) => {
    try {
      const items = await kma('getUltraSrtNcst', { base_date, base_time: `${String(h).padStart(2, '0')}00` }, nx, ny);
      return Number(items.find((i) => i.category === 'T1H')?.obsrValue);
    } catch {
      return NaN;
    }
  }))).filter((t) => Math.abs(t) < 60); // 결측은 -999 같은 값으로 온다
  return temps.length >= 8 ? Math.max(...temps) : null;
}

/**
 * 낮이 끝났는데 아직 채점 안 된 것을 채점한다. userId를 주면 그 사람 것만.
 * shortcut: 한 번에 500건·격자 5곳씩, 하루 참여자가 수백 명을 넘으면 격자별 결과를 표로 빼고 SQL로 일괄 채점
 */
async function gradeDue(userId?: string): Promise<number> {
  let q = supabaseAdmin.from('forecast_guess').select('user_id, ymd, nx, ny, forecast, guess')
    .is('result', null).lte('ymd', lastFinishedYmd()).order('ymd').limit(500);
  if (userId) q = q.eq('user_id', userId);
  const { data, error } = await q;
  if (error) throw error;

  const groups = new Map<string, any[]>();
  for (const r of data ?? []) {
    const key = `${r.ymd}|${r.nx}|${r.ny}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  let graded = 0;
  const gradeGroup = async (rows: any[]) => {
    const { ymd, nx, ny } = rows[0];
    const actual = await observedHigh(nx, ny, ymd);
    // 실황은 하루가 지나면 다시 받을 수 없다 → 그때까지 못 받았으면 무효
    if (actual === null && ymd >= kstYmd(-1)) return;
    await Promise.all(rows.map(async (r) => {
      const { error } = await supabaseAdmin.from('forecast_guess').update({
        actual,
        result: actual === null ? 'void' : gradeGuess(r.guess, r.forecast, actual),
        graded_at: new Date().toISOString(),
        nx: null,
        ny: null,
      }).eq('user_id', r.user_id).eq('ymd', ymd).is('result', null);
      if (error) throw error;
      graded++;
    }));
  };
  const list = [...groups.values()];
  for (let i = 0; i < list.length; i += 5) await Promise.all(list.slice(i, i + 5).map(gradeGroup));
  return graded;
}

async function state(userId: string, nx: number, ny: number) {
  await gradeDue(userId).catch((e) => console.error('[forecast-game] 채점 실패', e)); // 채점이 안 돼도 화면은 보여준다
  const tomorrow = targetYmd();
  const [{ data, error }, tickets] = await Promise.all([
    supabaseAdmin.from('forecast_guess').select('ymd, forecast, guess, actual, result')
      .eq('user_id', userId).order('ymd', { ascending: false }).limit(60),
    openTickets(userId),
  ]);
  if (error) throw error;
  const rows = data ?? [];
  const mine = rows.find((r: any) => r.ymd === tomorrow);
  return {
    tomorrow: { ymd: tomorrow, forecast: mine?.forecast ?? await forecastHigh(nx, ny, tomorrow), guess: mine?.guess ?? null },
    // 일주일(생성권 기한) 안의 가장 최근 예측
    last: rows.find((r: any) => r.ymd < tomorrow && r.ymd >= kstYmd(-7)) ?? null,
    streak: streakOf(rows, tomorrow),
    tickets: tickets.length,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'JSON 본문이 필요합니다' }, 400);
  }

  try {
    // pg_cron만 부른다 — 예약 작업이 보내는 비밀값을 DB(Vault)에서 확인 (008 마이그레이션).
    // 결과는 여러 번 불려도 같지만, 아무나 반복 호출해 기상청 호출량을 쓰지 못하게 막는다.
    if (body.action === 'grade') {
      const { data: ok } = await supabaseAdmin.rpc('is_cron_secret', { s: req.headers.get('x-cron-secret') ?? '' });
      if (ok !== true) return json({ error: '권한이 없습니다' }, 403);
      return json({ graded: await gradeDue() });
    }

    const user = await requireUser(req).catch(() => null);
    if (!user) return json({ error: '로그인이 필요합니다' }, 401);

    if (body.action === 'use_ticket') {
      const [ymd] = await openTickets(user.id);
      if (!ymd) return json({ ok: false });
      const { data, error } = await supabaseAdmin.from('forecast_guess')
        .update({ ticket_used_at: new Date().toISOString() })
        .eq('user_id', user.id).eq('ymd', ymd).is('ticket_used_at', null).select('ymd');
      if (error) throw error;
      return json({ ok: (data ?? []).length === 1 });
    }

    const nx = Number(body.nx), ny = Number(body.ny);
    if (![nx, ny].every((v) => Number.isInteger(v) && v >= 1 && v <= 200)) return json({ error: '격자 범위 오류' }, 400);

    if (body.action === 'state') return json(await state(user.id, nx, ny));

    if (body.action === 'guess') {
      const guess = body.guess as Guess;
      if (guess !== 'up' && guess !== 'down') return json({ error: 'guess 값 오류' }, 400);
      const ymd = targetYmd();
      const forecast = await forecastHigh(nx, ny, ymd);
      if (forecast === null) return json({ error: '예보를 받지 못했습니다' }, 502);
      // 화면에 보이던 예보·날짜 그대로일 때만 받는다. 그사이 바뀌었으면 새 예보로 다시 고르게 한다.
      if (forecast === body.forecast && ymd === body.ymd) {
        const { error } = await supabaseAdmin.from('forecast_guess').insert({ user_id: user.id, ymd, nx, ny, forecast, guess });
        if (error && error.code !== '23505') throw error; // 23505 = 이미 골랐음 → 처음 고른 것 유지
      }
      return json(await state(user.id, nx, ny));
    }

    return json({ error: '알 수 없는 action' }, 400);
  } catch (err) {
    console.error('[forecast-game]', err);
    return json({ error: '잠시 후 다시 시도해주세요' }, 500);
  }
});
