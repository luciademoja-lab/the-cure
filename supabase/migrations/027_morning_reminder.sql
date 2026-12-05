-- Il promemoria del mattino: una email gentile alle 8:30 (ora di Roma, d'inverno) con la domanda della Daily Light.
-- Solo per chi lo attiva dal profilo; si disattiva con un clic dall'email.
-- Supabase chiama ogni mattina il server di Elayra, che manda le email. La chiave che il server controlla
-- nasce qui dentro, a caso, e non esce mai dal database: nessuno la scrive a mano.

alter table public.profiles add column if not exists morning_reminder boolean not null default false;
alter table public.profiles add column if not exists morning_reminder_last date;
-- Ognuno può accenderlo o spegnerlo per sé (la data dell'ultimo invio la scrive solo il server).
grant update (morning_reminder) on public.profiles to authenticated;

insert into private.app_settings(key, value)
values ('cron_key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

-- Il server chiede: questa chiave è giusta? (Solo il server può chiederlo.)
create or replace function public.check_cron_key(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.app_settings where key = 'cron_key' and value = p_key and length(p_key) >= 32);
$$;
revoke execute on function public.check_cron_key(text) from public, anon, authenticated;

-- Chi riceve il promemoria oggi: l'ha chiesto, l'account è attivo, non l'ha già ricevuto e non ha già scritto l'intenzione.
create or replace function public.morning_reminder_recipients()
returns table (user_id uuid, email text, nickname text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, u.email::text, p.nickname
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.morning_reminder
    and p.disabled_at is null
    and u.email is not null
    and (p.morning_reminder_last is null or p.morning_reminder_last < (now() at time zone 'Europe/Rome')::date)
    and not exists (
      select 1 from public.rituals r
      where r.user_id = p.id and r.kind = 'morning' and r.day = (now() at time zone 'Europe/Rome')::date
    )
  limit 500;
$$;
revoke execute on function public.morning_reminder_recipients() from public, anon, authenticated;

create or replace function public.mark_morning_reminded(p_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set morning_reminder_last = (now() at time zone 'Europe/Rome')::date where id = any(p_ids);
$$;
revoke execute on function public.mark_morning_reminded(uuid[]) from public, anon, authenticated;

create or replace function private.send_morning_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_api text;
  v_key text;
begin
  select value into v_api from private.app_settings where key = 'api_url';
  select value into v_key from private.app_settings where key = 'cron_key';
  if v_api is null or v_key is null then
    return;
  end if;
  perform net.http_post(
    url := rtrim(v_api, '/') || '/api/cron/morning-reminders',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', v_key),
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function private.send_morning_reminders() from public, anon, authenticated;

-- Ogni giorno alle 7:30 UTC (le 8:30 a Roma d'inverno, le 9:30 d'estate).
select cron.unschedule('elayra-morning-reminders') where exists (select 1 from cron.job where jobname = 'elayra-morning-reminders');
select cron.schedule('elayra-morning-reminders', '30 7 * * *', $$select private.send_morning_reminders()$$);
