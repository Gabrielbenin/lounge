-- Contas do app "sala". Vive no mesmo projeto Supabase do site, mas isolado:
-- o app usa um JWT com role = sala_app, que só tem acesso a esta tabela.
create table if not exists public.sala_users (
  username      text primary key check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name  text not null,
  password_hash text not null,
  approved      boolean not null default false,
  is_admin      boolean not null default false,
  avatar        text,          -- data URL 128px (poucos KB)
  avatar_at     timestamptz,
  failed_logins int not null default 0,
  locked_until  timestamptz,
  created_at    timestamptz not null default now()
);

do $$ begin
  if not exists (select from pg_roles where rolname = 'sala_app') then
    create role sala_app nologin noinherit;
  end if;
end $$;
grant sala_app to authenticator;           -- deixa a API assumir o papel pelo JWT
grant usage on schema public to sala_app;

alter table public.sala_users enable row level security;
revoke all on public.sala_users from anon, authenticated;
grant select, insert, update, delete on public.sala_users to sala_app;

drop policy if exists sala_app_all on public.sala_users;
create policy sala_app_all on public.sala_users
  for all to sala_app using (true) with check (true);

-- Preferência da conta: entrar por outro aparelho tira os demais da sala (padrão) ou não.
alter table public.sala_users add column if not exists kick_others boolean not null default true;
