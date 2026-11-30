-- Forgia con più progetti per persona. Ogni progetto ha la sua descrizione (scritta da Elayra dai racconti),
-- le sue aree e le competenze: quelle che la persona porta e quelle che al progetto mancano.
-- Gli incontri nascono tra progetti: per temi in comune o perché uno sa fare ciò che serve all'altro.

create table if not exists public.forge_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic text not null check (char_length(topic) between 1 and 160),
  summary text not null check (char_length(summary) between 1 and 1200),
  areas text[] not null check (cardinality(areas) between 1 and 4),
  project_type text not null default 'altro',
  style text not null default 'riflessivo',
  skills_offered text[] not null default '{}' check (cardinality(skills_offered) <= 6),
  skills_needed text[] not null default '{}' check (cardinality(skills_needed) <= 6),
  status text not null default 'draft' check (status in ('draft', 'active', 'declined', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists forge_projects_user_idx on public.forge_projects (user_id, created_at);
create index if not exists forge_projects_active_idx on public.forge_projects (status) where status = 'active';
alter table public.forge_projects enable row level security;
create policy "forge projects: own rows" on public.forge_projects for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "forge projects: mfa required" on public.forge_projects as restrictive for all to authenticated
  using (public.is_aal2()) with check (public.is_aal2());

-- Al massimo 5 progetti vivi (bozze e attivi) per persona.
create or replace function private.forge_projects_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('draft', 'active')
     and (select count(*) from public.forge_projects p
          where p.user_id = new.user_id and p.status in ('draft', 'active') and p.id <> new.id) >= 5 then
    raise exception 'forge_projects_limit';
  end if;
  return new;
end;
$$;
revoke all on function private.forge_projects_limit() from public, anon, authenticated;
drop trigger if exists forge_projects_limit on public.forge_projects;
create trigger forge_projects_limit before insert or update of status on public.forge_projects
  for each row execute function private.forge_projects_limit();

-- Il profilo unico di prima diventa il primo progetto di ognuno.
insert into public.forge_projects (user_id, topic, summary, areas, project_type, style, status, created_at, updated_at)
select user_id, topic, summary, areas, project_type, style, status, created_at, updated_at
from public.forge_profiles;

-- Gli incontri ora collegano due progetti, con il perché scritto per ciascuna delle due persone.
alter table public.forge_matches
  add column if not exists project_a uuid references public.forge_projects (id) on delete set null,
  add column if not exists project_b uuid references public.forge_projects (id) on delete set null,
  add column if not exists reason_a text,
  add column if not exists reason_b text;
update public.forge_matches m
   set project_a = (select p.id from public.forge_projects p where p.user_id = m.user_a order by p.created_at limit 1),
       project_b = (select p.id from public.forge_projects p where p.user_id = m.user_b order by p.created_at limit 1)
 where m.project_a is null;
alter table public.forge_matches drop constraint if exists forge_matches_user_a_user_b_key;
alter table public.forge_matches add constraint forge_matches_projects_key unique (project_a, project_b);

-- Il vecchio profilo unico resta come vista (una riga per progetto), per le statistiche.
drop function if exists public.forge_my_matches();
drop function if exists public.forge_find_matches();
drop table public.forge_profiles;
create view public.forge_profiles with (security_invoker = true) as
  select user_id, topic, summary, areas, project_type, style, status, created_at, updated_at from public.forge_projects;

-- Cerca incontri per i progetti attivi della persona (o per uno solo).
create or replace function public.forge_find_matches(p_project uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  me public.forge_projects;
  cand record;
  made integer := 0;
  link text;
  mine text;
  theirs text;
begin
  if not public.is_aal2() then raise exception 'mfa required'; end if;
  for me in
    select * from public.forge_projects
    where user_id = uid and status = 'active' and (p_project is null or id = p_project)
  loop
    for cand in
      select * from (
        select p.id, p.user_id, p.topic,
          array(select unnest(p.areas) intersect select unnest(me.areas) order by 1) as common,
          array(select unnest(p.skills_offered) intersect select unnest(me.skills_needed) order by 1) as they_give,
          array(select unnest(me.skills_offered) intersect select unnest(p.skills_needed) order by 1) as i_give,
          p.project_type, p.style, p.updated_at
        from public.forge_projects p
        where p.status = 'active' and p.user_id <> uid
          and (p.areas && me.areas or p.skills_offered && me.skills_needed or me.skills_offered && p.skills_needed)
          and not exists (
            select 1 from public.forge_matches m
            where (m.project_a = me.id and m.project_b = p.id) or (m.project_a = p.id and m.project_b = me.id)
          )
      ) c
      order by 2 * cardinality(c.common) + 3 * cardinality(c.they_give) + 3 * cardinality(c.i_give)
               + (case when c.project_type = me.project_type then 1 else 0 end)
               + (case when c.style = me.style then 0.5 else 0 end) desc,
               c.updated_at desc
      limit 3
    loop
      link := concat_ws(' · ',
        case when cardinality(cand.common) > 0 then 'temi in comune: ' || array_to_string(cand.common, ', ') end,
        case when cardinality(cand.they_give) + cardinality(cand.i_give) > 0
             then 'competenze che si completano: ' || array_to_string(cand.they_give || cand.i_give, ', ') end);
      mine := concat_ws('; ',
        case when cardinality(cand.common) > 0 then 'lavora anche su ' || array_to_string(cand.common, ', ') end,
        case when cardinality(cand.they_give) > 0 then 'sa fare ' || array_to_string(cand.they_give, ', ') || ', che serve al tuo progetto' end,
        case when cardinality(cand.i_give) > 0 then 'al suo progetto servirebbe ' || array_to_string(cand.i_give, ', ') || ', che tu sai fare' end);
      theirs := concat_ws('; ',
        case when cardinality(cand.common) > 0 then 'lavora anche su ' || array_to_string(cand.common, ', ') end,
        case when cardinality(cand.i_give) > 0 then 'sa fare ' || array_to_string(cand.i_give, ', ') || ', che serve al tuo progetto' end,
        case when cardinality(cand.they_give) > 0 then 'al suo progetto servirebbe ' || array_to_string(cand.they_give, ', ') || ', che tu sai fare' end);

      insert into public.forge_matches (user_a, user_b, project_a, project_b, reason_a, reason_b, topic, score)
      values (
        least(uid, cand.user_id), greatest(uid, cand.user_id),
        case when uid < cand.user_id then me.id else cand.id end,
        case when uid < cand.user_id then cand.id else me.id end,
        case when uid < cand.user_id then mine else theirs end,
        case when uid < cand.user_id then theirs else mine end,
        link,
        2 * cardinality(cand.common) + 3 * cardinality(cand.they_give) + 3 * cardinality(cand.i_give)
      );

      insert into public.chat_messages (user_id, role, content, journaled)
      values
        (uid, 'assistant', 'Nella Forgia ho trovato una persona per il tuo progetto "' || me.topic || '": ' || mine
          || '. Vuoi conoscerla? Puoi rispondere dalla pagina Forgia. Se dici di no, non succede niente.', true),
        (cand.user_id, 'assistant', 'Nella Forgia ho trovato una persona per il tuo progetto "' || cand.topic || '": ' || theirs
          || '. Vuoi conoscerla? Puoi rispondere dalla pagina Forgia. Se dici di no, non succede niente.', true);
      made := made + 1;
    end loop;
  end loop;
  return made;
end;
$$;
revoke all on function public.forge_find_matches(uuid) from public, anon;
grant execute on function public.forge_find_matches(uuid) to authenticated;

create or replace function public.forge_my_matches()
returns table (
  id uuid, topic text, reason text, my_project_id uuid, my_project_topic text,
  my_status text, their_status text, is_open boolean,
  other_nickname text, other_topic text, other_summary text, created_at timestamptz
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

create or replace function public.forge_respond(p_match uuid, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.forge_matches;
  uid uuid := (select auth.uid());
  answer text := case when p_accept then 'accepted' else 'declined' end;
begin
  if not public.is_aal2() then raise exception 'mfa required'; end if;
  select * into m from public.forge_matches where id = p_match and uid in (user_a, user_b) for update;
  if not found then
    raise exception 'match not found';
  end if;
  if m.a_status = 'declined' or m.b_status = 'declined' then
    return 'closed';
  end if;
  if m.user_a = uid then
    update public.forge_matches set a_status = answer where id = p_match returning * into m;
  else
    update public.forge_matches set b_status = answer where id = p_match returning * into m;
  end if;
  if m.a_status = 'accepted' and m.b_status = 'accepted' then
    if not exists (select 1 from public.forge_messages where match_id = p_match) then
      insert into public.forge_messages (match_id, sender_id, role, content)
      values (p_match, null, 'elayra',
        'Eccovi. Cosa vi unisce: ' || coalesce(m.topic, 'i vostri progetti') || '. Questo spazio è vostro. Cominciate da dove volete.');
    end if;
    return 'open';
  end if;
  if not p_accept then
    return 'closed';
  end if;
  return 'waiting';
end;
$$;
