import { useState, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { fetchWeather, isLocationPermissionError, onPlaceChange } from '../services/weather';
import { WeatherInfo } from '../constants/weather';
import { freshMinutes } from '../constants/place';
import { getLastWidgetWeatherStamped, getLastCoords } from '../utils/storage';
import { translate } from '../i18n';

interface UseWeatherResult {
  weather: WeatherInfo | null;
  loading: boolean;
  error: string | null;
  /**
   * 위치 권한 거부로 실패한 경우에만 채워진다.
   * canAskAgain=false면 권한 재요청이 시스템에서 무시되므로,
   * 화면은 "다시 시도" 대신 설정 앱으로 보내는 버튼을 보여줘야 한다.
   */
  permissionDenied: { canAskAgain: boolean } | null;
  /** 저장된 날씨를 먼저 보여주는 중이면 몇 분 전 날씨인지, 새 날씨가 오면 null */
  staleMinutes: number | null;
  refetch: () => void;
}

export function useWeather(): UseWeatherResult {
  const [weather, setWeather] = useState<WeatherInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState<{ canAskAgain: boolean } | null>(null);
  const [staleMinutes, setStaleMinutes] = useState<number | null>(null);
  const [trigger, setTrigger] = useState(0);
  const firstLoad = useRef(true);

  useEffect(() => {
    let cancelled = false;
    let showingStale = false;
    let settled = false; // 새 날씨 요청이 끝났으면(성공·실패) 저장된 날씨는 늦게 와도 안 쓴다
    setLoading(true);
    setError(null);
    setPermissionDenied(null);

    // 앱을 새로 열었을 때만: 1시간 이내에 받아 둔 같은 곳 날씨가 있으면 먼저 보여준다
    if (firstLoad.current) {
      firstLoad.current = false;
      Promise.all([getLastWidgetWeatherStamped(), getLastCoords()])
        .then(([saved, coords]) => {
          if (cancelled || settled || !saved) return;
          const min = freshMinutes(saved.savedAt, saved.w.lat, saved.w.lon, coords, Date.now());
          if (min === null) return;
          showingStale = true;
          setWeather(saved.w);
          setStaleMinutes(min);
          setLoading(false);
        })
        .catch(() => {});
    }

    fetchWeather()
      .then((data) => {
        settled = true;
        if (cancelled) return;
        setWeather(data);
        setStaleMinutes(null);
      })
      .catch((err) => {
        settled = true;
        if (cancelled) return;
        // 먼저 보여준 날씨가 있으면 그대로 두고 오류는 띄우지 않는다 (1시간 이내 값)
        if (showingStale) return;
        setError(err?.message ?? translate('common.weatherFail'));
        if (isLocationPermissionError(err)) {
          setPermissionDenied({ canAskAgain: err.canAskAgain });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [trigger]);

  // 고른 지역(또는 계정)이 바뀌면 다시 받는다 — 탭마다 날씨를 따로 들고 있어서
  useEffect(() => onPlaceChange(() => setTrigger((t) => t + 1)), []);

  // 앱이 메모리에 남은 채 다시 열리면 화면이 그대로라, 날씨도 새로 받아야 어제 날씨가 안 남는다.
  // (10분 캐시라 자주 드나들어도 재호출 없음)
  // 첫 성공 전에는 걸지 않는다 — 권한 창이 닫힐 때도 'active'가 와서 요청이 되풀이된다.
  const loaded = weather !== null;
  useEffect(() => {
    if (!loaded) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchWeather().then((w) => { setWeather(w); setStaleMinutes(null); }).catch(() => {});
    });
    return () => sub.remove();
  }, [loaded]);

  return { weather, loading, error, permissionDenied, staleMinutes, refetch: () => setTrigger((t) => t + 1) };
}
