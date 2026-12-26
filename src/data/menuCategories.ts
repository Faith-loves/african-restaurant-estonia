import type { MenuCategory } from "@/types/menu";

export const MENU_CATEGORY_REVISION = "owner-category-groups-v2";

export const menuCategoryGroups = [
  ["MAIN DISH", "Main Dishes"],
  ["SOUP", "Traditional Soups"],
  ["ASSORTED MEAT & FINGER FOODS", "Assorted Meat & Finger Foods"],
  ["COMBO OPTIONS", "Combo"],
  ["DRINKS", "Drinks"],
  ["STARTER", "Starters"],
  ["SAUCE", "Sauce"],
  ["VEGAN OPTIONS", "Vegan Food"],
  ["PROTEIN", "Protein"],
  ["BBQ", "BBQ"],
  ["SIDES", "Sides"],
  ["SNACKS", "Snacks"],
] as const satisfies readonly (readonly [MenuCategory, string])[];

export const traditionalSoupIds = new Set([
  "egusi-soup", "banga", "ogbono", "okro-soup", "seafood-okro", "abula",
  "afang-eru", "ewedu-soup", "oha-soup", "achi-soup", "eforiro",
]);

const sideIds = new Set([
  "plain-rice", "ofada-rice", "fried-yam", "boiled-yam", "fried-plantain",
  "roasted-plantains", "boiled-plantains", "coleslaw", "potato-chips",
]);
const assortedIds = new Set([
  "peppered-chicken", "peppered-turkey", "peppered-beef", "peppered-fish",
  "peppered-gizzard", "peppered-pomo", "nkwobi", "gizdodo",
]);
const mainDishIds = new Set([
  ...traditionalSoupIds, "jollof-rice", "fried-rice", "native-jollof-rice", "coconut-rice",
  "seafood-fried-rice", "rice-and-beans", "ewa-agoyin", "porridge-beans", "yam-porridge",
  "bean-pudding", "seafood-pasta", "plain-pasta", "abacha",
]);
const starterIds = new Set(["bean-cake", "goat-meat-peppersoup", "chicken-peppersoup", "beefmix-peppersoup", "tilapia-peppersoup", "turkey-peppersoup"]);
const snackIds = new Set(["puff-puff", "meat-pie", "fish-pie", "chicken-pie", "spring-rolls", "chin-chin", "peanuts"]);
const sauceIds = new Set(["egg-sauce", "fish-sauce", "ugba-sauce", "garden-egg-sauce", "ewa-agoyin-sauce", "ofada-sauce", "ayamase-sauce", "tomato-sauce", "ketchup"]);
const drinkIds = new Set(["ginger-juice", "malta-guinness", "capri-sun", "coca-cola-can", "coca-cola-zero", "fanta", "sprite", "water", "saaremaa-water", "zobo"]);
// Plain plant-based dishes and already designated vegan variants. Do not infer
// vegan status for mixed recipes, creamy dressings, stocks, or unknown ingredients.
const veganIds = new Set([
  "vegan-jollof-rice", "vegan-fried-rice", "fried-yam", "boiled-yam", "fried-plantain",
  "roasted-plantains", "boiled-plantains", "plain-rice", "ofada-rice", "potato-chips",
  "bean-cake", "puff-puff", "peanuts", "tomato-sauce", "ketchup",
  "combo-fried-yam-plantain-tomato-zobo-23",
]);
const nonVeganIds = new Set([
  "jollof-rice", "fried-rice", "seafood-fried-rice", "seafood-pasta", "seafood-okro",
  ...assortedIds, "cowleg", "fried-fish", "hake", "mackerel", "bbq-catfish", "bbq-tilapia",
  "goat-meat-peppersoup", "chicken-peppersoup", "beefmix-peppersoup", "tilapia-peppersoup", "turkey-peppersoup",
  "egg-sauce", "fish-sauce", "meat-pie", "fish-pie", "chicken-pie",
]);

export const duplicateNkwobiId = "cowleg";
export const plainProteinItems = [
  ["chicken", "Chicken"], ["turkey", "Turkey"], ["beef", "Beef"],
  ["gizzard", "Gizzard"], ["pomo", "Pomo"], ["fish", "Fish"], ["goat-meat", "Goat Meat"], ["egg", "Egg"],
] as const;
export const plainProteinIds: ReadonlySet<string> = new Set(plainProteinItems.map(([id]) => id));
// Keep historical records, but do not list or sell the superseded individual fish entries.
export const retiredMenuIds = new Set([duplicateNkwobiId, "hake", "mackerel", "fried-fish"]);
export const newCategoryItemIds = new Set(["coleslaw", "potato-chips", "tomato-sauce", "ketchup", ...plainProteinIds]);
export const swallowIds = new Set(["eba", "semo", "pounded-yam", "amala", "plantain-fufu", "cassava-fufu"]);
export function isAddOnOnlyMenuItem(id: string, category: unknown) {
  return category === "SWALLOW/FUFU" || category === "EXTRA PROTEIN" || swallowIds.has(id);
}

