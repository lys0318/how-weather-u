import { useState, useCallback } from 'react';
import { generateMessage, GeneratedMessage, MessageContext } from '../services/message';
import { WeatherInfo, getTimeOfDay, Preference, MsgInputs, findTomorrow } from '../constants/weather';
import { GenError, LIMIT_ERROR, toGenError } from '../services/backend';

interface UseMessageResult {
  message: GeneratedMessage | null;
  loading: boolean;
  error: GenError | null;
  setLimitError: () => void; // 하루 상한이라 만들지 않았을 때 (runWithGate의 onCapped)
  generate: (weather: WeatherInfo, preference: Preference, extras?: MsgInputs) => Promise<boolean>; // 성공하면 true
}

export function useMessage(): UseMessageResult {
  const [message, setMessage] = useState<GeneratedMessage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<GenError | null>(null);

  const generate = useCallback(async (weather: WeatherInfo, preference: Preference, extras?: MsgInputs) => {
    setLoading(true);
    setError(null);

    const now = new Date();
    // 저녁엔 하루 마무리 + 내일 날씨 한 조각을 곁들이도록 내일 예보를 같이 보냄
    const tm = now.getHours() >= 18 ? findTomorrow(weather, now) : undefined;
    const ctx: MessageContext = {
      condition: weather.condition,
      timeOfDay: getTimeOfDay(now.getHours()),
      dayOfWeek: now.getDay(),
      preference,
      mood: extras?.mood,
      situation: extras?.situation,
      style: extras?.style,
      tomorrow: tm && { condition: tm.condition, tempMin: tm.tempMin, tempMax: tm.tempMax },
    };

    try {
      const result = await generateMessage(ctx);
      setMessage(result);
      return true;
    } catch (err) {
      setError(toGenError(err));
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const setLimitError = useCallback(() => setError(LIMIT_ERROR), []);

  return { message, loading, error, generate, setLimitError };
}
