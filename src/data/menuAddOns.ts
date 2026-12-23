import type { MenuAddOn } from "@/types/menu";
import { categoryForItem, traditionalSoupIds } from "@/data/menuCategories";

export const restaurantDrinkAddOns = [
  { name: "Coca-Cola 0.50 L", price: 3 },
  { name: "Coca-Cola Zero 0.50 L", price: 3 },
  { name: "Fanta 0.50 L", price: 3 },
  { name: "Coca-Cola Can 0.33 L", price: 2.45 },
  { name: "Coca-Cola Zero Can 0.33 L", price: 2.45 },
  { name: "Fanta Can 0.33 L", price: 2.45 },
  { name: "Sprite Can 0.33 L", price: 2.45 },
  { name: "Evian Water 0.50 L", price: 2.15 },
  { name: "Saaremaa Vesi Water 0.50 L", price: 2.15 },
  { name: "Zobo 0.30 L", price: 3.99 },
  { name: "Ginger Drink 0.30 L", price: 3.99 },
] as const;

// Confirmed by the owner: protein extras use existing Small portion prices.
export const restaurantProteinAddOns = [
  { name: "Peppered Chicken (Small)", price: 6.5 },
  { name: "Peppered Turkey (Small)", price: 7.5 },
  { name: "Peppered Beef (Small)", price: 10.5 },
  { name: "Peppered Fish (Small)", price: 10.5 },
  { name: "Peppered Gizzard (Small)", price: 9.5 },
  { name: "Peppered Pomo (Small)", price: 8.5 },
] as const;

export const swallowAddOnNames = ["EBA", "SEMO", "POUNDO", "AMALA", "PLANTAIN FUFU", "CASSAVA FUFU"] as const;

/** Existing per-dish prices win; missing swallow portions remain price pending. */
export function ensureSwallowAddOns(id: string, category: unknown, existing: readonly MenuAddOn[]) {
  if (category !== "SOUP" && !traditionalSoupIds.has(id) && categoryForItem(id, category) !== "ASSORTED MEAT & FINGER FOODS") return [...existing];
  const names = new Set(existing.filter(item => typeof item?.name === "string").map(item => item.name.trim().toUpperCase()));
  if (names.has("POUNDED YAM")) names.add("POUNDO");
  return [...existing, ...swallowAddOnNames.filter(name => !names.has(name)).map(name => ({ name }))];
}

const legacyDrinkNames = new Set([
  "ginger drink",
  "zobo",
  "coca-cola can",
  "coca-cola 0.30 l",
  "coca-cola zero 0.30 l",
  "fanta 0.30 l",
  "sprite 0.30 l",
  "water 0.50 l",
]);

/** Used for catalogue creation and the one-time update of existing database rows. */
export function mergeRequestedMenuAddOns(id: string, category: string, existing: readonly MenuAddOn[] = []): MenuAddOn[] {
  if (category === "DRINKS") return [...existing];
  const merged = new Map<string, MenuAddOn>();
  for (const addOn of existing) {
    const key = addOn.name.trim().toLowerCase();
    if (legacyDrinkNames.has(key) || (key === "malt" && addOn.price === undefined)) continue;
    merged.set(key, { ...addOn });
  }
  const proteins = category === "SOUP" || traditionalSoupIds.has(id) || id === "ofada-sauce" || id === "ayamase-sauce"
    ? restaurantProteinAddOns : [];
  for (const addOn of [...proteins, ...restaurantDrinkAddOns]) {
    merged.set(addOn.name.toLowerCase(), { ...addOn });
  }
  return ensureSwallowAddOns(id, category, [...merged.values()]);
}
