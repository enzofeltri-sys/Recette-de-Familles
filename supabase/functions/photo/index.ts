// Photos des plats, rangées dans le stockage privé « photos » : rien n'y est lisible sans le code famille.
//  { code, action: "urls", paths: [...] }          → liens temporaires (7 jours) pour afficher les photos
//  { code, action: "set", id, image: base64 JPEG }  → enregistre la photo de la recette (remplace l'ancienne)
//  { code, action: "remove", id }                   → retire la photo de la recette
import { createClient } from "npm:@supabase/supabase-js@2"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, "Content-Type": "application/json" } })
const BUCKET = "photos"

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  const fail = (error: string) => reply({ ok: false, error })
  let body: { code?: string; action?: string; id?: string; image?: string; paths?: string[] }
  try { body = await req.json() } catch { return fail("empty") }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
  const { data: codeOk } = await db.rpc("check_code", { code: body.code ?? "" })
  if (!codeOk) return fail("code")

  if (body.action === "urls") {
    const paths = (body.paths ?? []).filter((p) => typeof p === "string").slice(0, 1000)
    if (!paths.length) return reply({ ok: true, urls: {} })
    const { data, error } = await db.storage.from(BUCKET).createSignedUrls(paths, 7 * 24 * 3600)
    if (error) { console.error("urls", error.message); return fail("storage") }
    const urls: Record<string, string> = {}
    for (const d of data ?? []) if (d.path && d.signedUrl) urls[d.path] = d.signedUrl
    return reply({ ok: true, urls })
  }

  const id = String(body.id ?? "")
  const { data: recipe } = await db.from("recipes").select("id, photo").eq("id", id).maybeSingle()
  if (!recipe) return fail("missing")

  if (body.action === "set") {
    let bytes: Uint8Array
    try { bytes = Uint8Array.from(atob(String(body.image ?? "")), (c) => c.charCodeAt(0)) } catch { return fail("image") }
    if (bytes.length < 100 || bytes.length > 5 * 1024 * 1024 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return fail("image")
    const path = `${id}/${Date.now()}.jpg`
    const up = await db.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg" })
    if (up.error) { console.error("upload", up.error.message); return fail("storage") }
    const { error } = await db.from("recipes").update({ photo: path }).eq("id", id)
    if (error) { await db.storage.from(BUCKET).remove([path]); return fail("storage") }
    if (recipe.photo) await db.storage.from(BUCKET).remove([recipe.photo])
    const { data: signed } = await db.storage.from(BUCKET).createSignedUrl(path, 7 * 24 * 3600)
    return reply({ ok: true, path, url: signed?.signedUrl ?? null })
  }

  if (body.action === "remove") {
    await db.from("recipes").update({ photo: null }).eq("id", id)
    if (recipe.photo) await db.storage.from(BUCKET).remove([recipe.photo])
    return reply({ ok: true })
  }
  return fail("action")
})
