-- Il resoconto del lunedì aggiunge i numeri che contano davvero:
-- quanti giorni a settimana pratica chi usa l'app, chi torna dopo 4 settimane,
-- e il Percorso: traguardi confermati e impegni (scelti e mantenuti) della settimana.
-- Si contano solo numeri: nessun nome, nessuna email, nessun testo.

create or replace function private.weekly_report_numbers()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select p.id, p.created_at from public.profiles p
    where not exists (select 1 from public.admins a where a.user_id = p.id)
  ),
  activity as (
    select user_id, created_at from public.chat_messages where role = 'user'
    union all
    select user_id, created_at from public.rituals
  ),
  returned as (
    -- Chi ha scritto a Elayra (chat o Daily Light) almeno 7 giorni dopo essersi iscritto.
    select distinct pe.id, pe.created_at from people pe
    join activity a on a.user_id = pe.id and a.created_at >= pe.created_at + interval '7 days'
  ),
  start as (select date '2026-12-07' as d),
  practice as (
    -- Giorni di pratica nell'ultima settimana, per chi ne ha almeno uno.
    select a.user_id, count(distinct (a.created_at at time zone 'Europe/Rome')::date) as days
    from activity a join people pe on pe.id = a.user_id
    where a.created_at >= now() - interval '7 days'
    group by a.user_id
  )
  select jsonb_build_object(
    'source', 'elayra-weekly',
    'week_label', to_char((now() at time zone 'Europe/Rome') - interval '7 days', 'DD/MM') || ' → ' || to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY'),
    'experiment_week', greatest(0, ((now() at time zone 'Europe/Rome')::date - (select d from start)) / 7),
    'experiment_weeks', 6,
    'new_users', (select count(*) from people where created_at >= now() - interval '7 days'),
    'total_users', (select count(*) from people),
    'cohort_size', (select count(*) from people where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days'),
    'cohort_returned', (select count(*) from returned where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days'),
    'returned_total', (select count(*) from returned where created_at >= (select d from start)),
    'active_users', (select count(distinct a.user_id) from activity a join people pe on pe.id = a.user_id where a.created_at >= now() - interval '7 days'),
    'guest_visitors', (select count(*) from public.guest_chat_usage where day > (now() at time zone 'Europe/Rome')::date - 7),
    'guest_messages', (select coalesce(sum(messages), 0) from public.guest_chat_usage where day > (now() at time zone 'Europe/Rome')::date - 7),
    'paying', (select count(*) from public.subscriptions where status in ('active', 'trialing')),
    'practice_days_avg', (select coalesce(round(avg(days)::numeric, 1), 0) from practice),
    'cohort4_size', (select count(*) from people where created_at >= now() - interval '35 days' and created_at < now() - interval '28 days'),
    'cohort4_returned', (select count(*) from people pe
      where pe.created_at >= now() - interval '35 days' and pe.created_at < now() - interval '28 days'
        and exists (select 1 from practice pr where pr.user_id = pe.id)),
    'milestones_week', (select count(*) from public.milestones m join people pe on pe.id = m.user_id where m.created_at >= now() - interval '7 days'),
    'commitments_week', (select count(*) from public.commitments c join people pe on pe.id = c.user_id where c.day > (now() at time zone 'Europe/Rome')::date - 7),
    'commitments_kept', (select count(*) from public.commitments c join people pe on pe.id = c.user_id where c.day > (now() at time zone 'Europe/Rome')::date - 7 and c.status = 'done')
  );
$$;
revoke all on function private.weekly_report_numbers() from public, anon, authenticated;
