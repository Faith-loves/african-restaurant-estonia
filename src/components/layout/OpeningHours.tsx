"use client";
import { useEffect,useState } from "react";
import { usePublicSettings } from "@/context/PublicSettingsContext";
import { hoursNotices,weeklyHoursLines,type NoticeLocation } from "@/data/openingHours";
export function OpeningHours({location}:{location:NoticeLocation}){
 const {openingHours}=usePublicSettings();
 const [now,setNow]=useState<Date|null>(null);
 useEffect(()=>{const update=()=>setNow(new Date());const first=window.setTimeout(update,0);const timer=window.setInterval(update,30000);return()=>{window.clearTimeout(first);window.clearInterval(timer);};},[]);
 const notices=now?hoursNotices(openingHours,location,now):[];
 const regular=location==="contact"||location==="footer";
 if(!regular&&!notices.length)return null;
 if(!regular)return <div role="status" className={location==="home"?"bg-[#FFF8EC] border-b border-[#D89A27]/40 px-5 py-3 text-center text-sm font-bold text-[#321B29]":"bg-[#D89A27] px-4 py-2 text-center text-xs font-bold text-[#321B29]"}>{notices.map(notice=><p key={notice}>{notice}</p>)}</div>;
 return <div className={location==="contact"?"rounded-2xl border border-[#321B29]/10 bg-white p-5 text-[#321B29]":"mt-5 text-white/70"}><h3 className="font-bold text-sm">Opening Hours</h3><div className="mt-2 space-y-1 text-sm">{weeklyHoursLines(openingHours).map(line=><p key={line}>{line}</p>)}</div>{notices.length>0&&<div className="mt-3 border-t border-current/20 pt-2 text-sm font-semibold">{notices.map(notice=><p key={notice}>{notice}</p>)}</div>}</div>;
}
