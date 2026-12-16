import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  Linking,
  Switch,
  Platform,
  ActivityIndicator,
} from 'react-native';
import {
  setNotificationsEnabled,
  getNotificationsEnabled,
  getNotifSlots,
  setNotifSlots,
  NotifSlot,
  SlotTime,
  setNotifTime,
} from '../utils/storage';
import WidgetSetupModal from '../components/WidgetSetupModal';
import {
  requestNotificationPermission,
  scheduleSlotNotifications,
  cancelGameResult,
  cancelSlotNotifications,
  refreshNotificationsIfNeeded,
  sendBriefPreview,
  SLOT_CONFIG,
  SLOT_RANGE,
  getSlotTimes,
  formatSlotTime,
} from '../services/notification';
import { openStoreListing } from '../services/review';
import { useAuth } from '../contexts/AuthContext';
import { usePremium } from '../contexts/PremiumContext';
import { getMonthlyPackage, purchasePackage, restorePurchases } from '../services/purchases';
import type { PurchasesPackage } from 'react-native-purchases';
import { MONTH_EN_SHORT } from '../constants/weather';
import { useI18n } from '../i18n';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { setStatusBarStyle } from 'expo-status-bar';
import { COLORS, FONTS, RADII, WIDE } from '../constants/theme';
import { useWeather } from '../hooks/useWeather';
import { getSkyKind, getPaperTint } from '../components/SkyBackground';
import ProfileEditor from '../components/ProfileEditor';
import GuestSignInButtons from '../components/GuestSignInButtons';

const SLOT_LABEL_KEY: Record<NotifSlot, string> = {
  morning: 'settings.slotMorning',
  lunch: 'settings.slotLunch',
  evening: 'settings.slotEvening',
};

