-- ChessProfessor: partite e progressi di ogni account.
-- Si incolla una volta sola nell'editor SQL di Supabase. Si può rieseguire senza perdere dati.
-- Ogni riga appartiene a un utente, e le regole qui sotto impediscono a chiunque altro di leggerla o cambiarla.

create table if not exists public.study_documents (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null check (key ~ '^chessprofessor\.[a-z0-9.-]{1,60}$'),
  value text not null check (octet_length(value) <= 5000000),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, key)
);

create table if not exists public.games (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (id ~ '^[0-9a-f]{64}$'),
  data text check (octet_length(data) <= 3000000), -- partita e analisi compresse; vuoto se eliminata
  saved_at timestamptz not null,
  analyzed boolean not null default false,
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id),
  check (deleted = (data is null))
);

alter table public.study_documents enable row level security;
alter table public.games enable row level security;

revoke all on public.study_documents, public.games from anon, authenticated;
grant select, insert, update on public.study_documents, public.games to authenticated;

drop policy if exists "Ognuno legge i propri progressi" on public.study_documents;
drop policy if exists "Ognuno aggiunge i propri progressi" on public.study_documents;
drop policy if exists "Ognuno aggiorna i propri progressi" on public.study_documents;
create policy "Ognuno legge i propri progressi" on public.study_documents for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Ognuno aggiunge i propri progressi" on public.study_documents for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Ognuno aggiorna i propri progressi" on public.study_documents for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Ognuno legge le proprie partite" on public.games;
drop policy if exists "Ognuno aggiunge le proprie partite" on public.games;
drop policy if exists "Ognuno aggiorna le proprie partite" on public.games;
create policy "Ognuno legge le proprie partite" on public.games for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Ognuno aggiunge le proprie partite" on public.games for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Ognuno aggiorna le proprie partite" on public.games for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- L'ora dell'ultima modifica la decide il server, non il browser.
create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists touch_updated_at on public.study_documents;
create trigger touch_updated_at before insert or update on public.study_documents
  for each row execute function public.touch_updated_at();
drop trigger if exists touch_updated_at on public.games;
create trigger touch_updated_at before insert or update on public.games
  for each row execute function public.touch_updated_at();

-- Limiti per account, perché un solo utente non riempia lo spazio gratuito.
create or replace function public.limit_rows() returns trigger language plpgsql set search_path = '' as $$
declare
  total bigint;
begin
  if tg_table_name = 'games' then
    if exists (select 1 from public.games where user_id = new.user_id and id = new.id) then return new; end if;
    select count(*) into total from public.games where user_id = new.user_id;
    if total >= 2000 then raise exception 'too_many_games'; end if;
  else
    if exists (select 1 from public.study_documents where user_id = new.user_id and key = new.key) then return new; end if;
    select count(*) into total from public.study_documents where user_id = new.user_id;
    if total >= 30 then raise exception 'too_many_documents'; end if;
  end if;
  return new;
end $$;
drop trigger if exists limit_rows on public.study_documents;
create trigger limit_rows before insert on public.study_documents for each row execute function public.limit_rows();
drop trigger if exists limit_rows on public.games;
create trigger limit_rows before insert on public.games for each row execute function public.limit_rows();

-- Ognuno può cancellare il proprio account: partite e progressi spariscono insieme.
create or replace function public.delete_my_account() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.touch_updated_at(), public.limit_rows() from public, anon, authenticated;
