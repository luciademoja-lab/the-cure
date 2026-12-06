-- Il Percorso dei sette ingredienti (Brian Tracy).
-- - milestones: i traguardi veri, confermati dalla persona, ognuno legato a un ingrediente.
--   Un ingrediente con almeno un traguardo è conquistato; ogni ingrediente conquistato è un livello.
-- - commitments: l'impegno piccolo di ogni giorno, scelto in chat con Elayra; il giorno dopo lei chiede com'è andata.
-- - profiles.esoteric: Elayra ha riconosciuto un lato esoterico; da lì si aprono Tarocchi, Sincronicità e il libro.

create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ingredient text not null check (ingredient in ('pace', 'salute', 'relazioni', 'liberta', 'obiettivi', 'conoscenza', 'realizzazione')),
  text text not null check (char_length(text) between 3 and 280),
  created_at timestamptz not null default now(),
  unique (user_id, ingredient, text)
);
alter table public.milestones enable row level security;
create policy "milestones: own rows" on public.milestones for select to authenticated using (user_id = (select auth.uid()));
create policy "milestones: add own" on public.milestones for insert to authenticated with check (user_id = (select auth.uid()));
create policy "milestones: remove own" on public.milestones for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, delete on public.milestones to authenticated;
create index if not exists milestones_user_idx on public.milestones (user_id);

create table if not exists public.commitments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  text text not null check (char_length(text) between 3 and 200),
  day date not null,
  status text not null default 'open' check (status in ('open', 'done', 'missed')),
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, day)
);
alter table public.commitments enable row level security;
create policy "commitments: own rows" on public.commitments for select to authenticated using (user_id = (select auth.uid()));
create policy "commitments: add own" on public.commitments for insert to authenticated with check (user_id = (select auth.uid()));
create policy "commitments: update own" on public.commitments for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert on public.commitments to authenticated;
grant update (text, status, checked_at) on public.commitments to authenticated;
create index if not exists commitments_user_day_idx on public.commitments (user_id, day desc);

alter table public.profiles add column if not exists esoteric boolean not null default false;
grant update (esoteric) on public.profiles to authenticated;

-- Chi ha già usato i tarocchi o letto il libro non perde quelle stanze.
update public.profiles p set esoteric = true
where not p.esoteric
  and (exists (select 1 from public.tarot_readings t where t.user_id = p.id)
    or exists (select 1 from public.book_reads b where b.user_id = p.id));
