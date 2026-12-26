import { menuCategoryGroups, menuCategoryLabel } from "@/data/menuCategories";
import { canonicalAddOnName, getMenuAddOnGroups, type AddOnGroup } from "@/data/menuAddOnGroups";
import type { MenuItem } from "@/types/menu";

export const ADD_ON_GROUPS = ["Drinks", "Sauce", "Cutlery", "Sides", "Extra Protein", "Swallow", "Other Extras"] as const;
export type GlobalAddOnGroup = typeof ADD_ON_GROUPS[number];
export type ManagedCategory = { id: string; label: string; groups?: GlobalAddOnGroup[] };
export type GlobalAddOn = { group: GlobalAddOnGroup; name: string; price: number | null; available: boolean; deleted?: boolean; priceOverride?: boolean };
export type MenuOperations = { version: number; categories: ManagedCategory[]; addOns: GlobalAddOn[] };

export const defaultMenuOperations: MenuOperations = {
  version: 0,
  categories: menuCategoryGroups.map(([id, label]) => ({ id, label })),
  addOns: [],
};
export const addOnKey = (group: string, name: string) => JSON.stringify([group, canonicalAddOnName(name).trim().toLowerCase()]);
export function operationsCategoryLabel(category: unknown, config: MenuOperations) {
  return config.categories.find(entry => entry.id === category)?.label ?? menuCategoryLabel(category);
}
export function categoryPairs(config: MenuOperations, items: readonly {category?: string}[] = []) {
  const categories = config.categories.map(category => [category.id, category.label] as const);
  for (const item of items) {
    if (item.category?.startsWith("CUSTOM:") && !categories.some(([id]) => id === item.category))
      categories.push([item.category, menuCategoryLabel(item.category)]);
  }
  return categories;
}

type Food = Pick<MenuItem, "id"> & Partial<Pick<MenuItem, "name" | "isVegan" | "isSoup" | "addOns">> & { category?: unknown };
const defaultGroups = ["Drinks", "Sauce", "Cutlery", "Sides", "Extra Protein"] as const;
export function getGlobalAddOnCatalogue(config: MenuOperations): GlobalAddOn[] {
  const map = new Map<string, GlobalAddOn>();
  for (const food of [
    {id:"main",category:"MAIN DISH"}, {id:"soup",category:"SOUP"}, {id:"protein",category:"PROTEIN"}, {id:"vegan",category:"VEGAN OPTIONS"},
  ]) {
    for (const group of getMenuAddOnGroups(food)) for (const option of group.items) {
      const key = addOnKey(group.label, option.name);
      if (!map.has(key)) map.set(key, {group: group.label as GlobalAddOnGroup, name:option.name, price:option.price ?? null, available:true});
    }
  }
  for (const addOn of config.addOns) map.set(addOnKey(addOn.group, addOn.name), addOn);
  return [...map.values()].filter(addOn => !addOn.deleted);
}

