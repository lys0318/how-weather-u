// 예보를 이겨라 — forecast-game Edge Function 래퍼 (한국 전용)
import { callFunction } from './backend';
import { dfsXyConv } from './kma';

export type Guess = 'up' | 'down';

export interface GameState {
  tomorrow: { ymd: string; forecast: number | null; guess: Guess | null };
  /** 가장 최근 예측. result가 null이면 아직 결과 전 */
  last: {
    ymd: string;
    forecast: number;
    guess: Guess;
    actual: number | null;
    result: 'win' | 'lose' | 'void' | null;
  } | null;
  streak: number;
  /** 남은 '광고 없이 만들기' 횟수 */
  tickets: number;
}

export function fetchGame(lat: number, lon: number): Promise<GameState> {
  return callFunction<GameState>('forecast-game', { action: 'state', ...dfsXyConv(lat, lon) });
}

/** 보고 있던 예보값을 같이 보낸다 — 그사이 예보가 바뀌었으면 서버가 저장하지 않고 새 예보를 돌려준다 */
export function submitGuess(lat: number, lon: number, seen: GameState['tomorrow'], guess: Guess): Promise<GameState> {
  return callFunction<GameState>('forecast-game', {
    action: 'guess', ...dfsXyConv(lat, lon), ymd: seen.ymd, forecast: seen.forecast, guess,
  });
}

/** 광고 없이 만들기 1회 쓰기. 쓰지 못했으면 false (평소처럼 광고) */
export async function spendTicket(): Promise<boolean> {
  try {
    return (await callFunction<{ ok: boolean }>('forecast-game', { action: 'use_ticket' })).ok;
  } catch {
    return false;
  }
}
