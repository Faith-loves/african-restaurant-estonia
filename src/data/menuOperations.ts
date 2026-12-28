import { menuCategoryGroups, menuCategoryLabel } from "@/data/menuCategories";
import { canonicalAddOnName, getMenuAddOnGroups, splitAddOnPortion, type AddOnGroup } from "@/data/menuAddOnGroups";
import type { MenuItem } from "@/types/menu";

export const ADD_ON_GROUPS = ["Drinks", "Sauce", "Cutlery", "Sides", "Extra Protein", "Swallow", "Other Extras"] as const;
export type GlobalAddOnGroup = typeof ADD_ON_GROUPS[number];
export type ManagedCategory = { id: string; label: string; groups?: GlobalAddOnGroup[] };
export type AddOnSize = { label: string; price: number | null; available: boolean };
export type GlobalAddOn = { group: GlobalAddOnGroup; name: string; price: number | null; available: boolean; deleted?: boolean; priceOverride?: boolean; displayName?: string; sizes?: AddOnSize[]; mixedPrices?: boolean };

export type MenuOperations = { version: number; categories: ManagedCategory[]; addOns: GlobalAddOn[]; foodOrder?: Record<string, string[]>; addOnOrder?: Record<string, string[]>; catalogue?: GlobalAddOn[] };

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

type Food = Pick<MenuItem, "id"> & Partial<Pick<MenuItem, "name" | "isVegan" | "isSoup" | "addOns" | "sizes">> & { category?: unknown };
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
  for (const addOn of config.catalogue ?? []) map.set(addOnKey(addOn.group, addOn.name), addOn);
  for (const addOn of config.addOns) {
    const key = addOnKey(addOn.group, addOn.name), original = map.get(key);
    map.set(key, {...original, ...addOn, ...(addOn.priceOverride === false && original ? {price:original.price,mixedPrices:original.mixedPrices} : {})});
  }
  return [...map.values()].filter(addOn => !addOn.deleted);
}

// Only capitalise legacy ALL-CAPS labels; preserve intentional casing and known brands.
export function displayAddOnName(name: string) {
  const canonical = canonicalAddOnName(name);
  return (canonical === canonical.toUpperCase() || canonical === canonical.toLowerCase()) ? canonical.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase()) : canonical;
}
export function ordered<T>(items: readonly T[], ids: readonly string[] | undefined, key: (item:T)=>string): T[] {
  const rank = new Map((ids ?? []).map((id,index)=>[id,index]));
  return [...items].sort((a,b)=>(rank.get(key(a))??Infinity)-(rank.get(key(b))??Infinity));
}
export function orderedFoods<T extends {id:string}>(items: readonly T[], category:string, config:MenuOperations) {
  return ordered(items,config.foodOrder?.[category],item=>item.id);
}
export function addOnFamily(item:GlobalAddOn) {
  const label=item.group==="Drinks"?item.name.replace(/\s+(?:can\s+)?\d+(?:[.,]\d+)?\s*(?:ml|cl|l)\s*$/i,""):(splitAddOnPortion(item.name)?.base??item.name);
  return {id:addOnKey(item.group,label),label:displayAddOnName(label)};
}
export function addOnFamilies(items:readonly GlobalAddOn[]){
  const groups=new Map<string,{id:string;label:string;items:GlobalAddOn[]}>();
  for(const item of items){const family=addOnFamily(item);if(!groups.has(family.id))groups.set(family.id,{...family,items:[]});groups.get(family.id)!.items.push(item);}
  return [...groups.values()];
}
export function orderedAddOns(items: readonly GlobalAddOn[], group:string, config:MenuOperations) {
  const matching=items.filter(item=>item.group===group);
  return config.addOnOrder?.[group]?.length?ordered(matching,config.addOnOrder[group],item=>addOnKey(item.group,item.name)):addOnFamilies(matching).flatMap(row=>row.items);
}

