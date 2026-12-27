"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp, ArrowDown, Plus, Trash2 } from "lucide-react";
import { useMenuOperations } from "@/context/MenuOperationsContext";
import { ADD_ON_GROUPS, addOnKey, addOnFamilies, getGlobalAddOnCatalogue, displayAddOnName, orderedAddOns, type GlobalAddOn, type GlobalAddOnGroup, type ManagedCategory } from "@/data/menuOperations";
import { useDragOrder } from "./DragHandle";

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
  const [editVersion,setEditVersion]=useState(0);
  const [priceEdited,setPriceEdited]=useState(false);
  const [sizesEdited,setSizesEdited]=useState(false);
  const catalogue=useMemo(()=>getGlobalAddOnCatalogue(config),[config]);
  const groupItems=orderedAddOns(catalogue,group,config);
  const families=addOnFamilies(groupItems);
  const drag=useDragOrder(families.map(row=>row.id),ids=>void apply({...config,addOnOrder:{...config.addOnOrder,[group]:ids.flatMap(id=>families.find(row=>row.id===id)?.items.map(item=>addOnKey(item.group,item.name))??[])}}),busy||!ready||!!search.trim()||!!editingAddOn);
  async function apply(next:typeof config){
    setBusy(true);setMessage("");
    try{await save(next);setMessage("Changes saved.");setEditingCategory(null);setEditingAddOn(null);}
    catch(error){setMessage(error instanceof Error?error.message:"Could not save changes.");}
    finally{setBusy(false);}
  }
  function saveCategory(){
    if(!editingCategory)return;
    if(editVersion!==config.version){setMessage("Settings changed elsewhere. Cancel and reopen this edit.");return;}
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
    if(!item.deleted && catalogue.some(existing=>(existing.displayName??displayAddOnName(existing.name)).toLowerCase()===(item.displayName??displayAddOnName(item.name)).trim().toLowerCase()&&addOnKey(existing.group,existing.name)!==key)){
      setMessage("Use a unique add-on name across groups.");return;
    }
    const {mixedPrices,...persisted}=item; void mixedPrices;
    void apply({...config,addOns:[...config.addOns.filter(entry=>addOnKey(entry.group,entry.name)!==key),persisted]});
  }
  function toggleFamily(items:GlobalAddOn[],available:boolean){
    const keys=new Set(items.map(item=>addOnKey(item.group,item.name)));
    const overrides=items.map(item=>{
      const existing=config.addOns.find(entry=>addOnKey(entry.group,entry.name)===addOnKey(item.group,item.name));
      return existing?{...existing,available}:{group:item.group,name:item.name,price:item.price,available,priceOverride:false};
    });
    void apply({...config,addOns:[...config.addOns.filter(entry=>!keys.has(addOnKey(entry.group,entry.name))),...overrides]});
  }
  const isNewAddon=addingAddOn;
  return <main className="min-h-screen bg-[#FFF8EC] text-[#321B29]">
    <header className="border-b bg-white px-5 py-5"><div className="mx-auto flex max-w-6xl items-center gap-4"><Link href="/admin/menu" aria-label="Back" className={button}><ArrowLeft size={18}/></Link>
      <h1 className="font-[var(--font-cormorant)] text-3xl font-bold">{mode==="categories"?"Categories":"Add-on Management"}</h1></div></header>
    <section className="mx-auto max-w-6xl space-y-4 px-5 py-6">
      {error&&<div role="alert" className="rounded-xl bg-white p-4 text-sm font-bold">{error} <button onClick={()=>void refresh()} className="underline">Retry</button></div>}
      {message&&<p role="status" className="rounded-xl border bg-white p-3 text-sm font-bold">{message}</p>}
      {mode==="categories"?<div className="rounded-2xl border bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">Menu categories</h2><button disabled={!ready||busy} className={primary} onClick={()=>{setEditVersion(config.version);setEditingCategory({id:"",label:"",groups:["Drinks","Sauce","Cutlery","Sides","Extra Protein"]});}}><Plus className="mr-2 inline" size={16}/> Add category</button></div>
        {editingCategory&&<form onSubmit={event=>{event.preventDefault();saveCategory();}} className="my-4 rounded-xl border bg-[#FFF8EC] p-4">
          <label className="block text-sm font-bold">Category name<input autoFocus required maxLength={70} className="admin-input mt-1" value={editingCategory.label} onChange={event=>setEditingCategory({...editingCategory,label:event.target.value})}/></label>
          {(!editingCategory.id||editingCategory.id.startsWith("CUSTOM:"))&&<fieldset className="mt-4"><legend className="text-sm font-bold">Add-on groups</legend><div className="mt-2 flex flex-wrap gap-2">{ADD_ON_GROUPS.map(group=><label key={group} className="rounded-full border bg-white px-3 py-2 text-sm"><input type="checkbox" checked={editingCategory.groups?.includes(group)??false} onChange={event=>setEditingCategory({...editingCategory,groups:event.target.checked?[...(editingCategory.groups??[]),group]:(editingCategory.groups??[]).filter(value=>value!==group)})}/> {group}</label>)}</div></fieldset>}
          <div className="mt-4 flex gap-2"><button className={primary} disabled={busy||!ready}>Save category</button><button type="button" className={button} onClick={()=>setEditingCategory(null)}>Cancel</button></div></form>}
        <div className="mt-4 divide-y">{config.categories.map((category,index)=><div key={category.id} className="flex flex-wrap items-center gap-2 py-3"><div className="min-w-0 flex-1"><p className="font-bold">{category.label}</p>{category.groups&&<p className="text-xs text-[#321B29]/60">{category.groups.join(" · ")||"No add-ons"}</p>}</div>
          <button disabled={!ready||busy||index===0} className={button} aria-label={`Move ${category.label} up`} onClick={()=>moveCategory(index,-1)}><ArrowUp size={16}/></button><button disabled={!ready||busy||index===config.categories.length-1} className={button} aria-label={`Move ${category.label} down`} onClick={()=>moveCategory(index,1)}><ArrowDown size={16}/></button>
          <button disabled={!ready||busy} className={button} onClick={()=>{setEditVersion(config.version);setEditingCategory(category);}}>Edit</button>
          {category.id.startsWith("CUSTOM:")&&<button disabled={!ready||busy} aria-label={`Delete ${category.label}`} className={button} onClick={()=>{if(window.confirm("Delete this category? It must contain no foods."))void apply({...config,categories:config.categories.filter(entry=>entry.id!==category.id),foodOrder:Object.fromEntries(Object.entries(config.foodOrder??{}).filter(([id])=>id!==category.id))});}}><Trash2 size={16}/></button>}</div>)}</div>
      </div>:<div className="rounded-2xl border bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Global add-ons</h2><p className="text-xs text-[#321B29]/65">Saved edits apply to all eligible foods. Historical orders are unchanged.</p></div><button disabled={!ready||busy||!!editingAddOn} className={primary} onClick={()=>{setEditVersion(config.version);setAddingAddOn(true);setPriceEdited(true);setSizesEdited(false);setEditingAddOn({group,name:"",price:null,available:true});}}><Plus size={16} className="mr-2 inline"/> Add add-on</button></div>
        <div className="mt-4 flex flex-nowrap gap-2 overflow-x-auto pb-2">{ADD_ON_GROUPS.map(value=><button key={value} aria-pressed={group===value} className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${group===value?"bg-[#321B29] text-white":"border bg-[#FFF8EC]"}`} onClick={()=>setGroup(value)}>{value}</button>)}</div>
        <input type="search" className="admin-input mt-2" placeholder="Search add-ons" value={search} onChange={event=>setSearch(event.target.value)}/>
        {search.trim()&&<p className="mt-1 text-xs text-[#321B29]/65">Clear search to rearrange the full group.</p>}
        {!ready&&!error&&<p className="mt-3 text-sm">Loading existing add-on prices…</p>}
        {editingAddOn&&<form className="my-4 rounded-xl border bg-[#FFF8EC] p-4" onSubmit={event=>{event.preventDefault();if(editVersion!==config.version){setMessage("Settings changed elsewhere. Cancel and reopen this edit.");return;}const stored=config.addOns.find(entry=>addOnKey(entry.group,entry.name)===addOnKey(editingAddOn.group,editingAddOn.name));
          saveAddOn({...editingAddOn,priceOverride:addingAddOn||priceEdited||stored?.priceOverride===true,sizes:sizesEdited||addingAddOn?editingAddOn.sizes:stored?.sizes},addingAddOn);}}>
          <div className="grid gap-3 sm:grid-cols-3"><label className="text-sm font-bold">Name<input required maxLength={120} className="admin-input mt-1" value={isNewAddon?editingAddOn.name:editingAddOn.displayName??displayAddOnName(editingAddOn.name)} onChange={event=>setEditingAddOn({...editingAddOn,...(isNewAddon?{name:event.target.value}:{displayName:event.target.value})})}/></label>
          <label className="text-sm font-bold">Group<select disabled={!isNewAddon} className="admin-input mt-1" value={editingAddOn.group} onChange={event=>setEditingAddOn({...editingAddOn,group:event.target.value as GlobalAddOnGroup})}>{ADD_ON_GROUPS.map(value=><option key={value}>{value}</option>)}</select></label>
          <label className="text-sm font-bold">Base price (€)<input className="admin-input mt-1" type="number" min="0" step="0.01" placeholder="Pending" value={editingAddOn.price??""} onChange={event=>{setPriceEdited(true);setEditingAddOn({...editingAddOn,price:event.target.value===""?null:Number(event.target.value)});}}/></label></div>
          <div className="mt-4 space-y-2 border-t pt-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold">Additional portion sizes</h3><button type="button" className={button} onClick={()=>{setSizesEdited(true);setEditingAddOn({...editingAddOn,sizes:[...(editingAddOn.sizes??[]),{label:"",price:null,available:true}]});}}>+ Add size</button></div>
          {(editingAddOn.sizes??[]).map((size,index)=><div key={index} className="grid grid-cols-2 sm:grid-cols-[1fr_100px_auto_auto] items-center gap-2"><input required aria-label="Size label" placeholder="Large" className="admin-input" value={size.label} onChange={event=>{setSizesEdited(true);setEditingAddOn({...editingAddOn,sizes:editingAddOn.sizes!.map((entry,i)=>i===index?{...entry,label:event.target.value}:entry)});}}/><input aria-label="Size price" type="number" min="0" step="0.01" placeholder="Pending" className="admin-input" value={size.price??""} onChange={event=>{setSizesEdited(true);setEditingAddOn({...editingAddOn,sizes:editingAddOn.sizes!.map((entry,i)=>i===index?{...entry,price:event.target.value===""?null:Number(event.target.value)}:entry)});}}/><label className="text-xs"><input type="checkbox" checked={size.available} onChange={event=>{setSizesEdited(true);setEditingAddOn({...editingAddOn,sizes:editingAddOn.sizes!.map((entry,i)=>i===index?{...entry,available:event.target.checked}:entry)});}}/> Available</label><button type="button" className={button} aria-label="Remove size" onClick={()=>{setSizesEdited(true);setEditingAddOn({...editingAddOn,sizes:editingAddOn.sizes!.filter((_,i)=>i!==index)});}}><Trash2 size={15}/></button></div>)}
          </div>
          <label className="mt-3 flex gap-2 text-sm font-bold"><input type="checkbox" checked={editingAddOn.available} onChange={event=>setEditingAddOn({...editingAddOn,available:event.target.checked})}/> Available</label>
          <div className="mt-4 flex gap-2"><button className={primary} disabled={!ready||busy}>Save Changes</button><button type="button" className={button} onClick={()=>setEditingAddOn(null)}>Cancel</button></div></form>}
        <div className="mt-3 divide-y">{families.filter(row=>row.label.toLowerCase().includes(search.toLowerCase())||row.items.some(item=>(item.displayName??displayAddOnName(item.name)).toLowerCase().includes(search.toLowerCase()))).map(row=><div key={row.id} data-sort-id={row.id} className={`flex items-start gap-2 py-3 ${drag.rowProps(row.id).className}`}>
          {drag.handle(row.id,row.label)}<div className="min-w-0 flex-1">
          {row.items.length>1&&<div className="mb-2 flex flex-wrap items-center justify-between gap-2"><strong>{row.label}</strong><button type="button" disabled={!ready||busy||!!editingAddOn} className={button} onClick={()=>toggleFamily(row.items,!row.items.some(item=>item.available))}>{row.items.some(item=>item.available)?"Make all sizes unavailable":"Make all sizes available"}</button></div>}
          {row.items.map(item=>{
          const key=addOnKey(item.group,item.name),global=config.addOns.some(entry=>addOnKey(entry.group,entry.name)===key);
          return <div key={key} className={`flex flex-wrap items-center gap-2 ${row.items.length>1?"rounded-lg border bg-[#FFF8EC] p-3 mb-1":""}`}><div className="min-w-0 flex-1"><p className="font-bold">{item.displayName??displayAddOnName(item.name)}</p><p className="text-xs text-[#321B29]/65">{global&&item.priceOverride!==false?"Global price":item.mixedPrices?"Existing prices vary — preserved; set global price":"Existing price"} · {item.price===null?"Pending":`€${item.price.toFixed(2)}`}</p>{item.sizes?.map(size=><p key={size.label} className="text-xs text-[#321B29]/65">{size.label} · {size.price===null?"Pending":`€${size.price.toFixed(2)}`}{!size.available?" · Unavailable":""}</p>)}</div>
          <button disabled={!ready||busy||!!editingAddOn} className={`rounded-full px-3 py-2 text-xs font-bold ${item.available?"bg-green-100 text-green-800":"bg-red-100 text-red-800"}`} onClick={()=>{saveAddOn({...item,sizes:config.addOns.find(entry=>addOnKey(entry.group,entry.name)===key)?.sizes,available:!item.available,priceOverride:global?item.priceOverride!==false:false});}}>{item.available?"Available":"Unavailable"}</button>
          <button disabled={!ready||busy||!!editingAddOn} className={button} onClick={()=>{setEditVersion(config.version);setAddingAddOn(false);setPriceEdited(false);setSizesEdited(false);setEditingAddOn(item);}}>Edit</button>
          <button disabled={!ready||busy||!!editingAddOn} className={button} aria-label={`Delete ${item.name}`} onClick={()=>{if(window.confirm(`Remove ${item.name} from all menus? Previous orders will keep their records.`))saveAddOn({...item,available:false,deleted:true});}}><Trash2 size={16}/></button></div>;
        })}</div></div>)}</div>
      </div>}
    </section>
  </main>;
}
