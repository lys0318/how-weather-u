-- usage_log에 운세(fortune) 기록 허용 — 001은 message·activity·food만 허용해, 001부터 새로 만든 DB에서는 운세 생성이 기록 단계에서 실패한다.
-- 운영 DB엔 이미 있다 (대시보드에서 바꿈, 2026-12-18 확인: usage_log_feature_check에 fortune 포함) → 운영에는 실행하지 않는다.
-- 새 프로젝트용. 여러 번 실행해도 결과가 같다.
alter table public.usage_log drop constraint if exists usage_log_feature_check;
alter table public.usage_log add constraint usage_log_feature_check
  check (feature in ('message', 'activity', 'food', 'fortune'));
