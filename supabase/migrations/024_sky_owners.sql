-- Il cielo del Collettivo si popola:
-- 1. chi entra per la prima volta senza codice di invito ha come invitante Lumira (la prima amministratrice),
--    così ogni nuova persona diventa una stella e le costellazioni si accendono;
-- 2. ogni costellazione reclamata porta una bandierina con il nome di chi l'ha reclamata:
--    il nome del profilo se il profilo è pubblico, altrimenti il "nome nel cielo" scelto al momento del claim.

alter table public.profiles add column if not exists profile_public boolean not null default false;
alter table public.profiles add column if not exists sky_name text
  check (sky_name is null or char_length(sky_name) between 2 and 40);

-- L'invitante predefinito: la prima amministratrice (nessun identificativo scritto nel codice).
create or replace function public.default_referrer()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select user_id from public.admins order by created_at, user_id limit 1;
$$;
revoke execute on function public.default_referrer() from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ref uuid;
  adult boolean := coalesce(new.raw_user_meta_data ->> 'adult_confirmed', '') = 'true';
  nick text := left(nullif(trim(new.raw_user_meta_data ->> 'nickname'), ''), 60);
begin
  select id into ref from public.profiles
  where referral_code = lower(new.raw_user_meta_data ->> 'referral_code')
  limit 1;
  -- Senza codice, la stella va a Lumira.
  if ref is null then
    ref := public.default_referrer();
  end if;
  if ref = new.id then
    ref := null;
  end if;
  insert into public.profiles (id, nickname, referred_by, adult_confirmed_at, onboarded_at)
  values (
    new.id, nick, ref,
    case when adult then now() end,
    case when adult and nick is not null then now() end
  );
  return new;
end;
$$;

