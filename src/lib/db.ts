// Accès à la base Supabase : lecture publique des recettes, écritures via des fonctions SQL
// qui vérifient le code famille côté serveur (voir supabase/migrations/).
import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import type { Ing, RecipeInput } from './recipe-utils'

// Ces valeurs sont publiques par nature (elles finissent dans le site) : la sécurité vient des règles de la base.
const URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://olfzgbtzvqqrnuoyfrcf.supabase.co'
const KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) || 'sb_publishable_cDFJWFJweOCK-cCVO5O9TA_CHrNd4ee'

export const supabase = createClient(URL, KEY)

export type Recipe = RecipeInput & { _id: string; createdAt: number; updatedAt: number }
type Row = {
  id: string; nom: string; auteur: string; type: string; cat: string | null; p: number; t: number; d: number; s: string[]
  veg: boolean; descr: string; tip: string; ing: Ing[]; e: string[]; created_at: number; updated_at: number
}
type Result = { ok: true; id: string } | { ok: false; error: string }

const fromRow = (r: Row): Recipe => ({
  _id: r.id, nom: r.nom, auteur: r.auteur, type: r.type, cat: r.cat ?? undefined, p: r.p, t: r.t, d: r.d, s: r.s, veg: r.veg,
  desc: r.descr, tip: r.tip, ing: r.ing, e: r.e, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at),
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

async function fetchAll(): Promise<Recipe[]> {
  const { data, error } = await supabase.from('recipes').select('*').order('created_at', { ascending: false }).limit(5000)
  if (error) throw error
  return (data as Row[]).map(fromRow)
}

// Liste des recettes, tenue à jour en direct quand quelqu'un ajoute, modifie ou supprime.
// undefined tant que le premier chargement n'est pas fini.
export function useRecipes(): Recipe[] | undefined {
  const [list, setList] = useState<Recipe[] | undefined>(undefined)
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () => fetchAll().then((l) => { if (alive) setList(l) }).catch(() => { if (alive) timer = setTimeout(load, 5000) })
    load()
    const channel = supabase.channel('recipes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'recipes' }, () => { clearTimeout(timer); timer = setTimeout(load, 300) })
      .subscribe()
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; clearTimeout(timer); supabase.removeChannel(channel); document.removeEventListener('visibilitychange', onVisible) }
  }, [])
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
  return data as Result
}

export async function removeRecipe(code: string, id: string): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await supabase.rpc('remove_recipe', { code, recipe_id: id })
  if (error) throw error
  return data as { ok: boolean; error?: string }
}

export async function readRecipes(args: { code: string; text?: string; images?: string[] }): Promise<{ ok: true; recettes: unknown[] } | { ok: false; error: string }> {
  const { data, error } = await supabase.functions.invoke('extract', { body: args })
  if (error) return { ok: false, error: 'ai' }
  return data
}
