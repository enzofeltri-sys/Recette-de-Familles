// Accès à la base Supabase : lecture et écritures passent par des fonctions SQL
// qui vérifient le code famille côté serveur (voir supabase/migrations/).
import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import type { Ing, RecipeInput } from './recipe-utils'

// Ces valeurs sont publiques par nature (elles finissent dans le site) : la sécurité vient des règles de la base.
const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://olfzgbtzvqqrnuoyfrcf.supabase.co'
const KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) || 'sb_publishable_cDFJWFJweOCK-cCVO5O9TA_CHrNd4ee'

export const supabase = createClient(URL, KEY)

export type Recipe = RecipeInput & { _id: string; createdAt: number; updatedAt: number; photo: string | null }
type Row = {
  id: string; nom: string; auteur: string; type: string; cat: string | null; p: number; t: number; d: number; s: string[]
  veg: boolean; descr: string; tip: string; ing: Ing[]; e: string[]; created_at: number; updated_at: number; photo: string | null
}
type Result = { ok: true; id: string } | { ok: false; error: string }

const fromRow = (r: Row): Recipe => ({
  _id: r.id, nom: r.nom, auteur: r.auteur, type: r.type, cat: r.cat ?? undefined, p: r.p, t: r.t, d: r.d, s: r.s, veg: r.veg,
  desc: r.descr, tip: r.tip, ing: r.ing, e: r.e, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at), photo: r.photo ?? null,
})

// Même nettoyage que l'ancien serveur, avant l'envoi.
function clean(r: RecipeInput): RecipeInput {
  const types = ['Entrée', 'Plat', 'Soupe', 'Dessert']
  const seasons = ['printemps', 'ete', 'automne', 'hiver']
  const s = r.s.filter((x) => seasons.includes(x))
  return {
    nom: r.nom.trim().slice(0, 200),
    auteur: r.auteur.trim().slice(0, 120),
    type: types.includes(r.type) ? r.type : 'Plat',
    p: Math.min(50, Math.max(1, Math.round(r.p) || 4)),
    t: Math.min(2880, Math.max(1, Math.round(r.t) || 30)),
    d: Math.min(3, Math.max(1, Math.round(r.d) || 1)),
    s: s.length ? s : seasons,
    veg: r.veg,
    desc: r.desc.trim().slice(0, 500),
    tip: r.tip.trim().slice(0, 1000),
    ing: r.ing.slice(0, 80).map((i) => ({ q: i.q, u: i.u.slice(0, 30), n: i.n.trim().slice(0, 200) })).filter((i) => i.n),
    e: r.e.slice(0, 60).map((x) => x.trim().slice(0, 2000)).filter(Boolean),
    cat: r.cat ? r.cat.trim().slice(0, 60) : undefined,
  }
}

const CHANGED = 'recipes-changed'
const notifyChanged = () => window.dispatchEvent(new Event(CHANGED))

async function fetchAll(code: string): Promise<Recipe[]> {
  const { data, error } = await supabase.rpc('list_recipes', { code })
  if (error) throw error
  const res = data as { ok: boolean; recipes?: Row[] }
  if (!res.ok) throw new Error('code')
  return (res.recipes ?? []).map(fromRow)
}

// Liste des recettes (il faut le code famille). Rechargée après chaque modification faite ici,
// quand on revient sur l'onglet, et toutes les 30 secondes pour voir les ajouts des autres.
// undefined tant que le premier chargement n'est pas fini.
export function useRecipes(code: string | null, onBadCode: () => void): Recipe[] | undefined {
  const [list, setList] = useState<Recipe[] | undefined>(undefined)
  useEffect(() => {
    setList(undefined)
    if (!code) return
    let alive = true
    let retry: ReturnType<typeof setTimeout> | undefined
    const load = () => fetchAll(code).then((l) => { if (alive) setList(l) }).catch((e: unknown) => {
      if (!alive) return
      if (e instanceof Error && e.message === 'code') onBadCode()
      else { clearTimeout(retry); retry = setTimeout(load, 5000) }
    })
    load()
    const every = setInterval(() => { if (document.visibilityState === 'visible') load() }, 30000)
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener(CHANGED, load)
    return () => {
      alive = false; clearTimeout(retry); clearInterval(every)
      document.removeEventListener('visibilitychange', onVisible); window.removeEventListener(CHANGED, load)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code])
  return list
}

export async function checkCode(code: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('check_code', { code })
  if (error) throw error
  return data === true
}

export async function saveRecipe(code: string, recipe: RecipeInput, id?: string): Promise<Result> {
  const { data, error } = await supabase.rpc('save_recipe', { code, recipe: clean(recipe), recipe_id: id ?? null })
  if (error) throw error
  if ((data as Result).ok) notifyChanged()
  return data as Result
}

export async function removeRecipe(code: string, id: string, photo?: string | null): Promise<{ ok: boolean; error?: string }> {
  if (photo) await photoCall({ code, action: 'remove', id }).catch(() => undefined)
  const { data, error } = await supabase.rpc('remove_recipe', { code, recipe_id: id })
  if (error) throw error
  if ((data as { ok: boolean }).ok) notifyChanged()
  return data as { ok: boolean; error?: string }
}

export async function readRecipes(args: { code: string; text?: string; images?: string[] }): Promise<{ ok: true; recettes: unknown[] } | { ok: false; error: string }> {
  const { data, error } = await supabase.functions.invoke('extract', { body: args })
  if (error) return { ok: false, error: 'ai' }
  return data
}

// --- Photos des plats (stockage privé, via la fonction Edge « photo ») ---
type PhotoReply = { ok: true; urls?: Record<string, string>; path?: string; url?: string | null } | { ok: false; error: string }
async function photoCall(body: Record<string, unknown>): Promise<PhotoReply> {
  const { data, error } = await supabase.functions.invoke('photo', { body })
  if (error) return { ok: false, error: 'network' }
  return data as PhotoReply
}

const urlCache = new Map<string, string>()

// Liens d'affichage des photos de la liste : demandés en une fois, gardés en mémoire (valables 7 jours).
export function usePhotoUrls(code: string | null, paths: string[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>(() => Object.fromEntries(urlCache))
  const key = paths.join('|')
  useEffect(() => {
    if (!code) return
    const missing = paths.filter((p) => !urlCache.has(p))
    if (!missing.length) { setUrls(Object.fromEntries(urlCache)); return }
    let alive = true
    photoCall({ code, action: 'urls', paths: missing }).then((r) => {
      if (!r.ok || !r.urls) return
      for (const [p, u] of Object.entries(r.urls)) urlCache.set(p, u)
      if (alive) setUrls(Object.fromEntries(urlCache))
    }).catch(() => undefined)
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, key])
  return urls
}

export async function setPhoto(code: string, id: string, jpegBase64: string): Promise<{ ok: boolean; error?: string }> {
  const r = await photoCall({ code, action: 'set', id, image: jpegBase64 })
  if (r.ok && r.path && r.url) urlCache.set(r.path, r.url)
  if (r.ok) notifyChanged()
  return r.ok ? { ok: true } : { ok: false, error: r.error }
}

export async function removePhoto(code: string, id: string): Promise<{ ok: boolean; error?: string }> {
  const r = await photoCall({ code, action: 'remove', id })
  if (r.ok) notifyChanged()
  return r.ok ? { ok: true } : { ok: false, error: r.error }
}
