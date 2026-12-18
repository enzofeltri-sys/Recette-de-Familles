import { query, mutation } from "./_generated/server"
import { v } from "convex/values"
import { recipeFields } from "./schema"

const recipe = v.object(recipeFields)

function codeOk(code: string): boolean {
  const expected = process.env.FAMILY_CODE
  return !!expected && code.trim().toLowerCase() === expected.trim().toLowerCase()
}

function clean(r: {
  nom: string; auteur: string; type: string; p: number; t: number; d: number; s: string[]; veg: boolean
  desc: string; tip: string; ing: { q: number | null; u: string; n: string }[]; e: string[]; cat?: string
}) {
  const types = ["Entrée", "Plat", "Soupe", "Dessert"]
  const seasons = ["printemps", "ete", "automne", "hiver"]
  const s = r.s.filter((x) => seasons.includes(x))
  return {
    nom: r.nom.trim().slice(0, 200),
    auteur: r.auteur.trim().slice(0, 120),
    type: types.includes(r.type) ? r.type : "Plat",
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

export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("recipes").withIndex("by_createdAt").order("desc").collect()
  },
})

export const checkCode = query({
  args: { code: v.string() },
  handler: async (_ctx, { code }) => codeOk(code),
})

export const create = mutation({
  args: { code: v.string(), recipe },
  handler: async (ctx, { code, recipe }) => {
    if (!codeOk(code)) return { ok: false as const, error: "code" }
    if (!recipe.nom.trim()) return { ok: false as const, error: "nom" }
    const now = Date.now()
    const id = await ctx.db.insert("recipes", { ...clean(recipe), createdAt: now, updatedAt: now })
    return { ok: true as const, id }
  },
})

export const update = mutation({
  args: { code: v.string(), id: v.id("recipes"), recipe },
  handler: async (ctx, { code, id, recipe }) => {
    if (!codeOk(code)) return { ok: false as const, error: "code" }
    const existing = await ctx.db.get(id)
    if (!existing) return { ok: false as const, error: "missing" }
    await ctx.db.patch(id, { ...clean(recipe), updatedAt: Date.now() })
    return { ok: true as const, id }
  },
})

export const remove = mutation({
  args: { code: v.string(), id: v.id("recipes") },
  handler: async (ctx, { code, id }) => {
    if (!codeOk(code)) return { ok: false as const, error: "code" }
    const existing = await ctx.db.get(id)
    if (existing) await ctx.db.delete(id)
    return { ok: true as const }
  },
})

export const importMany = mutation({
  args: { code: v.string(), recipes: v.array(recipe) },
  handler: async (ctx, { code, recipes }) => {
    if (!codeOk(code)) return { ok: false as const, error: "code", added: 0, skipped: 0 }
    const existing = await ctx.db.query("recipes").collect()
    const key = (n: string) => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim()
    const seen = new Set(existing.map((r) => key(r.nom)))
    let added = 0, skipped = 0
    const base = Date.now()
    for (const r of recipes) {
      const k = key(r.nom)
      if (!k || seen.has(k)) { skipped++; continue }
      seen.add(k)
      await ctx.db.insert("recipes", { ...clean(r), createdAt: base - added, updatedAt: base })
      added++
    }
    return { ok: true as const, added, skipped }
  },
})
