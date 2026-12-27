import type { MenuAddOn } from "@/types/menu";
import { restaurantDrinkAddOns, restaurantProteinAddOns } from "@/data/menuAddOns";
import { traditionalSoupIds } from "@/data/menuCategories";

export type AddOnGroup = { label: string; items: MenuAddOn[] };
type Food = { id: string; name?: string; category?: unknown; isVegan?: boolean; isSoup?: boolean; addOns?: readonly MenuAddOn[] };
type Option = MenuAddOn & { aliases?: string[] };

const proteins: Option[] = [
  ...restaurantProteinAddOns.map(({ name, price }) => ({
    name: name.replace("Peppered ", "").replace(" (Small)", ""), price, aliases: [name, name.replace(" (Small)", "")],
  })),
  { name: "Goat Meat" }, { name: "Egg" },
];
const veganSides: Option[] = [
  { name: "Fried Yam", price: 9.5 },
  { name: "Potato Chips" },
  { name: "Boiled Plantain", price: 4.5, aliases: ["Boiled Plantains"] },
];
const sauceSides: Option[] = [
  { name: "Ofada Rice", price: 8 },
  { name: "White Rice", price: 5.5, aliases: ["Plain Rice"] },
  ...veganSides.slice(0, 2),
];
// Existing Small rice prices and confirmed side add-on prices.
const proteinSides: Option[] = [
  { name: "Jollof Rice", price: 9.5 },
  { name: "Fried Rice", price: 10 },
  ...sauceSides,
  { name: "Fried Plantain", price: 5, aliases: ["Fried Plantains"] },
];
const defaultSides: Option[] = [
  ...sauceSides,
  { name: "Fried Plantain", price: 5, aliases: ["Fried Plantains"] },
  { name: "Boiled Yam", price: 9 },
  { name: "Boiled Plantain", price: 4.5, aliases: ["Boiled Plantains"] },
  { name: "Roasted Plantain", price: 14, aliases: ["Roasted Plantains"] },
  { name: "Coleslaw" },
];
const sauces: Option[] = [
  { name: "Egg Sauce", price: 10 },
  { name: "Fish Sauce", price: 12 },
  { name: "Ugba Sauce" },
  { name: "Garden Egg Sauce" },
  { name: "Ewa Agoyin Sauce" },
  { name: "Ofada Sauce", price: 15.5 },
  { name: "Ayamase Sauce", price: 15.5 },
  { name: "Tomato Sauce" },
  { name: "Ketchup" },
];
const swallows: Option[] = [
  { name: "Eba", price: 5 }, { name: "Semo", price: 5.6, aliases: ["Semu"] },
  { name: "Pounded Yam", price: 6, aliases: ["Poundo"] }, { name: "Amala", price: 6 },
  { name: "Plantain Fufu", price: 7 }, { name: "Cassava Fufu" },
];
const drinks: Option[] = [
  ...restaurantDrinkAddOns,
  { name: "Malta Guinness", aliases: ["Malt"] },
  { name: "Capri-Sun Orange", aliases: ["Capri-Sun", "Capri Sun"] },
];
const cutlery: Option[] = [{ name: "Cutlery", price: 0.4, aliases: ["Cutleries", "Fork", "Forks"] }];
const key = (name: string) => name.trim().toLowerCase();
const optionNames = (options: readonly Option[]) => new Set(options.flatMap(option => [option.name, ...(option.aliases ?? [])]).map(key));
const baseOptions = [...proteins, ...sauces, ...swallows, ...drinks, ...cutlery];
const knownOptions = [...baseOptions, ...defaultSides, ...proteinSides, ...veganSides];
const knownSideNames = optionNames([...defaultSides, ...proteinSides, ...veganSides]);
export function canonicalAddOnName(name: string) {
  const normalized = key(name);
  return knownOptions.find(option => key(option.name) === normalized ||
    ("aliases" in option && option.aliases?.some(alias => key(alias) === normalized)))?.name ?? name;
}
// Recognise old separately named portion records without changing stored keys or prices.
export function splitAddOnPortion(name:string){
  const match=name.trim().match(/^(.+?)\s*(?:\(\s*|[—–-]\s*|\s+)(small|medium|large|regular|family|\d+\s*(?:pcs?|pieces?))\s*\)?$/i);
  return match?{base:canonicalAddOnName(match[1].trim()),label:match[2].trim()}:null;
}
const legacyDrinkNames = new Set(["ginger drink", "zobo", "coca-cola can", "coca-cola 0.30 l", "coca-cola zero 0.30 l", "fanta 0.30 l", "sprite 0.30 l", "water 0.50 l", "malt"]);
const sideNames = new Set(["jollof rice", "fried rice", "agege bread", "boiled potatoes", "boiled yam", "fried plantain", "fried plantains", "plantain", "ripe plantain", "unripe plantain", "vegetable salad", "potatoes", "yam", "ewa agoyin beans", "fritata"]);
export function isSoup(food: Food) {
  return traditionalSoupIds.has(food.id) || food.category === "SOUP" || food.isSoup === true ||
    (food.category === "MAIN DISH" && /\bsoup\b/i.test(food.name ?? "") && !/pepper\s*soup/i.test(food.name ?? ""));
}

