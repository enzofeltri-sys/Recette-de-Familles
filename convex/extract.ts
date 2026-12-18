import { action } from "./_generated/server"
import { v } from "convex/values"

const PROMPT = `Tu lis une ou plusieurs recettes de cuisine en français (texte d'un fichier, ou photo d'une fiche, d'une page de livre ou d'une note manuscrite).
Extrais chaque recette complète. Réponds uniquement avec du JSON valide, sans texte autour, de cette forme :
{"recettes":[{"nom":"...","auteur":"nom de la personne si indiqué, sinon vide","type":"Entrée" | "Plat" | "Soupe" | "Dessert","cat":une catégorie parmi "Apéro & sirops","Entrées froides","Entrées chaudes","Potages & veloutés","Tartes salées & pizzas","Poissons & crustacés","Viandes & volailles","Légumes & gratins","Spécialités","Pâtisserie","Glaces & sorbets","p":nombre de personnes (4 si absent),"t":temps total en minutes (estime-le si absent),"d":1 facile | 2 moyen | 3 difficile,"s":saisons parmi ["printemps","ete","automne","hiver"] selon les produits de saison (les quatre si la recette se fait toute l'année),"veg":true si sans viande ni poisson,"desc":"une phrase courte qui décrit le plat","ing":["une ligne par ingrédient, quantité en chiffres puis unité puis ingrédient, ex. 200 g farine, 3 carottes, 2 c. à s. moutarde, sel"],"e":["une étape par élément, phrases complètes, dans l'ordre"],"tip":"astuce si présente, sinon vide"}]}
Garde le texte des étapes fidèle à l'original, sans rien inventer. Si une recette apparaît deux fois, ne la mets qu'une fois. Si aucune recette n'est lisible, renvoie {"recettes":[]}.`

export const read = action({
  args: {
    code: v.string(),
    text: v.optional(v.string()),
    images: v.optional(v.array(v.string())),
  },
  handler: async (_ctx, { code, text, images }) => {
    const expected = process.env.FAMILY_CODE
    if (!expected || code.trim().toLowerCase() !== expected.trim().toLowerCase()) {
      return { ok: false as const, error: "code", recettes: [] as unknown[] }
    }
    const key = process.env.GEMINI_API_KEY
    if (!key) return { ok: false as const, error: "credits", recettes: [] as unknown[] }
    const parts: Array<Record<string, unknown>> = [{ text: PROMPT }]
    if (text) parts.push({ text: "Texte du fichier :\n" + text.slice(0, 20000) })
    for (const img of (images ?? []).slice(0, 4)) {
      parts.push({ inline_data: { mime_type: "image/jpeg", data: img } })
    }
    if (parts.length === 1) return { ok: false as const, error: "empty", recettes: [] as unknown[] }
    try {
      // Gemini (Google AI Studio) : offre gratuite suffisante pour un usage familial.
      const model = process.env.GEMINI_MODEL || "gemini-2.5-flash"
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
          }),
        },
      )
      if (res.status === 429 || res.status === 403) return { ok: false as const, error: "credits", recettes: [] as unknown[] }
      if (!res.ok) return { ok: false as const, error: "ai", recettes: [] as unknown[] }
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
      const raw = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("")
      const start = raw.indexOf("{")
      const end = raw.lastIndexOf("}")
      if (start < 0 || end < start) return { ok: true as const, recettes: [] as unknown[] }
      const parsed = JSON.parse(raw.slice(start, end + 1)) as { recettes?: unknown }
      return { ok: true as const, recettes: Array.isArray(parsed.recettes) ? parsed.recettes : [] }
    } catch {
      return { ok: false as const, error: "ai", recettes: [] as unknown[] }
    }
  },
})
