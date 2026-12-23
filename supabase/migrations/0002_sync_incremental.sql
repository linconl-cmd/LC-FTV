-- LC-FTV 0002: sincronização incremental + aviso em tempo real.
-- Só acrescenta (colunas, índices, uma tabela e gatilhos): apps antigos continuam funcionando.
-- Rode no SQL Editor do Supabase, uma vez.

-- 1) "quando mudou" em cada partida, definido pelo servidor (o relógio do celular não entra).
--    clock_timestamp() (e não now()) marca o instante da gravação, não o do início da transação.
alter table public.matches add column if not exists updated_at timestamptz not null default clock_timestamp();

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists matches_touch on public.matches;
create trigger matches_touch before insert or update on public.matches
  for each row execute function public.touch_updated_at();

-- 2) índices para "o que mudou depois de X" ficar barato mesmo com histórico grande
create index if not exists matches_group_updated_idx on public.matches (group_id, updated_at);
create index if not exists players_group_created_idx on public.players (group_id, created_at);

-- 3) exclusões ficam registradas: sem isso, o aparelho só descobriria uma exclusão baixando tudo
create table if not exists public.match_deletions (
  match_id    uuid primary key,
  group_id    uuid not null,              -- sem chave estrangeira: apagar um grupo inteiro também dispara o registro
  deleted_at  timestamptz not null default clock_timestamp()
);
create index if not exists match_deletions_group_idx on public.match_deletions (group_id, deleted_at);

create or replace function public.log_match_deletion()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.match_deletions (match_id, group_id)
  values (old.id, old.group_id)
  on conflict (match_id) do update set deleted_at = clock_timestamp();
  return old;
end $$;

drop trigger if exists matches_log_delete on public.matches;
create trigger matches_log_delete after delete on public.matches
  for each row execute function public.log_match_deletion();

alter table public.match_deletions enable row level security;
revoke all on public.match_deletions from anon, authenticated;
grant select on public.match_deletions to authenticated;
drop policy if exists deletions_select on public.match_deletions;
create policy deletions_select on public.match_deletions
  for select to authenticated using (public.is_member(group_id));
revoke all on function public.log_match_deletion(), public.touch_updated_at() from public, anon, authenticated;

-- 4) tempo real: o servidor avisa os aparelhos quando algo muda (as regras de acesso valem também aqui)
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'matches') then
    alter publication supabase_realtime add table public.matches;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'match_deletions') then
    alter publication supabase_realtime add table public.match_deletions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'players') then
    alter publication supabase_realtime add table public.players;
  end if;
end $$;