export function normalizeMenuCategory(category: unknown): MenuCategory {
  switch (category) {
    case "MAIN DISHES": return "MAIN DISH";
    case "PROTEINS": return "PROTEIN";
    case "SWALLOW/FUFU": return "SWALLOW/FUFU";
    case "CHEF'S SPECIAL": return "CHEF'S SPECIAL";
    default: if (typeof category === "string" && /^CUSTOM:[a-z0-9-]+$/.test(category)) return category as MenuCategory;
      return menuCategoryGroups.find(([key]) => key === category)?.[0] ?? "MAIN DISH";
  }
}

export function categoryForItem(id: string, original: unknown): MenuCategory {
  if (sideIds.has(id)) return "SIDES";
  if (assortedIds.has(id)) return "ASSORTED MEAT & FINGER FOODS";
  if (starterIds.has(id)) return "STARTER";
  if (snackIds.has(id)) return "SNACKS";
  if (sauceIds.has(id)) return "SAUCE";
  if (drinkIds.has(id)) return "DRINKS";
  if (traditionalSoupIds.has(id)) return "SOUP";
  if (mainDishIds.has(id)) return "MAIN DISH";
  if (id === "vegan-jollof-rice" || id === "vegan-fried-rice") return "VEGAN OPTIONS";
  if (plainProteinIds.has(id)) return "PROTEIN";
  if (id.startsWith("combo-")) return "COMBO OPTIONS";
  if (id === "bbq-catfish" || id === "bbq-tilapia") return "BBQ";
  if (original === "CHEF'S SPECIAL") return "MAIN DISH";
  return normalizeMenuCategory(original);
}

export function menuCategoryLabel(category: unknown) {
  return menuCategoryGroups.find(([key]) => key === normalizeMenuCategory(category))?.[1] ?? String(category ?? "Uncategorised").replace(/^CUSTOM:/, "").replaceAll("-", " ");
}

/** Project old records onto the approved taxonomy until their metadata is saved.
 * The revision prevents later admin edits from being overwritten. */
export function projectMenuClassification(id: string, record: Record<string, unknown>) {
  const revised = record.menuCategoryRevision === MENU_CATEGORY_REVISION || record.menuCategoryRevision === "owner-category-groups-v1";
  const traditional = traditionalSoupIds.has(id) || record.category === "SOUP" ||
    ((record.category === "MAIN DISH" || record.category === "MAIN DISHES") &&
      (record.isSoup === true || (typeof record.name === "string" && /\bsoup\b/i.test(record.name) && !/pepper\s*soup/i.test(record.name))));
  const category = traditional && !starterIds.has(id) && record.menuCategoryRevision !== MENU_CATEGORY_REVISION && (traditionalSoupIds.has(id) || ["MAIN DISH", "MAIN DISHES", "SOUP"].includes(String(record.category)))
    ? "SOUP" : revised ? normalizeMenuCategory(record.category) : categoryForItem(id, record.category);
  const rawTags = Array.isArray(record.tags) ? record.tags.filter((tag): tag is string => typeof tag === "string") : [];
  const knownNonVegan = plainProteinIds.has(id) || nonVeganIds.has(id) || (id.startsWith("combo-") && !veganIds.has(id));
  const isVegan = category === "VEGAN OPTIONS" || (revised
    ? record.isVegan === true
    : !knownNonVegan && (veganIds.has(id) || record.isVegan === true || rawTags.includes("VEGAN OPTIONS")));
  const tags = [...new Set(rawTags.filter(tag => tag !== "VEGAN OPTIONS").map(normalizeMenuCategory))];
  if (isVegan) tags.push("VEGAN OPTIONS");
  return {
    category,
    isVegan,
    isSoup: traditionalSoupIds.has(id) || category === "SOUP" || (category === "MAIN DISH" && record.isSoup === true),
    tags,
    ...(record.category === "CHEF'S SPECIAL" && !revised ? { isChefSpecial: true } : {}),
  };
}

export function matchesMenuCategory(item: { category?: string; isVegan?: boolean }, category: string) {
  return item.category === category || (category === "VEGAN OPTIONS" && item.isVegan === true);
}
