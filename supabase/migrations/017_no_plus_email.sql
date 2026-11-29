-- Un indirizzo = un account: niente alias con il "+" (nome+qualcosa@...) per chi si iscrive con email e password.
-- Il controllo c'è anche nella pagina di iscrizione; questo blocca chi chiama direttamente l'API.
create or replace function private.reject_plus_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.raw_app_meta_data->>'provider', 'email') = 'email'
     and split_part(coalesce(new.email, ''), '@', 1) like '%+%' then
    raise exception 'email_plus_not_allowed' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function private.reject_plus_email() from public, anon, authenticated;

drop trigger if exists reject_plus_email on auth.users;
create trigger reject_plus_email
  before insert on auth.users
  for each row execute function private.reject_plus_email();
