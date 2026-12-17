// node src/constants/place.check.mjs
import assert from 'node:assert/strict';
import { pickCoords, addRegion, removeRegion, renameRegion, toggleFav, freshMinutes, regionLabel, shouldMoveGuestData, regionName } from './place.ts';

const NOW = 1_800_000_000_000, DAY = 86_400_000;
const seoul = { cd: '11680', name: '서울 강남구', lat: 37.5, lon: 127.04 };
const gps = { lat: 37.4, lon: 126.9, savedAt: NOW - DAY };

// 지역을 골랐으면 권한과 상관없이 지역 좌표와 이름
assert.deepEqual(pickCoords({ kind: 'region', cd: '11680' }, [seoul], gps, false, NOW), { lat: 37.5, lon: 127.04, label: '서울 강남구' });
// 현재 위치: 권한 있고 30일 이내면 GPS
assert.deepEqual(pickCoords({ kind: 'current' }, [], gps, true, NOW), { lat: 37.4, lon: 126.9 });
// 권한 꺼짐 → null
assert.equal(pickCoords({ kind: 'current' }, [], gps, false, NOW), null);
// 31일 지남 → null, savedAt 없는 예전 값 → null
assert.equal(pickCoords({ kind: 'current' }, [], { ...gps, savedAt: NOW - 31 * DAY }, true, NOW), null);
assert.equal(pickCoords({ kind: 'current' }, [], { lat: 1, lon: 2 }, true, NOW), null);
// 고른 지역이 목록에 없으면(삭제됨) 현재 위치 규칙으로
assert.deepEqual(pickCoords({ kind: 'region', cd: 'x' }, [], gps, true, NOW), { lat: 37.4, lon: 126.9 });

// 별칭
assert.equal(regionLabel({ ...seoul, nick: '회사' }), '회사 · 서울 강남구');
assert.equal(addRegion([], { ...seoul, nick: '  아주아주긴별칭입니다요  ' })[0].nick, '아주아주긴별칭입니다');
assert.equal(addRegion([], { ...seoul, nick: '   ' })[0].nick, undefined);
// 같은 cd는 교체, 5개 차면 null
assert.equal(addRegion([seoul], { ...seoul, nick: '집' }).length, 1);
const five = Array.from({ length: 5 }, (_, i) => ({ ...seoul, cd: `c${i}` }));
assert.equal(addRegion(five, { ...seoul, cd: 'new' }), null);
assert.equal(renameRegion([seoul], '11680', '집')[0].nick, '집');
// 고른 지역 삭제 → 현재 위치로
assert.deepEqual(removeRegion([seoul], { kind: 'region', cd: '11680' }, '11680'), { list: [], active: { kind: 'current' } });
assert.deepEqual(removeRegion([seoul], { kind: 'current' }, '11680').active, { kind: 'current' });

// 찜
const fav = (id) => ({ id, title: id, lat: 0, lon: 0, addr: null, image: null });
assert.equal(toggleFav([fav('a')], fav('a')).length, 0);
assert.equal(toggleFav([fav('a')], fav('b'))[0].id, 'b');
const fifty = Array.from({ length: 50 }, (_, i) => fav(`f${i}`));
assert.equal(toggleFav(fifty, fav('new')), null);
assert.equal(toggleFav(fifty, fav('f3')).length, 49);

// 먼저 보여줄 날씨
const here = { lat: 37.5, lon: 127.04 };
assert.equal(freshMinutes(NOW - 25 * 60_000, 37.5, 127.04, here, NOW), 25);
assert.equal(freshMinutes(NOW - 61 * 60_000, 37.5, 127.04, here, NOW), null);
assert.equal(freshMinutes(undefined, 37.5, 127.04, here, NOW), null);
assert.equal(freshMinutes(NOW, 35.1, 129.0, here, NOW), null);
assert.equal(freshMinutes(NOW, 37.5, 127.04, null, NOW), null);

// 게스트 → 로그인 계정 전환 시 옮기기
const guest = { id: 'g', anon: true }, acct = { id: 'a', anon: false };
assert.equal(shouldMoveGuestData(guest, acct, false), true);
assert.equal(shouldMoveGuestData(guest, acct, true), false);   // 새 계정에 이미 있으면 안 덮음
assert.equal(shouldMoveGuestData(acct, { id: 'b', anon: false }, false), false); // 계정 → 계정
assert.equal(shouldMoveGuestData(guest, { id: 'g2', anon: true }, false), false); // 게스트 → 새 게스트
assert.equal(shouldMoveGuestData(guest, null, false), false);  // 로그아웃
assert.equal(shouldMoveGuestData(guest, guest, false), false); // 같은 계정 (토큰 갱신)
// 저장할 지역 이름 = 시도 약칭 + 시군구 ('중구'가 여러 도시에 있어서)
assert.equal(regionName('서울특별시', '중구'), '서울 중구');
assert.equal(regionName('충청북도', '청주시 상당구'), '충북 청주시 상당구');
assert.equal(regionName('경상남도', '창원시'), '경남 창원시');
assert.equal(regionName('전북특별자치도', '전주시'), '전북 전주시');
assert.equal(regionName('세종특별자치시', '세종특별자치시'), '세종특별자치시'); // 이미 시도 이름이면 그대로
console.log('place.check OK');
