"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp, ArrowDown, Plus, Trash2 } from "lucide-react";
import { collection,onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useMenuOperations } from "@/context/MenuOperationsContext";
import { ADD_ON_GROUPS, addOnKey, getGlobalAddOnCatalogue, type GlobalAddOn, type GlobalAddOnGroup, type ManagedCategory } from "@/data/menuOperations";
import { getMenuAddOnGroups } from "@/data/menuAddOnGroups";
import { projectMenuClassification } from "@/data/menuCategories";

const button="min-h-10 rounded-xl border border-[#321B29]/15 px-3 py-2 text-sm font-bold text-[#321B29] hover:bg-[#FFF8EC] disabled:opacity-50";
const primary="min-h-10 rounded-xl bg-[#321B29] px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
export default function AdminCatalogueSettings({mode}:{mode:"categories"|"addons"}) {
  const {config,ready,error,refresh,save}=useMenuOperations();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [editingCategory,setEditingCategory]=useState<ManagedCategory|null>(null);
  const [addingAddOn,setAddingAddOn]=useState(false);
  const [editingAddOn,setEditingAddOn]=useState<GlobalAddOn|null>(null);
  const [group,setGroup]=useState<GlobalAddOnGroup>("Drinks");
  const [search,setSearch]=useState("");
  const [legacy,setLegacy]=useState<GlobalAddOn[]>([]);
  const [legacyReady,setLegacyReady]=useState(false);
  const [mixed,setMixed]=useState<Set<string>>(new Set());
  useEffect(()=>{
    if(mode!=="addons")return;
    return onSnapshot(collection(db,"menuItems"),{includeMetadataChanges:true},snapshot=>{
      if(snapshot.metadata.fromCache)return;
      const records=new Map<string,GlobalAddOn>();
      const prices=new Map<string,Set<number|null>>();
      for(const doc of snapshot.docs){
        const data=doc.data();
        if(data.archived===true)continue;
        const food={...data,...projectMenuClassification(doc.id,data),id:doc.id};
        for(const entry of getMenuAddOnGroups(food))for(const item of entry.items){
          const key=addOnKey(entry.label,item.name);
          const price=typeof item.price==="number"?item.price:null;
          if(!prices.has(key))prices.set(key,new Set());
          prices.get(key)!.add(price);
          records.set(key,{group:entry.label as GlobalAddOnGroup,name:item.name,price,available:true});
        }
      }
      const varying=new Set([...prices].filter(([,values])=>values.size>1).map(([key])=>key));
      setMixed(varying);
      setLegacy([...records].map(([key,item])=>varying.has(key)?{...item,price:null}:item));
      setLegacyReady(true);
    },()=>setLegacyReady(false));
  },[mode]);
  const catalogue=useMemo(()=>{
    const map=new Map(getGlobalAddOnCatalogue(config).map(item=>[addOnKey(item.group,item.name),item]));
    const overrides=new Map(config.addOns.map(item=>[addOnKey(item.group,item.name),item]));
    for(const item of legacy){
      const key=addOnKey(item.group,item.name);
      if(!overrides.has(key))map.set(key,item);
      else if(overrides.get(key)?.priceOverride===false && !overrides.get(key)?.deleted)map.set(key,{...item,available:overrides.get(key)!.available,priceOverride:false});
    }
    return [...map.values()].filter(item=>!item.deleted);
  },[config,legacy]);
  async function apply(next:typeof config){
    setBusy(true);setMessage("");
    try{await save(next);setMessage("Changes saved.");setEditingCategory(null);setEditingAddOn(null);}
    catch(error){setMessage(error instanceof Error?error.message:"Could not save changes.");}
    finally{setBusy(false);}
  }
  function saveCategory(){
    if(!editingCategory)return;
    const label=editingCategory.label.trim();
    if(!label)return;
    const exists=config.categories.some(item=>item.id===editingCategory.id);
    const category={...editingCategory,id:exists?editingCategory.id:`CUSTOM:${crypto.randomUUID()}`,label};
    void apply({...config,categories:exists?config.categories.map(item=>item.id===category.id?category:item):[...config.categories,category]});
  }
  function moveCategory(index:number,delta:number){
    const categories=[...config.categories];
    if(index+delta<0||index+delta>=categories.length)return;
    [categories[index],categories[index+delta]]=[categories[index+delta],categories[index]];
    void apply({...config,categories});
  }
  function saveAddOn(item:GlobalAddOn,creating=false){
    if(!item.name.trim())return;
    if(creating&&!item.deleted&&catalogue.some(entry=>addOnKey(entry.group,entry.name)===addOnKey(item.group,item.name))){setMessage("This add-on already exists. Edit its existing entry.");return;}
    const key=addOnKey(item.group,item.name);
    if(!item.deleted && catalogue.some(existing=>existing.name.toLowerCase()===item.name.trim().toLowerCase()&&addOnKey(existing.group,existing.name)!==key)){
      setMessage("Use a unique add-on name across groups.");return;
    }
    void apply({...config,addOns:[...config.addOns.filter(entry=>addOnKey(entry.group,entry.name)!==key),item]});
  }
  const isNewAddon=addingAddOn;
  return <main className="min-h-screen bg-[#FFF8EC] text-[#321B29]">
    <header className="border-b bg-white px-5 py-5"><div className="mx-auto flex max-w-6xl items-center gap-4"><Link href={mode==="categories"?"/admin/menu":"/admin/orders"} aria-label="Back" className={button}><ArrowLeft size={18}/></Link>
      <h1 className="font-[var(--font-cormorant)] text-3xl font-bold">{mode==="categories"?"Categories":"Add-on Management"}</h1></div></header>
    <section className="mx-auto max-w-6xl space-y-4 px-5 py-6">
      {error&&<div role="alert" className="rounded-xl bg-white p-4 text-sm font-bold">{error} <button onClick={()=>void refresh()} className="underline">Retry</button></div>}
      {message&&<p role="status" className="rounded-xl border bg-white p-3 text-sm font-bold">{message}</p>}
      <nav className="flex flex-wrap gap-2"><Link href="/admin/menu" className={button}>Menu management</Link><Link href="/admin/today" className={button}>Today&apos;s menu</Link><Link href="/admin/categories" className={button}>Categories</Link><Link href="/admin/addons" className={button}>Add-ons</Link><Link href="/admin/orders" className={button}>Orders &amp; requests</Link></nav>
      {mode==="categories"?<div className="rounded-2xl border bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">Menu categories</h2><button disabled={!ready||busy} className={primary} onClick={()=>setEditingCategory({id:"",label:"",groups:["Drinks","Sauce","Cutlery","Sides","Extra Protein"]})}><Plus className="mr-2 inline" size={16}/> Add category</button></div>
        {editingCategory&&<form onSubmit={event=>{event.preventDefault();saveCategory();}} className="my-4 rounded-xl border bg-[#FFF8EC] p-4">
          <label className="block text-sm font-bold">Category name<input autoFocus required maxLength={70} className="admin-input mt-1" value={editingCategory.label} onChange={event=>setEditingCategory({...editingCategory,label:event.target.value})}/></label>
          {(!editingCategory.id||editingCategory.id.startsWith("CUSTOM:"))&&<fieldset className="mt-4"><legend className="text-sm font-bold">Add-on groups</legend><div className="mt-2 flex flex-wrap gap-2">{ADD_ON_GROUPS.map(group=><label key={group} className="rounded-full border bg-white px-3 py-2 text-sm"><input type="checkbox" checked={editingCategory.groups?.includes(group)??false} onChange={event=>setEditingCategory({...editingCategory,groups:event.target.checked?[...(editingCategory.groups??[]),group]:(editingCategory.groups??[]).filter(value=>value!==group)})}/> {group}</label>)}</div></fieldset>}
          <div className="mt-4 flex gap-2"><button className={primary} disabled={busy||!ready}>Save category</button><button type="button" className={button} onClick={()=>setEditingCategory(null)}>Cancel</button></div></form>}
        <div className="mt-4 divide-y">{config.categories.map((category,index)=><div key={category.id} className="flex flex-wrap items-center gap-2 py-3"><div className="min-w-0 flex-1"><p className="font-bold">{category.label}</p>{category.groups&&<p className="text-xs text-[#321B29]/60">{category.groups.join(" · ")||"No add-ons"}</p>}</div>
          <button disabled={!ready||busy||index===0} className={button} aria-label={`Move ${category.label} up`} onClick={()=>moveCategory(index,-1)}><ArrowUp size={16}/></button><button disabled={!ready||busy||index===config.categories.length-1} className={button} aria-label={`Move ${category.label} down`} onClick={()=>moveCategory(index,1)}><ArrowDown size={16}/></button>
          <button disabled={!ready||busy} className={button} onClick={()=>setEditingCategory(category)}>Edit</button>
          {category.id.startsWith("CUSTOM:")&&<button disabled={!ready||busy} aria-label={`Delete ${category.label}`} className={button} onClick={()=>{if(window.confirm("Delete this category? It must contain no foods."))void apply({...config,categories:config.categories.filter(entry=>entry.id!==category.id)});}}><Trash2 size={16}/></button>}</div>)}</div>
      </div>:<div className="rounded-2xl border bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Global add-ons</h2><p className="text-xs text-[#321B29]/65">Saved edits apply to all eligible foods. Historical orders are unchanged.</p></div><button disabled={!ready||busy||!legacyReady} className={primary} onClick={()=>{setAddingAddOn(true);setEditingAddOn({group,name:"",price:null,available:true});}}><Plus size={16} className="mr-2 inline"/> Add add-on</button></div>
        <div className="mt-4 flex flex-nowrap gap-2 overflow-x-auto pb-2">{ADD_ON_GROUPS.map(value=><button key={value} aria-pressed={group===value} className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${group===value?"bg-[#321B29] text-white":"border bg-[#FFF8EC]"}`} onClick={()=>setGroup(value)}>{value}</button>)}</div>
        <input type="search" className="admin-input mt-2" placeholder="Search add-ons" value={search} onChange={event=>setSearch(event.target.value)}/>
        {!legacyReady&&<p className="mt-3 text-sm">Loading existing add-on prices…</p>}
        {editingAddOn&&<form className="my-4 rounded-xl border bg-[#FFF8EC] p-4" onSubmit={event=>{event.preventDefault();saveAddOn({...editingAddOn,priceOverride:true},addingAddOn);}}>
          <div className="grid gap-3 sm:grid-cols-3"><label className="text-sm font-bold">Name<input required maxLength={120} readOnly={!isNewAddon} className="admin-input mt-1" value={editingAddOn.name} onChange={event=>setEditingAddOn({...editingAddOn,name:event.target.value})}/></label>
          <label className="text-sm font-bold">Group<select disabled={!isNewAddon} className="admin-input mt-1" value={editingAddOn.group} onChange={event=>setEditingAddOn({...editingAddOn,group:event.target.value as GlobalAddOnGroup})}>{ADD_ON_GROUPS.map(value=><option key={value}>{value}</option>)}</select></label>
          <label className="text-sm font-bold">Price (€ per portion)<input className="admin-input mt-1" type="number" min="0" step="0.01" placeholder="Pending" value={editingAddOn.price??""} onChange={event=>setEditingAddOn({...editingAddOn,price:event.target.value===""?null:Number(event.target.value)})}/></label></div>
          <label className="mt-3 flex gap-2 text-sm font-bold"><input type="checkbox" checked={editingAddOn.available} onChange={event=>setEditingAddOn({...editingAddOn,available:event.target.checked})}/> Available</label>
          <div className="mt-4 flex gap-2"><button className={primary} disabled={!ready||busy}>Save globally</button><button type="button" className={button} onClick={()=>setEditingAddOn(null)}>Cancel</button></div></form>}
        <div className="mt-3 divide-y">{catalogue.filter(item=>item.group===group&&item.name.toLowerCase().includes(search.toLowerCase())).map(item=>{
          const key=addOnKey(item.group,item.name),global=config.addOns.some(entry=>addOnKey(entry.group,entry.name)===key);
          return <div key={key} className="flex flex-wrap items-center gap-2 py-3"><div className="min-w-0 flex-1"><p className="font-bold">{item.name}</p><p className="text-xs text-[#321B29]/65">{global&&item.priceOverride!==false?"Global price":mixed.has(key)?"Existing prices vary — set global price":"Existing price"} · {item.price===null?"Pending":`€${item.price.toFixed(2)}`}</p></div>
          <button disabled={!ready||busy||!legacyReady} className={`rounded-full px-3 py-2 text-xs font-bold ${item.available?"bg-green-100 text-green-800":"bg-red-100 text-red-800"}`} onClick={()=>{saveAddOn({...item,available:!item.available,priceOverride:global?item.priceOverride!==false:false});}}>{item.available?"Available":"Unavailable"}</button>
          <button disabled={!ready||busy||!legacyReady} className={button} onClick={()=>{setAddingAddOn(false);setEditingAddOn(item);}}>Edit</button>
          <button disabled={!ready||busy||!legacyReady} className={button} aria-label={`Delete ${item.name}`} onClick={()=>{if(window.confirm(`Remove ${item.name} from all menus? Previous orders will keep their records.`))saveAddOn({...item,available:false,deleted:true});}}><Trash2 size={16}/></button></div>;
        })}</div>
      </div>}
    </section>
  </main>;
}
