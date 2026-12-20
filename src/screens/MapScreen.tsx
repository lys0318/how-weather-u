// 날씨 맵 — 주변 관광지를 기온 마커로 보여주고, 테두리 색으로 혼잡 예측을 나타낸다.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Image, ScrollView, Linking, Modal, Alert,
} from 'react-native';
import { NaverMapView, NaverMapCircleOverlay, NaverMapMarkerOverlay, NaverMapViewRef } from '@mj-studio/react-native-naver-map';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { MainTabParamList } from '../../App';
import { logAppEvent } from '../services/appEvent';
import { getLastCoords, getFavs, setFavs } from '../utils/storage';
import { FavPlace, toggleFav } from '../constants/place';
import { getCurrentCoords, onPlaceChange } from '../services/weather';
import {
  fetchMapPlaces, fetchRegionPlaces, medianCenter, COORD_REGIONS,
  crowdLevel, CROWD_COLOR, ymdFor, recommendPlaces, distanceLabel, favToMapPlace, MapPlace, DayKey, RegionItem,
} from '../services/tourMap';
import { CONDITION_META } from '../constants/weather';
import { COLORS, FONTS, RADII, WIDE } from '../constants/theme';
import { useI18n } from '../i18n';
import RegionPickerModal from '../components/RegionPickerModal';

const FALLBACK = { latitude: 37.5665, longitude: 126.978 }; // 서울시청
const DAYS: DayKey[] = ['today', 'tomorrow', 'weekend'];

