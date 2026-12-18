# Recettes de Familles

Livre de recettes familial : idée du jour, recherche par nom, saison et ingrédients, ajout de recettes (formulaire, photo ou fichier), liste de courses exportable vers Rappels (iPhone). Interface en français.

## Pile technique
- Vite + React 19 + TypeScript (`src/`). Toute l'interface est dans `src/App.tsx`, les utilitaires dans `src/lib/recipe-utils.ts`.
- Styles : `src/atlas.css` (thème néoclassique : pierre, terracotta, laiton) puis `src/atlas-v4.css` (surcouche « moderne doux » : polices Fraunces + Inter Tight, formes arrondies). Tout est sous la classe `.atlas`. Polices chargées dans `index.html`.
- Base de données et serveur : Convex (`convex/`). `recipes.ts` (list, checkCode, create, update, remove, importMany), `extract.ts` (lecture d'une photo ou d'un texte par l'IA Gemini).
- Hébergement : GitHub Pages, via `.github/workflows/deploy.yml` à chaque push sur `main`.

## Règles
- Pas de couleur bleu canard / turquoise (la famille n'aime pas). Garder terracotta, laiton, pierre.
- Le titre s'écrit « Recettes de Familles » (F majuscule, s final). Logo : cocotte (`public/favicon.svg`).
- Les modifications de recettes demandent le code famille (variable Convex `FAMILY_CODE`, comparée sans tenir compte des majuscules).
- Favoris, liste de courses et code famille sont gardés dans le navigateur (localStorage : `atlas-favs`, `atlas-courses`, `atlas-code`).
- `convex/_generated/` est régénéré par `npx convex dev` ; il faut le committer.

## Commandes
- `npm install` puis `npm run dev` : site en local (il faut `VITE_CONVEX_URL` dans `.env.local`).
- `npm run build` : vérification TypeScript + build dans `dist/`.
- `npx convex dev` : relie le dossier à un projet Convex et envoie les fonctions.
- `npx convex deploy` : envoie les fonctions sur la base de production.
- `npm run import-recettes` : importe `data/recipes.json` (les 289 recettes) dans la base Convex configurée.

## Données
`data/recipes.json` est une sauvegarde complète des 289 recettes exportées le 15 novembre 2026.
