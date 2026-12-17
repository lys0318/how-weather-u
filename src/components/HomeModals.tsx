// 홈 화면의 모달 3개 — 메시지 톤 고르기, 편지 전체 보기, 처음 안내 (HomeScreen에서 분리)
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal, Pressable, TextInput } from 'react-native';
import { Preference, PREFERENCE_KO, PREFERENCE_EN, PREFERENCE_EMOJI, MessageStyle, MESSAGE_STYLES } from '../constants/weather';
import { GeneratedMessage } from '../services/message';
import { useI18n } from '../i18n';
import { COLORS, FONTS, RADII, WIDE } from '../constants/theme';

const PREF_ORDER: Preference[] = ['comfort', 'cheer', 'advice'];
const PREF_DESC_KEY: Record<Preference, string> = {
  comfort: 'home.prefComfortDesc',
  cheer: 'home.prefCheerDesc',
  advice: 'home.prefAdviceDesc',
};

export function TonePickerModal({
  visible, onClose, mood, onMood, situation, onSituation, selected, onSelect, onSubmit, style, onStyle,
}: {
  visible: boolean;
  onClose: () => void;
  mood: string;
  onMood: (v: string) => void;
  situation: string;
  onSituation: (v: string) => void;
  selected: Preference | undefined;
  onSelect: (p: Preference) => void;
  onSubmit: (p: Preference) => void;
  /** 말투 — 마지막에 고른 것을 기억한다 */
  style: MessageStyle;
  onStyle: (s: MessageStyle) => void;
}) {
  const { t, lang } = useI18n();
  const prefLabel = (p: Preference) => (lang === 'en' ? PREFERENCE_EN[p] : PREFERENCE_KO[p]);
  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.sheetGrip} />
          <Text style={styles.modalTitle}>{t('home.tonePickTitle')}</Text>
          <Text style={styles.modalSubtitle}>{t('home.tonePickSubtitle')}</Text>
          <TextInput
            style={styles.toneInput}
            placeholder={t('gen.moodPh')}
            placeholderTextColor={COLORS.ink3}
            value={mood}
            onChangeText={onMood}
            maxLength={200}
          />
          <TextInput
            style={[styles.toneInput, styles.toneInputMultiline]}
            placeholder={t('gen.situationPh')}
            placeholderTextColor={COLORS.ink3}
            value={situation}
            onChangeText={onSituation}
            maxLength={200}
            multiline
          />
          <View style={styles.modalOptions}>
            {PREF_ORDER.map((key) => {
              const on = selected === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.optionRow, on && styles.optionRowOn]}
                  onPress={() => onSelect(key)}
                >
                  <View style={styles.optionIco}>
                    <Text style={styles.optionEmoji}>{PREFERENCE_EMOJI[key]}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>{prefLabel(key)}</Text>
                    <Text style={styles.optionDesc}>{t(PREF_DESC_KEY[key])}</Text>
                  </View>
                  {on && <Text style={styles.optionCheck}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.styleLabel}>{t('home.styleLabel')}</Text>
          <View style={styles.styleRow}>
            {MESSAGE_STYLES.map((s) => (
              <TouchableOpacity
                key={s}
                style={[styles.styleChip, style === s && styles.styleChipOn]}
                onPress={() => onStyle(s)}
              >
                <Text style={[styles.styleChipText, style === s && styles.styleChipTextOn]}>{t(`home.style_${s}`)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TouchableOpacity
            style={[styles.modalSubmit, !selected && styles.btnDisabled]}
            onPress={() => selected && onSubmit(selected)}
            disabled={!selected}
          >
            <Text style={styles.modalSubmitText}>{t('gen.submit')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.modalCancel} onPress={onClose}>
            <Text style={styles.modalCancelText}>{t('common.cancel')}</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function LetterModal({
  visible, onClose, message, dateLabel,
}: {
  visible: boolean;
  onClose: () => void;
  message: GeneratedMessage | null;
  dateLabel: string;
}) {
  const { t, lang } = useI18n();
  const toneTag = (p: Preference) =>
    lang === 'en' ? PREFERENCE_EN[p].toUpperCase() : `${PREFERENCE_KO[p]} · ${PREFERENCE_EN[p].toUpperCase()}`;
  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <Pressable style={styles.fullLetterOverlay} onPress={onClose}>
        <Pressable style={styles.fullLetterWrap} onPress={(e) => e.stopPropagation()}>
          <View style={styles.fullLetterSheet}>
            <View style={styles.fullLetterLine} />
            {message && (
              <>
                <View style={styles.fullLetterHead}>
                  <View style={styles.fullLetterStamp}>
                    <Text style={styles.fullLetterStampText}>
                      {PREFERENCE_EMOJI[message.context.preference]}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.fullLetterKicker}>SKY LETTER</Text>
                    <Text style={styles.fullLetterTone}>{toneTag(message.context.preference)}</Text>
                  </View>
                </View>
                <ScrollView showsVerticalScrollIndicator={false} style={styles.fullLetterScroll}>
                  <Text style={styles.fullLetterText}>{message.text}</Text>
                </ScrollView>
                <View style={styles.fullLetterFoot}>
                  <View>
                    <Text style={styles.fullLetterSign}>{t('common.appName')}</Text>
                    <Text style={styles.fullLetterDate}>{dateLabel}</Text>
                  </View>
                  <TouchableOpacity style={styles.fullLetterClose} onPress={onClose}>
                    <Text style={styles.fullLetterCloseText}>{t('common.close')}</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function GuideModal({
  visible, onClose, onDismissToday,
}: {
  visible: boolean;
  onClose: () => void;
  onDismissToday: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.sheetGrip} />
          <Text style={styles.modalTitle}>{t('guide.title')}</Text>
          <View style={styles.guideList}>
            <Text style={styles.guideLine}>💌 {t('guide.line1')}</Text>
            <Text style={styles.guideLine}>📅 {t('guide.line2')}</Text>
            <Text style={styles.guideLine}>🎲 {t('guide.line3')}</Text>
            <Text style={styles.guideLine}>🎁 {t('guide.line4')}</Text>
          </View>
          <TouchableOpacity style={styles.guideGotIt} onPress={onClose}>
            <Text style={styles.guideGotItText}>{t('guide.gotIt')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.modalCancel} onPress={onDismissToday}>
            <Text style={styles.modalCancelText}>{t('guide.dontShowToday')}</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: { flex: 1, backgroundColor: 'rgba(28,22,30,0.42)', justifyContent: 'flex-end' },
  modalSheet: {
    ...WIDE,
    backgroundColor: COLORS.paper,
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 34,
  },
  sheetGrip: {
    width: 38,
    height: 4,
    borderRadius: 4,
    backgroundColor: COLORS.line,
    alignSelf: 'center',
    marginBottom: 16,
  },
  modalTitle: { fontFamily: FONTS.serifKo, color: COLORS.ink, fontSize: 21, textAlign: 'center' },
  modalSubtitle: { color: COLORS.ink3, fontSize: 13, textAlign: 'center', marginTop: 8, marginBottom: 22 },
  toneInput: {
    borderWidth: 1, borderColor: COLORS.line, borderRadius: RADII.card,
    paddingHorizontal: 14, paddingVertical: 11, fontSize: 14.5,
    color: COLORS.ink, backgroundColor: COLORS.card, marginBottom: 10,
  },
  toneInputMultiline: { minHeight: 64, textAlignVertical: 'top' },
  modalOptions: { gap: 11 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 17,
    borderRadius: RADII.card,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    gap: 15,
  },
  optionIco: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: COLORS.paper3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionEmoji: { fontSize: 20 },
  optionTitle: { fontFamily: FONTS.serifKoBold, color: COLORS.ink, fontSize: 16 },
  optionDesc: { color: COLORS.ink3, fontSize: 12.5, marginTop: 3, lineHeight: 18 },
  optionRowOn: { borderColor: COLORS.ember, backgroundColor: COLORS.emberSoft },
  optionCheck: { color: COLORS.ember, fontSize: 18, fontWeight: '700', marginLeft: 8 },
  styleLabel: { fontSize: 12.5, color: COLORS.ink3, marginTop: 16, marginBottom: 8 },
  styleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  styleChip: {
    paddingVertical: 7, paddingHorizontal: 12, borderRadius: 15,
    backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.line,
  },
  styleChipOn: { borderColor: COLORS.ember, backgroundColor: COLORS.emberSoft },
  styleChipText: { fontSize: 13, color: COLORS.ink2 },
  styleChipTextOn: { color: COLORS.ember, fontWeight: '600' },
  modalSubmit: { backgroundColor: COLORS.ember, borderRadius: RADII.btn, paddingVertical: 15, alignItems: 'center', marginTop: 18 },
  modalSubmitText: { color: COLORS.emberText, fontSize: 15, fontWeight: '600' },
  modalCancel: { marginTop: 10, paddingVertical: 12, alignItems: 'center' },
  modalCancelText: { color: COLORS.ink3, fontSize: 14 },

  fullLetterOverlay: {
    flex: 1,
    backgroundColor: 'rgba(28,22,30,0.58)',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 38,
  },
  fullLetterWrap: { ...WIDE, flex: 1, justifyContent: 'center' },
  fullLetterSheet: {
    maxHeight: '88%',
    backgroundColor: '#FFFDF7',
    borderRadius: 22,
    paddingHorizontal: 24,
    paddingTop: 25,
    paddingBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(120,95,65,0.20)',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 16 },
    elevation: 8,
  },
  fullLetterLine: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 5,
    borderBottomLeftRadius: 999,
    borderBottomRightRadius: 999,
    backgroundColor: COLORS.emberSoft,
  },
  fullLetterHead: { flexDirection: 'row', alignItems: 'center', gap: 13, marginBottom: 18 },
  fullLetterStamp: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.emberSoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(194,104,63,0.22)',
  },
  fullLetterStampText: { fontSize: 19 },
  fullLetterKicker: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    color: COLORS.ink3,
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  fullLetterTone: { color: COLORS.emberD, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.9 },
  fullLetterScroll: { marginHorizontal: -2 },
  fullLetterText: {
    fontFamily: FONTS.serifKo,
    fontSize: 20,
    lineHeight: 35,
    color: COLORS.ink,
    letterSpacing: -0.2,
    paddingHorizontal: 2,
    paddingBottom: 8,
  },
  fullLetterFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(43,38,32,0.08)',
  },
  fullLetterSign: { fontFamily: FONTS.serifKoBold, fontSize: 14, color: COLORS.ink2 },
  fullLetterDate: { fontFamily: FONTS.mono, fontSize: 10.5, color: COLORS.ink3, marginTop: 4 },
  fullLetterClose: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: COLORS.ember,
  },
  fullLetterCloseText: { color: COLORS.emberText, fontSize: 13, fontWeight: '700' },

  guideList: { gap: 12, marginTop: 4, marginBottom: 4 },
  guideLine: { color: COLORS.ink2, fontSize: 14.5, lineHeight: 21 },
  guideGotIt: {
    marginTop: 18,
    backgroundColor: COLORS.ember,
    borderRadius: RADII.btn,
    paddingVertical: 15,
    alignItems: 'center',
  },
  guideGotItText: { color: COLORS.emberText, fontSize: 15, fontWeight: '600' },
  btnDisabled: { opacity: 0.5 },
});
