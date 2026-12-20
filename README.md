# Recettes de Familles

Le livre de recettes de la famille : https://enzofeltri-sys.github.io/Recette-de-Familles/

Voir `CLAUDE.md` pour le détail technique.

## Comment ça marche
- **Le site** est publié sur GitHub Pages, automatiquement à chaque modification de la branche `main` (onglet **Actions**).
- **Les recettes** sont dans une base Supabase (projet « recettes-de-familles »). Le site demande le code famille dès l'entrée
  (il est ensuite retenu sur l'appareil), et la base refuse toute lecture ou modification sans ce code.
- **La lecture des photos et fichiers** passe par la fonction Supabase `extract`, qui appelle l'IA Gemini.

## Réglages (dans le tableau de bord Supabase)
- **Code famille** : SQL Editor →
  `insert into private.settings (key, value) values ('family_code', 'VOTRE-CODE') on conflict (key) do update set value = excluded.value;`
- **Lecture des photos** : Edge Functions → Secrets → `GEMINI_API_KEY`, une clé gratuite créée sur https://aistudio.google.com/apikey.

## Sauvegarde
Les recettes ne sont gardées que dans Supabase (aucune copie dans ce dépôt public). Pour une sauvegarde :
tableau de bord Supabase → Table Editor → `recipes` → Export to CSV.
