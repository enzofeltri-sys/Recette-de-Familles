# Recettes de Familles

Livre de recettes familial : idée du jour, recherche par nom, saison et ingrédients, ajout de recettes (formulaire, photos ou fichiers lus par l'IA), photo du plat, liste de courses exportable vers Rappels (iPhone). Interface en français.

## Pile technique
- Vite + React 19 + TypeScript (`src/`). Toute l'interface est dans `src/App.tsx`, les utilitaires dans `src/lib/recipe-utils.ts`.
- Styles : `src/atlas.css` (thème néoclassique : pierre, terracotta, laiton) puis `src/atlas-v4.css` (surcouche « moderne doux » : polices Fraunces + Inter Tight, formes arrondies). Tout est sous la classe `.atlas`. Polices chargées dans `index.html`.
- Base de données : Supabase (projet `recettes-de-familles`, id `olfzgbtzvqqrnuoyfrcf`, région eu-west-3). Schéma dans `supabase/migrations/`. Table `public.recipes` sans aucun accès direct (RLS, ni lecture ni écriture) : tout passe par les fonctions SQL `check_code`, `list_recipes`, `save_recipe`, `remove_recipe` (security definer) qui vérifient le code famille rangé dans `private.settings` (clé `family_code`), schéma non exposé par l'API. La colonne de description s'appelle `descr` (`desc` est un mot réservé) ; `src/lib/db.ts` fait la correspondance avec les champs de l'interface (`desc`, `_id`).
- Accès depuis l'interface : `src/lib/db.ts` (client supabase-js, `useRecipes` qui recharge après chaque modification, au retour sur l'onglet et toutes les 30 s, `saveRecipe`, `removeRecipe`, `checkCode`, `readRecipes`).
- Fonction Edge `extract` (`supabase/functions/extract/index.ts`, verify_jwt désactivé car elle vérifie le code famille elle-même) : lecture d'une photo ou d'un texte par l'IA Gemini ; secret `GEMINI_API_KEY` ; les modèles « flash » proposés à la clé sont essayés automatiquement, les « lite » d’abord (bien plus rapides), en passant au suivant si l’un est retiré, saturé ou trop lent ; `GEMINI_MODEL` pour en imposer un.
- Photos des plats : une par recette (colonne `photo` = chemin dans le stockage privé `photos`, sans aucune règle d'accès). Tout passe par la fonction Edge `photo` (`supabase/functions/photo/index.ts`, verify_jwt désactivé, vérifie le code famille) : `urls` (liens signés 7 jours), `set` (JPEG en base64, remplace l'ancienne), `remove`. Côté interface : `usePhotoUrls`, `setPhoto`, `removePhoto` dans `src/lib/db.ts` ; supprimer une recette retire aussi sa photo.
- Hébergement : GitHub Pages, via `.github/workflows/deploy.yml` à chaque push sur `main`.

## Règles
- Pas de couleur bleu canard / turquoise (la famille n'aime pas). Garder terracotta, laiton, pierre.
- Le titre s'écrit « Recettes de Familles » (F majuscule, s final). Logo : cocotte (`public/favicon.svg`).
- Le site entier est réservé à la famille : un écran demande le code famille avant d'afficher quoi que ce soit, et ajouter, modifier ou supprimer le redemande côté serveur (`private.settings`, clé `family_code`, comparé sans tenir compte des majuscules).
- Favoris, liste de courses et code famille sont gardés dans le navigateur (localStorage : `atlas-favs`, `atlas-courses`, `atlas-code`).
- Les identifiants des recettes reprises de l'ancienne base Convex sont conservés (favoris déjà enregistrés sur les téléphones).

## Commandes
- `npm install` puis `npm run dev` : site en local (relié par défaut à la base Supabase de production ; `VITE_SUPABASE_URL` / `VITE_SUPABASE_KEY` pour en changer).
- `npm run build` : vérification TypeScript + build dans `dist/`.

## Données
Le dépôt est public : n'y mettre aucune recette ni export de la base (le site et les données sont réservés à la famille). Les recettes ne sont que dans Supabase.
