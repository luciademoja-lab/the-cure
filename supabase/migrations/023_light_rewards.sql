-- Il forziere: ogni stanza sbloccata (in modalità guidata o avventura) arriva come un premio.
-- La persona lo apre e riceve i punti luce. Le righe le scrive solo il server: i punti non si possono gonfiare dal browser.

create table if not exists public.light_rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  page text not null,
  points int not null default 0,
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, page)
);
alter table public.light_rewards enable row level security;

drop policy if exists "light_rewards read own" on public.light_rewards;
create policy "light_rewards read own" on public.light_rewards
  for select to authenticated
  using ((select auth.uid()) = user_id);
