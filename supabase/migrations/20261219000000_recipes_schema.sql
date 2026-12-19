-- Schéma de la base « recettes-de-familles » (déjà appliqué sur le projet Supabase).
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Réglages privés (non exposés par l'API) : clé 'family_code' = le code famille.
create table private.settings (key text primary key, value text not null);

create table public.recipes (
  id text primary key default replace(gen_random_uuid()::text, '-', ''),
  nom text not null check (length(trim(nom)) > 0),
  auteur text not null default '',
  type text not null default 'Plat',
  cat text,
  p int not null default 4,
  t int not null default 30,
  d int not null default 1,
  s text[] not null default '{printemps,ete,automne,hiver}',
  veg boolean not null default false,
  descr text not null default '',
  tip text not null default '',
  ing jsonb not null default '[]'::jsonb,
  e text[] not null default '{}',
  created_at bigint not null default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint not null default (extract(epoch from now()) * 1000)::bigint
);
create index recipes_created_at_idx on public.recipes (created_at desc);

-- Lecture pour tous, aucune écriture directe.
alter table public.recipes enable row level security;
create policy "Lecture publique des recettes" on public.recipes for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.recipes from anon, authenticated;

create or replace function private.code_ok(code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.settings
    where key = 'family_code' and lower(trim(value)) = lower(trim(coalesce(code, '')))
  )
$$;

create or replace function public.check_code(code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.code_ok(code)
$$;

-- Ajout (recipe_id null) ou modification d'une recette.
create or replace function public.save_recipe(code text, recipe jsonb, recipe_id text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  new_id text;
begin
  if not private.code_ok(code) then return jsonb_build_object('ok', false, 'error', 'code'); end if;
  if length(trim(coalesce(recipe->>'nom', ''))) = 0 then return jsonb_build_object('ok', false, 'error', 'nom'); end if;
  if recipe_id is null then
    insert into public.recipes (nom, auteur, type, cat, p, t, d, s, veg, descr, tip, ing, e, created_at, updated_at)
    values (
      left(trim(recipe->>'nom'), 200), left(coalesce(recipe->>'auteur', ''), 120), coalesce(recipe->>'type', 'Plat'),
      left(recipe->>'cat', 60), coalesce((recipe->>'p')::int, 4), coalesce((recipe->>'t')::int, 30), coalesce((recipe->>'d')::int, 1),
      coalesce(array(select jsonb_array_elements_text(recipe->'s')), '{printemps,ete,automne,hiver}'),
      coalesce((recipe->>'veg')::boolean, false), left(coalesce(recipe->>'desc', ''), 500), left(coalesce(recipe->>'tip', ''), 1000),
      coalesce(recipe->'ing', '[]'::jsonb), coalesce(array(select jsonb_array_elements_text(recipe->'e')), '{}'),
      now_ms, now_ms)
    returning id into new_id;
  else
    update public.recipes set
      nom = left(trim(recipe->>'nom'), 200), auteur = left(coalesce(recipe->>'auteur', ''), 120), type = coalesce(recipe->>'type', 'Plat'),
      cat = left(recipe->>'cat', 60), p = coalesce((recipe->>'p')::int, 4), t = coalesce((recipe->>'t')::int, 30), d = coalesce((recipe->>'d')::int, 1),
      s = coalesce(array(select jsonb_array_elements_text(recipe->'s')), '{printemps,ete,automne,hiver}'),
      veg = coalesce((recipe->>'veg')::boolean, false), descr = left(coalesce(recipe->>'desc', ''), 500), tip = left(coalesce(recipe->>'tip', ''), 1000),
      ing = coalesce(recipe->'ing', '[]'::jsonb), e = coalesce(array(select jsonb_array_elements_text(recipe->'e')), '{}'),
      updated_at = now_ms
    where id = recipe_id
    returning id into new_id;
    if new_id is null then return jsonb_build_object('ok', false, 'error', 'missing'); end if;
  end if;
  return jsonb_build_object('ok', true, 'id', new_id);
end $$;

create or replace function public.remove_recipe(code text, recipe_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.code_ok(code) then return jsonb_build_object('ok', false, 'error', 'code'); end if;
  delete from public.recipes where id = recipe_id;
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function private.code_ok(text) from public, anon, authenticated;
revoke execute on all functions in schema public from public;
grant execute on function public.check_code(text) to anon, authenticated, service_role;
grant execute on function public.save_recipe(text, jsonb, text) to anon, authenticated;
grant execute on function public.remove_recipe(text, text) to anon, authenticated;

-- Mises à jour en direct dans l'interface.
alter publication supabase_realtime add table public.recipes;
