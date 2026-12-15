// 예보를 이겨라 — 날짜·채점·연속 계산 (순수 함수, logic.check.ts로 확인)

export type Guess = 'up' | 'down';
export type Result = 'win' | 'lose' | 'void';

/** KST 날짜 'YYYY-MM-DD' */
export function kstYmd(offsetDays: number, now = Date.now()): string {
  return new Date(now + 9 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);
}

/** 고를 날. 보통 내일인데, 새벽 0~4시엔 아직 안 잔 사람이 말하는 '내일'인 오늘로 묻는다 */
export function targetYmd(now = Date.now()): string {
  return kstYmd(new Date(now + 9 * 3600e3).getUTCHours() < 5 ? 0 : 1, now);
}

/** 낮 관측이 끝난 마지막 날 — 18시 실황은 18:40부터 제공된다 */
export function lastFinishedYmd(now = Date.now()): string {
  const kst = new Date(now + 9 * 3600e3);
  const done = kst.getUTCHours() * 60 + kst.getUTCMinutes() >= 18 * 60 + 40;
  return kstYmd(done ? 0 : -1, now);
}

/** 단기예보 발표 시각 (02·05·…·23시, 10분 뒤 제공) */
export function vilageBase(now = Date.now()): { base_date: string; base_time: string } {
  const kst = new Date(now + 9 * 3600e3 - 10 * 60e3); // 10분 뺀 시각 기준으로 가장 가까운 발표
  const h = kst.getUTCHours();
  const t = h < 2 ? 23 : h - ((h - 2) % 3);
  const day = h < 2 ? new Date(kst.getTime() - 86400e3) : kst;
  return { base_date: day.toISOString().slice(0, 10).replace(/-/g, ''), base_time: `${String(t).padStart(2, '0')}00` };
}

/** 정확히 같으면 어느 쪽을 골랐든 정답 */
export function gradeGuess(guess: Guess, forecast: number, actual: number): 'win' | 'lose' {
  if (actual === forecast) return 'win';
  return (actual > forecast) === (guess === 'up') ? 'win' : 'lose';
}

/**
 * 며칠 연속 맞혔나. rows는 최신순, 내일 것부터 거슬러 올라간다.
 * 하루라도 빼먹거나 틀리면 끝. 결과 전·무효는 끊지도 세지도 않는다.
 */
export function streakOf(rows: { ymd: string; result: Result | null }[], tomorrow: string): number {
  let n = 0;
  let prev = tomorrow;
  for (const r of rows) {
    if (Date.parse(prev) - Date.parse(r.ymd) > 86400e3 || r.result === 'lose') break;
    if (r.result === 'win') n++;
    prev = r.ymd;
  }
  return n;
}
