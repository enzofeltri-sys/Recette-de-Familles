# Recettes de Familles

Le livre de recettes de la famille. Voir `CLAUDE.md` pour le détail technique.

## Mise en ligne (une seule fois)

### Étape 1 — Le site sur GitHub Pages (5 minutes)
1. Créez un dépôt GitHub **public** (par ex. `recettes-de-familles`) et poussez ce dossier sur la branche `main`.
2. Dans le dépôt : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
3. Le site se publie tout seul (onglet **Actions**) à l'adresse https://enzofeltri-sys.github.io/Recette-de-Familles/.

À ce stade, le site utilise encore la base de recettes créée par Macaly : tout marche (lecture, ajout avec le code famille, photo).

### Étape 2 — Votre propre base Convex (recommandé, gratuit)
Pour ne plus dépendre de Macaly du tout :
1. `npx convex dev` : connectez-vous (avec GitHub) et créez un projet « recettes-de-familles ».
2. Sur https://dashboard.convex.dev, dans le projet → **Settings → Environment Variables**, ajoutez :
   - `FAMILY_CODE` : le code famille ;
   - `GEMINI_API_KEY` : une clé gratuite créée sur https://aistudio.google.com/apikey (pour lire photos et fichiers).
3. `npx convex deploy` puis `npx convex import --prod --table recipes --format jsonArray --append data/recipes.json`.
4. Copiez l'URL de production (`https://xxx.convex.cloud`) dans GitHub : **Settings → Secrets and variables → Actions → Variables → New variable** `VITE_CONVEX_URL`.
5. Relancez la publication (onglet **Actions → Publier sur GitHub Pages → Run workflow**).
