-- THE Vibe LAB — Supabase schema
-- Apply via the Supabase SQL editor, or: psql "$SUPABASE_DB_URL" -f supabase/schema.sql
--
-- Mirrors BOOK/DATABASE.md: table `messages`, columns and types as specified,
-- with the recipient index named `idx_recipient` as specified.

create extension if not exists "pgcrypto";

create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  recipient   text not null,
  message     text not null,
  track_id    text not null,
  track_name  text not null,
  artist_name text not null,
  cover_url   text not null,
  preview_url text null,
  zodiac      text null,
  mood        text null,
  likes_count integer not null default 0,
  created_at  timestamp not null default now()
);

comment on column public.messages.track_id    is 'Spotify Track ID';
comment on column public.messages.cover_url   is 'URL of the album art (from Spotify)';
comment on column public.messages.preview_url is 'URL of the 30-second audio preview';

-- Indexes (BOOK/DATABASE.md)
create index if not exists idx_recipient on public.messages (recipient);

-- `idx_recipient` above is the index the spec asks for, but on its own it
-- cannot serve the query the app actually runs. Browse searches with
-- `recipient ILIKE '%term%'`, and a btree index only accelerates patterns with
-- a leading anchor, so Postgres demotes the column to a filter and the index
-- goes unused.
--
-- Measured on this schema at 50k rows, searching for a term matching 1 row:
--
--   with this index     255 buffers, 1 row examined,  2.34 ms
--   without it        1,282 buffers, 50,000 examined, 10.20 ms
--
-- The trigram index is what actually delivers "fast search queries". The btree
-- is kept because the spec names it, and it still helps prefix lookups.
--
-- Supabase projects usually keep extensions in the `extensions` schema; if
-- plain `pg_trgm` is refused, use:
--   create extension if not exists pg_trgm with schema extensions;
create extension if not exists pg_trgm;

create index if not exists idx_recipient_trgm
  on public.messages using gin (recipient gin_trgm_ops);

-- Not in the spec, but the recent feed and the marquee both read newest-first
-- (PRD features 4 and 5). Without this, Postgres sorts the whole table on
-- every load. Drop it if the message volume never justifies it.
create index if not exists messages_created_at_idx on public.messages (created_at desc);

-- Likes. The counter lives on the row so Browse can sort the whole table by
-- it; the API is the only writer (see the RPC below), which is why the anon
-- role never gets UPDATE.
alter table public.messages add column if not exists likes_count integer not null default 0;
create index if not exists messages_likes_idx on public.messages (likes_count desc, created_at desc);

-- ---------------------------------------------------------------------------
-- Below this line: additions beyond BOOK/DATABASE.md. Each one exists for a
-- concrete reason and is safe to remove.
-- ---------------------------------------------------------------------------

-- 1. Vocabulary and length guards.
--
-- The insert policy below is public, so without constraints this endpoint is
-- unbounded: any caller can write a 10MB row or a `zodiac` of `'garbage'`,
-- which the UI would then render as an unknown tag. These bounds mirror what
-- the composer already enforces client-side, so they reject nothing legitimate.
-- Plain ALTER TABLE ... ADD CONSTRAINT has no IF NOT EXISTS, so a second run
-- of this file would abort here. The block below adds each constraint only
-- when it is missing, which keeps the whole file safe to re-run — including on
-- a table that was created earlier by hand.
do $$
declare
  defs text[][] := array[
    ['messages_recipient_length',  'check (char_length(recipient)  between 1 and 60)'],
    ['messages_body_length',       'check (char_length(message)    between 1 and 280)'],
    ['messages_track_name_length', 'check (char_length(track_name) between 1 and 200)'],
    ['messages_artist_name_length', 'check (char_length(artist_name) between 1 and 200)'],
    ['messages_preview_url_length', 'check (preview_url is null or char_length(preview_url) between 0 and 2048)'],
    ['messages_cover_url_length',   'check (char_length(cover_url)   between 1 and 2048)'],
    ['messages_zodiac_valid', 'check (zodiac is null or zodiac in (
      ''aries'',''taurus'',''gemini'',''cancer'',''leo'',''virgo'',
      ''libra'',''scorpio'',''sagittarius'',''capricorn'',''aquarius'',''pisces''
    ))'],
    ['messages_mood_valid', 'check (mood is null or mood in (
      ''euphoric'',''nostalgic'',''romantic'',''melancholic'',
      ''rebellious'',''dreamy'',''chilled'',''restless''
    ))'],
    ['messages_likes_count_nonnegative', 'check (likes_count >= 0)']
  ];
  entry text[];
