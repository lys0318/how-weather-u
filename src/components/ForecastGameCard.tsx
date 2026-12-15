// 홈의 '예보를 이겨라' — 내일(새벽엔 오늘) 낮 최고기온이 예보보다 높을지 낮을지 하루 한 번 고른다.
// 결과는 다음 날 저녁에 서버가 채점하고, 맞히면 축하 창과 광고 없는 생성 1회를 준다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, Animated, ActivityIndicator, StyleProp, ViewStyle } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getSeenGameResult, setSeenGameResult } from '../utils/storage';
import { fetchGame, submitGuess, GameState, Guess } from '../services/forecastGame';
import { scheduleGameResult } from '../services/notification';
import { isInKorea } from '../services/kma';
import { WeatherInfo } from '../constants/weather';
import { usePremium } from '../contexts/PremiumContext';
import { COLORS, FONTS, RADII } from '../constants/theme';
import { useI18n } from '../i18n';

interface Props {
  /** 홈에 보이는 날씨 — 화면과 같은 곳의 예보를 묻는다 */
  weather: WeatherInfo;
  /** 홈에서 새로 만든 메시지 — 생성권을 썼을 수 있어 남은 횟수를 다시 받는다 */
  message: unknown;
  style?: StyleProp<ViewStyle>;
  /** 다른 창이 떠 있는 동안 축하 창을 미룬다 */
  hold: boolean;
}