-- Primo accesso (es. con Google): un codice di invito vero vince sull'invitante predefinito.
create or replace function public.complete_onboarding(p_nickname text, p_age integer, p_referral text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  me public.profiles;
  ref uuid;
begin
  if not public.is_aal2() then raise exception 'mfa required'; end if;
  if p_age is null or p_age < 18 or p_age > 120 then raise exception 'age not allowed'; end if;
  if char_length(coalesce(trim(p_nickname), '')) < 2 then raise exception 'nickname required'; end if;

  select * into me from public.profiles where id = uid for update;
  if not found then raise exception 'profile not found'; end if;

  if (me.referred_by is null or me.referred_by = public.default_referrer())
     and nullif(trim(coalesce(p_referral, '')), '') is not null
     and me.created_at > now() - interval '7 days'
     and not exists (select 1 from public.profiles where referred_by = uid)
     and not exists (select 1 from public.constellation_stars where star_user_id = uid) then
    select id into ref from public.profiles where referral_code = lower(trim(p_referral)) and id <> uid limit 1;
  end if;

  update public.profiles set
    nickname = left(trim(p_nickname), 60),
    adult_confirmed_at = coalesce(adult_confirmed_at, now()),
    onboarded_at = coalesce(onboarded_at, now()),
    referred_by = coalesce(ref, referred_by, case when public.default_referrer() <> uid then public.default_referrer() end)
  where id = uid;
end;
$$;

-- Il cielo: per ogni costellazione reclamata, i nomi da mostrare sulla bandierina.
create or replace function public.sky_state()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if not public.is_aal2() then raise exception 'mfa required'; end if;
  return jsonb_build_object(
    'claims', coalesce((
      select jsonb_object_agg(constellation_id, n)
      from (select constellation_id, count(*) as n from public.constellation_claims group by 1) x
    ), '{}'::jsonb),
    'owners', coalesce((
      select jsonb_object_agg(constellation_id, names)
      from (
        select c.constellation_id,
               jsonb_agg(
                 case when p.profile_public then coalesce(nullif(trim(p.nickname), ''), p.sky_name) else p.sky_name end
                 order by c.created_at
               ) as names
        from public.constellation_claims c
        join public.profiles p on p.id = c.user_id
        group by c.constellation_id
      ) o
    ), '{}'::jsonb),
    'mine', coalesce((
      select jsonb_agg(constellation_id order by created_at) from public.constellation_claims where user_id = uid
    ), '[]'::jsonb),
    'availableStars', (select count(*) from public.available_stars(uid)),
    'invited', (select count(*) from public.profiles where referred_by = uid),
    'usedStars', (
      select count(*) from public.constellation_stars s
      join public.constellation_claims c on c.id = s.claim_id where c.user_id = uid
    ),
    'people', (select count(*) from public.profiles),
    'myCode', (select referral_code from public.profiles where id = uid),
    'profilePublic', (select profile_public from public.profiles where id = uid),
    'skyName', (select sky_name from public.profiles where id = uid)
  );
end;
$$;
revoke execute on function public.sky_state() from public, anon;
grant execute on function public.sky_state() to authenticated;

-- Reclamare: con il profilo privato serve un nome nel cielo (scelto ora, o già scelto prima).
drop function if exists public.claim_constellation(text);
create function public.claim_constellation(p_id text, p_sky_name text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  me public.profiles;
  c public.constellation_catalog;
  claim uuid;
  have integer;
  is_rewarded boolean;
  star record;
  new_name text := nullif(trim(coalesce(p_sky_name, '')), '');
begin
  if not public.is_aal2() then raise exception 'mfa required'; end if;
  select * into c from public.constellation_catalog where id = p_id;
  if not found then raise exception 'unknown constellation'; end if;
  if exists (select 1 from public.constellation_claims where user_id = uid and constellation_id = p_id) then
    raise exception 'already claimed';
  end if;

  -- Blocca le righe del profilo per evitare due claim in parallelo con le stesse stelle.
  select * into me from public.profiles where id = uid for update;
  if new_name is not null and char_length(new_name) not between 2 and 40 then raise exception 'sky name invalid'; end if;
  if not me.profile_public and me.sky_name is null and new_name is null then raise exception 'sky name required'; end if;

  select count(*) into have from public.available_stars(uid);
  if have < c.stars then raise exception 'not enough stars'; end if;

  if new_name is not null then
    update public.profiles set sky_name = new_name where id = uid;
  end if;

  is_rewarded := c.stars >= 7;
  insert into public.constellation_claims (user_id, constellation_id, stars, rewarded)
  values (uid, p_id, c.stars, is_rewarded)
  returning id into claim;

  for star in select star_id from public.available_stars(uid) limit c.stars loop
    insert into public.constellation_stars (claim_id, star_user_id) values (claim, star.star_id);
    if is_rewarded then
      insert into public.plan_grants (user_id, plan, starts_at, ends_at, source)
      select star.star_id, 'part', s, s + interval '30 days', 'constellation:' || p_id
      from (select greatest(now(), coalesce(max(ends_at), now())) as s
            from public.plan_grants where user_id = star.star_id and plan = 'part') x;
    end if;
  end loop;

  if is_rewarded then
    insert into public.plan_grants (user_id, plan, starts_at, ends_at, source)
    select uid, 'full', s, s + interval '30 days', 'constellation:' || p_id
    from (select greatest(now(), coalesce(max(ends_at), now())) as s
          from public.plan_grants where user_id = uid and plan = 'full') x;
  end if;

  return jsonb_build_object('constellation', p_id, 'stars', c.stars, 'rewarded', is_rewarded);
end;
$$;
revoke execute on function public.claim_constellation(text, text) from public, anon;
grant execute on function public.claim_constellation(text, text) to authenticated;

-- Chi era già iscritto senza referrer entra nel cielo di Lumira (scelta di Lumira, 4 dicembre 2026).
update public.profiles
set referred_by = public.default_referrer()
where referred_by is null
  and public.default_referrer() is not null
  and id <> public.default_referrer();
