-- Photo du plat : chemin du fichier dans le stockage privé « photos » (géré par la fonction Edge photo).
alter table public.recipes add column photo text;

-- Stockage privé : aucune règle d'accès, seule la fonction Edge photo (clé de service) y lit et écrit.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;
