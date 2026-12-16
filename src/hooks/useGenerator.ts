import { useState, useCallback } from 'react';
import { translate } from '../i18n';

/** 생성 함수 하나를 감싸 결과·로딩·오류 상태를 준다 (활동·음식·운세 공용). fn은 모듈 함수처럼 바뀌지 않는 것을 넘길 것 */
export function useGenerator<A extends unknown[], T>(fn: (...args: A) => Promise<T>) {
  const [result, setResult] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 성공하면 true
  const generate = useCallback(
    async (...args: A): Promise<boolean> => {
      setLoading(true);
      setError(null);
      try {
        setResult(await fn(...args));
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : translate('common.genError'));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [fn]
  );

  return { result, loading, error, generate };
}
