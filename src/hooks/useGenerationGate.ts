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

/**
 * 게이팅 체크 → (필요 시) 전면광고 → callback 실행
 * 남용 상한 도달 시 onCapped 호출 후 종료.
 * isPremium=true(구독자)면 광고 없이 바로 실행.
 * 광고가 나올 차례에 '광고 없이 만들기'(예보 맞히기 보상)가 있으면 1회 쓰고 넘어간다.
 */
export async function runWithGate(
  callback: () => Promise<void> | void,
  onCapped?: () => void,
  isPremium = false,
): Promise<void> {
  const { canGenerate, skipAd, tickets } = await checkGenerationGate();
  if (!canGenerate) {
    onCapped?.();
    return;
  }
  const noAd = isPremium || skipAd || (tickets > 0 && await spendTicket());
  await showInterstitialThenRun(() => { callback(); }, noAd);
}
