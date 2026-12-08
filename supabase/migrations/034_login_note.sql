-- Un saluto speciale al login per un solo indirizzo, scelto da Lumira.
-- L'indirizzo non sta nel codice (il repository è pubblico): nel database c'è solo la sua impronta
-- sha256, in private.app_settings alla chiave 'tentativo_email_sha256'. Se la chiave non c'è, la funzione non fa niente.
create or replace function public.login_note(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select 'tentativo'
  from private.app_settings s
  where s.key = 'tentativo_email_sha256'
    and s.value = encode(sha256(convert_to(lower(trim(coalesce(p_email, ''))), 'UTF8')), 'hex');
$$;
revoke all on function public.login_note(text) from public;
grant execute on function public.login_note(text) to anon, authenticated;
