-- Verifica in due passaggi facoltativa.
-- Chi ha un'app di autenticazione collegata deve ancora inserire il codice (aal2);
-- chi non l'ha attivata entra con la sola password.
create or replace function public.is_aal2()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
    or (
      (select auth.uid()) is not null
      and not public.has_totp((select auth.uid()))
    );
$$;
