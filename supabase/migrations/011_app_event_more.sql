-- 1.9.0 새 기능 사용 기록 (여전히 사람·날·이벤트마다 1행)
--   region 저장한 관심 지역으로 바꿈
--   fav    지도에서 장소 찜
--   style  메시지 말투를 기본이 아닌 것으로 골라 생성
alter table public.app_event drop constraint if exists app_event_event_check;
alter table public.app_event add constraint app_event_event_check
  check (event in ('open', 'map', 'pick', 'share', 'letter', 'notif', 'region', 'fav', 'style'));