begin
  foreach entry slice 1 in array defs loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = 'public.messages'::regclass and conname = entry[1]
    ) then
      execute format('alter table public.messages add constraint %I %s', entry[1], entry[2]);
    end if;
  end loop;
end $$;

-- 2. Spotify has no 30 second clip for most tracks, so preview_url is now
--    optional. Fresh installs get this from CREATE TABLE above; this block
--    relaxes a table created by an earlier version and keeps the file
--    re-runnable.
alter table public.messages alter column preview_url drop not null;
alter table public.messages drop constraint if exists messages_preview_url_length;
alter table public.messages add constraint messages_preview_url_length
  check (preview_url is null or char_length(preview_url) between 0 and 2048);

-- 3. Row Level Security.
--
-- Required, not optional. Supabase grants the `anon` role broad privileges on
-- tables in `public`, so a table created without RLS is readable and writable
-- by anyone with the publishable key — which ships in the browser bundle.
--
-- The product has no accounts, so messages are deliberately world-readable and
-- world-writable: anyone may send one, anyone may read them.
--
-- UPDATE and DELETE are intentionally absent. Omitting a policy denies the
-- operation outright, so a message can never be rewritten or erased once sent.

alter table public.messages enable row level security;

-- Base privileges, scoped to exactly what the policies allow. Supabase grants
-- these by default on tables created through its UI, but a table created any
-- other way can arrive without them — which surfaces as a bare 42501 that
-- looks identical to an RLS denial. UPDATE and DELETE are deliberately absent.
grant select, insert on public.messages to anon, authenticated;

drop policy if exists messages_public_read on public.messages;
create policy messages_public_read
  on public.messages for select
  to anon, authenticated
  using (true);

drop policy if exists messages_public_insert on public.messages;
create policy messages_public_insert
  on public.messages for insert
  to anon, authenticated
  with check (true);

-- 4. Preview start offsets.
--
-- A 30 second preview does not always begin at 0:00 of the track, so the lyric
-- clock needs to know where the clip starts. One row per track is shared by
-- every visitor: the first listener who syncs it fixes the highlight for the
-- rest. The offset is clamped to an hour so a bad client cannot store a value
-- that would be applied to everyone and point outside any real track.
create table if not exists public.track_sync (
  track_id   text primary key,
  offset_ms  integer not null,
  updated_at timestamptz not null default now()
);

alter table public.track_sync enable row level security;
grant select, insert, update on public.track_sync to anon, authenticated;

drop policy if exists track_sync_read on public.track_sync;
create policy track_sync_read
  on public.track_sync for select
  to anon, authenticated
  using (true);

drop policy if exists track_sync_insert on public.track_sync;
create policy track_sync_insert
  on public.track_sync for insert
  to anon, authenticated
  with check (char_length(track_id) = 22 and offset_ms between 0 and 3600000);

drop policy if exists track_sync_update on public.track_sync;
create policy track_sync_update
  on public.track_sync for update
  to anon, authenticated
  using (true)
  with check (char_length(track_id) = 22 and offset_ms between 0 and 3600000);

-- 5. Likes.
--
-- An anonymous product cannot deduplicate likes per person, so the honest
-- model is a counter: a visitor may like repeatedly, and the API rate limit
-- is what keeps that from being free. The counter is clamped at zero, and a
-- delta outside -1/+1 is rejected outright.
--
-- `security definer` lets the function update a row RLS otherwise forbids
-- (messages deliberately exposes no UPDATE policy), while EXECUTE stays with
-- the service role the API uses. The publishable key cannot call it.
create or replace function public.toggle_message_like(target_id uuid, delta integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  next_count integer;
begin
  if delta not in (-1, 1) then
    raise exception 'invalid like delta' using errcode = '22023';
  end if;

  update public.messages
     set likes_count = greatest(0, likes_count + delta)
   where id = target_id
  returning likes_count into next_count;

  -- No row: the caller turns this into a 404 instead of a phantom zero.
  return next_count;
end;
$$;

revoke all on function public.toggle_message_like(uuid, integer) from public, anon, authenticated;
grant execute on function public.toggle_message_like(uuid, integer) to service_role;
