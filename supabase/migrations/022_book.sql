-- Specchio Quantico, il libro di Lumira: i capitoli stanno qui e non nel codice (il repository è pubblico).
-- Si leggono uno alla volta, quando Elayra li propone: chi lo legge lo ritrova come appendice nel diario di quel giorno.

create table if not exists public.book_chapters (
  slug text primary key,
  ord int not null,
  title text not null,
  body text not null
);
-- Nessuna policy: solo il server (chiave segreta) legge i capitoli, e solo per chi li ha ricevuti.
alter table public.book_chapters enable row level security;

create table if not exists public.book_reads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  slug text not null references public.book_chapters (slug) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  unique (user_id, slug)
);
alter table public.book_reads enable row level security;
create index if not exists book_reads_user_day_idx on public.book_reads (user_id, day);

drop policy if exists "book_reads own" on public.book_reads;
create policy "book_reads own" on public.book_reads
  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
