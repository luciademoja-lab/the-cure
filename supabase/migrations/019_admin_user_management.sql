-- Gestione delle persone dal backoffice: disattivare, bannare (blacklist), cancellare, regalare un piano.

-- Chiave di confronto per un indirizzo: minuscolo; per Gmail senza punti e senza "+qualcosa",
-- così chi è in blacklist non rientra con nome.cognome@ al posto di nomecognome@.
create or replace function private.email_key(addr text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when addr is null then null
    when split_part(lower(addr), '@', 2) in ('gmail.com', 'googlemail.com') then
      replace(split_part(split_part(lower(addr), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else lower(trim(addr))
  end;
$$;
revoke all on function private.email_key(text) from public, anon, authenticated;

-- Blacklist: indirizzi che non possono più iscriversi né entrare.
create table if not exists public.blocked_emails (
  email text primary key,
  shown_email text not null,
  reason text check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now()
);
alter table public.blocked_emails enable row level security;
revoke all on public.blocked_emails from anon, authenticated;

-- Account disattivato: resta tutto, ma non si entra finché non viene riattivato.
alter table public.profiles add column if not exists disabled_at timestamptz;
alter table public.profiles add column if not exists disabled_reason text
  check (disabled_reason is null or char_length(disabled_reason) <= 500);

-- Iscrizione bloccata per gli indirizzi in blacklist (con qualsiasi metodo: email o Google).
create or replace function private.reject_blocked_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is not null
     and exists (select 1 from public.blocked_emails b where b.email = private.email_key(new.email)) then
    raise exception 'email_blocked' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.reject_blocked_email() from public, anon, authenticated;

drop trigger if exists reject_blocked_email on auth.users;
create trigger reject_blocked_email
  before insert or update of email on auth.users
  for each row execute function private.reject_blocked_email();

-- Disattiva o riattiva. Disattivare chiude anche le sessioni aperte e blocca l'accesso a Supabase Auth.
create or replace function public.admin_set_disabled(uid uuid, disabled boolean, reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if disabled and exists (select 1 from public.admins a where a.user_id = uid) then
    raise exception 'cannot_touch_admin';
  end if;
  update public.profiles
     set disabled_at = case when disabled then coalesce(disabled_at, now()) else null end,
         disabled_reason = case when disabled then left(reason, 500) else null end
   where id = uid;
  update auth.users
     set banned_until = case when disabled then now() + interval '100 years' else null end
   where id = uid;
  if disabled then
    delete from auth.sessions where user_id = uid;
  end if;
end;
$$;

-- Ban: disattiva e mette l'indirizzo in blacklist.
create or replace function public.admin_ban(uid uuid, reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare addr text;
begin
  select email into addr from auth.users where id = uid;
  if addr is null then raise exception 'user_not_found'; end if;
  perform public.admin_set_disabled(uid, true, reason);
  insert into public.blocked_emails (email, shown_email, reason)
  values (private.email_key(addr), lower(addr), left(reason, 500))
  on conflict (email) do update set reason = excluded.reason;
end;
$$;

-- Togli il ban: l'indirizzo esce dalla blacklist e l'account (se c'è ancora) torna attivo.
create or replace function public.admin_unban(addr text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid;
begin
  delete from public.blocked_emails where email = private.email_key(addr);
  for uid in select id from auth.users where private.email_key(email) = private.email_key(addr) loop
    perform public.admin_set_disabled(uid, false, null);
  end loop;
end;
$$;

-- File caricati dalla persona (foto e documenti della Forgia), da togliere prima di cancellarla.
create or replace function public.admin_user_files(uid uuid)
returns table (bucket text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select bucket_id, name from storage.objects
  where (bucket_id = 'avatars' and (storage.foldername(name))[1] = uid::text)
     or (bucket_id = 'forge-docs' and owner_id = uid::text);
$$;

-- Cancella tutto: account e ogni dato collegato. Non si torna indietro.
create or replace function public.admin_delete_user(uid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.admins a where a.user_id = uid) then
    raise exception 'cannot_touch_admin';
  end if;
  -- Queste righe resterebbero anonime: si tolgono comunque, perché "cancella tutto" vuol dire tutto.
  delete from public.forge_messages where sender_id = uid;
  delete from public.app_feedback where user_id = uid;
  delete from public.ai_tokens where user_id = uid;
  -- Il resto (profilo, chat, diario, piani, Forgia...) va via a cascata.
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.admin_set_disabled(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.admin_ban(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_unban(text) from public, anon, authenticated;
revoke all on function public.admin_user_files(uuid) from public, anon, authenticated;
revoke all on function public.admin_delete_user(uuid) from public, anon, authenticated;
grant execute on function public.admin_set_disabled(uuid, boolean, text) to service_role;
grant execute on function public.admin_ban(uuid, text) to service_role;
grant execute on function public.admin_unban(text) to service_role;
grant execute on function public.admin_user_files(uuid) to service_role;
grant execute on function public.admin_delete_user(uuid) to service_role;

-- Statistiche: ora ogni persona ha anche id, email, stato e piani regalati attivi.
create or replace function public.admin_stats(days int default 30)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with
  win as (
    select (now() at time zone 'Europe/Rome')::date - (greatest(least(days, 365), 1) - 1) as d0,
           (now() at time zone 'Europe/Rome')::date as d1
  ),
  cal as (select generate_series((select d0 from win), (select d1 from win), interval '1 day')::date as day),
  users as (
    select u.id, u.email, u.created_at, u.email_confirmed_at, u.raw_app_meta_data->>'provider' as provider,
           p.nickname, p.onboarded_at, p.discovered_pages, p.training_consent, p.disabled_at,
           exists (select 1 from public.blocked_emails b where b.email = private.email_key(u.email)) as banned,
           exists (select 1 from public.admins a where a.user_id = u.id) as is_admin,
           public.effective_plan(u.id) as plan
    from auth.users u left join public.profiles p on p.id = u.id
  ),
  act as (
    -- Giorni di attività: presenza, messaggi o eventi.
    select distinct user_id, (bucket at time zone 'Europe/Rome')::date as day from public.presence
    union
    select distinct user_id, (created_at at time zone 'Europe/Rome')::date from public.chat_messages where role = 'user'
    union
    select distinct user_id, (created_at at time zone 'Europe/Rome')::date from public.usage_events
  ),
  conc as (
    select (bucket at time zone 'Europe/Rome')::date as day, bucket, count(*) as n
    from public.presence group by bucket
  ),
  vis as (
    select u.id,
      array(
        select distinct k from unnest(
          coalesce(u.discovered_pages, '{}'::text[])
          || array['journal']
          || case when exists (select 1 from public.journal_entries j where j.user_id = u.id) then array['diary'] else '{}'::text[] end
          || case when exists (select 1 from public.tarot_readings t where t.user_id = u.id) then array['tarot'] else '{}'::text[] end
        ) k
      ) as pages
    from users u where u.onboarded_at is not null
  )
  select jsonb_build_object(
    'generated_at', now(),
    'days', greatest(least(days, 365), 1),
    'totals', jsonb_build_object(
      'users', (select count(*) from users),
      'confirmed', (select count(*) from users where email_confirmed_at is not null),
      'onboarded', (select count(*) from users where onboarded_at is not null),
      'with_2fa', (select count(distinct user_id) from auth.mfa_factors where status = 'verified'),
      'online_now', (select count(distinct user_id) from public.presence where bucket >= now() - interval '6 minutes'),
      'active_today', (select count(distinct user_id) from act where day = (select d1 from win)),
      'active_7d', (select count(distinct user_id) from act where day > (select d1 from win) - 7),
      'active_30d', (select count(distinct user_id) from act where day > (select d1 from win) - 30),
      'messages_total', (select count(*) from public.chat_messages where role = 'user'),
      'diary_pages', (select count(*) from public.journal_entries),
      'tarot_readings', (select count(*) from public.tarot_readings),
      'rituals', (select count(*) from public.rituals),
      'reports', (select count(*) from public.monthly_reports),
      'forge_profiles', (select count(*) from public.forge_profiles),
      'paid_subscriptions', (select count(*) from public.subscriptions where status in ('active', 'trialing')),
      'ai_cost_usd_window', (select coalesce(round(sum(cost_usd)::numeric, 4), 0) from public.ai_tokens
                             where (created_at at time zone 'Europe/Rome')::date >= (select d0 from win))
    ),
    'by_provider', (select coalesce(jsonb_object_agg(coalesce(provider, 'email'), n), '{}') from (select provider, count(*) n from users group by provider) x),
    'by_plan', (select coalesce(jsonb_object_agg(plan, n), '{}') from (select plan, count(*) n from users group by plan) x),
    'training_consent', jsonb_build_object(
      'yes', (select count(*) from users where training_consent is true),
      'no', (select count(*) from users where training_consent is false),
      'not_asked', (select count(*) from users where training_consent is null)
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', c.day,
        'signups', (select count(*) from users u where (u.created_at at time zone 'Europe/Rome')::date = c.day),
        'active', (select count(distinct a.user_id) from act a where a.day = c.day),
        'logins', (select count(*) from public.usage_events e where e.kind = 'login' and (e.created_at at time zone 'Europe/Rome')::date = c.day),
        'peak_online', (select coalesce(max(n), 0) from conc where conc.day = c.day),
        'messages', (select count(*) from public.chat_messages m where m.role = 'user' and (m.created_at at time zone 'Europe/Rome')::date = c.day),
        'diary', (select count(*) from public.journal_entries j where (j.created_at at time zone 'Europe/Rome')::date = c.day),
        'tarot', (select count(*) from public.tarot_readings t where (t.created_at at time zone 'Europe/Rome')::date = c.day),
        'rituals', (select count(*) from public.rituals r where (r.created_at at time zone 'Europe/Rome')::date = c.day),
        'page_views', (select count(*) from public.usage_events e where e.kind = 'page_view' and (e.created_at at time zone 'Europe/Rome')::date = c.day),
        'ai_cost_usd', (select coalesce(round(sum(cost_usd)::numeric, 4), 0) from public.ai_tokens t where (t.created_at at time zone 'Europe/Rome')::date = c.day)
      ) order by c.day)
      from cal c
    ),
    'peak_online_ever', (select coalesce(max(n), 0) from conc),
    'pages_unlocked', (select coalesce(jsonb_object_agg(k, n), '{}') from (select k, count(*) n from vis, unnest(vis.pages) k group by k) x),
    'pages_unlocked_count', (select coalesce(jsonb_object_agg(c, n), '{}') from (select cardinality(pages) c, count(*) n from vis group by 1) x),
    'top_paths', (
      select coalesce(jsonb_agg(jsonb_build_object('path', path, 'views', n, 'people', p) order by n desc), '[]')
      from (
        select path, count(*) n, count(distinct user_id) p from public.usage_events
        where kind = 'page_view' and (created_at at time zone 'Europe/Rome')::date >= (select d0 from win)
        group by path order by count(*) desc limit 20
      ) x
    ),
    'hours', (
      select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'messages', n) order by h), '[]')
      from (
        select extract(hour from created_at at time zone 'Europe/Rome')::int h, count(*) n
        from public.chat_messages
        where role = 'user' and (created_at at time zone 'Europe/Rome')::date >= (select d0 from win)
        group by 1
      ) x
    ),
    'retention', jsonb_build_object(
      'active_1_day', (select count(*) from (select user_id from act group by user_id having count(*) = 1) x),
      'active_2_6_days', (select count(*) from (select user_id from act group by user_id having count(*) between 2 and 6) x),
      'active_7_plus_days', (select count(*) from (select user_id from act group by user_id having count(*) >= 7) x)
    ),
    'feedback', jsonb_build_object(
      'by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from public.app_feedback group by status) x),
      'by_category', (select coalesce(jsonb_object_agg(category, n), '{}') from (select category, count(*) n from public.app_feedback group by category) x)
    ),
    'people', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', u.id,
        'email', u.email,
        'status', case when u.banned then 'banned' when u.disabled_at is not null then 'disabled' else 'active' end,
        'is_admin', u.is_admin,
        'paid', (select s.plan from public.subscriptions s where s.user_id = u.id and s.status in ('active', 'trialing', 'past_due')),
        'grants', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'plan', g.plan, 'starts_at', g.starts_at, 'ends_at', g.ends_at, 'source', g.source) order by g.ends_at desc), '[]')
                   from public.plan_grants g where g.user_id = u.id and (g.ends_at is null or g.ends_at > now())),
        'nickname', coalesce(u.nickname, '—'),
        'provider', coalesce(u.provider, 'email'),
        'plan', u.plan,
        'signed_up', u.created_at,
        'onboarded', u.onboarded_at is not null,
        'confirmed', u.email_confirmed_at is not null,
        'last_seen', greatest(
          (select max(bucket) from public.presence pr where pr.user_id = u.id),
          (select max(created_at) from public.chat_messages m where m.user_id = u.id and m.role = 'user'),
          (select max(created_at) from public.usage_events e where e.user_id = u.id)
        ),
        'active_days', (select count(*) from act a where a.user_id = u.id),
        'messages', (select count(*) from public.chat_messages m where m.user_id = u.id and m.role = 'user'),
        'diary_pages', (select count(*) from public.journal_entries j where j.user_id = u.id),
        'pages', coalesce((select to_jsonb(v.pages) from vis v where v.id = u.id), '[]'::jsonb),
        'training_consent', u.training_consent
      ) order by u.created_at desc), '[]')
      from users u
    )
  );
$$;

revoke all on function public.admin_stats(int) from public, anon, authenticated;
grant execute on function public.admin_stats(int) to service_role;
