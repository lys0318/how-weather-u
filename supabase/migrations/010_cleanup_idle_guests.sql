-- 오래 안 쓴 게스트(익명) 계정 정리 — 매주 월요일 04:00 KST
-- 게스트는 로그아웃하거나 앱을 지우면 다시 들어갈 방법이 없어, 남은 계정은 주인 없는 데이터가 된다.
-- 마지막 사용 = 가입·로그인·세션 갱신·앱 열기(app_event)·AI 생성(usage_log) 중 가장 늦은 때.
-- auth.users를 지우면 public 표 6개(usage_log·bookmarks·ad_rewards·profiles·app_event·forecast_guess)는 cascade로 함께 지워진다.
-- shortcut: RevenueCat 고객은 지우지 않음(게스트 결제는 Google 계정으로 '구매 복원' 가능), 게스트 결제가 늘면 delete-account처럼 함께 삭제

create or replace function public.cleanup_idle_guests(idle_days integer default 90) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with idle as (
    select u.id
    from auth.users u
    where u.is_anonymous
      and greatest(
        u.created_at,
        u.last_sign_in_at,
        (select max(greatest(s.refreshed_at at time zone 'UTC', s.updated_at)) from auth.sessions s where s.user_id = u.id),
        (select max(e.day)::timestamptz from public.app_event e where e.user_id = u.id),
        (select max(l.used_at) from public.usage_log l where l.user_id = u.id)
      ) < now() - make_interval(days => idle_days)
  )
  delete from auth.users where id in (select id from idle);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.cleanup_idle_guests(integer) from public, anon, authenticated;

select cron.schedule('cleanup-idle-guests', '0 19 * * 0', $$ select public.cleanup_idle_guests(90); $$);