export default function ForecastGameCard({ weather, message, style, hold }: Props) {
  const { t } = useI18n();
  const { isPremium } = usePremium();
  const [game, setGame] = useState<GameState | null>(null);
  const [sending, setSending] = useState<Guess | null>(null);
  const [notice, setNotice] = useState<'changed' | 'fail' | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const { lat, lon } = weather;
  const pop = useRef(new Animated.Value(0)).current;

  const show = useCallback(async (g: GameState) => {
    setGame(g);
    if (g.last?.result === 'win' && (await getSeenGameResult()) !== g.last.ymd) setCelebrate(true);
  }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      if (lat === undefined || lon === undefined || !isInKorea(lat, lon)) {
        setGame(null);
        return;
      }
      try {
        const g = await fetchGame(lat, lon);
        if (!alive) return;
        setNotice(null);
        await show(g);
      } catch {
        // 못 받으면 보여주던 걸 그대로 둔다 (처음이면 카드 없음)
      }
    })();
    return () => { alive = false; };
  }, [weather, message, show]));

  const open = celebrate && !hold;
  useEffect(() => {
    if (!open) return;
    pop.setValue(0.7);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }).start();
  }, [open, pop]);

  if (!game) return null;
  const { tomorrow, last, streak, tickets } = game;
  if (tomorrow.forecast === null && !last) return null;

  const choose = async (guess: Guess) => {
    if (lat === undefined || lon === undefined || sending) return;
    setSending(guess);
    setNotice(null);
    try {
      const g = await submitGuess(lat, lon, tomorrow, guess);
      await show(g);
      if (g.tomorrow.guess) await scheduleGameResult(g.tomorrow.ymd);
      else setNotice('changed');
    } catch {
      setNotice('fail');
    } finally {
      setSending(null);
    }
  };

  const closeCelebrate = () => {
    setCelebrate(false);
    if (last) setSeenGameResult(last.ymd);
  };

  const side = (g: Guess) => t(g === 'up' ? 'game.up' : 'game.down');
  // 새벽엔 서버가 오늘 것을 묻는다 → '오늘/내일'과 날짜를 같이 보여 헷갈리지 않게
  const isToday = tomorrow.ymd === new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const day = t(isToday ? 'game.today' : 'game.tomorrow', { m: Number(tomorrow.ymd.slice(5, 7)), d: Number(tomorrow.ymd.slice(8)) });
  const ticketLine = !isPremium && tickets > 0 ? t('game.tickets', { n: tickets }) : null;

  return (
    <View style={style}>
      <View style={styles.head}>
        <Text style={styles.headIcon}>🎯</Text>
        <Text style={styles.headTitle}>{t('game.title')}</Text>
        <View style={{ flex: 1 }} />
        {streak > 0 && <Text style={styles.streak}>{t('game.streak', { n: streak })}</Text>}
      </View>

      {last && (
        <View style={styles.last}>
          <Text style={styles.lastTitle}>
            {last.result === null
              ? t('game.waiting', { side: side(last.guess) })
              : t(`game.${last.result}`)}
          </Text>
          <Text style={styles.lastMeta}>
            {t('game.lastDate', { m: Number(last.ymd.slice(5, 7)), d: Number(last.ymd.slice(8)) })}
            {' · '}
            {t('game.forecast', { temp: last.forecast })}
            {last.actual !== null ? ` → ${t('game.actual', { temp: last.actual })}` : ''}
          </Text>
        </View>
      )}

      {tomorrow.forecast !== null && (
        <>
          {/* 이미 골랐으면 다른 지역에서 고른 것일 수 있어 지역을 적지 않는다 */}
          {!tomorrow.guess && (
            <Text style={styles.place}>
              📍 {weather.city && weather.city !== '내 위치' ? weather.city : t('weather.myLocation')}
            </Text>
          )}
          <Text style={styles.question}>{t('game.question', { day, temp: tomorrow.forecast })}</Text>
          {tomorrow.guess ? (
            <Text style={styles.chosen}>{t('game.chosen', { side: side(tomorrow.guess), day })}</Text>
          ) : (
            <>
              <Text style={styles.ask}>{t('game.ask')}</Text>
              <View style={styles.buttons}>
                {(['up', 'down'] as const).map((g) => (
                  <TouchableOpacity
                    key={g}
                    style={[styles.btn, sending && styles.btnOff]}
                    activeOpacity={0.8}
                    disabled={!!sending}
                    accessibilityRole="button"
                    onPress={() => choose(g)}
                  >
                    {sending === g
                      ? <ActivityIndicator size="small" color={COLORS.ember} />
                      : <Text style={styles.btnText}>{side(g)}</Text>}
                  </TouchableOpacity>
                ))}
              </View>
            </>
          )}
          {notice && <Text style={styles.notice}>{t(`game.${notice}`)}</Text>}
        </>
      )}

      <Text style={styles.foot}>
        {ticketLine ?? t(isPremium ? 'game.rule' : 'game.ruleReward')}
      </Text>

      <Modal animationType="fade" transparent visible={open} onRequestClose={closeCelebrate}>
        <View style={styles.overlay}>
          <Animated.View style={[styles.party, { transform: [{ scale: pop }] }]}>
            <Text style={styles.partyIcon}>🎉</Text>
            <Text style={styles.partyTitle}>{t('game.partyTitle')}</Text>
            {last && last.actual !== null && (
              <Text style={styles.partyTemp}>
                {t('game.forecast', { temp: last.forecast })} → {t('game.actual', { temp: last.actual })}
              </Text>
            )}
            {streak > 1 && <Text style={styles.partyStreak}>{t('game.streak', { n: streak })}</Text>}
            {ticketLine && <Text style={styles.partyTicket}>{ticketLine}</Text>}
            <TouchableOpacity style={styles.partyBtn} onPress={closeCelebrate} accessibilityRole="button">
              <Text style={styles.partyBtnText}>{t('game.partyOk')}</Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, paddingHorizontal: 2 },
  headIcon: { fontSize: 16 },
  headTitle: { fontFamily: FONTS.serifKoBold, fontSize: 15, color: COLORS.ink },
  streak: { fontFamily: FONTS.mono, fontSize: 12.5, color: COLORS.ember },
  last: { backgroundColor: COLORS.emberSoft, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 14 },
  lastTitle: { fontFamily: FONTS.serifKoBold, fontSize: 14.5, color: COLORS.ink },
  lastMeta: { fontFamily: FONTS.mono, fontSize: 12.5, color: COLORS.ink2, marginTop: 4 },
  place: { fontFamily: FONTS.mono, fontSize: 12.5, color: COLORS.ink3, marginBottom: 4, paddingHorizontal: 2 },
  question: { fontFamily: FONTS.serifKoBold, fontSize: 17, color: COLORS.ink, paddingHorizontal: 2 },
  ask: { fontFamily: FONTS.serifKo, fontSize: 13.5, color: COLORS.ink2, marginTop: 4, paddingHorizontal: 2 },
  chosen: { fontFamily: FONTS.serifKo, fontSize: 13.5, lineHeight: 20, color: COLORS.ink2, marginTop: 4, paddingHorizontal: 2 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  btn: {
    flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center',
    borderRadius: RADII.btn, borderWidth: 1, borderColor: COLORS.ember, backgroundColor: COLORS.noteTop,
  },
  btnOff: { opacity: 0.6 },
  btnText: { color: COLORS.emberD, fontSize: 15, fontWeight: '600' },
  notice: { color: COLORS.danger, fontSize: 12.5, marginTop: 8, paddingHorizontal: 2 },
  foot: { color: COLORS.ink3, fontSize: 11.5, lineHeight: 17, marginTop: 12, paddingHorizontal: 2 },
  overlay: { flex: 1, backgroundColor: 'rgba(28,22,30,0.42)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  party: {
    width: '100%', maxWidth: 360, alignItems: 'center', backgroundColor: COLORS.paper,
    borderRadius: RADII.sheet, paddingVertical: 28, paddingHorizontal: 24,
  },
  partyIcon: { fontSize: 56 },
  partyTitle: { fontFamily: FONTS.serifKoBold, fontSize: 22, color: COLORS.ink, marginTop: 10, textAlign: 'center' },
  partyTemp: { fontFamily: FONTS.mono, fontSize: 14, color: COLORS.ink2, marginTop: 10 },
  partyStreak: { fontSize: 16, fontWeight: '700', color: COLORS.ember, marginTop: 12 },
  partyTicket: { fontSize: 13.5, lineHeight: 20, color: COLORS.ink2, marginTop: 12, textAlign: 'center' },
  partyBtn: { alignSelf: 'stretch', marginTop: 20, backgroundColor: COLORS.ember, borderRadius: RADII.btn, paddingVertical: 15, alignItems: 'center' },
  partyBtnText: { color: COLORS.emberText, fontSize: 15, fontWeight: '600' },
});
