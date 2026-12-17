import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import InputSheet from '../components/InputSheet';
import { useWeather } from '../hooks/useWeather';
import { useMessage } from '../hooks/useMessage';
import { useGenerator } from '../hooks/useGenerator';
import { generateActivity as fetchActivity, generateFood as fetchFood } from '../services/recommendation';
import { generateFortune as fetchFortune } from '../services/fortune';
import { runWithGate } from '../hooks/useGenerationGate';
import { fetchTodayUsage } from '../services/usage';
import { prettifyError, isLimitError, GenError } from '../services/backend';
import { Preference } from '../constants/weather';
import { logAppEvent } from '../services/appEvent';
import AppBanner from '../components/AppBanner';
import NativeAdCard from '../components/NativeAdCard';
import { COLORS, FONTS, RADII, WIDE } from '../constants/theme';
import { useI18n } from '../i18n';
import { useAuth } from '../contexts/AuthContext';
import { usePremium } from '../contexts/PremiumContext';
import { saveMessage, saveEntry, getGenPrefs, setGenPrefs, getMsgStyle, setMsgStyle } from '../utils/storage';
import { TonePickerModal } from '../components/HomeModals';
import { GenPrefs, DEFAULT_GEN_PREFS, Place, Social, Cuisine, MessageStyle } from '../constants/weather';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback } from 'react';
import { setStatusBarStyle } from 'expo-status-bar';

type Card = 'msg' | 'act' | 'food' | 'fort';

