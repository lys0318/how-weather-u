// 관심 지역·찜·좌표 선택 판단 로직 — RN에 의존하지 않아 node 점검 스크립트로 확인한다
// 확인: node src/constants/place.check.mjs

export const MAX_REGIONS = 5;
export const NICK_MAX = 10;
export const MAX_FAVS = 50;
export const GPS_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const FRESH_MAX_MS = 60 * 60 * 1000;

export interface SavedRegion { cd: string; name: string; nick?: string; lat: number; lon: number }
export type ActivePlace = { kind: 'current' } | { kind: 'region'; cd: string };
export interface GpsCoords { lat: number; lon: number; savedAt?: number }
export interface UsableCoords { lat: number; lon: number; label?: string }
export interface FavPlace { id: string; title: string; lat: number; lon: number; addr: string | null; image: string | null }
export interface AuthUser { id: string; anon: boolean }

/** 저장할 지역 이름 — '중구'처럼 여러 도시에 있는 이름이 겹치지 않게 시도 약칭을 붙인다 */
export function regionName(sido: string, signgu: string): string {
  const short = /^(충청|경상|전라)[남북]도/.test(sido) ? sido[0] + sido[2] : sido.slice(0, 2);
  return signgu.startsWith(short) ? signgu : `${short} ${signgu}`;
}

export function regionLabel(r: SavedRegion): string {
  return r.nick ? `${r.nick} · ${r.name}` : r.name;
}

/**
 * 위젯·알림·지도 등이 쓸 좌표.
 * 고른 지역은 사용자가 정한 값이라 권한과 무관하게 쓰고,
 * GPS 좌표는 위치 권한이 켜져 있고 30일 이내일 때만 쓴다 (savedAt 없는 예전 값은 버림).
 */
export function pickCoords(
  active: ActivePlace,
  regions: SavedRegion[],
  gps: GpsCoords | null,
  granted: boolean,
  now: number,
): UsableCoords | null {
  if (active.kind === 'region') {
    const r = regions.find((x) => x.cd === active.cd);
    if (r) return { lat: r.lat, lon: r.lon, label: regionLabel(r) };
  }
  if (!gps || !granted || gps.savedAt === undefined || now - gps.savedAt > GPS_MAX_AGE_MS) return null;
  return { lat: gps.lat, lon: gps.lon };
}

function cleanNick(nick?: string): string | undefined {
  const n = (nick ?? '').trim().slice(0, NICK_MAX);
  return n || undefined;
}

export function addRegion(list: SavedRegion[], r: SavedRegion): SavedRegion[] | null {
  const next = { ...r, nick: cleanNick(r.nick) };
  if (!next.nick) delete next.nick;
  const i = list.findIndex((x) => x.cd === r.cd);
  if (i >= 0) return list.map((x, j) => (j === i ? next : x));
  if (list.length >= MAX_REGIONS) return null;
  return [...list, next];
}

export function renameRegion(list: SavedRegion[], cd: string, nick: string): SavedRegion[] {
  return list.map((x) => {
    if (x.cd !== cd) return x;
    const y = { ...x, nick: cleanNick(nick) };
    if (!y.nick) delete y.nick;
    return y;
  });
}

export function removeRegion(
  list: SavedRegion[],
  active: ActivePlace,
  cd: string,
): { list: SavedRegion[]; active: ActivePlace } {
  return {
    list: list.filter((x) => x.cd !== cd),
    active: active.kind === 'region' && active.cd === cd ? { kind: 'current' } : active,
  };
}

export function toggleFav(list: FavPlace[], p: FavPlace): FavPlace[] | null {
  if (list.some((x) => x.id === p.id)) return list.filter((x) => x.id !== p.id);
  if (list.length >= MAX_FAVS) return null;
  return [p, ...list];
}

/** 저장된 날씨를 먼저 보여줄 수 있으면 지난 분 수, 아니면 null (1시간 이내 + 같은 곳일 때만) */
export function freshMinutes(
  savedAt: number | undefined,
  wLat: number | undefined,
  wLon: number | undefined,
  coords: UsableCoords | null,
  now: number,
): number | null {
  if (savedAt === undefined || wLat === undefined || wLon === undefined || !coords) return null;
  const age = now - savedAt;
  if (age < 0 || age > FRESH_MAX_MS) return null;
  if (Math.abs(wLat - coords.lat) > 0.05 || Math.abs(wLon - coords.lon) > 0.05) return null;
  return Math.floor(age / 60_000);
}

/** 게스트가 구글·카카오로 로그인해 새 계정이 됐을 때만, 새 계정이 비어 있으면 옮긴다 */
export function shouldMoveGuestData(prev: AuthUser | null, next: AuthUser | null, nextHasData: boolean): boolean {
  return !!prev && prev.anon && !!next && !next.anon && next.id !== prev.id && !nextHasData;
}