/** Same options and prices for the admin, menu, cart editor and checkout.
 * Saved per-food prices override the confirmed defaults; an explicitly blank price stays pending.
 */
export function getMenuAddOnGroups(food: Food): AddOnGroup[] {
  const existing = (Array.isArray(food.addOns) ? food.addOns : []).filter(
    (addOn): addOn is MenuAddOn => !!addOn && typeof addOn.name === "string" && !!addOn.name.trim()
  );
  const saved = new Map(existing.map(addOn => [key(addOn.name), addOn]));
  const groups: AddOnGroup[] = [];
  function addGroup(label: string, options: readonly Option[]) {
    const items = options.map(option => {
      const explicit = saved.get(key(option.name));
      const previous = option.aliases?.map(alias => saved.get(key(alias))).find(Boolean);
      const price = explicit ? explicit.price : previous?.price ?? option.price;
      return { name: option.name, ...(typeof price === "number" && Number.isFinite(price) && price >= 0 ? { price } : {}) };
    });
    if (items.length) groups.push({ label, items });
  }
  if (food.category === "DRINKS") return groups;
  const vegan = food.isVegan === true || food.category === "VEGAN OPTIONS";
  const proteinDish = food.category === "PROTEIN" || food.category === "BBQ";
  const selectedSides = vegan ? veganSides : proteinDish ? proteinSides : food.category === "SAUCE" ? sauceSides : defaultSides;
  addGroup("Drinks", drinks);
  if (!vegan && !proteinDish) addGroup("Sauce", sauces);
  if (!vegan && !proteinDish) addGroup("Cutlery", cutlery);
  addGroup("Sides", selectedSides);
  if (vegan || proteinDish) addGroup("Cutlery", cutlery);
  if (!vegan && !proteinDish) addGroup("Extra Protein", proteins);
  if (!vegan && !proteinDish && isSoup(food)) addGroup("Swallow", swallows);

  if (!vegan) {
    // Retain saved legacy accompaniments in the relevant allowed group.
    const reservedNames = optionNames([...baseOptions, ...selectedSides]);
    const extras = [...new Map([...saved.values()]
      .filter(addOn => !reservedNames.has(key(addOn.name)) && !legacyDrinkNames.has(key(addOn.name)) && key(addOn.name) !== "proteins")
      .map(addOn => {
        const name = canonicalAddOnName(addOn.name);
        return [key(name), { ...addOn, name }];
      })).values()];
    const remaining=extras.filter(addOn=>{
      const portion=splitAddOnPortion(addOn.name);
      if(!portion)return true;
      const target=groups.find(group=>group.items.some(item=>key(item.name)===key(portion.base)));
      if(target){target.items.push(addOn);return false;}
      // Do not leak a known restricted extra into Other Extras.
      return !knownOptions.some(item=>key(item.name)===key(portion.base));
    });
    const isSide = (addOn: MenuAddOn) => sideNames.has(key(addOn.name)) || knownSideNames.has(key(addOn.name));
    const isSauce = (addOn: MenuAddOn) => /\b(sauce|stew)\b/i.test(addOn.name);
    groups.find(group => group.label === "Sides")?.items.push(...remaining.filter(isSide));
    if (!proteinDish) {
      groups.find(group => group.label === "Sauce")?.items.push(...remaining.filter(addOn => !isSide(addOn) && isSauce(addOn)));
      addGroup("Other Extras", remaining.filter(addOn => !isSide(addOn) && !isSauce(addOn)));
    }
  }
  return groups;
}
export function getMenuAddOns(food: Food): MenuAddOn[] {
  return getMenuAddOnGroups(food).flatMap(group => group.items);
}
