-- Il "com'è andata?" della sera: chi ha scelto l'impegno di oggi può chiedere a Elayra un'email alle 20:30 (Roma, d'inverno)
-- che glielo ricordi. Parte solo se l'impegno di oggi è ancora senza esito. Si spegne con un clic dall'email o dal profilo.

alter table public.profiles add column if not exists checkin_reminder boolean not null default false;
alter table public.profiles add column if not exists checkin_reminder_last date;
grant update (checkin_reminder) on public.profiles to authenticated;

create or replace function public.checkin_reminder_recipients()
returns table (user_id uuid, email text, nickname text, commitment text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, u.email::text, p.nickname, c.text
  from public.profiles p
  join auth.users u on u.id = p.id
  join public.commitments c on c.user_id = p.id
    and c.day = (now() at time zone 'Europe/Rome')::date
    and c.status = 'open'
  where p.checkin_reminder
    and p.disabled_at is null
    and u.email is not null
    and (p.checkin_reminder_last is null or p.checkin_reminder_last < (now() at time zone 'Europe/Rome')::date)
  limit 500;
$$;
revoke execute on function public.checkin_reminder_recipients() from public, anon, authenticated;

create or replace function public.mark_checkin_reminded(p_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set checkin_reminder_last = (now() at time zone 'Europe/Rome')::date where id = any(p_ids);
$$;
revoke execute on function public.mark_checkin_reminded(uuid[]) from public, anon, authenticated;

create or replace function private.send_checkin_reminders()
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
    url := rtrim(v_api, '/') || '/api/cron/checkin-reminders',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', v_key),
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function private.send_checkin_reminders() from public, anon, authenticated;

-- Ogni sera alle 19:30 UTC (le 20:30 a Roma d'inverno, le 21:30 d'estate).
select cron.unschedule('elayra-checkin-reminders') where exists (select 1 from cron.job where jobname = 'elayra-checkin-reminders');
select cron.schedule('elayra-checkin-reminders', '30 19 * * *', $$select private.send_checkin_reminders()$$);
