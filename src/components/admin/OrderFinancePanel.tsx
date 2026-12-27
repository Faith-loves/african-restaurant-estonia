"use client";
import { useState } from "react";
import { auth } from "@/lib/firebase/client";
import { defaultFinance, money, totalAmount, refundsTotal, paymentLabel, restaurantDate, type Finance, type FinancialRecord, type PaymentMethod } from "@/lib/orderFinance";

export default function OrderFinancePanel({record,collection}:{record:FinancialRecord;collection:"orders"|"cateringRequests"}){
  const [finance,setFinance]=useState<Finance>(()=>defaultFinance(record));
  const [previous,setPrevious]=useState(record.finance??null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const field="admin-input mt-1";
  const update=<K extends keyof Finance,>(key:K,value:Finance[K])=>setFinance(current=>({...current,[key]:value}));
  async function save(){
    if(busy)return;
    if(previous?.paymentStatus==="paid" && finance.paymentStatus!=="paid" && !window.confirm("Change this recorded payment to pending? This corrects the financial record and removes recorded refunds; it does not transfer money."))return;
    setBusy(true);setNotice("");
    try{
      const token=await auth.currentUser?.getIdToken();
      const response=await fetch("/api/admin/orders/finance",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({id:record.id,collection,finance,previous})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error??"Unable to save payment details.");
      setPrevious(result.finance);setFinance(result.finance);setNotice("Payment details saved.");
    }catch(error){setNotice(error instanceof Error?error.message:"Unable to save.");}
    finally{setBusy(false);}
  }
  return <section className="mt-5 rounded-2xl border border-[#321B29]/10 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-[var(--font-cormorant)] text-2xl font-bold">Payment &amp; delivery</h3><span className={`rounded-full px-3 py-1 text-xs font-bold ${finance.paymentStatus==="paid"?"bg-green-100 text-green-800":"bg-amber-100 text-amber-800"}`}>{paymentLabel(finance)}</span></div>
    <form className="mt-4 space-y-4" onSubmit={event=>{event.preventDefault();void save();}}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-bold">Payment status<select className={field} value={finance.paymentStatus} onChange={event=>{const status=event.target.value as Finance["paymentStatus"];const paid=status==="paid";setFinance(current=>({...current,paymentStatus:status,method:status==="cancelled"?null:current.method,paymentDate:paid?current.paymentDate??restaurantDate():null,refunds:paid?current.refunds:[]}));}}><option value="pending" disabled={["cancelled","declined"].includes(record.status)}>Pending payment</option><option value="paid">Paid</option><option value="cancelled" disabled={previous?.paymentStatus==="paid"}>Cancelled / No Payment</option></select></label>
        <label className="text-xs font-bold">Payment method<select required={finance.paymentStatus==="paid"} disabled={finance.paymentStatus==="cancelled"} className={field} value={finance.method??""} onChange={event=>update("method",(event.target.value||null) as PaymentMethod|null)}><option value="">Not recorded</option><option value="cash">Cash</option><option value="transfer">Transfer</option><option value="card">Card</option></select></label>
        {finance.paymentStatus==="paid"&&<label className="text-xs font-bold">Payment date<input required type="date" max={restaurantDate()} className={field} value={finance.paymentDate??""} onChange={event=>update("paymentDate",event.target.value||null)}/></label>}
        {collection==="cateringRequests"?<label className="text-xs font-bold">Agreed service amount (€)<input type="number" min="0" step="0.01" required={finance.paymentStatus==="paid"} className={field} value={finance.baseAmount??""} onChange={event=>update("baseAmount",event.target.value===""?null:Number(event.target.value))}/></label>:<div className="rounded-xl bg-[#FFF8EC] p-3"><p className="text-xs font-bold">Food subtotal</p><p className="mt-1 text-lg font-bold">{money(finance.baseAmount??0)}</p></div>}
        <label className="text-xs font-bold">Delivery charge (€)<input type="number" min="0" step="0.01" required className={field} value={finance.deliveryCharge} onChange={event=>update("deliveryCharge",Number(event.target.value))}/></label>
        <label className="text-xs font-bold">VAT included (€)<input type="number" min="0" step="0.01" className={field} placeholder="Not recorded" value={finance.vatAmount??""} onChange={event=>update("vatAmount",event.target.value===""?null:Number(event.target.value))}/></label>
      </div>
      <p className="text-xs text-[#321B29]/65">Record the actual VAT shown on the receipt. Leave unknown VAT blank; it is not estimated.</p>
      {finance.paymentStatus==="paid"&&<div className="rounded-xl border p-3">
        <div className="flex items-center justify-between"><h4 className="text-sm font-bold">Refunds</h4><button type="button" className="rounded-lg border px-3 py-2 text-xs font-bold" onClick={()=>update("refunds",[...finance.refunds,{date:restaurantDate(),amount:0}])}>+ Record refund</button></div>
        {finance.refunds.map((refund,index)=><div key={index} className="mt-2 grid grid-cols-[1fr_1fr_auto] items-end gap-2"><label className="text-xs font-bold">Date<input required type="date" min={finance.paymentDate??undefined} max={restaurantDate()} className={field} value={refund.date} onChange={event=>update("refunds",finance.refunds.map((item,i)=>i===index?{...item,date:event.target.value}:item))}/></label><label className="text-xs font-bold">Amount (€)<input required type="number" min="0.01" step="0.01" className={field} value={refund.amount||""} onChange={event=>update("refunds",finance.refunds.map((item,i)=>i===index?{...item,amount:Number(event.target.value)}:item))}/></label><button className="mb-1 rounded-lg border px-2 py-2 text-xs font-bold text-red-700" type="button" onClick={()=>update("refunds",finance.refunds.filter((_,i)=>i!==index))}>Remove</button></div>)}
        <p className="mt-2 text-xs text-[#321B29]/60">Records only; no payment or refund is processed by this website.</p></div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><div><p className="text-xs font-bold">Total including delivery</p><p className="text-xl font-extrabold">{finance.baseAmount===null?"Pending":money(totalAmount(finance))}</p>{refundsTotal(finance)>0&&<p className="text-xs">Refunded: {money(refundsTotal(finance))}</p>}</div><button type="submit" disabled={busy} className="rounded-xl bg-[#321B29] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy?"Saving…":"Save payment details"}</button></div>
      {notice&&<p role="status" className="text-sm font-bold">{notice}</p>}
    </form>
  </section>;
}