export default function MessagingScreen() {
  const { weather } = useWeather();
  const { message, loading: msgLoading, error: msgError, generate: generateMsg, setLimitError: msgCapped } = useMessage();
  const { result: activity, loading: actLoading, error: actError, generate: generateActivity, setLimitError: actCapped } = useGenerator(fetchActivity);
  const { result: food, loading: foodLoading, error: foodError, generate: generateFood, setLimitError: foodCapped } = useGenerator(fetchFood);
  const { result: fortune, loading: fortLoading, error: fortError, generate: generateFortune, setLimitError: fortCapped } = useGenerator(fetchFortune);
  // 하루 상한이면 그 카드에 한도 안내를 띄운다
  const capped: Record<Card, () => void> = { msg: msgCapped, act: actCapped, food: foodCapped, fort: fortCapped };
  const { t } = useI18n();
  const { isGuest } = useAuth();
  const { isPremium, adsAllowed } = usePremium();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [genPrefs, setGenPrefsState] = useState<GenPrefs>(DEFAULT_GEN_PREFS);
  const [actSheet, setActSheet] = useState(false);
  const [foodSheet, setFoodSheet] = useState(false);
  const [mood, setMood] = useState('');
  const [situation, setSituation] = useState('');
  const [selectedPref, setSelectedPref] = useState<Preference | undefined>(undefined);
  const lastInputs = useRef<{ mood?: string; situation?: string }>({});
  // 예보를 이겨라로 받은 '광고 없이 만들기' 남은 횟수
  const [tickets, setTickets] = useState(0);
  const loadTickets = useCallback(() => { fetchTodayUsage().then((u) => { if (u) setTickets(u.tickets); }); }, []);
  // 만들기에 성공하면 생성권을 썼을 수 있어 끝나면 다시 센다
  // 카드마다 마지막으로 실행한 것을 기억해 실패하면 같은 입력으로 '다시 시도'한다
  const lastRuns = useRef<Partial<Record<Card, () => Promise<boolean>>>>({});
  const gate = (card: Card, run: () => Promise<boolean>) => {
    lastRuns.current[card] = run;
    return runWithGate(run, { adsAllowed, onCapped: capped[card] }).finally(loadTickets);
  };
  // 다시 시도는 광고 없이 — 실패한 생성도 서버엔 오늘 횟수로 남아 그냥 다시 누르면 광고가 나온다
  const retryBtn = (card: Card, error: GenError | null, loading: boolean) => {
    const run = lastRuns.current[card];
    if (!error || loading || !run || isLimitError(error)) return null;
    return (
      <TouchableOpacity onPress={() => runWithGate(run, { adsAllowed, onCapped: capped[card], noAd: true }).finally(loadTickets)} style={styles.retry} hitSlop={8}>
        <Text style={styles.retryText}>{t('common.retry')}</Text>
      </TouchableOpacity>
    );
  };
  useEffect(() => { getGenPrefs().then(setGenPrefsState).catch(() => {}); }, []);
  // 말투 — 홈과 같은 저장값 (마지막에 고른 것)
  const [msgStyle, setMsgStyleState] = useState<MessageStyle>('default');
  useFocusEffect(useCallback(() => { getMsgStyle().then(setMsgStyleState).catch(() => {}); }, []));
  const pickStyle = (st: MessageStyle) => { setMsgStyleState(st); setMsgStyle(st).catch(() => {}); };
  const persistPrefs = (next: GenPrefs) => { setGenPrefsState(next); setGenPrefs(next).catch(() => {}); };

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('dark');
      loadTickets();
    }, [loadTickets]),
  );

  // 생성된 메시지/활동/음식/운세를 히스토리에 저장 (게스트는 저장 안 함)
  useEffect(() => {
    if (message && weather && !isGuest) saveMessage(message, weather.emoji, lastInputs.current).catch(() => {});
  }, [message]);
  useEffect(() => {
    if (activity && weather && !isGuest) saveEntry(activity.text, weather.emoji, weather.condition, 'activity').catch(() => {});
  }, [activity]);
  useEffect(() => {
    if (food && weather && !isGuest) saveEntry(food.text, weather.emoji, weather.condition, 'food').catch(() => {});
  }, [food]);
  useEffect(() => {
    if (fortune && weather && !isGuest) saveEntry(fortune.text, weather.emoji, weather.condition, 'fortune').catch(() => {});
  }, [fortune]);


  const handlePickPreference = (pref: Preference) => {
    setPickerOpen(false);
    if (!weather) return;
    lastInputs.current = { mood: mood.trim() || undefined, situation: situation.trim() || undefined };
    const inputs = { ...lastInputs.current, style: msgStyle };
    if (msgStyle !== 'default') logAppEvent('style');
    gate('msg', async () => {
      const ok = await generateMsg(weather, pref, inputs);
      // 실패하면 적어둔 기분·상황을 되돌려 다시 쓰지 않게
      if (!ok) { setMood(inputs.mood ?? ''); setSituation(inputs.situation ?? ''); }
      return ok;
    });
    setMood(''); setSituation('');
  };

  const handleActivity = () => setActSheet(true);
  const handleFood = () => setFoodSheet(true);

  const submitActivity = () => {
    setActSheet(false);
    if (!weather) return;
    gate('act', () => generateActivity(weather, { place: genPrefs.place, social: genPrefs.social }));
  };
  const submitFood = () => {
    setFoodSheet(false);
    if (!weather) return;
    gate('food', () => generateFood(weather, { cuisine: genPrefs.cuisine }));
  };

  const handleFortune = () => {
    if (!weather) return;
    gate('fort', () => generateFortune(weather));
  };

  const noWeather = !weather;

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, !isPremium && tickets > 0 && { marginBottom: 8 }]}>{t('tabs.messaging')}</Text>
        {!isPremium && tickets > 0 && <Text style={styles.tickets}>{t('game.tickets', { n: tickets })}</Text>}

        {/* 오늘의 메시지 */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardIcon}>💌</Text>
            <Text style={styles.cardLabel}>{t('home.getMessage')}</Text>
          </View>
          {message && (
            <Text style={styles.cardText}>{message.text}</Text>
          )}
          {msgError && <Text style={styles.errorText}>{prettifyError(msgError, t)}</Text>}
          {retryBtn('msg', msgError, msgLoading)}
          <TouchableOpacity
            style={[styles.btn, (msgLoading || noWeather) && styles.btnDisabled]}
            onPress={() => { setSelectedPref(undefined); setPickerOpen(true); }}
            disabled={msgLoading || noWeather}
          >
            {msgLoading ? (
              <ActivityIndicator color={COLORS.emberText} size="small" />
            ) : (
              <Text style={styles.btnText}>
                {message ? t('home.getAnotherMessage') : t('home.getMessage')}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* 활동 추천 */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardIcon}>🌿</Text>
            <Text style={styles.cardLabel}>{t('home.activityLabel')}</Text>
          </View>
          {activity && (
            <Text style={styles.cardText}>{activity.text}</Text>
          )}
          {actError && <Text style={styles.errorText}>{prettifyError(actError, t)}</Text>}
          {retryBtn('act', actError, actLoading)}
          <TouchableOpacity
            style={[styles.ghostBtn, (actLoading || noWeather) && styles.btnDisabled]}
            onPress={handleActivity}
            disabled={actLoading || noWeather}
          >
            {actLoading ? (
              <ActivityIndicator color={COLORS.ink2} size="small" />
            ) : (
              <Text style={styles.ghostBtnText}>
                {activity ? t('home.activityAnother') : t('home.activityCta')}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* 음식 추천 */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardIcon}>🍵</Text>
            <Text style={styles.cardLabel}>{t('home.foodLabel')}</Text>
          </View>
          {food && (
            <Text style={styles.cardText}>{food.text}</Text>
          )}
          {foodError && <Text style={styles.errorText}>{prettifyError(foodError, t)}</Text>}
          {retryBtn('food', foodError, foodLoading)}
          <TouchableOpacity
            style={[styles.ghostBtn, (foodLoading || noWeather) && styles.btnDisabled]}
            onPress={handleFood}
            disabled={foodLoading || noWeather}
          >
            {foodLoading ? (
              <ActivityIndicator color={COLORS.ink2} size="small" />
            ) : (
              <Text style={styles.ghostBtnText}>
                {food ? t('home.foodAnother') : t('home.foodCta')}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* 네이티브 광고 (피드 중간) */}
        <NativeAdCard />

        {/* 오늘의 운세 */}
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardIcon}>🔮</Text>
            <Text style={styles.cardLabel}>{t('messaging.fortune')}</Text>
          </View>
          {fortune && (
            <Text style={styles.cardText}>{fortune.text}</Text>
          )}
          {fortError && <Text style={styles.errorText}>{prettifyError(fortError, t)}</Text>}
          {retryBtn('fort', fortError, fortLoading)}
          <TouchableOpacity
            style={[styles.ghostBtn, (fortLoading || noWeather) && styles.btnDisabled]}
            onPress={handleFortune}
            disabled={fortLoading || noWeather}
          >
            {fortLoading ? (
              <ActivityIndicator color={COLORS.ink2} size="small" />
            ) : (
              <Text style={styles.ghostBtnText}>
                {fortune ? t('messaging.fortuneAnother') : t('messaging.fortuneCta')}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {noWeather && (
          <Text style={styles.noWeather}>{t('home.weatherLoading')}</Text>
        )}
      </ScrollView>

      {/* 메시지 톤·말투 선택 — 홈과 같은 창 */}
      <TonePickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        mood={mood}
        onMood={setMood}
        situation={situation}
        onSituation={setSituation}
        selected={selectedPref}
        onSelect={setSelectedPref}
        onSubmit={handlePickPreference}
        style={msgStyle}
        onStyle={pickStyle}
      />

      <InputSheet
        visible={actSheet}
        title={t('gen.titleActivity')}
        submitLabel={t('gen.submit')}
        onClose={() => setActSheet(false)}
        onSubmit={submitActivity}
      >
        <View style={styles.chipRow}>
          {(['indoor', 'outdoor', 'random'] as Place[]).map((p) => (
            <TouchableOpacity key={p}
              style={[styles.chip, genPrefs.place === p && styles.chipOn]}
              onPress={() => persistPrefs({ ...genPrefs, place: p })}>
              <Text style={[styles.chipText, genPrefs.place === p && styles.chipTextOn]}>
                {t(p === 'indoor' ? 'gen.placeIndoor' : p === 'outdoor' ? 'gen.placeOutdoor' : 'gen.placeRandom')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.chipRow}>
          {(['solo', 'group'] as Social[]).map((s) => (
            <TouchableOpacity key={s}
              style={[styles.chip, genPrefs.social === s && styles.chipOn]}
              onPress={() => persistPrefs({ ...genPrefs, social: s })}>
              <Text style={[styles.chipText, genPrefs.social === s && styles.chipTextOn]}>
                {t(s === 'solo' ? 'gen.solo' : 'gen.group')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </InputSheet>

      <InputSheet
        visible={foodSheet}
        title={t('gen.titleFood')}
        submitLabel={t('gen.submit')}
        onClose={() => setFoodSheet(false)}
        onSubmit={submitFood}
      >
        <View style={styles.chipRow}>
          {(['korean', 'japanese', 'chinese', 'western'] as Cuisine[]).map((c) => (
            <TouchableOpacity key={c}
              style={[styles.chip, genPrefs.cuisine === c && styles.chipOn]}
              onPress={() => persistPrefs({ ...genPrefs, cuisine: c })}>
              <Text style={[styles.chipText, genPrefs.cuisine === c && styles.chipTextOn]}>
                {t(c === 'korean' ? 'gen.cuisineKorean' : c === 'japanese' ? 'gen.cuisineJapanese' : c === 'chinese' ? 'gen.cuisineChinese' : 'gen.cuisineWestern')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </InputSheet>

      <AppBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paper },
  container: { ...WIDE, paddingHorizontal: 20, paddingTop: 56, paddingBottom: 80 },
  title: {
    fontFamily: FONTS.serifKo,
    fontSize: 24,
    color: COLORS.ink,
    marginBottom: 20,
    letterSpacing: 0.5,
  },
  tickets: { fontSize: 13, lineHeight: 19, color: COLORS.emberD, marginBottom: 16 },
  errorText: { fontSize: 13, lineHeight: 19, color: COLORS.danger, marginBottom: 12 },
  retry: { alignSelf: 'flex-start', marginTop: -6, marginBottom: 12 },
  retryText: { fontSize: 13, color: COLORS.ember, textDecorationLine: 'underline' },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.card,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.line,
    gap: 12,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardIcon: { fontSize: 22 },
  cardLabel: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: COLORS.ink3,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  cardText: {
    fontFamily: FONTS.serifKo,
    fontSize: 16,
    lineHeight: 28,
    color: COLORS.ink,
    letterSpacing: -0.1,
  },
  btn: {
    backgroundColor: COLORS.ember,
    borderRadius: RADII.btn,
    paddingVertical: 14,
    alignItems: 'center',
  },
  btnText: { color: COLORS.emberText, fontSize: 14.5, fontWeight: '600' },
  ghostBtn: {
    borderRadius: RADII.btn,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  ghostBtnText: { color: COLORS.ink2, fontSize: 14, fontWeight: '500' },
  btnDisabled: { opacity: 0.5 },
  noWeather: {
    textAlign: 'center',
    color: COLORS.ink3,
    fontSize: 13,
    marginTop: 12,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  chip: {
    paddingVertical: 10, paddingHorizontal: 16, borderRadius: 999,
    borderWidth: 1.5, borderColor: COLORS.line, backgroundColor: COLORS.card,
  },
  chipOn: { borderColor: COLORS.ember, backgroundColor: COLORS.emberSoft },
  chipText: { color: COLORS.ink2, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: COLORS.emberD },
});
