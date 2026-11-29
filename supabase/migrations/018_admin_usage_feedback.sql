-- Backoffice di Lumira: amministratrici, statistiche d'uso e bacheca dei feedback raccolti da Elayra.
-- Tutte le tabelle nuove sono leggibili e scrivibili solo dal server (chiave segreta): nessuna policy per gli utenti.

-- ── Amministratrici ───────────────────────────────────────────────────────
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

insert into public.admins (user_id)
select id from auth.users where lower(email) = 'luciademoja@gmail.com'
on conflict do nothing;

-- H24 per sempre all'account di Lumira.
insert into public.plan_grants (user_id, plan, starts_at, ends_at, source)
select u.id, 'h24', now(), 'infinity', 'admin'
from auth.users u
where lower(u.email) = 'luciademoja@gmail.com'
  and not exists (
    select 1 from public.plan_grants g
    where g.user_id = u.id and g.plan = 'h24' and g.ends_at = 'infinity'
  );

-- ── Uso dell'app ─────────────────────────────────────────────────────────
-- Accessi e pagine aperte (solo persone con account; le visite anonime le conta Vercel).
create table if not exists public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('login', 'page_view')),
  path text check (path is null or char_length(path) <= 80),
  created_at timestamptz not null default now()
);
create index if not exists usage_events_created_idx on public.usage_events (created_at);
create index if not exists usage_events_user_idx on public.usage_events (user_id, created_at);
alter table public.usage_events enable row level security;
revoke all on public.usage_events from anon, authenticated;

-- Presenza a blocchi di 5 minuti: chi ha l'app aperta in quel blocco. Serve per "online adesso" e per il picco.
create table if not exists public.presence (
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket timestamptz not null,
  primary key (user_id, bucket)
);
create index if not exists presence_bucket_idx on public.presence (bucket);
alter table public.presence enable row level security;
revoke all on public.presence from anon, authenticated;

-- ── Feedback raccolti da Elayra ──────────────────────────────────────────
create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  category text not null check (category in ('problema', 'confusione', 'desiderio', 'apprezzamento', 'altro')),
  area text check (area is null or char_length(area) <= 60),
  summary text not null check (char_length(summary) <= 1200),
  severity smallint not null default 1 check (severity between 1 and 3),
  status text not null default 'nuovo' check (status in ('nuovo', 'in_lavoro', 'fatto', 'archiviato')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists app_feedback_status_idx on public.app_feedback (status, created_at desc);
alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from anon, authenticated;

-- Quando Elayra ha fatto l'ultima domanda sull'esperienza con l'app (per non chiederla troppo spesso).
alter table public.profiles add column if not exists feedback_asked_at timestamptz;

-- ── Statistiche per il backoffice ───────────────────────────────────────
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
    select u.id, u.created_at, u.email_confirmed_at, u.raw_app_meta_data->>'provider' as provider,
           p.nickname, p.onboarded_at, p.discovered_pages, p.training_consent,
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
