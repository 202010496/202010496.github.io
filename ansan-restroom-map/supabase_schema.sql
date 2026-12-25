-- ============================================================================
-- 안산 화장실 맵 — Supabase 스키마 (PostgreSQL)
-- ----------------------------------------------------------------------------
-- 사용 방법
--   1. Supabase 무료 프로젝트를 만듭니다.
--   2. Dashboard → SQL Editor 에서 이 파일 전체를 붙여넣고 Run 합니다.
--   3. Dashboard → Settings → API 에서 Project URL 과 anon(publishable) key 를
--      config.js 의 SUPABASE_URL / SUPABASE_ANON_KEY 에 넣습니다.
--
-- 보안 설계 (기본 차단 + 최소 허용)
--   · RLS(Row Level Security)를 두 테이블 모두 "켜짐"으로 두어 기본값을 전체 차단으로 합니다.
--   · 공개 읽기(SELECT)와 새 행 추가(INSERT)만 정책으로 허용합니다.
--   · UPDATE / DELETE 정책은 만들지 않습니다. (anon 키로는 수정·삭제 불가)
--   · INSERT 는 CHECK 제약과 같은 범위의 WITH CHECK 조건으로 길이·값을 제한합니다.
--   · 브라우저에는 anon(publishable) 키만 넣습니다. service_role 키는 절대 넣지 마세요.
--
-- 참고
--   · 초기 시드 15곳(seed-...)은 앱의 seed-data.js 에 들어 있으며 이 테이블에는 저장하지 않습니다.
--   · 그래서 reviews.restroom_id 는 외래키 대신 인덱스만 둡니다. (seed 위치에도 리뷰를 달 수 있게)
--   · 공개 익명 쓰기이므로 스팸·욕설은 운영자가 Supabase 콘솔에서 직접 지워야 합니다.
-- ============================================================================

-- 1) 테이블 -------------------------------------------------------------------

create table if not exists public.restrooms (
  id               text primary key,
  name             text not null check (char_length(btrim(name)) between 1 and 60),
  area             text not null default '' check (char_length(area) <= 30),
  address          text not null default '' check (char_length(address) <= 120),
  memo             text not null default '' check (char_length(memo) <= 80),
  type             text not null default 'public'
                     check (type in ('public', 'retail', 'mall', 'cafe')),
  access           text not null default 'unknown'
                     check (access in ('open', 'password', 'guest', 'unknown')),
  lat              double precision not null check (lat between 34.0 and 39.5),
  lng              double precision not null check (lng between 124.0 and 132.0),
  source           text not null default 'user' check (char_length(source) <= 30),
  source_place_id  text not null default '' check (char_length(source_place_id) <= 80),
  source_url       text not null default '' check (char_length(source_url) <= 300),
  created_at       timestamptz not null default now()
);

create table if not exists public.reviews (
  id             text primary key,
  restroom_id    text not null check (char_length(restroom_id) between 1 and 80),
  rating         smallint not null check (rating between 1 and 5),
  smell          text not null default 'ok' check (smell in ('good', 'ok', 'bad')),
  tags           text[] not null default '{}'::text[]
                   check (coalesce(array_length(tags, 1), 0) <= 10),
  nickname       text not null default '익명' check (char_length(nickname) <= 20),
  comment        text not null default '' check (char_length(comment) <= 200),
  password_hint  text not null default '' check (char_length(password_hint) <= 40),
  created_at     timestamptz not null default now()
);

-- 2) 인덱스 -------------------------------------------------------------------

create index if not exists idx_reviews_restroom_id
  on public.reviews (restroom_id);
create index if not exists idx_reviews_created_at
  on public.reviews (created_at desc);
create index if not exists idx_restrooms_created_at
  on public.restrooms (created_at desc);

-- 3) RLS: 기본 차단 -----------------------------------------------------------

alter table public.restrooms enable row level security;
alter table public.reviews   enable row level security;

-- 4) 테이블 권한: 읽기·추가만 허용 (수정·삭제는 회수) -------------------------------

grant usage on schema public to anon, authenticated;

revoke all on table public.restrooms from anon, authenticated;
revoke all on table public.reviews   from anon, authenticated;

grant select, insert on table public.restrooms to anon, authenticated;
grant select, insert on table public.reviews   to anon, authenticated;

-- 5) 공개 읽기 정책 ------------------------------------------------------------

drop policy if exists "restrooms_public_read" on public.restrooms;
create policy "restrooms_public_read"
  on public.restrooms
  for select
  to anon, authenticated
  using (true);

drop policy if exists "reviews_public_read" on public.reviews;
create policy "reviews_public_read"
  on public.reviews
  for select
  to anon, authenticated
  using (true);

-- 6) 공개 추가(INSERT) 정책 — 값 범위·길이·ID 형식 제한 ----------------------------

drop policy if exists "restrooms_public_insert" on public.restrooms;
create policy "restrooms_public_insert"
  on public.restrooms
  for insert
  to anon, authenticated
  with check (
    id ~ '^r-[a-z0-9]+-[a-z0-9]+$'
    and char_length(btrim(name)) between 1 and 60
    and char_length(area) <= 30
    and char_length(address) <= 120
    and char_length(memo) <= 80
    and type in ('public', 'retail', 'mall', 'cafe')
    and access in ('open', 'password', 'guest', 'unknown')
    and lat between 34.0 and 39.5
    and lng between 124.0 and 132.0
    and source = 'user'
  );

drop policy if exists "reviews_public_insert" on public.reviews;
create policy "reviews_public_insert"
  on public.reviews
  for insert
  to anon, authenticated
  with check (
    id ~ '^v-[a-z0-9]+-[a-z0-9]+$'
    and char_length(restroom_id) between 1 and 80
    and rating between 1 and 5
    and smell in ('good', 'ok', 'bad')
    and coalesce(array_length(tags, 1), 0) <= 10
    and char_length(nickname) <= 20
    and char_length(comment) <= 200
    and char_length(password_hint) <= 40
  );

-- (의도적으로 UPDATE / DELETE 정책 없음 → anon 키로는 수정·삭제가 차단됩니다.)
-- 스팸 정리가 필요하면 Supabase Dashboard 의 Table Editor 또는 service_role 키로만 하세요.
