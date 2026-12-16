// node src/constants/commute.check.mjs — 아침 알림 '퇴근길' 칸 찾기 확인
import assert from 'node:assert/strict';
import { commuteSlot } from './weather.ts';

const hourly = (from) => Array.from({ length: 24 }, (_, i) => ({ hour: (from + i) % 24 }));
const t = (hour, minute = 0) => ({ hour, minute });

// 밤 9시에 예약 → 내일 아침 7시 알림 → 내일 19시 칸
assert.equal(commuteSlot(hourly(21), t(21), t(7), t(19))?.hour, 19);
// 새벽 1시 → 오늘 7시 알림 → 오늘 19시
assert.equal(commuteSlot(hourly(1), t(1), t(7), t(19))?.hour, 19);
// 6:50, 퇴근 18:30 → 18시 칸
assert.equal(commuteSlot(hourly(6), t(6, 50), t(7), t(18, 30))?.hour, 18);
// 7:20엔 오늘 아침 알림이 이미 나감 → 내일 퇴근은 예보 밖이라 null (밤에 다시 예약될 때 붙음)
assert.equal(commuteSlot(hourly(7), t(7, 20), t(7), t(19)), null);
// 저녁 6시 → 내일 19시는 25시간 뒤라 null
assert.equal(commuteSlot(hourly(18), t(18), t(7), t(19)), null);
// 3시간 간격(해외): 19시 칸이 없으면 1시간 안쪽(18시)
assert.equal(commuteSlot([9, 12, 15, 18, 21].map((hour) => ({ hour })), t(6), t(7), t(19))?.hour, 18);
// 2시간 넘게 떨어진 칸뿐이면 null
assert.equal(commuteSlot([9, 12, 15, 22].map((hour) => ({ hour })), t(6), t(7), t(19)), null);
console.log('commute.check OK');
