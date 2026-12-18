/* eslint-disable */
/**
 * Generated `api` utility.
 * Régénéré automatiquement par `npx convex dev`.
 */
import type * as extract from "../extract.js";
import type * as recipes from "../recipes.js";
import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";

declare const fullApi: ApiFromModules<{
  extract: typeof extract;
  recipes: typeof recipes;
}>;
export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;
export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;
export declare const components: {};