export default function MapScreen() {
  const { t } = useI18n();
  const insets = useSafeAreaInsets(); // 상태바 아래로 내려야 칩이 눌린다
  const [center, setCenter] = useState(FALLBACK);
  // 위치를 알아내기 전에 불러오면 서울(폴백) 장소가 뜬다 → 좌표가 정해진 뒤에 부른다
  const [coordsReady, setCoordsReady] = useState(false);
  const [myCoords, setMyCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const myRef = useRef<{ latitude: number; longitude: number } | null>(null);
  useEffect(() => { myRef.current = myCoords; }, [myCoords]);
  // 카메라를 state로 고정하면 사용자가 확대·이동할 때마다 원래 자리로 되돌려버린다
  // → 지도는 자유롭게 두고, 옮길 때만 ref로 직접 명령한다.
  const mapRef = useRef<NaverMapViewRef>(null);
  const [zoom, setZoom] = useState(12);
  const moveTo = useCallback((lat: number, lon: number, z = 13) => {
    mapRef.current?.animateCameraTo({ latitude: lat, longitude: lon, zoom: z, duration: 500 });
  }, []);
  // 지역 선택 — null이면 '내 주변' 모드
  const [region, setRegion] = useState<RegionItem | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [day, setDay] = useState<DayKey>('today');
  const [places, setPlaces] = useState<MapPlace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<MapPlace | null>(null);
  // 상세 카드 높이 — 카드가 떠 있으면 '내 위치' 버튼을 그 위로 올린다 (가려지던 문제)
  const [sheetH, setSheetH] = useState(0);
  const route = useRoute<RouteProp<MainTabParamList, 'Map'>>();
  const navigation = useNavigation<any>();

  useFocusEffect(useCallback(() => { logAppEvent('map'); }, []));

  // 찜 — 폰 안에 계정별로 (storage.ts). 탭에 들어올 때마다 다시 읽는다 (계정이 바뀌었을 수 있어서)
  const [favs, setFavsState] = useState<FavPlace[]>([]);
  const [favOpen, setFavOpen] = useState(false);
  useFocusEffect(useCallback(() => { getFavs().then(setFavsState).catch(() => {}); }, []));
  const isFav = (id: string) => favs.some((f) => f.id === id);
  const onToggleFav = (p: MapPlace) => {
    const next = toggleFav(favs, { id: p.id, title: p.title, lat: p.lat, lon: p.lon, addr: p.addr, image: p.image });
    if (!next) { Alert.alert(t('map.favFull')); return; }
    if (next.length > favs.length) logAppEvent('fav');
    setFavsState(next);
    setFavs(next).catch(() => {});
  };
  const openFav = (f: FavPlace) => {
    setFavOpen(false);
    setRegion(null);
    setDay('today');
    setSelected(favToMapPlace(f, myRef.current));
    moveTo(f.lat, f.lon, 14);
  };

  // 지도 때문에 GPS를 새로 켜지 않는다 — 저장된 좌표(고른 지역 또는 마지막 위치) 우선, 없을 때만 위치 조회.
  // 나중에 시작한 조회만 화면에 쓴다 — 지역·날짜를 바꾼 뒤 늦게 온 이전 응답이 새 결과를 덮지 않게
  const locateSeq = useRef(0);
  const loadSeq = useRef(0);

  // move=true면 이미 떠 있는 지도의 카메라도 옮긴다 (initialCamera는 처음 한 번만 쓰인다)
  const locate = useCallback(async (move: boolean) => {
    const seq = ++locateSeq.current;
    const saved = await getLastCoords().catch(() => null);
    let c = saved ? { latitude: saved.lat, longitude: saved.lon } : null;
    if (!c) {
      try {
        const g = await getCurrentCoords();
        c = { latitude: g.lat, longitude: g.lon };
      } catch {
        // 권한이 없으면 서울 기준으로 둘러보게 둔다
      }
    }
    if (seq !== locateSeq.current) return;
    if (c) {
      setCenter(c); setMyCoords(c);
      if (move) moveTo(c.latitude, c.longitude, 12);
    }
    setCoordsReady(true);
  }, [moveTo]);
  useEffect(() => { locate(false); }, [locate]);
  // 홈에서 고른 지역을 바꾸면 이미 열려 있던 지도도 그 지역 기준으로 다시 연다 (지도에서 고른 지역 필터는 푼다)
  useEffect(() => onPlaceChange(() => {
    setRegion(null);
    setSelected(null);
    locate(true);
  }), [locate]);

  const load = useCallback(async (lat: number, lon: number, key: DayKey, reg: RegionItem | null) => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setError(null);
    try {
      const ymd = ymdFor(key);
      let list: MapPlace[];
      if (reg) {
        const coord = COORD_REGIONS[reg.cd];
        const me = myRef.current;
        list = coord
          ? await fetchMapPlaces(coord.lat, coord.lon, ymd)
          : await fetchRegionPlaces(reg.cd, ymd, me ? { lat: me.latitude, lon: me.longitude } : null);
        if (seq !== loadSeq.current) return;
        const mc = medianCenter(list);
        if (mc) moveTo(mc.latitude, mc.longitude, 12);
      } else {
        list = await fetchMapPlaces(lat, lon, ymd);
        if (seq !== loadSeq.current) return;
      }
      setPlaces(list);
      // 홈·알림에서 넘어온 장소는 방금 받은 최신 값(혼잡·기온)으로 바꿔 보여준다
      setSelected((s) => (s ? list.find((p) => p.id === s.id) ?? s : s));
    } catch (e) {
      if (seq !== loadSeq.current) return;
      setError(e instanceof Error ? e.message : t('common.genError'));
      setPlaces([]);
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [t, moveTo]);

  useEffect(() => {
    if (!coordsReady) return;
    load(center.latitude, center.longitude, day, region);
  }, [coordsReady, center.latitude, center.longitude, day, region, load]);

  // 홈 카드·아침 알림에서 장소를 눌러 들어오면 그 장소를 열어준다 (내 주변·오늘 기준)
  const focus = route.params?.focus;
  useEffect(() => {
    if (!focus || !coordsReady) return;
    navigation.setParams({ focus: undefined }); // 한 번만
    setRegion(null);
    setDay('today');
    setSelected(focus);
    // 지도가 막 올라온 참이면 ref가 아직 없어 잠깐 뒤에 옮긴다
    setTimeout(() => moveTo(focus.lat, focus.lon, 14), 400);
  }, [focus, coordsReady, navigation, moveTo]);

  const openPicker = () => setPickerOpen(true);

  // 도심은 장소가 몰려 있어 마커가 서로 덮인다 → 일정 간격 안에는 하나만 남긴다.
  // 우선순위: 혼잡 정보가 있는 곳 > 가까운 곳.
  const markers = useMemo(() => {
    // 확대할수록 촘촘히 보여준다 (줌 12에서 약 1.1km 간격 기준)
    const MIN_GAP_DEG = 0.011 * Math.pow(2, 12 - zoom);
    const cap = zoom >= 13 ? 40 : 20;
    const ranked = [...places].sort((a, b) => {
      // 고른 장소는 항상 보이게 맨 앞 (옆 장소에 가려 마커가 사라지던 문제)
      if (a.id === selected?.id) return -1;
      if (b.id === selected?.id) return 1;
      const ac = a.crowdRate === null ? 1 : 0;
      const bc = b.crowdRate === null ? 1 : 0;
      return ac !== bc ? ac - bc : a.distanceM - b.distanceM;
    });
    const kept: MapPlace[] = [];
    for (const p of ranked) {
      if (kept.length >= cap) break;
      const tooClose = kept.some(
        (k) => Math.abs(k.lat - p.lat) < MIN_GAP_DEG && Math.abs(k.lon - p.lon) < MIN_GAP_DEG,
      );
      if (!tooClose) kept.push(p);
    }
    return kept;
  }, [places, zoom, selected]);

  // 추천 3곳 — 날씨·혼잡도·거리로 점수를 매긴다 (서버 호출 없음)
  const recs = useMemo(() => recommendPlaces(places, region ? Infinity : 30), [places, region]);

  const openDirections = (p: MapPlace) => {
    // 네이버 지도 앱이 없으면 웹으로 열린다
    const url = `nmap://place?lat=${p.lat}&lng=${p.lon}&name=${encodeURIComponent(p.title)}&appname=com.howweatheryou.app`;
    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://map.naver.com/p/search/${encodeURIComponent(p.title)}`).catch(() => {});
    });
  };

  return (
    <View style={styles.fill}>
      {/* 좌표가 정해진 뒤에 지도를 올린다 — initialCamera가 내 위치로 잡히도록 */}
      {coordsReady && (
      <NaverMapView
        style={styles.fill}
        ref={mapRef}
        initialCamera={{ ...center, zoom: 12 }}
        isShowZoomControls={false}
        isShowScaleBar={false}
        onTapMap={() => setSelected(null)}
        onCameraChanged={({ zoom: z }) => {
          if (typeof z === 'number') {
            const rounded = Math.round(z * 2) / 2;
            if (rounded !== zoom) setZoom(rounded);
          }
        }}
      >
        {/* 내 위치는 대략(오차 1~2km)만 알아서 점 대신 '이 근처' 원으로 보여준다.
            원이 터치를 가로채 onTapMap이 안 불리므로 카드 닫기를 같이 단다 */}
        {myCoords && (
          <NaverMapCircleOverlay
            {...myCoords}
            radius={2000}
            color="#2F6BFF1F"
            outlineWidth={1}
            outlineColor="#2F6BFF80"
            onTap={() => setSelected(null)}
          />
        )}
        {markers.map((p) => {
          const level = crowdLevel(p.crowdRate);
          const color = CROWD_COLOR[level];
          const temp = p.weather?.tempNow ?? p.weather?.tempMax;
          const label = temp === null || temp === undefined ? '--' : `${temp}°`;
          const emoji = p.weather ? CONDITION_META[p.weather.sky].emoji : '';
          return (
            <NaverMapMarkerOverlay
              key={p.id}
              latitude={p.lat}
              longitude={p.lon}
              anchor={{ x: 0.5, y: 1 }}
              width={64}
              height={32}
              onTap={() => setSelected(p)}
            >
              <View key={`${p.id}/${label}/${color}`} collapsable={false} style={[styles.pin, { borderColor: color }]}>
                <Text style={styles.pinText}>{emoji}{label}</Text>
              </View>
            </NaverMapMarkerOverlay>
          );
        })}
      </NaverMapView>
      )}

      {/* 날짜 선택 */}
      <View style={[styles.dayRow, { top: insets.top + 8 }]}>
        {DAYS.map((k) => (
          <TouchableOpacity
            key={k}
            onPress={() => { setSelected(null); setDay(k); }}
            style={[styles.dayChip, day === k && styles.dayChipOn]}
          >
            <Text style={[styles.dayText, day === k && styles.dayTextOn]}>{t(`map.${k}`)}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* 범례 */}
      <View style={[styles.legend, { top: insets.top + 60 }]}>
        {(['quiet', 'normal', 'busy'] as const).map((lv) => (
          <View key={lv} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: CROWD_COLOR[lv] }]} />
            <Text style={styles.legendText}>{t(`map.${lv}`)}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.topRight, { top: insets.top + 60 }]}>
        {favs.length > 0 && (
          <TouchableOpacity style={styles.regionBtn} onPress={() => setFavOpen(true)}>
            <Text style={styles.regionBtnText}>♡ {t('map.favs')} {favs.length}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={[styles.regionBtn, { maxWidth: 190 }]} onPress={openPicker}>
          <Text style={styles.regionBtnText} numberOfLines={1}>
            📍 {region ? region.nm : t('map.nearMe')} ▾
          </Text>
        </TouchableOpacity>
      </View>

      {loading && (
        <View style={styles.loading}>
          <ActivityIndicator color={COLORS.ember} />
          <Text style={styles.loadingText}>{t('map.loading')}</Text>
        </View>
      )}

      {!loading && error && (
        <View style={styles.loading}>
          <Text style={styles.loadingText}>{error}</Text>
          <TouchableOpacity onPress={() => load(center.latitude, center.longitude, day, region)}>
            <Text style={styles.retry}>{t('common.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {!loading && !error && places.length === 0 && (
        <View style={styles.loading}>
          <Text style={styles.loadingText}>{t('map.empty')}</Text>
        </View>
      )}

      {/* 내 위치로 */}
      {myCoords && (
        <TouchableOpacity
          style={[styles.myLoc, { bottom: selected ? sheetH + 20 : 150 }]}
          onPress={() => {
            setSelected(null);
            setRegion(null);
            moveTo(myCoords.latitude, myCoords.longitude, 13);
            setCenter(myCoords);
          }}
        >
          <Text style={styles.myLocText}>{t('map.myLocation')}</Text>
        </TouchableOpacity>
      )}

      {/* 추천 3곳 — 장소를 고르면 상세 카드로 바뀐다 */}
      {!selected && !loading && recs.length > 0 && (
        <View style={styles.recWrap}>
          <Text style={styles.recTitle}>{t('map.recTitle')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recRow}>
            {recs.map(({ place, reason }) => (
              <TouchableOpacity
                key={place.id}
                style={styles.recCard}
                onPress={() => {
                  setSelected(place);
                  moveTo(place.lat, place.lon, 14);
                }}
              >
                <Text style={styles.recName} numberOfLines={1}>{place.title}</Text>
                <Text style={styles.recWhy} numberOfLines={2}>{t(`map.reason.${reason}`)}</Text>
                <View style={styles.recMeta}>
                  <View style={[styles.dot, { backgroundColor: CROWD_COLOR[crowdLevel(place.crowdRate)] }]} />
                  <Text style={styles.recMetaText}>
                    {place.crowdLive ? `${t('map.live')} · ` : ''}
                    {/* 마커와 같은 값(지금 기온, 미래 날짜면 최고)을 써야 서로 달라 보이지 않는다 */}
                    {(() => {
                      const tv = place.weather?.tempNow ?? place.weather?.tempMax;
                      return tv === null || tv === undefined ? '' : `${tv}° · `;
                    })()}
                    {distanceLabel(place.distanceM, t)}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* 선택한 장소 */}
      {selected && (
        <View style={styles.sheet} onLayout={(e) => setSheetH(e.nativeEvent.layout.height)}>
          <ScrollView horizontal={false} showsVerticalScrollIndicator={false}>
            <View style={styles.sheetTop}>
              {selected.image ? (
                <Image source={{ uri: selected.image }} style={styles.thumb} />
              ) : (
                <View style={[styles.thumb, styles.thumbEmpty]}><Text style={styles.thumbEmoji}>🏞️</Text></View>
              )}
              <View style={styles.sheetInfo}>
                <View style={styles.titleRow}>
                  <Text style={[styles.sheetTitle, { flex: 1 }]} numberOfLines={2}>{selected.title}</Text>
                  <TouchableOpacity onPress={() => onToggleFav(selected)} hitSlop={10}>
                    <Text style={[styles.heart, isFav(selected.id) && styles.heartOn]}>{isFav(selected.id) ? '♥' : '♡'}</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.sheetSub} numberOfLines={1}>
                  {distanceLabel(selected.distanceM, t)}
                  {selected.addr ? ` · ${selected.addr}` : ''}
                </Text>
                <View style={styles.badgeRow}>
                  <View style={[styles.badge, { borderColor: CROWD_COLOR[crowdLevel(selected.crowdRate)] }]}>
                    <Text style={[styles.badgeText, { color: CROWD_COLOR[crowdLevel(selected.crowdRate)] }]}>
                      {t(`map.${crowdLevel(selected.crowdRate)}`)}
                      {selected.crowdLive ? ` · ${t('map.live')}` : ''}
                    </Text>
                  </View>
                  {selected.weather && (
                    <Text style={styles.wx}>
                      {CONDITION_META[selected.weather.sky].emoji}{' '}
                      {selected.weather.tempMin}° / {selected.weather.tempMax}°
                      {selected.weather.pop !== null ? ` · ${t('map.rainPct', { pct: selected.weather.pop })}` : ''}
                    </Text>
                  )}
                </View>
              </View>
            </View>
            <TouchableOpacity style={styles.directions} onPress={() => openDirections(selected)}>
              <Text style={styles.directionsText}>{t('map.directions')}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}
      {/* 찜 목록 — 누르면 그 장소로 (오늘·내 주변 기준) */}
      <Modal visible={favOpen} animationType="slide" transparent onRequestClose={() => setFavOpen(false)}>
        <TouchableOpacity style={styles.favBackdrop} activeOpacity={1} onPress={() => setFavOpen(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.favSheet, { paddingBottom: insets.bottom + 12 }]}>
            <View style={styles.favHead}>
              <Text style={styles.favTitle}>♥ {t('map.favs')}</Text>
              <TouchableOpacity onPress={() => setFavOpen(false)}>
                <Text style={styles.favClose}>{t('map.close')}</Text>
              </TouchableOpacity>
            </View>
            <ScrollView>
              {favs.length === 0 && <Text style={styles.favEmpty}>{t('map.favEmpty')}</Text>}
              {favs.map((f) => (
                <TouchableOpacity key={f.id} style={styles.favRow} onPress={() => openFav(f)}>
                  <Text style={styles.favRowTitle} numberOfLines={1}>{f.title}</Text>
                  {f.addr ? <Text style={styles.favRowAddr} numberOfLines={1}>{f.addr}</Text> : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* 지역 선택 — 시/도 → 시/군/구 */}
      <RegionPickerModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        showNearMe
        selectedCd={region?.cd ?? null}
        onPick={(r) => {
          setSelected(null);
          setRegion(r);
          if (!r && myCoords) { moveTo(myCoords.latitude, myCoords.longitude, 12); setCenter(myCoords); }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: COLORS.paper },

  pin: {
    width: 64, height: 32,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 2.5,
  },
  pinText: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ink, fontWeight: '700' },

  dayRow: {
    position: 'absolute', alignSelf: 'center',
    flexDirection: 'row', gap: 6,
    backgroundColor: COLORS.card, borderRadius: 20, padding: 4,
    borderWidth: 1, borderColor: COLORS.line,
  },
  dayChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16 },
  dayChipOn: { backgroundColor: COLORS.ember },
  dayText: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ink2 },
  dayTextOn: { color: COLORS.emberText, fontWeight: '700' },

  legend: {
    position: 'absolute', left: 12,
    backgroundColor: COLORS.card, borderRadius: RADII.card,
    borderWidth: 1, borderColor: COLORS.line,
    paddingVertical: 6, paddingHorizontal: 9, gap: 4,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontFamily: FONTS.mono, fontSize: 10, color: COLORS.ink2 },

  loading: {
    position: 'absolute', alignSelf: 'center', top: '45%',
    backgroundColor: COLORS.card, borderRadius: RADII.card,
    borderWidth: 1, borderColor: COLORS.line,
    paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center', gap: 6,
  },
  loadingText: { fontFamily: FONTS.serifKo, fontSize: 13, color: COLORS.ink2, textAlign: 'center' },
  retry: { fontFamily: FONTS.serifKo, fontSize: 13, color: COLORS.ember, fontWeight: '700', marginTop: 4 },

  topRight: { position: 'absolute', right: 12, flexDirection: 'row', gap: 6 },
  regionBtn: {
    backgroundColor: COLORS.card, borderRadius: 18,
    borderWidth: 1, borderColor: COLORS.line,
    paddingVertical: 7, paddingHorizontal: 12,
  },
  regionBtnText: { fontFamily: FONTS.serifKo, fontSize: 13, color: COLORS.ink },


  myLoc: {
    position: 'absolute', right: 12,
    backgroundColor: COLORS.card, borderRadius: 20,
    borderWidth: 1, borderColor: COLORS.line,
    paddingVertical: 9, paddingHorizontal: 12,
  },
  myLocText: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.ink2 },

  recWrap: { position: 'absolute', left: 0, right: 0, bottom: 8 },
  recTitle: {
    fontFamily: FONTS.mono, fontSize: 11, color: COLORS.ink2,
    marginLeft: 14, marginBottom: 6,
    backgroundColor: COLORS.card, alignSelf: 'flex-start',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10,
    borderWidth: 1, borderColor: COLORS.line,
  },
  recRow: { paddingHorizontal: 10, gap: 8 },
  recCard: {
    width: 190, backgroundColor: COLORS.card,
    borderRadius: RADII.card, borderWidth: 1, borderColor: COLORS.line,
    padding: 10, gap: 3,
  },
  recName: { fontFamily: FONTS.serifKo, fontSize: 14, color: COLORS.ink },
  recWhy: { fontFamily: FONTS.serifKo, fontSize: 11.5, color: COLORS.ink2, lineHeight: 16 },
  recMeta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  recMetaText: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.ink3 },

  sheet: {
    position: 'absolute', left: 10, right: 10, bottom: 10, maxWidth: WIDE.maxWidth,
    backgroundColor: COLORS.card, borderRadius: RADII.card,
    borderWidth: 1, borderColor: COLORS.line,
    padding: 12,
  },
  sheetTop: { flexDirection: 'row', gap: 10 },
  thumb: { width: 84, height: 84, borderRadius: 10, backgroundColor: COLORS.paper2 },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  thumbEmoji: { fontSize: 28 },
  sheetInfo: { flex: 1, gap: 4 },
  sheetTitle: { fontFamily: FONTS.serifKo, fontSize: 16, color: COLORS.ink },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  heart: { fontSize: 20, color: COLORS.ink3, lineHeight: 22 },
  heartOn: { color: COLORS.ember },
  favBackdrop: { flex: 1, backgroundColor: 'rgba(43,38,32,0.35)', justifyContent: 'flex-end' },
  favSheet: {
    ...WIDE,
    maxHeight: '70%', backgroundColor: COLORS.paper,
    borderTopLeftRadius: RADII.sheet, borderTopRightRadius: RADII.sheet,
    paddingTop: 14, paddingHorizontal: 14,
  },
  favHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  favTitle: { fontFamily: FONTS.serifKo, fontSize: 16, color: COLORS.ink },
  favClose: { fontFamily: FONTS.mono, fontSize: 12, color: COLORS.ember },
  favEmpty: { fontSize: 13, color: COLORS.ink3, textAlign: 'center', paddingVertical: 20 },
  favRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  favRowTitle: { fontFamily: FONTS.serifKo, fontSize: 14.5, color: COLORS.ink },
  favRowAddr: { fontFamily: FONTS.mono, fontSize: 11, color: COLORS.ink3, marginTop: 3 },
  sheetSub: { fontFamily: FONTS.mono, fontSize: 11.5, color: COLORS.ink3 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, flexWrap: 'wrap' },
  badge: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontFamily: FONTS.mono, fontSize: 11, fontWeight: '700' },
  wx: { fontFamily: FONTS.mono, fontSize: 11.5, color: COLORS.ink2 },

  directions: {
    marginTop: 10, backgroundColor: COLORS.ember,
    borderRadius: RADII.btn, paddingVertical: 11, alignItems: 'center',
  },
  directionsText: { fontFamily: FONTS.serifKo, fontSize: 14, color: COLORS.emberText, fontWeight: '700' },
});
