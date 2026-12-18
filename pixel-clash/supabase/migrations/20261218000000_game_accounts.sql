create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-zA-Z0-9_]{3,24}$'),
  display_name text not null default 'Player' check (char_length(display_name) between 3 and 16),
  character_id text not null default 'blaze',
  cosmetics jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.player_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.player_progress (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  xp integer not null default 0 check (xp >= 0),
  level integer not null default 1 check (level >= 1),
  updated_at timestamptz not null default now()
);

create table if not exists public.player_statistics (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_mode text not null check (game_mode in ('pixel_clash', 'pixel_reaction', 'pixel_tank_battle', 'pixel_imposter')),
  matches_played integer not null default 0 check (matches_played >= 0),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  draws integer not null default 0 check (draws >= 0),
  kills integer not null default 0 check (kills >= 0),
  deaths integer not null default 0 check (deaths >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, game_mode)
);

create table if not exists public.matches (
  id uuid primary key,
  game_mode text not null check (game_mode in ('pixel_clash', 'pixel_reaction', 'pixel_tank_battle', 'pixel_imposter')),
  room_code text not null,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ended_at >= started_at)
);

create table if not exists public.match_participants (
  match_id uuid not null references public.matches (id) on delete cascade,
  player_id text not null,
  user_id uuid references public.profiles (id) on delete set null,
  display_name text not null,
  outcome text not null check (outcome in ('win', 'loss', 'draw')),
  xp_earned integer not null default 0 check (xp_earned >= 0),
  kills integer not null default 0 check (kills >= 0),
  deaths integer not null default 0 check (deaths >= 0),
  created_at timestamptz not null default now(),
  primary key (match_id, player_id)
);

alter table public.match_participants
  add column if not exists created_at timestamptz not null default now();

create index if not exists match_participants_user_history_idx
  on public.match_participants (user_id, created_at desc)
  where user_id is not null;

