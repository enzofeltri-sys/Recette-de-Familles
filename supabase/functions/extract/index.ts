// Lecture d'une photo ou d'un texte de recette par l'IA Gemini (Google AI Studio).
// Secrets à définir dans Supabase (Edge Functions → Secrets) : GEMINI_API_KEY, et en option GEMINI_MODEL.
import { createClient } from "npm:@supabase/supabase-js@2"

const PROMPT = `Tu lis une ou plusieurs recettes de cuisine en français (texte d'un fichier, ou photo d'une fiche, d'une page de livre ou d'une note manuscrite).
Extrais chaque recette complète. Réponds uniquement avec du JSON valide, sans texte autour, de cette forme :
{"recettes":[{"nom":"...","auteur":"nom de la personne si indiqué, sinon vide","type":"Entrée" | "Plat" | "Soupe" | "Dessert","cat":une catégorie parmi "Apéro & sirops","Entrées froides","Entrées chaudes","Potages & veloutés","Tartes salées & pizzas","Poissons & crustacés","Viandes & volailles","Légumes & gratins","Spécialités","Pâtisserie","Glaces & sorbets","p":nombre de personnes (4 si absent),"t":temps total en minutes (estime-le si absent),"d":1 facile | 2 moyen | 3 difficile,"s":saisons parmi ["printemps","ete","automne","hiver"] selon les produits de saison (les quatre si la recette se fait toute l'année),"veg":true si sans viande ni poisson,"desc":"une phrase courte qui décrit le plat","ing":["une ligne par ingrédient, quantité en chiffres puis unité puis ingrédient, ex. 200 g farine, 3 carottes, 2 c. à s. moutarde, sel"],"e":["une étape par élément, phrases complètes, dans l'ordre"],"tip":"astuce si présente, sinon vide"}]}
Garde le texte des étapes fidèle à l'original, sans rien inventer. Si une recette apparaît deux fois, ne la mets qu'une fois. Si aucune recette n'est lisible, renvoie {"recettes":[]}.`

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
// Choix du modèle : GEMINI_MODEL s'il est défini, sinon le modèle « flash » le plus récent proposé à cette clé
// (Google retire régulièrement les anciens modèles). Le choix est gardé en mémoire tant que la fonction tourne.
let chosenModel: string | null = null
async function pickModel(key: string, exclude: string | null): Promise<string | null> {
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } })
  if (!res.ok) { console.error("Gemini models", res.status, (await res.text()).slice(0, 300)); return null }
  const { models = [] } = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }
  const names = models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((n) => /^gemini-[\d.]+-flash(-lite)?$/.test(n) && n !== exclude)
  const version = (n: string) => parseFloat(n.slice("gemini-".length))
  names.sort((x, y) => version(y) - version(x) || Number(x.endsWith("-lite")) - Number(y.endsWith("-lite")))
  return names[0] ?? null
}

const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, "Content-Type": "application/json" } })

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  const fail = (error: string) => reply({ ok: false, error, recettes: [] })
  let body: { code?: string; text?: string; images?: string[] }
  try { body = await req.json() } catch { return fail("empty") }
  const { code = "", text, images } = body

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
  const { data: codeOk } = await db.rpc("check_code", { code })
  if (!codeOk) return fail("code")

  const key = Deno.env.get("GEMINI_API_KEY")
  if (!key) return fail("credits")
  const parts: Array<Record<string, unknown>> = [{ text: PROMPT }]
  if (text) parts.push({ text: "Texte du fichier :\n" + String(text).slice(0, 20000) })
  for (const img of (images ?? []).slice(0, 4)) parts.push({ inline_data: { mime_type: "image/jpeg", data: img } })
  if (parts.length === 1) return fail("empty")
  try {
    const call = (model: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { temperature: 0.1, responseMimeType: "application/json" } }),
    })
    let model = Deno.env.get("GEMINI_MODEL") || chosenModel || (await pickModel(key, null))
    if (!model) return fail("ai")
    let res = await call(model)
    if (res.status === 404) {
      // Modèle retiré : on en choisit un autre parmi ceux proposés.
      console.error("Gemini", model, "indisponible, choix d'un autre modèle")
      const next = await pickModel(key, model)
      if (next) { model = next; res = await call(model) }
    }
    if (res.ok) chosenModel = model
    else console.error("Gemini", model, res.status, (await res.text()).slice(0, 500))
    if (res.status === 429 || res.status === 403) return fail("credits")
    if (!res.ok) return fail("ai")
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    const raw = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("")
    const start = raw.indexOf("{"), end = raw.lastIndexOf("}")
    if (start < 0 || end < start) return reply({ ok: true, recettes: [] })
    const parsed = JSON.parse(raw.slice(start, end + 1)) as { recettes?: unknown }
    return reply({ ok: true, recettes: Array.isArray(parsed.recettes) ? parsed.recettes : [] })
  } catch (err) {
    console.error("extract", err instanceof Error ? err.message : String(err))
    return fail("ai")
  }
})
