import { defineSchema, defineTable } from "convex/server"
import { v } from "convex/values"

export const recipeFields = {
  nom: v.string(),
  auteur: v.string(),
  type: v.string(),
  p: v.number(),
  t: v.number(),
  d: v.number(),
  s: v.array(v.string()),
  veg: v.boolean(),
  desc: v.string(),
  tip: v.string(),
  ing: v.array(
    v.object({ q: v.union(v.number(), v.null()), u: v.string(), n: v.string() }),
  ),
  e: v.array(v.string()),
  cat: v.optional(v.string()),
}

export default defineSchema({
  recipes: defineTable({
    ...recipeFields,
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_createdAt", ["createdAt"]),
})
