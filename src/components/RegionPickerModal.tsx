// 지역 선택 — 시/도 → 시/군/구. 지도 탭과 홈의 관심 지역 추가가 같이 쓴다.
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, ScrollView, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fetchRegions, RegionGroup, RegionItem } from '../services/tourMap';
import { COLORS, FONTS, RADII, WIDE } from '../constants/theme';
import { useI18n } from '../i18n';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** 맨 앞에 '내 주변'을 보여줄지 (지도 탭만) — 고르면 onPick(null) */
  showNearMe: boolean;
  selectedCd: string | null;
  /** sido = 고른 시군구가 속한 시/도 이름 (저장할 이름을 만들 때 씀) */
  onPick: (r: RegionItem | null, sido: string) => void;
}

export default function RegionPickerModal({ visible, onClose, showNearMe, selectedCd, onPick }: Props) {
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [regions, setRegions] = useState<RegionGroup[] | null>(null);
  const [pickSido, setPickSido] = useState<RegionGroup | null>(null);
  // 목록을 못 받으면 빈 목록으로 굳히지 않고 '다시 시도'를 보인다 (창을 다시 열어도 다시 받는다)
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setPickSido(null);
    if (regions) return;
    let live = true;
    setFailed(false);
    fetchRegions()
      .then((r) => { if (live) setRegions(r); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [visible, regions, attempt]);

  const pick = (r: RegionItem | null, sido: string) => {
    onClose();
    onPick(r, sido);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.pickerBackdrop}>
        <View style={[styles.picker, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.pickerHead}>
            {pickSido ? (
              <TouchableOpacity onPress={() => setPickSido(null)}>
                <Text style={styles.pickerNav}>‹ {t('map.back')}</Text>
              </TouchableOpacity>
            ) : <View />}
            <Text style={styles.pickerTitle}>{pickSido ? pickSido.regnNm : t('map.regionTitle')}</Text>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.pickerNav}>{t('map.close')}</Text>
            </TouchableOpacity>
          </View>
          {!regions && failed ? (
            <View style={styles.failBox}>
              <Text style={styles.failText}>{t('errors.network')}</Text>
              <TouchableOpacity onPress={() => setAttempt((a) => a + 1)} hitSlop={8}>
                <Text style={styles.pickerNav}>{t('common.retry')}</Text>
              </TouchableOpacity>
            </View>
          ) : !regions ? (
            <ActivityIndicator color={COLORS.ember} style={{ marginVertical: 30 }} />
          ) : (
            <ScrollView contentContainerStyle={styles.pickerGrid}>
              {!pickSido && showNearMe && (
                <TouchableOpacity
                  style={[styles.pickerChip, !selectedCd && styles.pickerChipOn]}
                  onPress={() => pick(null, '')}
                >
                  <Text style={[styles.pickerChipText, !selectedCd && styles.pickerChipTextOn]}>{t('map.nearMe')}</Text>
                </TouchableOpacity>
              )}
              {!pickSido
                ? regions.map((g) => (
                    <TouchableOpacity
                      key={g.regnCd}
                      style={styles.pickerChip}
                      // 시군구가 하나뿐이면(세종 등) 바로 고른다
                      onPress={() => (g.list.length === 1 ? pick(g.list[0], g.regnNm) : setPickSido(g))}
                    >
                      <Text style={styles.pickerChipText}>{g.regnNm}</Text>
                    </TouchableOpacity>
                  ))
                : pickSido.list.map((it) => {
                    const on = selectedCd === it.cd;
                    return (
                      <TouchableOpacity
                        key={it.cd}
                        style={[styles.pickerChip, on && styles.pickerChipOn]}
                        onPress={() => pick(it, pickSido.regnNm)}
                      >
                        <Text style={[styles.pickerChipText, on && styles.pickerChipTextOn]}>{it.nm}</Text>
                      </TouchableOpacity>
                    );
                  })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pickerBackdrop: { flex: 1, backgroundColor: 'rgba(43,38,32,0.35)', justifyContent: 'flex-end' },
  picker: {
    ...WIDE,
    maxHeight: '78%', backgroundColor: COLORS.paper,
    borderTopLeftRadius: RADII.sheet, borderTopRightRadius: RADII.sheet,
    paddingTop: 14, paddingHorizontal: 14,
  },
  pickerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  pickerTitle: { fontFamily: FONTS.serifKo, fontSize: 16, color: COLORS.ink },
  pickerNav: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ember, minWidth: 44 },
  pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 },
  failBox: { alignItems: 'center', gap: 12, marginVertical: 30 },
  failText: { fontFamily: FONTS.serifKo, fontSize: 13, color: COLORS.ink2, textAlign: 'center' },
  pickerChip: {
    paddingVertical: 9, paddingHorizontal: 13, borderRadius: 16,
    backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.line,
  },
  pickerChipOn: { backgroundColor: COLORS.ember, borderColor: COLORS.ember },
  pickerChipText: { fontFamily: FONTS.serifKo, fontSize: 13, color: COLORS.ink },
  pickerChipTextOn: { color: COLORS.emberText },
});
