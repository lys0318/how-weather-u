// 관심 지역 — 홈의 지역명을 누르면 열린다. 고른 곳이 홈·위젯·알림·지도 시작점 모두에 쓰인다.
// 목록은 폰 안에 계정별로 둔다 (storage.ts 계정별 키).
import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Modal, TextInput, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import RegionPickerModal from './RegionPickerModal';
import { changePlace, resetPlaceState } from '../services/weather';
import { resolveRegionCoords, RegionItem } from '../services/tourMap';
import { logAppEvent } from '../services/appEvent';
import { getRegions, setRegions, getActivePlace } from '../utils/storage';
import {
  ActivePlace, SavedRegion, MAX_REGIONS, NICK_MAX,
  addRegion, renameRegion, removeRegion, regionLabel, regionName,
} from '../constants/place';
import { COLORS, FONTS, RADII, WIDE } from '../constants/theme';
import { useI18n } from '../i18n';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** 열리자마자 '지역 추가'부터 (위치 권한이 없을 때) */
  startAdding?: boolean;
}

type Step = 'list' | 'pick' | 'loading' | 'nick';

export default function PlaceSwitcher({ visible, onClose, startAdding }: Props) {
  const { t } = useI18n();
  const [list, setList] = useState<SavedRegion[]>([]);
  const [active, setActive] = useState<ActivePlace>({ kind: 'current' });
  const [editing, setEditing] = useState(false);
  const [step, setStep] = useState<Step>('list');
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<SavedRegion | null>(null); // 좌표를 구한 새 지역 (별칭 입력 중)
  const [nick, setNick] = useState('');

  useEffect(() => {
    if (!visible) return;
    setEditing(false);
    setFailed(false);
    setStep(startAdding ? 'pick' : 'list');
    Promise.all([getRegions(), getActivePlace()]).then(([l, a]) => { setList(l); setActive(a); });
  }, [visible, startAdding]);

  const choose = async (p: ActivePlace) => {
    onClose();
    if (p.kind === 'region') logAppEvent('region');
    await changePlace(p);
  };

  const onPicked = async (r: RegionItem | null, sido: string) => {
    if (!r) return;
    setStep('loading');
    setFailed(false);
    try {
      const c = await resolveRegionCoords(r);
      setDraft({ cd: r.cd, name: regionName(sido, r.nm), lat: c.lat, lon: c.lon });
      setNick('');
      setStep('nick');
    } catch {
      setFailed(true);
      setStep('list');
    }
  };

  const saveDraft = async (withNick: boolean) => {
    if (!draft) return;
    const next = addRegion(list, { ...draft, nick: withNick ? nick : undefined });
    if (!next) { setStep('list'); return; } // 5개가 찼으면 목록에 안내가 보인다
    await setRegions(next);
    setDraft(null);
    await choose({ kind: 'region', cd: draft.cd });
  };

  // 별칭은 입력할 때마다 저장한다 — 키보드를 뒤로가기로 내리면 입력 끝 이벤트가 안 와서 바꾼 게 사라졌다
  const renamedActive = useRef(false);
  const rename = async (cd: string, value: string) => {
    const next = renameRegion(list, cd, value);
    setList(next);
    if (active.kind === 'region' && active.cd === cd) renamedActive.current = true;
    await setRegions(next);
  };
  // 지금 쓰는 지역의 별칭이 바뀌었으면 편집을 끝낼 때 한 번만 다시 받아 홈·위젯 지역명을 맞춘다
  const flushRename = () => {
    if (!renamedActive.current) return;
    renamedActive.current = false;
    resetPlaceState();
  };
  const close = () => { flushRename(); onClose(); };

  const remove = async (cd: string) => {
    const res = removeRegion(list, active, cd);
    setList(res.list);
    await setRegions(res.list);
    if (res.active !== active) {
      setActive(res.active);
      await changePlace(res.active); // 고르고 있던 지역을 지우면 현재 위치로
    }
  };

  const isOn = (p: ActivePlace) =>
    p.kind === active.kind && (p.kind === 'current' || (active.kind === 'region' && active.cd === p.cd));

  return (
    <>
      <Modal visible={visible && step !== 'pick'} animationType="slide" transparent onRequestClose={close}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={close}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            <View style={styles.head}>
              <View style={{ minWidth: 44 }} />
              <View style={styles.grip} />
              {step === 'list' && list.length > 0 ? (
                <TouchableOpacity onPress={() => { if (editing) flushRename(); setEditing(!editing); }} style={{ minWidth: 44 }}>
                  <Text style={styles.nav}>{editing ? t('home.done') : t('home.edit')}</Text>
                </TouchableOpacity>
              ) : <View style={{ minWidth: 44 }} />}
            </View>

            {step === 'loading' && <ActivityIndicator color={COLORS.ember} style={{ marginVertical: 30 }} />}

            {step === 'nick' && draft && (
              <View>
                <Text style={styles.title}>{draft.name}</Text>
                <TextInput
                  style={styles.input}
                  value={nick}
                  onChangeText={setNick}
                  placeholder={t('home.regionNick')}
                  placeholderTextColor={COLORS.ink3}
                  maxLength={NICK_MAX}
                  autoFocus
                  onSubmitEditing={() => saveDraft(true)}
                />
                <View style={styles.btnRow}>
                  <TouchableOpacity style={styles.ghostBtn} onPress={() => saveDraft(false)}>
                    <Text style={styles.ghostText}>{t('home.skip')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.mainBtn} onPress={() => saveDraft(true)}>
                    <Text style={styles.mainText}>{t('home.done')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {step === 'list' && (
              <ScrollView keyboardShouldPersistTaps="handled">
                {failed && <Text style={styles.fail}>{t('home.regionLoadFail')}</Text>}
                {!editing && (
                  <TouchableOpacity style={styles.row} onPress={() => choose({ kind: 'current' })}>
                    <Text style={styles.rowText}>📍 {t('home.currentPlace')}</Text>
                    {isOn({ kind: 'current' }) && <Text style={styles.check}>✓</Text>}
                  </TouchableOpacity>
                )}
                {list.map((r) =>
                  editing ? (
                    <View key={r.cd} style={styles.row}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rowSub}>{r.name}</Text>
                        <TextInput
                          style={styles.inlineInput}
                          defaultValue={r.nick ?? ''}
                          placeholder={t('home.regionNick')}
                          placeholderTextColor={COLORS.ink3}
                          maxLength={NICK_MAX}
                          onChangeText={(v) => rename(r.cd, v)}
                        />
                      </View>
                      <TouchableOpacity onPress={() => remove(r.cd)} hitSlop={8}>
                        <Text style={styles.del}>{t('home.delete')}</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity key={r.cd} style={styles.row} onPress={() => choose({ kind: 'region', cd: r.cd })}>
                      <Text style={styles.rowText}>{regionLabel(r)}</Text>
                      {isOn({ kind: 'region', cd: r.cd }) && <Text style={styles.check}>✓</Text>}
                    </TouchableOpacity>
                  ),
                )}
                {!editing && (list.length >= MAX_REGIONS ? (
                  <Text style={styles.max}>{t('home.regionMax')}</Text>
                ) : (
                  <TouchableOpacity style={styles.addRow} onPress={() => setStep('pick')}>
                    <Text style={styles.addText}>{t('home.addRegion')}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      <RegionPickerModal
        visible={visible && step === 'pick'}
        onClose={() => setStep('list')}
        showNearMe={false}
        selectedCd={null}
        onPick={onPicked}
      />
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(28,22,30,0.42)', justifyContent: 'flex-end' },
  sheet: {
    ...WIDE,
    maxHeight: '80%',
    backgroundColor: COLORS.paper,
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 30,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  grip: { width: 38, height: 4, borderRadius: 4, backgroundColor: COLORS.line },
  nav: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ember, textAlign: 'right' },
  title: { fontFamily: FONTS.serifKo, color: COLORS.ink, fontSize: 18, textAlign: 'center', marginBottom: 14 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 15, paddingHorizontal: 16, marginBottom: 9,
    borderRadius: RADII.card, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.line,
  },
  rowText: { flex: 1, fontFamily: FONTS.serifKo, fontSize: 15, color: COLORS.ink },
  rowSub: { fontSize: 12, color: COLORS.ink3, marginBottom: 4 },
  check: { fontSize: 16, color: COLORS.ember },
  del: { fontSize: 13, color: COLORS.ember },
  inlineInput: { fontSize: 14.5, color: COLORS.ink, paddingVertical: 2 },
  input: {
    borderWidth: 1, borderColor: COLORS.line, borderRadius: RADII.card,
    paddingHorizontal: 14, paddingVertical: 11, fontSize: 14.5,
    color: COLORS.ink, backgroundColor: COLORS.card, marginBottom: 14,
  },
  btnRow: { flexDirection: 'row', gap: 10 },
  ghostBtn: { flex: 1, paddingVertical: 13, borderRadius: RADII.card, borderWidth: 1, borderColor: COLORS.line, alignItems: 'center' },
  ghostText: { fontSize: 14, color: COLORS.ink2 },
  mainBtn: { flex: 1, paddingVertical: 13, borderRadius: RADII.card, backgroundColor: COLORS.ember, alignItems: 'center' },
  mainText: { fontSize: 14, color: COLORS.emberText },
  addRow: { paddingVertical: 15, alignItems: 'center', borderRadius: RADII.card, borderWidth: 1, borderStyle: 'dashed', borderColor: COLORS.line },
  addText: { fontSize: 14, color: COLORS.ember },
  max: { fontSize: 12.5, color: COLORS.ink3, textAlign: 'center', paddingVertical: 12 },
  fail: { fontSize: 13, color: COLORS.ember, textAlign: 'center', marginBottom: 10 },
});
