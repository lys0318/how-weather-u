// 생성 전 광고/제한 게이팅 공용 훅
import { fetchTodayUsage } from '../services/usage';
import { showInterstitialThenRun } from '../services/ads';
import { spendTicket } from '../services/forecastGame';

/**
 * 오늘 첫 생성(used===0)이면 skipAd=true (광고 없이 무료).
 * 남용 상한(ABUSE_CAP) 초과면 canGenerate=false.
 * 서버 조회 실패 시 낙관적으로 허용 (firstFree 처리).
 */
export async function checkGenerationGate(): Promise<{
  canGenerate: boolean;
  skipAd: boolean;
  tickets: number;
}> {
  const usage = await fetchTodayUsage();
  if (!usage) return { canGenerate: true, skipAd: true, tickets: 0 };
  return {
    canGenerate: usage.used < usage.limit,
    skipAd: usage.used === 0,
    tickets: usage.tickets,
  };
}

export interface GateOptions {
  /** 구독자가 아님이 지금 계정으로 확인됐을 때만 true (PremiumContext) — 확인 전·계정 전환 중엔 광고를 띄우지 않는다 */
  adsAllowed: boolean;
  /** 하루 남용 상한 — 만들지 않고 화면에 한도 안내를 띄운다 */
  onCapped: () => void;
  noAd?: boolean;
}

/**
 * 게이팅 체크 → (필요 시) 전면광고 → callback 실행
 * 남용 상한 도달 시 onCapped 호출 후 종료.
 * adsAllowed=false(구독자·확인 전)면 광고 없이 바로 실행.
 * 광고가 나올 차례에 '광고 없이 만들기'(예보 맞히기 보상)가 있으면 광고 없이 만들고,
 * 만들기에 성공했을 때만 1회 쓴다 (callback이 false를 돌려주면 실패로 보고 그대로 둔다).
 * noAd=true면 광고도 생성권도 없이 실행한다 — 방금 실패한 생성을 다시 시도할 때
 * (서버는 생성 전에 사용 기록을 남겨서, 실패한 것도 오늘 횟수에 들어가 광고 차례가 된다).
 * 끝나면(생성권 차감까지) resolve.
 */
export async function runWithGate(
  callback: () => Promise<boolean | void> | boolean | void,
  { adsAllowed, onCapped, noAd = false }: GateOptions,
): Promise<void> {
  const { canGenerate, skipAd, tickets } = await checkGenerationGate();
  if (!canGenerate) {
    onCapped();
    return;
  }
  const adTurn = adsAllowed && !skipAd && !noAd;
  // shortcut: 1장 남았을 때 연달아 누르면 둘 다 광고 없이 지나갈 수 있음, 악용이 보이면 서버에서 예약 차감으로
  const useTicket = adTurn && tickets > 0;
  await new Promise<void>((done) => {
    showInterstitialThenRun(() => {
      (async () => {
        if ((await callback()) !== false && useTicket) await spendTicket();
      })().catch(() => {}).finally(done);
    }, !adTurn || useTicket);
  });
}
