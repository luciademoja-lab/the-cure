-- La Forgia si apre solo a progetti con basi concrete, scoperte da Elayra con curiosità (mai un modulo):
-- per chi è, il primo passo con un tempo, quante ore a settimana, e come stanno i fondi.
-- Finché manca qualcosa il progetto "prende forma" (status 'forming'): non è un invito e non conta nel limite di 5.

alter table public.forge_projects
  add column if not exists audience text,
  add column if not exists first_step text,
  add column if not exists weekly_hours text,
  add column if not exists funding_needed text check (funding_needed in ('yes', 'no', 'unknown')),
  add column if not exists funding_has text check (funding_has in ('yes', 'partial', 'no', 'unknown')),
  add column if not exists funding_plan text;

alter table public.forge_projects drop constraint if exists forge_projects_status_check;
alter table public.forge_projects
  add constraint forge_projects_status_check check (status in ('forming', 'draft', 'active', 'declined', 'archived'));

-- I possibili partner vedono subito come stanno le cose con i fondi (servono? ci sono?), senza dati personali.
-- Primo passo e ore si vedono quando entrambe hanno detto sì.
drop function if exists public.forge_my_matches();
create function public.forge_my_matches()
returns table (
  id uuid, topic text, reason text, my_project_id uuid, my_project_topic text,
  my_status text, their_status text, is_open boolean,
  other_nickname text, other_topic text, other_summary text,
  other_funding_needed text, other_funding_has text,
  other_first_step text, other_weekly_hours text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.topic,
    case when m.user_a = (select auth.uid()) then m.reason_a else m.reason_b end,
    mp.id, mp.topic,
    case when m.user_a = (select auth.uid()) then m.a_status else m.b_status end,
    case when m.user_a = (select auth.uid()) then m.b_status else m.a_status end,
    (m.a_status = 'accepted' and m.b_status = 'accepted'),
    case when m.a_status = 'accepted' and m.b_status = 'accepted' then pr.nickname end,
    case when m.a_status = 'accepted' and m.b_status = 'accepted' then op.topic end,
    case when m.a_status = 'accepted' and m.b_status = 'accepted' then op.summary end,
    op.funding_needed,
    op.funding_has,
    case when m.a_status = 'accepted' and m.b_status = 'accepted' then op.first_step end,
    case when m.a_status = 'accepted' and m.b_status = 'accepted' then op.weekly_hours end,
    m.created_at
  from public.forge_matches m
  left join public.forge_projects mp
    on mp.id = case when m.user_a = (select auth.uid()) then m.project_a else m.project_b end
  left join public.forge_projects op
    on op.id = case when m.user_a = (select auth.uid()) then m.project_b else m.project_a end
  left join public.profiles pr
    on pr.id = case when m.user_a = (select auth.uid()) then m.user_b else m.user_a end
  where (select auth.uid()) in (m.user_a, m.user_b) and public.is_aal2()
  order by m.created_at desc;
$$;
revoke all on function public.forge_my_matches() from public, anon;
grant execute on function public.forge_my_matches() to authenticated;
