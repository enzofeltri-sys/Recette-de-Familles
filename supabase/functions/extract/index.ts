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
// Choix du modèle : GEMINI_MODEL s'il est défini, sinon les modèles Gemini « flash » proposés à cette clé,
// les « lite » d'abord (1 à 3 s pour une recette, contre 15 s à plus d'une minute pour les autres en décembre 2026),
// du plus récent au plus ancien. Si un modèle est retiré, saturé ou trop lent, on passe au suivant.
// Google retire régulièrement les anciens modèles : rien n'est écrit en dur.
let candidates: string[] | null = null
async function listCandidates(key: string): Promise<string[]> {
  if (candidates) return candidates
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } })
  if (!res.ok) { console.error("Gemini models", res.status, (await res.text()).slice(0, 300)); return [] }
  const { models = [] } = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] }
  const names = models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((n) => /^gemini-[\d.]+-flash(-lite)?$/.test(n))
  const version = (n: string) => parseFloat(n.slice("gemini-".length))
  names.sort((x, y) => Number(y.endsWith("-lite")) - Number(x.endsWith("-lite")) || version(y) - version(x))
  candidates = names
  return names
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
    // Lire une recette ne demande pas de « réflexion » : on la réduit au minimum, sinon les modèles récents
    // sont bien plus lents. Si le modèle refuse ce réglage (400), on réessaie sans.
    const thinking = (model: string) => parseFloat(model.slice("gemini-".length)) >= 3
      ? { thinkingLevel: "low" } : { thinkingBudget: 0 }
    const call = async (model: string, think: boolean, timeout: number): Promise<Response> => {
      const t0 = Date.now()
      const generationConfig: Record<string, unknown> = { temperature: 0.1, responseMimeType: "application/json" }
      if (think) generationConfig.thinkingConfig = thinking(model)
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig }),
        signal: AbortSignal.timeout(timeout),
      })
      console.log("Gemini", model, r.status, `${Math.round((Date.now() - t0) / 1000)} s`, `${parts.length - 1} élément(s)`)
      if (r.status === 400 && think) return call(model, false, Math.max(5_000, timeout - (Date.now() - t0)))
      return r
    }
    const forced = Deno.env.get("GEMINI_MODEL")
    const list = forced ? [forced] : await listCandidates(key)
    if (!list.length) return fail("ai")
    const deadline = Date.now() + 130_000 // la fonction est coupée à 150 s
    let res: Response | null = null
    for (const model of list) {
      const left = deadline - Date.now()
      if (left < 5_000) break
      try { res = await call(model, true, Math.min(45_000, left)) } catch (err) {
        console.error("Gemini", model, err instanceof Error ? err.name : String(err)); res = null; continue
      }
      if (res.ok) break
      console.error("Gemini", model, res.status, (await res.clone().text()).slice(0, 300))
      if (res.status === 404) candidates = null // liste à relire : un modèle a été retiré
      if (![404, 429, 500, 503, 504].includes(res.status)) break
    }
    if (!res) return fail("ai")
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
