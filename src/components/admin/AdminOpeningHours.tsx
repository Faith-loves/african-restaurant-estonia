"use client";
import { useEffect,useState } from "react";
import { doc,onSnapshot,runTransaction } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { defaultOpeningHours, noticeLocations,readOpeningHours,validateOpeningHours,tallinnTime,type OpeningHours,type HoursException } from "@/data/openingHours";
const btn="rounded-xl border px-3 py-2 text-sm font-bold";
export default function AdminOpeningHours(){
 const [draft,setDraft]=useState<OpeningHours|null>(null);
 const [saved,setSaved]=useState<{hours:OpeningHours;version:number}|null>(null);
 const [baseVersion,setBaseVersion]=useState(0);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 useEffect(()=>onSnapshot(doc(db,"settings","public"),{includeMetadataChanges:true},snapshot=>{
  if(snapshot.metadata.fromCache)return;
  const data=snapshot.data();
  setSaved({hours:readOpeningHours(data?.openingHours),version:typeof data?.hoursVersion==="number"?data.hoursVersion:0});
 },()=>setNotice("Unable to load opening hours.")),[]);
 const value=draft??saved?.hours??defaultOpeningHours;
 function edit(next:OpeningHours){if(!draft)setBaseVersion(saved?.version??0);setDraft(next);setNotice("");}
 function editException(index:number,change:Partial<HoursException>){edit({...value,exceptions:value.exceptions.map((item,i)=>i===index?{...item,...change}:item)});}
 async function save(){
  if(!saved||!draft||busy)return;
  setBusy(true);setNotice("");
  try{
   const validated=validateOpeningHours(draft);
   const ref=doc(db,"settings","public");
   await runTransaction(db,async tx=>{const snapshot=await tx.get(ref);const version=snapshot.data()?.hoursVersion??0;if(version!==baseVersion)throw Error("Opening hours changed in another session. Cancel and reload before saving.");tx.set(ref,{openingHours:validated,hoursVersion:version+1},{merge:true});});
   setSaved({hours:validated,version:baseVersion+1});setDraft(null);setNotice("Opening hours saved.");
  }catch(error){setNotice(error instanceof Error?error.message:"Unable to save opening hours.");}finally{setBusy(false);}
 }
 function add(kind:HoursException["kind"]){edit({...value,exceptions:[...value.exceptions,{id:crypto.randomUUID(),date:tallinnTime().date,title:"",kind,open:kind==="break"?"14:00":"09:00",close:kind==="break"?"15:00":"23:00",closed:false,locations:[...noticeLocations]}]});}
 return <section className="mt-7 rounded-2xl border bg-white p-5 sm:p-7 text-[#321B29]">
  <h2 className="font-[var(--font-cormorant)] text-3xl font-bold">Opening hours</h2><p className="mt-1 text-sm text-[#321B29]/65">Tallinn local time. Regular hours appear in the contact page and footer.</p>
  <fieldset disabled={!saved||busy} className="mt-4 space-y-2">
   {value.week.map((day,index)=><div key={day.day} className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_auto] items-center gap-2"><label className="text-sm font-bold">{day.day}</label><input aria-label={`${day.day} opening time`} type="time" className="admin-input" disabled={day.closed} value={day.open} onChange={event=>edit({...value,week:value.week.map((entry,i)=>i===index?{...entry,open:event.target.value}:entry)})}/><input aria-label={`${day.day} closing time`} type="time" className="admin-input" disabled={day.closed} value={day.close} onChange={event=>edit({...value,week:value.week.map((entry,i)=>i===index?{...entry,close:event.target.value}:entry)})}/><label className="text-xs"><input type="checkbox" checked={day.closed} onChange={event=>edit({...value,week:value.week.map((entry,i)=>i===index?{...entry,closed:event.target.checked}:entry)})}/> Closed</label></div>)}
   <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4"><h3 className="mr-auto font-bold">Holiday hours &amp; service breaks</h3><button className={btn} onClick={()=>add("holiday")}>+ Holiday hours</button><button className={btn} onClick={()=>add("break")}>+ Break time</button></div>
   {value.exceptions.map((entry,index)=><div key={entry.id} className="space-y-3 rounded-xl border bg-[#FFF8EC] p-3">
    <div className="flex items-center justify-between"><strong>{entry.kind==="break"?"Service break":"Special holiday hours"}</strong><button className={btn} onClick={()=>edit({...value,exceptions:value.exceptions.filter(item=>item.id!==entry.id)})}>Remove</button></div>
    <div className="grid gap-2 sm:grid-cols-2"><label className="text-xs font-bold">Date<input type="date" className="admin-input mt-1" value={entry.date} onChange={event=>editException(index,{date:event.target.value})}/></label><label className="text-xs font-bold">Announcement title<input maxLength={150} className="admin-input mt-1" placeholder="Christmas hours" value={entry.title} onChange={event=>editException(index,{title:event.target.value})}/></label></div>
    {entry.kind==="holiday"&&<label className="text-sm"><input type="checkbox" checked={entry.closed} onChange={event=>editException(index,{closed:event.target.checked})}/> Closed all day</label>}
    {!entry.closed&&<div className="grid grid-cols-2 gap-2"><label className="text-xs font-bold">{entry.kind==="break"?"Break starts":"Opens"}<input type="time" className="admin-input mt-1" value={entry.open} onChange={event=>editException(index,{open:event.target.value})}/></label><label className="text-xs font-bold">{entry.kind==="break"?"Break ends":"Closes"}<input type="time" className="admin-input mt-1" value={entry.close} onChange={event=>editException(index,{close:event.target.value})}/></label></div>}
    <div className="flex flex-wrap gap-3"><span className="text-xs font-bold">Show in:</span>{noticeLocations.map(location=><label key={location} className="text-xs capitalize"><input type="checkbox" checked={entry.locations.includes(location)} onChange={event=>editException(index,{locations:event.target.checked?[...entry.locations,location]:entry.locations.filter(item=>item!==location)})}/> {location==="home"?"Home banner":location}</label>)}</div>
   </div>)}
  </fieldset>
  <div className="mt-4 flex gap-2"><button disabled={!draft||busy||!saved} className="rounded-xl bg-[#321B29] px-4 py-3 text-sm font-bold text-white disabled:opacity-50" onClick={()=>void save()}>{busy?"Saving…":"Save Opening Hours"}</button>{draft&&<button className={btn} onClick={()=>setDraft(null)}>Cancel</button>}</div>
  {notice&&<p role="status" className="mt-2 text-sm font-bold">{notice}</p>}
 </section>;
}