// Discover the existing catalogue without writing or replacing per-food records.
// Conflicting legacy prices remain per-food until the owner explicitly overrides them.
export function discoverAddOnCatalogue(foods: readonly Food[]): GlobalAddOn[] {
  const map = new Map(getGlobalAddOnCatalogue(defaultMenuOperations).map(item=>[addOnKey(item.group,item.name),item]));
  const prices = new Map<string,Set<number|null>>();
  for (const food of foods) for (const group of getMenuAddOnGroups(food)) for (const option of group.items) {
    const key = addOnKey(group.label,option.name);
    const price = typeof option.price==="number" && Number.isFinite(option.price) && option.price>=0 ? option.price : null;
    if (!prices.has(key)) prices.set(key,new Set());
    prices.get(key)!.add(price);
    if (!map.has(key)) map.set(key,{group:group.label as GlobalAddOnGroup,name:option.name,price,available:true});
  }
  const normal = (name:string) => canonicalAddOnName(name).toLowerCase().replace(/^peppered /,"").trim();
  // Named drink sizes remain independent entries (and retain their original keys).
  // Discover any new, saved sizes as well, without inventing prices or availability.
  for(const food of foods){
    if(food.category!=="DRINKS"||typeof food.name!=="string"||!Array.isArray(food.sizes))continue;
    const base=food.name.replace(/^Fanta Orange$/i,"Fanta").replace(/^Ginger Juice$/i,"Ginger Drink");
    for(const size of food.sizes){
      if(!size||typeof size.label!=="string"||!size.label.trim())continue;
      const name=canonicalAddOnName(`${base} ${size.label.trim()}`);
      const key=addOnKey("Drinks",name);
      if(map.has(key))continue;
      if(food.sizes.length===1&&map.has(addOnKey("Drinks",base)))continue;
      map.set(key,{group:"Drinks",name,price:typeof size.price==="number"&&Number.isFinite(size.price)&&size.price>=0?size.price:null,available:true});
    }
  }
  return [...map].map(([key,item])=>{
    const values = prices.get(key);
    const mixed = (values?.size??0)>1;
    const price = values?.size===1 ? [...values][0] : mixed ? null : item.price;
    // Existing named portions such as Coca-Cola Can 0.33 L already have distinct keys.
    // For other exact product matches, expose additional saved sizes without replacing
    // the original add-on's price or changing historic cart identifiers.
    const product=foods.find(food=>typeof food.name==="string" && normal(food.name)===normal(item.name) && Array.isArray(food.sizes) && food.sizes.length>1);
    const matchingSizes=(product?.sizes??[]).filter(size=>size&&typeof size.label==="string"&&size.label.trim());
    const start=matchingSizes[0]?.price===price&&!mixed?1:0;
    const sizes=matchingSizes.slice(start).filter(size=>![...map.values()].some(legacy=>{
      const portion=splitAddOnPortion(legacy.name);
      return legacy.group===item.group&&portion&&normal(portion.base)===normal(item.name)&&portion.label.toLowerCase()===size.label.toLowerCase();
    })).map(size=>({label:size.label,price:typeof size.price==="number"&&Number.isFinite(size.price)&&size.price>=0?size.price:null,available:true}));
    return {...item,price,mixedPrices:mixed,...(sizes.length?{sizes}: {})};
  });
}

export function effectiveAddOnGroups(food: Food, config: MenuOperations): AddOnGroup[] {
  const legacy = getMenuAddOnGroups(food);
  const custom = config.categories.find(category => category.id === food.category && category.id.startsWith("CUSTOM:"));
  if (food.category === "DRINKS") return [];
  const catalogue=getGlobalAddOnCatalogue(config);
  const vegan=food.isVegan || food.category==="VEGAN OPTIONS";
  const restricted=vegan || ["PROTEIN","BBQ"].includes(String(food.category));
  let labels: readonly string[] = custom?.groups ?? (custom ? defaultGroups : legacy.map(group => group.label));
  if (!custom && !restricted && catalogue.some(option=>option.group==="Other Extras")) labels=[...new Set([...labels,"Other Extras"])];
  if (vegan) labels=labels.filter(label=>["Drinks","Sides","Cutlery"].includes(label));
  if (restricted&&!vegan) labels=labels.filter(label=>["Drinks","Sides","Cutlery"].includes(label));
  const defaults = getGlobalAddOnCatalogue(defaultMenuOperations);
  return labels.map(label=>{
    const originals=legacy.find(group=>group.label===label)?.items ?? (custom?defaults.filter(item=>item.group===label).map(item=>({name:item.name,price:item.price??undefined})):[]);
    const originalsByKey=new Map(originals.map(item=>[addOnKey(label,item.name),item]));
    const candidates = new Map(catalogue.filter(item=>item.group===label).map(item=>[addOnKey(label,item.name),item]));
    // Deleted entries must never be reintroduced by dish-specific defaults.
    const deleted=new Set(config.addOns.filter(item=>item.deleted).map(item=>addOnKey(item.group,item.name)));
    for (const item of originals) {
      const key=addOnKey(label,item.name);
      if (!candidates.has(key)&&!deleted.has(key)) candidates.set(key,{group:label as GlobalAddOnGroup,name:item.name,price:item.price??null,available:true});
    }
    const items=orderedAddOns([...candidates.values()],label,config).flatMap(option=>{
      const key=addOnKey(label,option.name), original=originalsByKey.get(key);
      if (!option.available||deleted.has(key)) return [];
      if (!original && defaults.some(item=>addOnKey(item.group,item.name)===key)) return [];
      const portion=splitAddOnPortion(option.name);
      const allowedBase=portion&&originalsByKey.has(addOnKey(label,portion.base));
      if (portion&&!original&&!allowedBase&&defaults.some(item=>addOnKey(item.group,item.name)===addOnKey(label,portion.base)))return [];
      if (vegan&&label==="Sides"&&!original&&!allowedBase) return [];
      // Never use a random price from a different dish when legacy prices vary.
      const override=config.addOns.find(item=>addOnKey(item.group,item.name)===key);
      const price=override?.priceOverride!==false&&override ? override.price : original ? original.price : option.price;
      const name=option.displayName??displayAddOnName(option.name);
      return [{name,...(typeof price==="number"?{price}: {})},...(option.sizes??[]).filter(size=>size.available).map(size=>({name:`${name} — ${size.label}`,...(size.price!==null?{price:size.price}: {})}))];
    });
    return {label,items};
  }).filter(group=>group.items.length>0);
}