export default function SettingsScreen() {
  const { user, signOut, deleteAccount, isGuest } = useAuth();
  const { t, lang, setLang } = useI18n();
  const { weather } = useWeather();
  const paper = getPaperTint(getSkyKind(weather?.condition ?? null, new Date().getHours()));
  const { isPremium, premium, billingAvailable, refresh: refreshPremium } = usePremium();
  const [monthly, setMonthly] = useState<PurchasesPackage | null>(null);
  const [subBusy, setSubBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  // 홈 위젯 (안드로이드) — 추가/미리보기/메시지선택 모두 모달에서
  const [widgetSetupOpen, setWidgetSetupOpen] = useState(false);

  // 알림 활성화 상태 (Switch에 바인딩) — 디폴트 OFF
  const [notifEnabled, setNotifEnabled] = useState<boolean>(false);
  const [notifToggling, setNotifToggling] = useState(false);
  // 선택된 시간대 (아침/점심/저녁)
  const [slots, setSlots] = useState<NotifSlot[]>(['morning', 'lunch', 'evening']);
  // 시간대별 알림 시각 (아침·저녁은 바꿀 수 있음)
  const [times, setTimes] = useState<Record<NotifSlot, SlotTime>>(SLOT_CONFIG);

  const userName =
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email ||
    t('settings.guest');
  const userEmail = user?.email || '';

  const handleLogout = () => {
    Alert.alert(
      t('settings.logout'),
      t('settings.logoutBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('settings.logout'),
          style: 'destructive',
          onPress: async () => {
            await signOut();
          },
        },
      ],
    );
  };

  // 계정 탈퇴: 두 단계 확인 후 즉시 영구 삭제
  const handleDeleteAccount = () => {
    Alert.alert(
      t('settings.deleteAccount'),
      t('settings.deleteBody'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('settings.deleteContinue'),
          style: 'destructive',
          onPress: () => {
            // 두 번째 확인
            Alert.alert(
              t('settings.deleteFinalTitle'),
              t('settings.deleteFinalBody'),
              [
                { text: t('settings.deleteNo'), style: 'cancel' },
                {
                  text: t('settings.deleteYes'),
                  style: 'destructive',
                  onPress: async () => {
                    setDeleting(true);
                    try {
                      await deleteAccount();
                      // 성공 시 자동으로 로그인 화면으로 라우팅됨 (세션 클리어)
                    } catch (e) {
                      const msg = e instanceof Error ? e.message : String(e);
                      Alert.alert(t('settings.deleteFailTitle'), t('settings.deleteFailBody', { msg }));
                    } finally {
                      setDeleting(false);
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  };

  // 판매 중인 월 구독 상품 로드 (구독자면 불필요)
  useEffect(() => {
    if (!billingAvailable || isPremium) return;
    getMonthlyPackage().then(setMonthly).catch(() => {});
  }, [billingAvailable, isPremium]);

  const handleSubscribe = async () => {
    // 게스트는 구독을 되찾을 수 없으므로 UI뿐 아니라 여기서도 차단
    if (!monthly || isGuest) return;
    setSubBusy(true);
    try {
      const result = await purchasePackage(monthly);
      if (result === 'purchased') {
        await refreshPremium();
        Alert.alert(t('sub.thanksTitle'), t('sub.thanksBody'));
      } else if (result === 'failed') {
        Alert.alert(t('sub.failTitle'), t('sub.failBody'));
      }
      // 'cancelled'는 사용자가 스스로 닫은 것 — 알럿 띄우지 않음
    } finally {
      setSubBusy(false);
    }
  };

  const handleRestore = async () => {
    setSubBusy(true);
    try {
      const ok = await restorePurchases();
      await refreshPremium();
      Alert.alert(
        ok ? t('sub.restoredTitle') : t('sub.noneTitle'),
        ok ? t('sub.restoredBody') : t('sub.noneBody'),
      );
    } finally {
      setSubBusy(false);
    }
  };

  // 해지·결제수단 변경은 Play 스토어에서만 가능 (정책상 경로 안내 필수)
  const openManage = () => {
    Linking.openURL('https://play.google.com/store/account/subscriptions').catch(() => {});
  };

  // 진입 시 알림 자동 보충 + Switch/슬롯 초기 상태 로드
  useEffect(() => {
    (async () => {
      try {
        const [enabled, savedSlots, savedTimes] = await Promise.all([
          getNotificationsEnabled(),
          getNotifSlots(),
          getSlotTimes(),
        ]);
        setNotifEnabled(enabled);
        setSlots(savedSlots);
        setTimes(savedTimes);
        await refreshNotificationsIfNeeded();
      } catch {}
    })();
  }, []);

  // 페이퍼 화면 — 다크 상태바
  useFocusEffect(
    React.useCallback(() => {
      setStatusBarStyle('dark');
    }, []),
  );

  /**
   * 알림 ON/OFF 토글
   * - ON: 권한 요청 → 플래그 true → 현재 선택된 슬롯 예약
   * - OFF: 플래그 false → 모든 예약 취소
   */
  const handleToggleNotifications = async (newValue: boolean) => {
    if (notifToggling) return;
    setNotifToggling(true);
    try {
      if (newValue) {
        const granted = await requestNotificationPermission();
        if (!granted) {
          Alert.alert(t('settings.permTitle'), t('settings.permBody'), [
            { text: t('settings.openSettings'), onPress: () => Linking.openSettings() },
            { text: t('common.cancel'), style: 'cancel' },
          ]);
          return;
        }
        await setNotificationsEnabled(true);
        const current = await getNotifSlots();
        // 비어있으면 기본값 셋 다로 채워줌
        const targetSlots = current.length > 0 ? current : (['morning', 'lunch', 'evening'] as NotifSlot[]);
        if (current.length === 0) {
          await setNotifSlots(targetSlots);
          setSlots(targetSlots);
        }
        await scheduleSlotNotifications(targetSlots, weather ?? undefined);
        setNotifEnabled(true);
      } else {
        await setNotificationsEnabled(false);
        await cancelSlotNotifications();
        await cancelGameResult();
        setNotifEnabled(false);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert(t('settings.errorTitle'), t('settings.notifChangeFail', { msg }));
    } finally {
      setNotifToggling(false);
    }
  };

  // 알림 미리보기 — 현재 날씨로 브리핑 알림 즉시 발송
  const handleBriefPreview = async () => {
    const granted = await requestNotificationPermission();
    if (!granted) {
      Alert.alert(t('settings.permTitle'), t('settings.permBody'), [
        { text: t('settings.openSettings'), onPress: () => Linking.openSettings() },
        { text: t('common.cancel'), style: 'cancel' },
      ]);
      return;
    }
    try {
      await sendBriefPreview(weather ?? undefined);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert(t('settings.errorTitle'), msg);
    }
  };

  /**
   * 시간대(아침/점심/저녁) 토글
   */
  const toggleSlot = async (slot: NotifSlot) => {
    const next = slots.includes(slot)
      ? slots.filter((s) => s !== slot)
      : [...slots, slot];
    setSlots(next);
    await setNotifSlots(next);
    // 알림 켜져있을 때만 재예약
    if (notifEnabled) {
      await scheduleSlotNotifications(next, weather ?? undefined);
    }
  };

  /** 아침·저녁(퇴근) 알림 시각을 30분 단위로 옮긴다 */
  const shiftTime = async (slot: NotifSlot, delta: number) => {
    const range = SLOT_RANGE[slot];
    if (!range) return;
    const cur = times[slot].hour * 60 + times[slot].minute;
    const m = Math.min(range.max, Math.max(range.min, cur + delta));
    if (m === cur) return;
    const next = { hour: Math.floor(m / 60), minute: m % 60 };
    setTimes((prev) => ({ ...prev, [slot]: next }));
    await setNotifTime(slot, next);
    if (notifEnabled) await scheduleSlotNotifications(slots, weather ?? undefined);
  };

  // 피드백 / 버그 신고 (Google Forms)
  const FEEDBACK_URL =
    'https://docs.google.com/forms/d/e/1FAIpQLSd6BzHAmmq7897H8AYbajAAz17YRVNs9KbIhTCZK-vTllMBLw/viewform?usp=dialog';
  const handleFeedback = async () => {
    try {
      const supported = await Linking.canOpenURL(FEEDBACK_URL);
      if (!supported) {
        Alert.alert(t('settings.errorTitle'), t('settings.browserFail'));
        return;
      }
      await Linking.openURL(FEEDBACK_URL);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert(t('settings.errorTitle'), t('settings.feedbackOpenFail', { msg }));
    }
  };

  // 약관 / 개인정보처리방침 — 현재 언어에 맞는 페이지로 (영어면 -en)
  const openLegal = (doc: 'terms' | 'privacy-policy') => {
    const url = `https://how-weather-u.pages.dev/${doc}${lang === 'en' ? '-en' : ''}.html`;
    Linking.openURL(url).catch(() => {
      Alert.alert(t('settings.errorTitle'), t('settings.browserFail'));
    });
  };

  return (
    <View style={[styles.root, { backgroundColor: paper }]}>
      <LinearGradient
        colors={[COLORS.paper2, paper]}
        style={styles.crown}
        pointerEvents="none"
      />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.container}>
      <Text style={styles.heading}>{t('settings.heading')}</Text>

      {/* 사용자 카드 */}
      <View style={styles.userCard}>
        <View style={styles.userAvatar}>
          <Text style={styles.userAvatarText}>
            {userName.slice(0, 1).toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.userName}>{userName}</Text>
          {userEmail ? <Text style={styles.userEmail}>{userEmail}</Text> : null}
        </View>
      </View>

      {/* 내 프로필 (구글 사용자만) */}
      {!isGuest && (
        <TouchableOpacity
          style={styles.profileRow}
          onPress={() => setProfileOpen(true)}
          activeOpacity={0.85}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.profileRowText}>{t('profile.title')}</Text>
            <Text style={styles.profileRowSub}>{t('profile.intro')}</Text>
          </View>
          <Text style={styles.profileRowChevron}>›</Text>
        </TouchableOpacity>
      )}

      {/* 언어 선택 */}
      <View style={styles.slotsCard}>
        <Text style={styles.slotsTitle}>{t('settings.languageTitle')}</Text>
        <Text style={styles.slotsSub}>{t('settings.languageSub')}</Text>
        <View style={styles.slotsRow}>
          {(['ko', 'en'] as const).map((l) => {
            const active = lang === l;
            return (
              <TouchableOpacity
                key={l}
                style={[styles.slotChip, active && styles.slotChipActive]}
                onPress={() => setLang(l)}
                activeOpacity={0.85}
              >
                <Text style={[styles.slotChipLabel, active && styles.slotChipLabelActive]}>
                  {l === 'ko' ? t('settings.langKo') : t('settings.langEn')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 구독 (광고 제거) — 결제 설정이 없으면 섹션 자체를 숨김 */}
      {billingAvailable && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('sub.title')}</Text>
          {isPremium ? (
            <>
              <Text style={styles.desc}>{t('sub.activeDesc')}</Text>
              {premium.expiresAt !== null && (() => {
                const d = new Date(premium.expiresAt);
                const date = lang === 'en'
                  ? `${MONTH_EN_SHORT[d.getMonth()]} ${d.getDate()}`
                  : `${d.getMonth() + 1}월 ${d.getDate()}일`;
                return (
                  <Text style={styles.subDesc}>
                    {t(premium.willRenew ? 'sub.nextBilling' : 'sub.cancelledUntil', { date })}
                  </Text>
                );
              })()}
              <TouchableOpacity onPress={openManage} style={styles.subManageBtn}>
                <Text style={styles.subManageText}>{t('sub.manage')}</Text>
              </TouchableOpacity>
            </>
          ) : isGuest ? (
            /* 게스트는 익명 계정이라 재설치·기기변경 시 구독을 잃음 → 구매 자체를 막고 로그인 유도 */
            <>
              <Text style={styles.desc}>{t('sub.pitch')}</Text>
              <Text style={styles.subGuestNote}>{t('sub.guestNote')}</Text>
              <GuestSignInButtons />
            </>
          ) : (
            <>
              <Text style={styles.desc}>{t('sub.pitch')}</Text>
              <TouchableOpacity
                onPress={handleSubscribe}
                disabled={subBusy || !monthly}
                style={[styles.subBtn, (subBusy || !monthly) && styles.subBtnDisabled]}
              >
                {subBusy ? (
                  <ActivityIndicator color={COLORS.emberText} size="small" />
                ) : (
                  <Text style={styles.subBtnText}>
                    {monthly
                      ? t('sub.subscribeWithPrice', { price: monthly.product.priceString })
                      : t('sub.loading')}
                  </Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity onPress={handleRestore} disabled={subBusy}>
                <Text style={styles.subRestore}>{t('sub.restore')}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}

      {/* 알림 안내 */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('settings.notifTitle')}</Text>
        <Text style={styles.desc}>{t('settings.notifDesc')}</Text>
        <Text style={styles.subDesc}>
          {t('settings.notifSubDesc', {
            morning: formatSlotTime(times.morning),
            lunch: formatSlotTime(times.lunch),
            evening: formatSlotTime(times.evening),
          })}
        </Text>
      </View>

      {/* 알림 ON/OFF 토글 */}
      <View style={styles.notifToggleCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.notifToggleTitle}>{t('settings.pushTitle')}</Text>
          <Text
            style={[
              styles.notifToggleStatus,
              { color: notifEnabled ? COLORS.ember : COLORS.ink3 },
            ]}
          >
            {notifEnabled ? t('settings.pushOn') : t('settings.pushOff')}
          </Text>
        </View>
        <Switch
          value={notifEnabled}
          onValueChange={handleToggleNotifications}
          disabled={notifToggling}
          trackColor={{ false: COLORS.paper3, true: COLORS.ember }}
          thumbColor={'#ffffff'}
        />
      </View>

      {/* 알림 미리보기 (지금 날씨로 브리핑 알림 발송) */}
      <TouchableOpacity style={styles.previewBtn} onPress={handleBriefPreview} activeOpacity={0.85}>
        <Text style={styles.previewBtnText}>{t('settings.notifPreview')}</Text>
      </TouchableOpacity>

      {/* 시간대 선택 (알림 켜져있을 때만 활성) */}
      {notifEnabled && (
        <View style={styles.slotsCard}>
          <Text style={styles.slotsTitle}>{t('settings.slotsTitle')}</Text>
          <Text style={styles.slotsSub}>{t('settings.slotsSub')}</Text>
          <View style={styles.slotsRow}>
            {(['morning', 'lunch', 'evening'] as NotifSlot[]).map((s) => {
              const active = slots.includes(s);
              const timeLabel = formatSlotTime(times[s]);
              return (
                <TouchableOpacity
                  key={s}
                  style={[styles.slotChip, active && styles.slotChipActive]}
                  onPress={() => toggleSlot(s)}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.slotChipLabel, active && styles.slotChipLabelActive]}>
                    {t(SLOT_LABEL_KEY[s])}
                  </Text>
                  <Text style={[styles.slotChipTime, active && styles.slotChipTimeActive]}>
                    {timeLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {slots.length === 0 && (
            <Text style={styles.slotsWarn}>{t('settings.slotsWarn')}</Text>
          )}
          {(['morning', 'evening'] as NotifSlot[]).map((s) => {
            const range = SLOT_RANGE[s]!;
            const m = times[s].hour * 60 + times[s].minute;
            const label = t(s === 'morning' ? 'settings.timeMorning' : 'settings.timeEvening');
            return (
              <View key={s} style={styles.timeRow}>
                <Text style={styles.timeLabel}>{label}</Text>
                <TouchableOpacity
                  style={styles.timeBtn}
                  onPress={() => shiftTime(s, -30)}
                  disabled={m <= range.min}
                  accessibilityRole="button"
                  accessibilityLabel={t('settings.timeEarlier', { label })}
                  hitSlop={8}
                >
                  <Text style={[styles.timeBtnText, m <= range.min && styles.timeBtnOff]}>‹</Text>
                </TouchableOpacity>
                <Text style={styles.timeValue}>{formatSlotTime(times[s])}</Text>
                <TouchableOpacity
                  style={styles.timeBtn}
                  onPress={() => shiftTime(s, 30)}
                  disabled={m >= range.max}
                  accessibilityRole="button"
                  accessibilityLabel={t('settings.timeLater', { label })}
                  hitSlop={8}
                >
                  <Text style={[styles.timeBtnText, m >= range.max && styles.timeBtnOff]}>›</Text>
                </TouchableOpacity>
              </View>
            );
          })}
          <Text style={styles.timeHint}>{t('settings.timeHint')}</Text>
        </View>
      )}

      {Platform.OS === 'android' && (
        <>
          <View style={styles.divider} />
          <TouchableOpacity style={styles.widgetBtn} onPress={() => setWidgetSetupOpen(true)} activeOpacity={0.85}>
            <Text style={styles.widgetBtnText}>{t('widget.addBtn')}</Text>
          </TouchableOpacity>
          <Text style={styles.widgetHint}>{t('widget.addHint')}</Text>
        </>
      )}

      <View style={styles.divider} />

      {/* 피드백 / 버그 신고 */}
      <TouchableOpacity style={styles.feedbackButton} onPress={handleFeedback}>
        <Text style={styles.feedbackButtonText}>{t('settings.feedbackButton')}</Text>
      </TouchableOpacity>
      <Text style={styles.feedbackHint}>{t('settings.feedbackHint')}</Text>

      {/* 스토어 리뷰 */}
      <TouchableOpacity
        style={[styles.feedbackButton, { marginTop: 10 }]}
        onPress={() => { openStoreListing().catch(() => {}); }}
      >
        <Text style={styles.feedbackButtonText}>{t('settings.reviewButton')}</Text>
      </TouchableOpacity>

      <View style={styles.divider} />

      {isGuest ? (
        <>
          {/* 게스트: 구글 로그인 유도 + 게스트 종료 */}
          <Text style={styles.guestUpgradeTitle}>{t('settings.guestUpgrade')}</Text>
          <GuestSignInButtons />
          <Text style={styles.feedbackHint}>{t('settings.guestUpgradeHint')}</Text>

          <TouchableOpacity style={styles.logoutButton} onPress={() => signOut()}>
            <Text style={styles.logoutButtonText}>{t('settings.exitGuest')}</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Text style={styles.logoutButtonText}>{t('settings.logout')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.deleteAccountButton, deleting && styles.buttonDisabled]}
            onPress={handleDeleteAccount}
            disabled={deleting}
          >
            <Text style={styles.deleteAccountText}>
              {deleting ? t('settings.deleting') : t('settings.deleteAccount')}
            </Text>
          </TouchableOpacity>
        </>
      )}

      {/* 약관 / 개인정보처리방침 */}
      <View style={styles.legalRow}>
        <Text style={styles.legalLink} onPress={() => openLegal('terms')}>
          {t('settings.terms')}
        </Text>
        <Text style={styles.legalDot}>·</Text>
        <Text style={styles.legalLink} onPress={() => openLegal('privacy-policy')}>
          {t('settings.privacy')}
        </Text>
      </View>

      {/* 앱 정보 */}
      <View style={styles.appInfo}>
        <Text style={styles.appName}>하우웨더유</Text>
        <Text style={styles.appVersion}>v1.8.14</Text>
      </View>
      </ScrollView>
      <ProfileEditor visible={profileOpen} onClose={() => setProfileOpen(false)} />

      <WidgetSetupModal visible={widgetSetupOpen} onClose={() => setWidgetSetupOpen(false)} weather={weather ?? undefined} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paper },
  crown: { position: 'absolute', top: 0, left: 0, right: 0, height: 150 },
  scroll: { flex: 1, backgroundColor: 'transparent' },
  container: { ...WIDE, padding: 26, paddingTop: 60, paddingBottom: 40 },
  heading: { fontFamily: FONTS.serifKoBold, fontSize: 27, color: COLORS.ink, marginBottom: 22 },
  section: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.card,
    padding: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  sectionTitle: { color: COLORS.ink, fontSize: 14, fontWeight: '600', marginBottom: 10 },
  subBtn: {
    backgroundColor: COLORS.ember,
    borderRadius: RADII.btn,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 12,
  },
  subBtnDisabled: { opacity: 0.5 },
  subGuestNote: {
    color: COLORS.emberD,
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 8,
  },
  subBtnText: { color: COLORS.emberText, fontSize: 14, fontWeight: '600' },
  subRestore: {
    color: COLORS.ink3,
    fontSize: 12.5,
    textAlign: 'center',
    marginTop: 12,
    textDecorationLine: 'underline',
  },
  subManageBtn: {
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADII.btn,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 12,
  },
  subManageText: { color: COLORS.ink2, fontSize: 13.5 },
  widgetBtn: { backgroundColor: COLORS.ember, borderRadius: RADII.btn, paddingVertical: 14, alignItems: 'center' },
  widgetBtnText: { color: COLORS.emberText, fontFamily: FONTS.serifKoBold, fontSize: 15 },
  widgetHint: { color: COLORS.ink3, fontSize: 12, marginTop: 8, textAlign: 'center' },
  desc: { color: COLORS.ink2, fontSize: 13.5, lineHeight: 21, marginBottom: 10 },
  subDesc: { color: COLORS.ink3, fontSize: 12, lineHeight: 19 },
  primaryButton: {
    backgroundColor: COLORS.ember,
    borderRadius: RADII.btn,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryButtonText: { color: COLORS.emberText, fontSize: 15, fontWeight: '600' },
  buttonDisabled: { opacity: 0.5 },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: RADII.card,
    padding: 18,
    marginBottom: 12,
    gap: 14,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  userAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLORS.ember,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarText: { fontFamily: FONTS.serifEn, color: COLORS.emberText, fontSize: 21 },
  userName: { color: COLORS.ink, fontSize: 15, fontWeight: '600' },
  userEmail: { fontFamily: FONTS.mono, color: COLORS.ink3, fontSize: 11.5, marginTop: 3 },
  divider: { height: 1, backgroundColor: COLORS.line, marginVertical: 16 },
  notifToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: RADII.card,
    paddingVertical: 16,
    paddingHorizontal: 18,
    marginBottom: 10,
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  notifToggleTitle: { color: COLORS.ink, fontSize: 15, fontWeight: '600' },
  notifToggleStatus: { fontSize: 12, marginTop: 4 },
  previewBtn: {
    backgroundColor: COLORS.card, borderRadius: RADII.card,
    paddingVertical: 13, alignItems: 'center', marginBottom: 10,
    borderWidth: 1, borderColor: COLORS.line,
  },
  previewBtnText: { color: COLORS.teal, fontSize: 13.5, fontWeight: '600' },
  slotsCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.card,
    padding: 18,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  slotsTitle: { color: COLORS.ink, fontSize: 14, fontWeight: '600', marginBottom: 4 },
  slotsSub: { color: COLORS.ink3, fontSize: 12, marginBottom: 14 },
  slotsRow: { flexDirection: 'row', gap: 8 },
  slotChip: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.line,
    backgroundColor: COLORS.paper,
    alignItems: 'center',
  },
  slotChipActive: { borderColor: COLORS.ember, backgroundColor: COLORS.emberSoft },
  slotChipLabel: { color: COLORS.ink2, fontSize: 13.5, fontWeight: '600', marginBottom: 4 },
  slotChipLabelActive: { color: COLORS.emberD },
  slotChipTime: { fontFamily: FONTS.mono, color: COLORS.ink3, fontSize: 10.5 },
  slotChipTimeActive: { color: COLORS.ember },
  slotsWarn: { color: COLORS.danger, fontSize: 12, marginTop: 10, textAlign: 'center' },
  timeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  timeLabel: { flex: 1, color: COLORS.ink2, fontSize: 13.5 },
  timeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.paper, borderWidth: 1, borderColor: COLORS.line },
  timeBtnText: { color: COLORS.ember, fontSize: 20, lineHeight: 22, fontWeight: '600' },
  timeBtnOff: { color: COLORS.line },
  timeValue: { fontFamily: FONTS.mono, color: COLORS.ink, fontSize: 15, width: 64, textAlign: 'center' },
  timeHint: { color: COLORS.ink3, fontSize: 12, lineHeight: 17, marginTop: 10 },
  feedbackButton: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.card,
    paddingVertical: 15,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  feedbackButtonText: { color: COLORS.teal, fontSize: 14, fontWeight: '600' },
  feedbackHint: { color: COLORS.ink3, fontSize: 11.5, textAlign: 'center', marginTop: 8 },
  guestUpgradeTitle: { color: COLORS.ink, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  logoutButton: { paddingVertical: 14, alignItems: 'center' },
  logoutButtonText: { color: COLORS.danger, fontSize: 14, fontWeight: '500' },
  deleteAccountButton: { paddingVertical: 12, alignItems: 'center', marginTop: 2 },
  deleteAccountText: { color: COLORS.ink3, fontSize: 12.5, textDecorationLine: 'underline' },
  profileRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: COLORS.card, borderRadius: RADII.card,
    padding: 18, marginBottom: 12, borderWidth: 1, borderColor: COLORS.line, gap: 12,
  },
  profileRowText: { color: COLORS.ink, fontSize: 15, fontWeight: '600' },
  profileRowSub: { color: COLORS.ink3, fontSize: 12, marginTop: 3, lineHeight: 17 },
  profileRowChevron: { color: COLORS.ink3, fontSize: 22 },
  legalRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 28 },
  legalLink: { color: COLORS.ink3, fontSize: 12, textDecorationLine: 'underline' },
  legalDot: { color: COLORS.ink3, fontSize: 12 },
  appInfo: { alignItems: 'center', marginTop: 18 },
  appName: { fontFamily: FONTS.serifKo, color: COLORS.ink3, fontSize: 13, letterSpacing: 2 },
  appVersion: { fontFamily: FONTS.mono, color: COLORS.ink3, fontSize: 11, marginTop: 4, opacity: 0.7 },
});
