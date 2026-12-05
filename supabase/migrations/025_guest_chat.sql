-- Chi visita Elayra senza account può scambiare con lei tre messaggi.
-- Il limite vero sta qui, sul server: si conta per giorno e per indirizzo (salvato solo come impronta, mai in chiaro),
-- con un tetto totale giornaliero che protegge i costi se qualcuno prova ad abusarne.

create table if not exists public.guest_chat_usage (
  day date not null,
  visitor text not null,
  messages int not null default 0,
  primary key (day, visitor)
);
-- Nessuna policy: legge e scrive solo il server.
alter table public.guest_chat_usage enable row level security;

-- Prende un messaggio dal conto del visitatore: true se è ancora sotto i limiti, false se no.
create or replace function public.guest_chat_take(p_visitor text, p_per_visitor int, p_per_day int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Rome')::date;
  mine int;
  everyone int;
begin
  if p_visitor is null or char_length(p_visitor) < 16 then return false; end if;
  select coalesce(sum(messages), 0) into everyone from public.guest_chat_usage where day = today;
  if everyone >= p_per_day then return false; end if;
  insert into public.guest_chat_usage (day, visitor, messages) values (today, p_visitor, 1)
  on conflict (day, visitor) do update set messages = public.guest_chat_usage.messages + 1
  returning messages into mine;
  if mine > p_per_visitor then
    update public.guest_chat_usage set messages = messages - 1 where day = today and visitor = p_visitor;
    return false;
  end if;
  return true;
end;
$$;
revoke execute on function public.guest_chat_take(text, int, int) from public, anon, authenticated;

-- I giorni vecchi non servono: si tengono solo gli ultimi sette.
create or replace function public.guest_chat_tidy()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.guest_chat_usage where day < (now() at time zone 'Europe/Rome')::date - 7;
$$;
revoke execute on function public.guest_chat_tidy() from public, anon, authenticated;
