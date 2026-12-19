-- Les recettes ne sont plus lisibles sans le code famille.
drop policy "Lecture publique des recettes" on public.recipes;
revoke select on public.recipes from anon, authenticated;
alter publication supabase_realtime drop table public.recipes;

create or replace function public.list_recipes(code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.code_ok(code) then return jsonb_build_object('ok', false, 'error', 'code'); end if;
  return jsonb_build_object('ok', true, 'recipes', coalesce(
    (select jsonb_agg(to_jsonb(r) order by r.created_at desc) from public.recipes r), '[]'::jsonb));
end $$;
revoke execute on function public.list_recipes(text) from public;
grant execute on function public.list_recipes(text) to anon, authenticated;
