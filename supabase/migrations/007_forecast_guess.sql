-- 예보를 이겨라 — 내일 낮 최고기온이 예보보다 높을지 낮을지 (계정당 하루 1번, 서버만 읽고 쓴다)
create table public.forecast_guess (
  user_id uuid not null references auth.users(id) on delete cascade,
  ymd date not null,                 -- 맞힐 날 (KST)
  nx smallint,                       -- 채점에만 쓰는 5km 격자. 채점하면 비운다 (위치를 남기지 않으려고)
  ny smallint,
  forecast smallint not null,        -- 고른 순간의 예보값 (나중에 예보가 바뀌어도 그대로)
  guess text not null check (guess in ('up', 'down')),
  actual numeric(4, 1),
  result text check (result in ('win', 'lose', 'void')),
  graded_at timestamptz,
  ticket_used_at timestamptz,        -- 맞히면 광고 없는 생성 1회, 쓴 시각
  created_at timestamptz not null default now(),
  primary key (user_id, ymd)
);
create index forecast_guess_pending on public.forecast_guess (ymd) where result is null;
alter table public.forecast_guess enable row level security;

-- 기상청 실황은 최근 하루치만 조회된다 → 앱을 늦게 여는 사람 것도 그날 저녁에 채점해 둔다.
-- KST 18:45 (18시 실황은 18:40부터 제공), 실패분은 19:45·21:45·다음 날 08:45에 다시.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.schedule('forecast-game-grade', '45 9,10,12,23 * * *', $$
  select net.http_post(
    url := 'https://uxjpsnkecvztwlcbwwuq.supabase.co/functions/v1/forecast-game',
    body := '{"action":"grade"}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);
