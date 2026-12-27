"use client";
import { dateRange,money,restaurantDate,salesSummary,type Period,type FinancialRecord } from "@/lib/orderFinance";

export type SalesFilter={period:Period;start:string;end:string;payment:string;method:string;status:string};
export const initialSalesFilter=():SalesFilter=>({period:"daily",...dateRange("daily"),payment:"all",method:"all",status:"all"});
export default function SalesOverview({records,filter,setFilter}:{records:FinancialRecord[];filter:SalesFilter;setFilter:(filter:SalesFilter)=>void}){
 const report=salesSummary(records,filter.start,filter.end);
 const cards=[["Total sales",money(report.sales)],["Refunds",money(report.refunds)],["VAT recorded",money(report.vat)],["Delivery charges",money(report.delivery)],["Net receipts",money(report.net)],["Completed orders",report.completed],["Cancelled orders",report.cancelled],["Pending orders",report.pending]];
 return <section className="rounded-2xl border border-[#321B29]/10 bg-white p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-[var(--font-cormorant)] text-3xl font-bold">Sales overview</h2>
   <div className="flex flex-wrap gap-1.5">{(["daily","weekly","monthly","custom"] as const).map(period=><button key={period} aria-pressed={filter.period===period} type="button" className={`rounded-full px-3 py-2 text-xs font-bold capitalize ${filter.period===period?"bg-[#321B29] text-white":"border bg-[#FFF8EC]"}`} onClick={()=>setFilter({...filter,period,...(period==="custom"?{}:dateRange(period))})}>{period}</button>)}</div></div>
   <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
     <label className="text-xs font-bold">From<input className="admin-input mt-1" type="date" value={filter.start} max={filter.end} onChange={event=>setFilter({...filter,period:"custom",start:event.target.value})}/></label>
     <label className="text-xs font-bold">To<input className="admin-input mt-1" type="date" value={filter.end} min={filter.start} max={restaurantDate()} onChange={event=>setFilter({...filter,period:"custom",end:event.target.value})}/></label>
     <label className="text-xs font-bold">Payment<select className="admin-input mt-1" value={filter.payment} onChange={event=>setFilter({...filter,payment:event.target.value})}><option value="all">All payments</option><option value="paid">Paid (incl. refunds)</option><option value="pending">Pending / unrecorded</option><option value="cancelled">Cancelled / No Payment</option><option value="refunded">Refunded</option></select></label>
     <label className="text-xs font-bold">Method<select className="admin-input mt-1" value={filter.method} onChange={event=>setFilter({...filter,method:event.target.value})}><option value="all">All methods</option><option value="cash">Cash</option><option value="card">Card</option><option value="transfer">Transfer</option></select></label>
     <label className="text-xs font-bold">Order status<select className="admin-input mt-1" value={filter.status} onChange={event=>setFilter({...filter,status:event.target.value})}><option value="all">All statuses</option><option value="completed">Completed</option><option value="cancelled">Cancelled / declined</option><option value="pending">Pending / in progress</option></select></label>
   </div>
   <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{cards.map(([label,value])=><div key={label} className="rounded-xl border bg-[#FFF8EC] p-3"><p className="text-xs font-bold text-[#321B29]/60">{label}</p><p className="mt-1 text-xl font-extrabold tabular-nums text-[#321B29]">{value}</p></div>)}</div>
   <p className="mt-3 text-xs text-[#321B29]/65">Europe/Tallinn dates. Sales, delivery and recorded VAT use payment dates; refunds use refund dates. Order counts use creation dates. VAT is gross recorded receipt VAT, before refund adjustments.</p>
   {(report.unknownVat>0||report.unrecorded>0)&&<p className="mt-1 text-xs font-bold text-amber-800">{report.unknownVat} paid record(s) missing VAT · {report.unrecorded} record(s) without payment details in this period.</p>}
   {filter.period!=="daily"&&report.days.length>0&&<div className="mt-4 border-t pt-3"><h3 className="text-sm font-bold">Sales by payment date</h3>{report.days.map(day=><div key={day.date} className="mt-2 flex items-center gap-3 text-xs font-bold"><span className="w-24 shrink-0">{day.date}</span><div className="h-4 flex-1 rounded bg-[#FFF8EC]"><div className="h-4 rounded bg-[#D89A27]" style={{width:`${Math.max(1,day.amount/Math.max(...report.days.map(item=>item.amount),1)*100)}%`}}/></div><span className="w-24 text-right">{money(day.amount)}</span></div>)}</div>}
 </section>;
}
