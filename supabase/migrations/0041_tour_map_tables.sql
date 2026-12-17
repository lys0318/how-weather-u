-- 날씨 맵 (tour-map 함수 전용) — 장소·지역·혼잡 예측·격자 날씨·지역 코드
-- 운영 DB엔 이미 있다. 대시보드에서 직접 만들었던 것을 2026-12 운영 DB 구조 그대로 옮겨 적은 것
-- (새 프로젝트를 만들 때 005보다 먼저 실행 — 1.9.1에서 004_1 → 0041로 이름만 바꿈, 버전 중복 정리). 여러 번 실행해도 안전하다.
-- 모두 RLS만 켜고 정책은 없다 → 앱(anon)은 못 읽고 tour-map 함수(service_role)만 읽고 쓴다.

-- 관광공사 장소 (격자 nx·ny는 기상청 5km 격자)
create table if not exists public.tour_place (
  content_id text primary key,
  title text not null,
  norm_title text not null,          -- 혼잡 예측과 이름 맞추기용 (공백·괄호 제거)
  region_cd text not null,           -- 시군구 코드
  lat double precision not null,
  lon double precision not null,
  nx integer not null,
  ny integer not null,
  addr text,
  image_url text,
  content_type_id text,
  cat1 text,
  cat2 text,
  cat3 text,
  indoor boolean,
  updated_at timestamptz not null default now()
);
create index if not exists tour_place_grid_idx on public.tour_place (nx, ny);
create index if not exists tour_place_lat_lon_idx on public.tour_place (lat, lon);
create index if not exists tour_place_region_idx on public.tour_place (region_cd);
alter table public.tour_place enable row level security;

-- 해외 좌표가 섞여 들어오면 그 행만 건너뛴다 (같은 upsert의 다른 행은 정상 저장)
create or replace function public.tour_place_in_korea() returns trigger
language plpgsql as $$
begin
  if new.lat < 33 or new.lat > 39 or new.lon < 124 or new.lon > 132 then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists tour_place_in_korea on public.tour_place;
create trigger tour_place_in_korea before insert or update on public.tour_place
  for each row execute function public.tour_place_in_korea();

-- 내 주변 장소 (위도·경도 상자로 거른 뒤 가까운 순)
create or replace function public.nearby_places(p_lat double precision, p_lon double precision, p_limit integer default 200)
returns setof public.tour_place
language sql stable as $$
  select *
  from tour_place
  where lat between p_lat - 0.5 and p_lat + 0.5
    and lon between p_lon - 0.6 and p_lon + 0.6
  order by ((lat - p_lat) * (lat - p_lat)) + ((lon - p_lon) * 0.8 * ((lon - p_lon) * 0.8))
  limit p_limit;
$$;
revoke execute on function public.nearby_places(double precision, double precision, integer) from public, anon, authenticated;
grant execute on function public.nearby_places(double precision, double precision, integer) to service_role;

-- 시군구별로 장소·혼잡 예측을 언제 받아 왔는지 (캐시 만료 판단)
create table if not exists public.tour_region (
  region_cd text primary key,
  area_nm text,
  signgu_nm text,
  places_at timestamptz,
  crowd_at timestamptz,
  place_count integer not null default 0,
  crowd_count integer not null default 0
);
alter table public.tour_region enable row level security;

-- 관광공사 집중률 예측 (시군구·관광지·날짜 단위)
create table if not exists public.tour_crowd (
  region_cd text not null,
  norm_name text not null,
  ymd text not null,                 -- 'YYYYMMDD'
  rate numeric not null,
  base_name text,
  primary key (region_cd, norm_name, ymd)
);
create index if not exists tour_crowd_lookup_idx on public.tour_crowd (region_cd, ymd);
alter table public.tour_crowd enable row level security;

-- 격자별 하루 날씨 캐시 (hourly 열은 006에서 추가)
create table if not exists public.grid_weather (
  nx integer not null,
  ny integer not null,
  ymd text not null,
  temp_min integer,
  temp_max integer,
  sky text,
  pop integer,
  temp_now integer,
  fetched_at timestamptz not null default now(),
  primary key (nx, ny, ymd)
);
alter table public.grid_weather enable row level security;

-- 법정동 시군구 코드 ↔ 이름
create table if not exists public.region_code (
  region_cd text primary key,
  regn_cd text not null,
  regn_nm text not null,
  signgu_nm text not null,
  updated_at timestamptz not null default now()
);
create index if not exists region_code_regn_idx on public.region_code (regn_cd);
alter table public.region_code enable row level security;
