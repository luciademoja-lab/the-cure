-- Il profilo pubblico e il nome nel cielo (migrazione 024) non si potevano cambiare:
-- mancava il permesso di scrivere quelle due colonne, e il profilo dava "Errore del database".
-- Le regole restano quelle di sempre: ognuno modifica solo la propria riga (RLS) e il nome nel cielo ha già il suo controllo.
grant update (profile_public, sky_name) on public.profiles to authenticated;