// Existing dish-specific prices are preserved until the administrator explicitly
// saves a global override. A global override (including pending/disabled) always wins.
export function effectiveAddOnGroups(food: Food, config: MenuOperations): AddOnGroup[] {
  const legacy = getMenuAddOnGroups(food);
  const custom = config.categories.find(category => category.id === food.category && category.id.startsWith("CUSTOM:"));
  if (food.category === "DRINKS") return [];
  let labels: readonly string[] = custom?.groups ?? (custom ? defaultGroups : legacy.map(group => group.label));
  if (!custom && !food.isVegan && !["VEGAN OPTIONS","PROTEIN","BBQ"].includes(String(food.category)) && config.addOns.some(option=>option.group==="Other Extras"&&!option.deleted)) labels=[...new Set([...labels,"Other Extras"])];
  if (food.isVegan || food.category==="VEGAN OPTIONS") labels=labels.filter(label=>["Drinks","Sides","Cutlery"].includes(label));
  const overrides = new Map(config.addOns.map(option => [addOnKey(option.group, option.name), option]));
  const defaults = getGlobalAddOnCatalogue(defaultMenuOperations);
  return labels.map(label => {
    const original = legacy.find(group => group.label === label)?.items ?? defaults.filter(option => option.group === label).map(option => ({name: option.name, ...(option.price !== null ? {price: option.price} : {})}));
    const items = original.flatMap(option => {
      const override = overrides.get(addOnKey(label, option.name));
      if (override?.deleted || override?.available === false) return [];
      if (!override || override.priceOverride===false) return [option];
      return [{name: override.name, ...(override.price !== null ? {price: override.price} : {})}];
    });
    for (const override of config.addOns) {
      if (override.group !== label || override.deleted || !override.available || items.some(option => addOnKey(label, option.name) === addOnKey(label, override.name))) continue;
      // Existing standard items retain the category's dietary/side restrictions.
      if (defaults.some(option => addOnKey(option.group, option.name) === addOnKey(label, override.name)) && !original.some(option => addOnKey(label, option.name) === addOnKey(label, override.name))) continue;
      if ((food.isVegan || food.category==="VEGAN OPTIONS") && label === "Sides" && !original.some(option => addOnKey(label, option.name) === addOnKey(label, override.name))) continue;
      if (override.priceOverride===false) continue;
      items.push({name:override.name, ...(override.price !== null ? {price:override.price} : {})});
    }
    return {label, items};
  }).filter(group => group.items.length > 0);
}

export function validateMenuOperations(value: unknown): MenuOperations {
  if (!value || typeof value !== "object") throw new Error("Invalid menu configuration.");
  const input = value as MenuOperations;
  if (!Number.isSafeInteger(input.version) || input.version < 0 || !Array.isArray(input.categories) || !Array.isArray(input.addOns) || input.categories.length > 80 || input.addOns.length > 500)
    throw new Error("Invalid menu configuration.");
  const ids = new Set<string>(), labels = new Set<string>(), keys = new Set<string>(), names = new Map<string,string>();
  const categories = input.categories.map(category => {
    if (!category || typeof category.id !== "string" || typeof category.label !== "string") throw new Error("Invalid category.");
    const label = category.label.trim();
    if (!label || label.length > 70 || ids.has(category.id) || labels.has(label.toLowerCase()) ||
      (!menuCategoryGroups.some(([id]) => id === category.id) && !/^CUSTOM:[a-z0-9-]{1,80}$/.test(category.id))) throw new Error("Category names must be unique and valid.");
    ids.add(category.id); labels.add(label.toLowerCase());
    if (category.id.startsWith("CUSTOM:")) {
      if (!Array.isArray(category.groups) || category.groups.some(group => !ADD_ON_GROUPS.includes(group))) throw new Error("Invalid add-on groups.");
      return {id:category.id,label,groups:[...new Set(category.groups)]};
    }
    return {id:category.id,label};
  });
  if (menuCategoryGroups.some(([id]) => !ids.has(id))) throw new Error("Standard categories cannot be removed.");
  const addOns = input.addOns.map(option => {
    if (!option || !ADD_ON_GROUPS.includes(option.group) || typeof option.name !== "string" || typeof option.available !== "boolean" ||
      (option.price !== null && (typeof option.price !== "number" || !Number.isFinite(option.price) || option.price < 0 || option.price > 100000 || Math.abs(option.price * 100 - Math.round(option.price * 100)) > 0.00001))) throw new Error("Invalid add-on price or availability.");
    const name = canonicalAddOnName(option.name.trim()), key = addOnKey(option.group,name);
    if (!name || name.length > 120 || keys.has(key)) throw new Error("Add-on names must be unique.");
    const normalized = name.toLowerCase();
    const standard = getGlobalAddOnCatalogue(defaultMenuOperations).find(entry=>entry.name.toLowerCase()===normalized);
    if(standard && standard.group!==option.group) throw Error("This add-on name belongs to another group.");
    if (!option.deleted && names.has(normalized) && names.get(normalized) !== option.group) throw new Error("Use a unique name across add-on groups.");
    if (!option.deleted) names.set(normalized,option.group);
    keys.add(key);
    return {group:option.group,name,price:option.price,available:option.available,deleted:option.deleted === true,priceOverride:option.priceOverride!==false};
  });
  return {version:input.version,categories,addOns};
}
