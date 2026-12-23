-- LC-FTV: grupos, jogadores e partidas compartilhados.
-- Antes de usar: no painel do Supabase, deixe Authentication > Providers > Email ligado. O app exige login por e-mail e senha.
-- O app usa SOMENTE a chave pública (anon). Nunca coloque a service_role no app.

create extension if not exists pgcrypto;

-- ---------- tabelas ----------
create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null default '',
  created_by  uuid not null default auth.uid(),
  created_at  timestamptz not null default now()
);

create table public.group_members (
  group_id   uuid not null references public.groups (id) on delete cascade,
  user_id    uuid not null default auth.uid(),
  joined_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table public.players (
  id          uuid primary key,
  group_id    uuid not null references public.groups (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 15),
  name_key    text not null check (char_length(name_key) between 1 and 60),
  created_at  timestamptz not null default now(),
  unique (group_id, name_key)            -- "João" e "joao" são o mesmo jogador no grupo
);

create table public.matches (
  id          uuid primary key,          -- UUID gerado no aparelho: reenviar não duplica
  group_id    uuid not null references public.groups (id) on delete cascade,
  created_by  uuid not null default auth.uid(),
  status      text not null check (status in ('finished', 'abandoned')),
  ended_at    bigint not null,
  data        jsonb not null check (pg_column_size(data) < 20000),
  created_at  timestamptz not null default now()
);
create index matches_group_ended_idx on public.matches (group_id, ended_at desc);

-- ---------- funções ----------
create or replace function public.is_member(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_members where group_id = gid and user_id = auth.uid());
$$;

create or replace function public.gen_group_code()
returns text language plpgsql set search_path = public, extensions as $$
declare
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';   -- sem 0, O, 1, I, L
  c text;
  i int;
begin
  loop
    c := '';
    for i in 1..8 loop
      c := c || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % length(alphabet)), 1);
    end loop;
    exit when not exists (select 1 from public.groups where code = c);
  end loop;
  return c;
end $$;

-- Cria o grupo e já inclui quem criou como membro.
create or replace function public.create_group(p_name text)
returns public.groups language plpgsql security definer set search_path = public as $$
declare g public.groups;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.groups (code, name, created_by)
  values (public.gen_group_code(), left(coalesce(trim(p_name), ''), 40), auth.uid())
  returning * into g;
  insert into public.group_members (group_id, user_id) values (g.id, auth.uid());
  return g;
end $$;

-- Entra no grupo pelo código (maiúsculas, com ou sem hífen).
create or replace function public.join_group(p_code text)
returns public.groups language plpgsql security definer set search_path = public as $$
declare g public.groups; c text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  c := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  select * into g from public.groups where code = c;
  if not found then raise exception 'invalid_code'; end if;
  insert into public.group_members (group_id, user_id) values (g.id, auth.uid())
  on conflict do nothing;
  return g;
end $$;

-- Devolve o ID oficial do jogador no grupo (se o nome já existe, devolve o ID que já está lá).
create or replace function public.ensure_player(p_group uuid, p_id uuid, p_name text, p_key text)
returns uuid language plpgsql set search_path = public as $$
declare v uuid;
begin
  insert into public.players (id, group_id, name, name_key)
  values (p_id, p_group, p_name, p_key)
  on conflict (group_id, name_key) do nothing;
  select id into v from public.players where group_id = p_group and name_key = p_key;
  return v;
end $$;

revoke all on function public.create_group(text), public.join_group(text),
  public.ensure_player(uuid, uuid, text, text), public.is_member(uuid) from public, anon;
grant execute on function public.create_group(text), public.join_group(text),
  public.ensure_player(uuid, uuid, text, text), public.is_member(uuid) to authenticated;
revoke all on function public.gen_group_code() from public, anon, authenticated;

-- ---------- RLS: só membros leem e gravam no grupo ----------
alter table public.groups        enable row level security;
alter table public.group_members enable row level security;
alter table public.players       enable row level security;
alter table public.matches       enable row level security;

revoke all on public.groups, public.group_members, public.players, public.matches from anon;

create policy groups_select on public.groups
  for select to authenticated using (public.is_member(id));

create policy members_select on public.group_members
  for select to authenticated using (public.is_member(group_id));
create policy members_leave on public.group_members
  for delete to authenticated using (user_id = auth.uid());

create policy players_select on public.players
  for select to authenticated using (public.is_member(group_id));
create policy players_insert on public.players
  for insert to authenticated with check (public.is_member(group_id));

create policy matches_select on public.matches
  for select to authenticated using (public.is_member(group_id));
create policy matches_insert on public.matches
  for insert to authenticated with check (public.is_member(group_id) and created_by = auth.uid());
-- só quem registrou a partida pode alterar ou excluir
create policy matches_update on public.matches
  for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid() and public.is_member(group_id));
create policy matches_delete on public.matches
  for delete to authenticated using (created_by = auth.uid());

grant select on public.groups, public.group_members, public.players to authenticated;
grant delete on public.group_members to authenticated;
grant insert on public.players to authenticated;
grant select, insert, update, delete on public.matches to authenticated;
