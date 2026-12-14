// 광고 없는 생성권 — 예보 맞히기 정답 1건 = 1장, 채점 후 7일 동안 쓸 수 있다
import { supabaseAdmin } from './limit.ts';

const TICKET_DAYS = 7;

/** 아직 안 쓴 생성권의 날짜 목록 (오래된 것부터) */
export async function openTickets(userId: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from('forecast_guess')
    .select('ymd')
    .eq('user_id', userId)
    .eq('result', 'win')
    .is('ticket_used_at', null)
    .gte('graded_at', new Date(Date.now() - TICKET_DAYS * 86400e3).toISOString())
    .order('ymd');
  if (error) throw error;
  return (data ?? []).map((r: { ymd: string }) => r.ymd);
}
