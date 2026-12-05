-- Il resoconto della settimana per Lumira, ogni lunedì mattina su Telegram (passando da Zapier).
-- Serve alla prova di 6 settimane con TikTok (dal 7 dicembre 2026): contano gli iscritti che tornano
-- dopo una settimana, non le visite.
-- L'indirizzo del webhook NON sta qui: è in private.app_settings (chiave 'weekly_report_webhook_url').
-- Si contano solo numeri: nessun nome, nessuna email, nessun testo.

create extension if not exists pg_cron;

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
  start as (select date '2026-12-07' as d)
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
    'paying', (select count(*) from public.subscriptions where status in ('active', 'trialing'))
  );
$$;
revoke all on function private.weekly_report_numbers() from public, anon, authenticated;

create or replace function private.send_weekly_report()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
begin
  select value into v_url from private.app_settings where key = 'weekly_report_webhook_url';
  if v_url is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    body := private.weekly_report_numbers(),
    headers := '{"Content-Type":"application/json"}'::jsonb
  );
  -- Già che ci siamo: i conteggi degli ospiti più vecchi di una settimana non servono più.
  perform public.guest_chat_tidy();
end;
$$;
revoke all on function private.send_weekly_report() from public, anon, authenticated;

-- Ogni lunedì alle 8:00 UTC (le 9 a Roma d'inverno, le 10 d'estate).
select cron.unschedule('elayra-weekly-report') where exists (select 1 from cron.job where jobname = 'elayra-weekly-report');
select cron.schedule('elayra-weekly-report', '0 8 * * 1', $$select private.send_weekly_report()$$);
