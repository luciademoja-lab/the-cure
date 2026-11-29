-- Email a Lumira a ogni nuova iscrizione: un nuovo profilo chiama il webhook di Zapier.
-- L'indirizzo del webhook NON sta qui: è salvato in private.app_settings (chiave 'signup_webhook_url').
create extension if not exists pg_net with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.app_settings (
  key text primary key,
  value text not null
);
revoke all on private.app_settings from public, anon, authenticated;

-- insert into private.app_settings(key, value) values ('signup_webhook_url', '<url del webhook Zapier>')
--   on conflict (key) do update set value = excluded.value;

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
begin
  begin
    select value into v_url from private.app_settings where key = 'signup_webhook_url';
    if v_url is null then
      return new;
    end if;
    select u.email, coalesce(u.raw_app_meta_data->>'provider', 'email')
      into v_email, v_provider
      from auth.users u where u.id = new.id;
    select count(*) into v_total from auth.users;
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object(
        'source', 'elayra-signup',
        'email', v_email,
        'provider', v_provider,
        'created_at', to_char(now() at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI'),
        'total_users', v_total
      ),
      headers := '{"Content-Type":"application/json"}'::jsonb
    );
  exception when others then
    -- la notifica non deve mai bloccare un'iscrizione
    null;
  end;
  return new;
end;
$$;

revoke all on function private.notify_new_signup() from public, anon, authenticated;

drop trigger if exists on_profile_created_notify on public.profiles;
create trigger on_profile_created_notify
  after insert on public.profiles
  for each row execute function private.notify_new_signup();
