-- 예보 게임 채점(grade)은 pg_cron만 부를 수 있게 한다.
-- DB 안에서 만든 비밀값을 Vault에 두고, 예약 작업은 그 값을 x-cron-secret 헤더로 보내며,
-- 함수는 is_cron_secret()으로 맞는지 확인한다 (값은 DB 밖으로 나가지 않는다).
-- 전에는 누구나 로그인 없이 grade를 반복 호출해 기상청 API 호출량을 쓸 수 있었다.

select vault.create_secret(
  replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  'forecast_game_cron',
  'forecast-game grade 호출 확인용 (pg_cron 전용)'
);

create or replace function public.is_cron_secret(s text) returns boolean
language sql security definer set search_path = '' as $$
  select exists (
    select 1 from vault.decrypted_secrets where name = 'forecast_game_cron' and decrypted_secret = s
  );
$$;
revoke execute on function public.is_cron_secret(text) from public, anon, authenticated;
grant execute on function public.is_cron_secret(text) to service_role;

select cron.alter_job(
  (select jobid from cron.job where jobname = 'forecast-game-grade'),
  command := $cmd$
  select net.http_post(
    url := 'https://uxjpsnkecvztwlcbwwuq.supabase.co/functions/v1/forecast-game',
    body := '{"action":"grade"}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'forecast_game_cron')
    ),
    timeout_milliseconds := 60000
  );
$cmd$
);