create table if not exists public.achievements (
  id text primary key,
  title text not null,
  description text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.player_achievements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  achievement_id text not null references public.achievements (id) on delete cascade,
  awarded_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

create table if not exists public.lobby_rooms (
  room_code text primary key,
  game_mode text not null check (game_mode in ('pixel_clash', 'pixel_reaction', 'pixel_tank_battle', 'pixel_imposter')),
  room_name text not null,
  host_user_id uuid references public.profiles (id) on delete set null,
  player_count integer not null check (player_count >= 0),
  max_players integer not null check (max_players >= 1),
  room_status text not null check (room_status in ('waiting', 'lobby', 'countdown', 'playing', 'fight', 'paused', 'finished')),
  has_password boolean not null default false,
  joinable boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists lobby_rooms_public_idx
  on public.lobby_rooms (game_mode, updated_at desc)
  where joinable and not has_password and room_status in ('waiting', 'lobby');

create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  room_code text not null,
  game_mode text not null check (game_mode in ('pixel_clash', 'pixel_reaction', 'pixel_tank_battle', 'pixel_imposter')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  check (sender_id <> recipient_id)
);

create index if not exists invitations_recipient_pending_idx
  on public.invitations (recipient_id, created_at desc)
  where status = 'pending';

create or replace function public.create_player_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  raw_name text;
  safe_name text;
  safe_display text;
begin
  raw_name := coalesce(
    new.raw_user_meta_data ->> 'preferred_username',
    new.raw_user_meta_data ->> 'name',
    split_part(coalesce(new.email, 'player'), '@', 1),
    'player'
  );
  safe_name := left(regexp_replace(lower(raw_name), '[^a-z0-9_]', '', 'g'), 15);
  if char_length(safe_name) < 3 then
    safe_name := 'player';
  end if;
  safe_display := left(regexp_replace(coalesce(new.raw_user_meta_data ->> 'name', raw_name, 'Player'), '[^a-zA-Z0-9 _.-]', '', 'g'), 16);
  if char_length(trim(safe_display)) < 3 then
    safe_display := 'Player';
  end if;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    safe_name || '_' || left(replace(new.id::text, '-', ''), 6),
    trim(safe_display)
  )
  on conflict (id) do nothing;
  insert into public.player_settings (user_id) values (new.id) on conflict (user_id) do nothing;
  insert into public.player_progress (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_pixel_game on auth.users;
create trigger on_auth_user_created_pixel_game
  after insert on auth.users
  for each row execute function public.create_player_account();

insert into public.achievements (id, title, description) values
  ('first-match', 'First Match', 'Complete your first online match.'),
  ('first-win', 'First Victory', 'Win your first online match.'),
  ('ten-matches', 'Veteran Player', 'Complete ten online matches.')
on conflict (id) do nothing;

create or replace function public.record_match_result(
  p_match_id uuid,
  p_game_mode text,
  p_room_code text,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_participants jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count integer;
  participant record;
  reward integer;
  stats public.player_statistics%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role required';
  end if;
  if p_game_mode not in ('pixel_clash', 'pixel_reaction', 'pixel_tank_battle', 'pixel_imposter') then
    raise exception 'invalid game mode';
  end if;
  if jsonb_typeof(p_participants) <> 'array' or jsonb_array_length(p_participants) = 0 then
    raise exception 'participants must be a non-empty array';
  end if;

  insert into public.matches (id, game_mode, room_code, started_at, ended_at)
  values (p_match_id, p_game_mode, left(p_room_code, 32), p_started_at, p_ended_at)
  on conflict (id) do nothing;
  get diagnostics inserted_count = row_count;
  if inserted_count = 0 then
    return jsonb_build_object('recorded', false, 'duplicate', true);
  end if;

  for participant in
    select * from jsonb_to_recordset(p_participants) as entry(
      player_id text,
      user_id uuid,
      display_name text,
      outcome text,
      kills integer,
      deaths integer
    )
  loop
    if participant.player_id is null or participant.outcome not in ('win', 'loss', 'draw') then
      raise exception 'invalid match participant';
    end if;
    reward := case participant.outcome when 'win' then 50 when 'draw' then 30 else 20 end;

    insert into public.match_participants (
      match_id, player_id, user_id, display_name, outcome, xp_earned, kills, deaths
    ) values (
      p_match_id,
      left(participant.player_id, 80),
      participant.user_id,
      left(coalesce(participant.display_name, 'Player'), 32),
      participant.outcome,
      case when participant.user_id is null then 0 else reward end,
      greatest(coalesce(participant.kills, 0), 0),
      greatest(coalesce(participant.deaths, 0), 0)
    );

    if participant.user_id is not null then
      insert into public.player_progress (user_id, xp)
      values (participant.user_id, reward)
      on conflict (user_id) do update
      set xp = public.player_progress.xp + excluded.xp,
          level = ((public.player_progress.xp + excluded.xp) / 200) + 1,
          updated_at = now();

      insert into public.player_statistics (
        user_id, game_mode, matches_played, wins, losses, draws, kills, deaths, updated_at
      ) values (
        participant.user_id,
        p_game_mode,
        1,
        case when participant.outcome = 'win' then 1 else 0 end,
        case when participant.outcome = 'loss' then 1 else 0 end,
        case when participant.outcome = 'draw' then 1 else 0 end,
        greatest(coalesce(participant.kills, 0), 0),
        greatest(coalesce(participant.deaths, 0), 0),
        now()
      )
      on conflict (user_id, game_mode) do update
      set matches_played = public.player_statistics.matches_played + 1,
          wins = public.player_statistics.wins + excluded.wins,
          losses = public.player_statistics.losses + excluded.losses,
          draws = public.player_statistics.draws + excluded.draws,
          kills = public.player_statistics.kills + excluded.kills,
          deaths = public.player_statistics.deaths + excluded.deaths,
          updated_at = now();

      select * into stats from public.player_statistics
      where user_id = participant.user_id and game_mode = p_game_mode;
      if stats.matches_played >= 1 then
        insert into public.player_achievements (user_id, achievement_id)
        values (participant.user_id, 'first-match')
        on conflict do nothing;
      end if;
      if stats.wins >= 1 then
        insert into public.player_achievements (user_id, achievement_id)
        values (participant.user_id, 'first-win')
        on conflict do nothing;
      end if;
      if stats.matches_played >= 10 then
        insert into public.player_achievements (user_id, achievement_id)
        values (participant.user_id, 'ten-matches')
        on conflict do nothing;
      end if;
    end if;
  end loop;

  return jsonb_build_object('recorded', true, 'duplicate', false);
end;
$$;

revoke all on function public.record_match_result(uuid, text, text, timestamptz, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.record_match_result(uuid, text, text, timestamptz, timestamptz, jsonb) to service_role;

alter table public.profiles enable row level security;
alter table public.player_settings enable row level security;
alter table public.player_progress enable row level security;
alter table public.player_statistics enable row level security;
alter table public.matches enable row level security;
alter table public.match_participants enable row level security;
alter table public.achievements enable row level security;
alter table public.player_achievements enable row level security;
alter table public.lobby_rooms enable row level security;
alter table public.invitations enable row level security;

drop policy if exists "Public profile fields are readable" on public.profiles;
create policy "Public profile fields are readable" on public.profiles for select to authenticated using (true);

drop policy if exists "Users read their own settings" on public.player_settings;
create policy "Users read their own settings" on public.player_settings for select to authenticated using (auth.uid() = user_id);

drop policy if exists "Users read their own progress" on public.player_progress;
create policy "Users read their own progress" on public.player_progress for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users read their own statistics" on public.player_statistics;
create policy "Users read their own statistics" on public.player_statistics for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users read their own match participants" on public.match_participants;
create policy "Users read their own match participants" on public.match_participants for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users read matches they participated in" on public.matches;
create policy "Users read matches they participated in" on public.matches for select to authenticated using (
  exists (
    select 1 from public.match_participants p
    where p.match_id = id and p.user_id = auth.uid()
  )
);
drop policy if exists "Achievements are readable" on public.achievements;
create policy "Achievements are readable" on public.achievements for select to authenticated using (true);
drop policy if exists "Users read their own achievements" on public.player_achievements;
create policy "Users read their own achievements" on public.player_achievements for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Authenticated users read open public lobbies" on public.lobby_rooms;
create policy "Authenticated users read open public lobbies" on public.lobby_rooms for select to authenticated
  using (joinable and not has_password and room_status in ('waiting', 'lobby'));
drop policy if exists "Users read invitations they sent or received" on public.invitations;
create policy "Users read invitations they sent or received" on public.invitations for select to authenticated
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

create or replace function public.notify_leaderboard_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object('changed', true),
    'leaderboard:changed',
    'leaderboard:public',
    true
  );
  return new;
end;
$$;

drop trigger if exists player_progress_leaderboard_notification on public.player_progress;
create trigger player_progress_leaderboard_notification
  after insert or update of xp, level on public.player_progress
  for each row execute function public.notify_leaderboard_change();

revoke insert, update, delete on public.profiles, public.player_settings, public.player_progress,
  public.player_statistics, public.matches, public.match_participants, public.achievements,
  public.player_achievements, public.lobby_rooms, public.invitations from public, anon, authenticated;
grant select on public.profiles, public.player_settings, public.player_progress, public.player_statistics,
  public.matches, public.match_participants, public.achievements, public.player_achievements,
  public.lobby_rooms, public.invitations to authenticated;
grant all on public.profiles, public.player_settings, public.player_progress, public.player_statistics,
  public.matches, public.match_participants, public.achievements, public.player_achievements,
  public.lobby_rooms, public.invitations to service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lobby_rooms'
  ) then
    alter publication supabase_realtime add table public.lobby_rooms;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'invitations'
  ) then
    alter publication supabase_realtime add table public.invitations;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'player_progress'
  ) then
    alter publication supabase_realtime add table public.player_progress;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'player_achievements'
  ) then
    alter publication supabase_realtime add table public.player_achievements;
  end if;
end;
$$;

drop policy if exists "Authenticated users read approved private channels" on realtime.messages;
create policy "Authenticated users read approved private channels" on realtime.messages
  for select to authenticated
  using (
    realtime.topic() = 'presence:global'
    or realtime.topic() = 'lobby:public'
    or realtime.topic() = 'leaderboard:public'
    or realtime.topic() = 'user:' || auth.uid()::text
  );
drop policy if exists "Authenticated users publish presence" on realtime.messages;
create policy "Authenticated users publish presence" on realtime.messages
  for insert to authenticated
  with check (realtime.topic() = 'presence:global');