// Only changes affecting the effective names/variants can introduce a new
// display-name collision. Price, availability and ordering are independent.
export function addOnNameStructure(config: MenuOperations) {
  const standardKeys=new Set(getGlobalAddOnCatalogue(defaultMenuOperations).map(item=>addOnKey(item.group,item.name)));
  return JSON.stringify(config.addOns.filter(item=>!(
    standardKeys.has(addOnKey(item.group,item.name)) && !item.displayName && !item.deleted && item.sizes===undefined
  )).map(item=>[
    addOnKey(item.group,item.name), item.displayName ?? null, item.deleted === true,
    item.sizes === undefined ? null : item.sizes.map(size=>size.label).sort(),
  ]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}

export function validateAddOnDisplayNames(config:MenuOperations) {
  const entries=getGlobalAddOnCatalogue(config);
  const variants=(item:GlobalAddOn)=>{const name=item.displayName??displayAddOnName(item.name);return [name,...(item.sizes??[]).map(size=>`${name} — ${size.label}`)];};
  const normalize=(name:string)=>canonicalAddOnName(name).trim().toLowerCase();
  for(const changed of config.addOns.filter(item=>!item.deleted&&(item.displayName||item.sizes?.length))){
    const item=entries.find(entry=>addOnKey(entry.group,entry.name)===addOnKey(changed.group,changed.name));
    if(!item)continue;
    const names=variants(item).map(normalize);
    const other=entries.filter(entry=>addOnKey(entry.group,entry.name)!==addOnKey(item.group,item.name)).flatMap(variants).map(normalize);
    if(new Set(names).size!==names.length||names.some(name=>other.includes(name)))throw Error("Use distinct add-on names and size labels.");
  }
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
    if(option.displayName!==undefined&&typeof option.displayName!=="string")throw Error("Invalid display name.");
    const displayName=option.displayName?.trim();
    if (displayName && (typeof displayName!=="string"||displayName.length>120)) throw Error("Invalid display name.");
    let sizes: AddOnSize[]|undefined;
    if (option.sizes!==undefined) {
      if (!Array.isArray(option.sizes)||option.sizes.length>30) throw Error("Invalid add-on sizes.");
      const labels=new Set<string>();
      sizes=option.sizes.map(size=>{
        if(!size||typeof size.label!=="string"||!size.label.trim()||size.label.length>70||(displayName??name).length+size.label.trim().length+3>160||labels.has(size.label.trim().toLowerCase())||typeof size.available!=="boolean"||(size.price!==null&&(typeof size.price!=="number"||!Number.isFinite(size.price)||size.price<0||size.price>100000||Math.abs(size.price*100-Math.round(size.price*100))>0.00001)))throw Error("Invalid add-on size.");
        labels.add(size.label.trim().toLowerCase());return {label:size.label.trim(),price:size.price,available:size.available};
      });
    }
    return {group:option.group,name,price:option.price,available:option.available,deleted:option.deleted === true,priceOverride:option.priceOverride!==false,...(displayName?{displayName}:{}),...(sizes?{sizes}:{})};
  });
  const validateOrder=(order:unknown, allowed:readonly string[])=>{
    if(order===undefined)return {};
    if(!order||typeof order!=="object"||Array.isArray(order))throw Error("Invalid display order.");
    const result:Record<string,string[]>={};
    for(const [key,ids] of Object.entries(order)){
      if(!allowed.includes(key)||!Array.isArray(ids)||ids.length>2000||ids.some(id=>typeof id!=="string"||!id||id.length>400)||new Set(ids).size!==ids.length)throw Error("Invalid display order.");
      result[key]=ids;
    }
    return result;
  };
  return {version:input.version,categories,addOns,foodOrder:validateOrder(input.foodOrder,categories.map(item=>item.id)),addOnOrder:validateOrder(input.addOnOrder,ADD_ON_GROUPS)};
}
