-- 앱 사용 기록에 '무엇을 눌렀는지'를 더한다 (여전히 사람·날·이벤트마다 1행)
--   pick   홈 '오늘 가기 좋은 곳' 카드를 눌러 지도로
--   share  받은 메시지 공유
--   letter 편지 전체 보기
--   notif  알림을 눌러 앱을 엶
alter table public.app_event drop constraint if exists app_event_event_check;
alter table public.app_event add constraint app_event_event_check
  check (event in ('open', 'map', 'pick', 'share', 'letter', 'notif'));
