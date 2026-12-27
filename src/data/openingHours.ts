export const weekdays=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"] as const;
export const noticeLocations=["footer","contact","home","announcement"] as const;
export type NoticeLocation=typeof noticeLocations[number];
export type DayHours={day:typeof weekdays[number];open:string;close:string;closed:boolean};
export type HoursException={id:string;date:string;title:string;kind:"holiday"|"break";open:string;close:string;closed:boolean;locations:NoticeLocation[]};
export type OpeningHours={week:DayHours[];exceptions:HoursException[]};
export const defaultOpeningHours:OpeningHours={week:weekdays.map(day=>({day,open:"09:00",close:"23:00",closed:false})),exceptions:[]};
const isTime=(value:unknown):value is string=>typeof value==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const validDate=(value:unknown):value is string=>{
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+"T00:00:00Z");return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
};
export function validateOpeningHours(value:unknown):OpeningHours {
 if(!value||typeof value!=="object")throw Error("Invalid opening hours.");
 const input=value as OpeningHours;
 if(!Array.isArray(input.week)||input.week.length!==7||!Array.isArray(input.exceptions)||input.exceptions.length>100)throw Error("Invalid opening hours.");
 const week=weekdays.map(day=>{
   const entry=input.week.find(entry=>entry?.day===day);
   if(!entry||typeof entry.closed!=="boolean"||!isTime(entry.open)||!isTime(entry.close)||(!entry.closed&&entry.open>=entry.close))throw Error(`Check opening and closing times for ${day}.`);
   return {day,open:entry.open,close:entry.close,closed:entry.closed};
 });
 const ids=new Set<string>(),holidays=new Set<string>();
 const exceptions=input.exceptions.map(entry=>{
   if(!entry||typeof entry.id!=="string"||!entry.id||ids.has(entry.id)||!validDate(entry.date)||typeof entry.title!=="string"||entry.title.length>150||!["holiday","break"].includes(entry.kind)||typeof entry.closed!=="boolean"||!isTime(entry.open)||!isTime(entry.close)||((entry.kind==="break"||!entry.closed)&&entry.open>=entry.close)||!Array.isArray(entry.locations)||entry.locations.some(location=>!noticeLocations.includes(location)))throw Error("Check the date, times and display locations of each special opening period.");
   ids.add(entry.id);
   if(entry.kind==="holiday"){if(holidays.has(entry.date))throw Error("Use one holiday schedule per date.");holidays.add(entry.date);}
   return {id:entry.id,date:entry.date,title:entry.title.trim(),kind:entry.kind,open:entry.open,close:entry.close,closed:entry.kind==="holiday"&&entry.closed,locations:[...new Set(entry.locations)]};
 });
 return {week,exceptions};
}
export function readOpeningHours(value:unknown):OpeningHours {
 try{return validateOpeningHours(value);}catch{return defaultOpeningHours;}
}
export function tallinnTime(now=new Date()){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Tallinn",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);
 const get=(key:string)=>parts.find(part=>part.type===key)?.value??"";
 return {date:`${get("year")}-${get("month")}-${get("day")}`,time:`${get("hour")}:${get("minute")}`};
}
export function hoursNotices(hours:OpeningHours,location:NoticeLocation,now=new Date()){
 const {date,time}=tallinnTime(now);
 return hours.exceptions.filter(entry=>entry.locations.includes(location)&&entry.date>=date&&(entry.kind!=="break"||entry.date!==date||time<entry.close))
 .sort((a,b)=>a.date.localeCompare(b.date)||a.open.localeCompare(b.open)).map(entry=>{
   const day=new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(entry.date+"T00:00:00Z"));
   const title=entry.title|| (entry.kind==="break"?"Service break":"Special holiday hours");
   return `${title} · ${day}: ${entry.kind==="break"?`Break ${entry.open}–${entry.close}`:entry.closed?"Closed":`${entry.open}–${entry.close}`}`;
 });
}
export function weeklyHoursLines(hours:OpeningHours){
 if(hours.week.every(day=>day.open===hours.week[0].open&&day.close===hours.week[0].close&&day.closed===hours.week[0].closed))return [`Monday–Sunday: ${hours.week[0].closed?"Closed":`${hours.week[0].open}–${hours.week[0].close}`}`];
 return hours.week.map(day=>`${day.day}: ${day.closed?"Closed":`${day.open}–${day.close}`}`);
}
