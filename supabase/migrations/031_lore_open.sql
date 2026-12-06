-- Il libro di Lumira (Lore) nel menu anche per chi non ha un lato esoterico ma si è interessato
-- a come è nata l'app: lo apre Elayra in chat con [[libro]].
alter table public.profiles add column if not exists lore_open boolean not null default false;
grant update (lore_open) on public.profiles to authenticated;
