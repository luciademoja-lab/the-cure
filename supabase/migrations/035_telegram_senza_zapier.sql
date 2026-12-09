-- Gli avvisi a Lumira passano direttamente da Supabase al bot Telegram @Elayra_TheCure_bot, senza Zapier.
-- Il token del bot NON sta qui (il repository è pubblico): Lumira lo incolla lei in
--   insert into private.app_settings(key, value) values ('telegram_bot_token', '<token di BotFather>')
--     on conflict (key) do update set value = excluded.value;
-- La chat di destinazione è in private.app_settings alla chiave 'telegram_chat_id'.
-- Finché il token non c'è, tutto continua come prima (webhook di Zapier).

create or replace function private.telegram_send(p_text text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
  v_chat text;
begin
  select value into v_token from private.app_settings where key = 'telegram_bot_token';
  select value into v_chat from private.app_settings where key = 'telegram_chat_id';
  if coalesce(v_token, '') = '' or coalesce(v_chat, '') = '' then
    return false;
  end if;
  perform net.http_post(
    url := 'https://api.telegram.org/bot' || v_token || '/sendMessage',
    body := jsonb_build_object('chat_id', v_chat, 'text', p_text, 'parse_mode', 'HTML', 'disable_web_page_preview', true),
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 10000
  );
  return true;
end;
$$;
revoke all on function private.telegram_send(text) from public, anon, authenticated;

-- Testo sicuro per l'HTML di Telegram.
create or replace function private.tg_esc(p text)
returns text
language sql
immutable
set search_path = ''
as $$ select replace(replace(replace(coalesce(p, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;') $$;

-- 1. Ogni nuova iscrizione: un messaggio su Telegram (prima: email tramite Zapier).
create or replace function private.notify_new_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_email text;
  v_provider text;
  v_total bigint;
  v_when text := to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI');
begin
  begin
    select u.email, coalesce(u.raw_app_meta_data->>'provider', 'email')
      into v_email, v_provider
      from auth.users u where u.id = new.id;
    select count(*) into v_total from auth.users;
    if private.telegram_send(
      '🌱 <b>Nuova iscrizione a Elayra</b>' || chr(10) ||
      'Email: ' || private.tg_esc(coalesce(v_email, '(non disponibile)')) || chr(10) ||
      'Accesso con: ' || case v_provider when 'google' then 'Google' when 'email' then 'email e password' else private.tg_esc(v_provider) end || chr(10) ||
      'Quando: ' || v_when || chr(10) ||
      'Account in tutto: ' || v_total
    ) then
      return new;
    end if;
    select value into v_url from private.app_settings where key = 'signup_webhook_url';
    if v_url is not null then
      perform net.http_post(
        url := v_url,
        body := jsonb_build_object('source', 'elayra-signup', 'email', v_email, 'provider', v_provider, 'created_at', v_when, 'total_users', v_total),
        headers := '{"Content-Type":"application/json"}'::jsonb
      );
    end if;
  exception when others then
    -- la notifica non deve mai bloccare un'iscrizione
    null;
  end;
  return new;
end;
$$;
revoke all on function private.notify_new_signup() from public, anon, authenticated;

-- 2. Il resoconto del lunedì: stesso testo che scriveva Zapier.
create or replace function private.weekly_report_text(n jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  week int := coalesce((n->>'experiment_week')::int, 0);
  weeks int := coalesce(nullif((n->>'experiment_weeks')::int, 0), 6);
  cohort int := coalesce((n->>'cohort_size')::int, 0);
  back int := coalesce((n->>'cohort_returned')::int, 0);
  cohort4 int := coalesce((n->>'cohort4_size')::int, 0);
  back4 int := coalesce((n->>'cohort4_returned')::int, 0);
  ret int := coalesce((n->>'returned_total')::int, 0);
  verdict text;
begin
  verdict := case
    when week >= weeks and ret >= 20 then '✅ Obiettivo raggiunto: almeno una ventina di persone tornano. Vale la pena continuare.'
    when week >= weeks then '⛔ Fine delle 6 settimane senza abbastanza persone che tornano: fermati con le nuove funzioni e ripensa il messaggio.'
    else 'Obiettivo a fine prova: qualche decina di iscritti che tornano dopo una settimana (per ora ' || ret || ').'
  end;
  return concat_ws(chr(10),
    '<b>Elayra – la settimana</b>',
    coalesce(n->>'week_label', ''),
    case when week > 0 then 'Settimana ' || least(week, weeks) || ' di ' || weeks || ' della prova TikTok' else 'Prova TikTok non ancora iniziata' end,
    '',
    '<b>I due numeri che contano</b>',
    '📅 Giorni di pratica a settimana (media di chi usa l''app): <b>' || coalesce(n->>'practice_days_avg', '0') || '</b> su 7',
    '🔁 Ancora qui dopo 4 settimane: <b>' || back4 || ' su ' || cohort4 || '</b>' || case when cohort4 > 0 then ' (' || round(back4 * 100.0 / cohort4) || '%)' else '' end,
    '',
    '🌱 Nuovi iscritti: <b>' || coalesce(n->>'new_users', '0') || '</b> (in tutto ' || coalesce(n->>'total_users', '0') || ')',
    '↩️ Tornati dopo 7 giorni: <b>' || back || ' su ' || cohort || '</b>' || case when cohort > 0 then ' (' || round(back * 100.0 / cohort) || '%)' else '' end,
    '✍️ Persone che hanno scritto a Elayra questa settimana: <b>' || coalesce(n->>'active_users', '0') || '</b>',
    '🎯 Impegni scelti: <b>' || coalesce(n->>'commitments_week', '0') || '</b>, mantenuti: <b>' || coalesce(n->>'commitments_kept', '0') || '</b>',
    '🏅 Traguardi veri segnati nel Percorso: <b>' || coalesce(n->>'milestones_week', '0') || '</b>',
    '👋 Ospiti che hanno parlato con Elayra senza account: <b>' || coalesce(n->>'guest_visitors', '0') || '</b> (' || coalesce(n->>'guest_messages', '0') || ' messaggi)',
    '💳 Abbonamenti attivi: <b>' || coalesce(n->>'paying', '0') || '</b>',
    '',
    verdict
  );
end;
$$;
revoke all on function private.weekly_report_text(jsonb) from public, anon, authenticated;

create or replace function private.send_weekly_report()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_numbers jsonb := private.weekly_report_numbers();
begin
  if not private.telegram_send(private.weekly_report_text(v_numbers)) then
    select value into v_url from private.app_settings where key = 'weekly_report_webhook_url';
    if v_url is not null then
      perform net.http_post(url := v_url, body := v_numbers, headers := '{"Content-Type":"application/json"}'::jsonb);
    end if;
  end if;
  -- Già che ci siamo: i conteggi degli ospiti più vecchi di una settimana non servono più.
  perform public.guest_chat_tidy();
end;
$$;
revoke all on function private.send_weekly_report() from public, anon, authenticated;

-- 3. Ogni sera alle 18: com'è andata la giornata nell'app (prima: visite da Vercel tramite Zapier).
-- Si contano solo numeri, come nel resoconto del lunedì; l'admin non conta.
create or replace function private.daily_report_text()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select p.id from public.profiles p
    where not exists (select 1 from public.admins a where a.user_id = p.id)
  ),
  today as (select (now() at time zone 'Europe/Rome')::date as d)
  select concat_ws(chr(10),
    '<b>Elayra – le ultime 24 ore</b>',
    to_char((now() - interval '24 hours') at time zone 'Europe/Rome', 'DD/MM HH24:MI') || ' → ' || to_char(now() at time zone 'Europe/Rome', 'DD/MM HH24:MI'),
    '',
    '🌱 Nuovi iscritti: <b>' || (select count(*) from public.profiles p join people pe on pe.id = p.id where p.created_at >= now() - interval '24 hours') || '</b>',
    '✍️ Persone che hanno scritto a Elayra: <b>' || (select count(distinct m.user_id) from public.chat_messages m join people pe on pe.id = m.user_id where m.role = 'user' and m.created_at >= now() - interval '24 hours') || '</b>'
      || ' (' || (select count(*) from public.chat_messages m join people pe on pe.id = m.user_id where m.role = 'user' and m.created_at >= now() - interval '24 hours') || ' messaggi)',
    '🎯 Impegni scelti oggi: <b>' || (select count(*) from public.commitments c join people pe on pe.id = c.user_id where c.day = (select d from today)) || '</b>',
    '👋 Ospiti che hanno parlato con Elayra oggi: <b>' || (select count(*) from public.guest_chat_usage where day = (select d from today)) || '</b>'
      || ' (' || (select coalesce(sum(messages), 0) from public.guest_chat_usage where day = (select d from today)) || ' messaggi)'
  );
$$;
revoke all on function private.daily_report_text() from public, anon, authenticated;

create or replace function private.send_daily_report()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.telegram_send(private.daily_report_text());
end;
$$;
revoke all on function private.send_daily_report() from public, anon, authenticated;

-- Ogni giorno alle 17:00 UTC (le 18 a Roma d'inverno, le 19 d'estate).
select cron.unschedule('elayra-daily-report') where exists (select 1 from cron.job where jobname = 'elayra-daily-report');
select cron.schedule('elayra-daily-report', '0 17 * * *', $$select private.send_daily_report()$$);
