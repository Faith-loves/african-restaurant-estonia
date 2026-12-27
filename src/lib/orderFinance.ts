export type PaymentMethod = "cash" | "transfer" | "card";
export type Finance = {
  paymentStatus: "pending" | "paid" | "cancelled";
  method: PaymentMethod | null;
  paymentDate: string | null;
  baseAmount: number | null;
  deliveryCharge: number;
  vatAmount: number | null;
  refunds: Array<{date:string;amount:number}>;
};
export type FinancialRecord = {
  id: string; status: string; createdAt?: unknown; subtotal?: number;
  deliveryCharge?: number | null; finance?: Finance; currency?: string;
};
const cents=(value:number)=>Math.round(value*100);
export const money=(value:number)=>`€${value.toFixed(2)}`;
export const totalAmount=(finance:Finance)=>((finance.baseAmount===null?0:cents(finance.baseAmount))+cents(finance.deliveryCharge))/100;
export const refundsTotal=(finance:Finance)=>finance.refunds.reduce((sum,refund)=>sum+cents(refund.amount),0)/100;
export function effectivePaymentStatus(record:Pick<FinancialRecord,"finance"|"status">):Finance["paymentStatus"]{
  if(record.finance?.paymentStatus==="paid")return "paid";
  if(["cancelled","declined"].includes(record.status)||record.finance?.paymentStatus==="cancelled")return "cancelled";
  return "pending";
}
export function paymentLabel(finance?:Finance,status=""){
  if(effectivePaymentStatus({finance,status})==="cancelled")return "Cancelled / No Payment";
  if(finance?.paymentStatus!=="paid")return "Pending payment";
  const refunds=refundsTotal(finance);
  return refunds>=totalAmount(finance)&&refunds>0?"Refunded":refunds>0?"Partially refunded":"Paid";
}
export function restaurantDate(date=new Date()){
  const pieces=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Tallinn",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
  return ["year","month","day"].map(part=>pieces.find(piece=>piece.type===part)?.value).join("-");
}
function validDate(value:unknown):value is string{
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value&&value<=restaurantDate();
}
function validMoney(value:unknown):value is number{
  return typeof value==="number"&&Number.isFinite(value)&&value>=0&&value<=1000000&&Math.abs(value*100-Math.round(value*100))<0.00001;
}
export function defaultFinance(record:FinancialRecord):Finance{
  const finance=record.finance??{paymentStatus:"pending",method:null,paymentDate:null,baseAmount:typeof record.subtotal==="number"?record.subtotal:null,deliveryCharge:record.deliveryCharge??0,vatAmount:null,refunds:[]};
  return effectivePaymentStatus(record)==="cancelled"?{...finance,paymentStatus:"cancelled",method:null,paymentDate:null,refunds:[]}:finance;
}
export function validateFinance(value:unknown,foodSubtotal?:number):Finance{
  if(!value||typeof value!=="object")throw Error("Invalid payment details.");
  const input=value as Finance;
  const baseAmount=foodSubtotal??input.baseAmount;
  if(baseAmount!==null&&!validMoney(baseAmount))throw Error("Enter a valid food or service amount.");
  if(!validMoney(input.deliveryCharge))throw Error("Enter a valid delivery charge.");
  if(!["paid","pending","cancelled"].includes(input.paymentStatus))throw Error("Select a valid payment status.");
  if(input.method!==null&&!["cash","transfer","card"].includes(input.method))throw Error("Select a valid payment method.");
  const paid=input.paymentStatus==="paid";
  if(paid&&(baseAmount===null||!input.method||!validDate(input.paymentDate)))throw Error("Paid orders require an amount, payment method and valid payment date.");
  if(input.vatAmount!==null&&!validMoney(input.vatAmount))throw Error("Enter a valid VAT amount or leave it blank.");
  if(!Array.isArray(input.refunds)||input.refunds.length>100||(!paid&&input.refunds.length))throw Error("Refunds require a recorded payment.");
  const refundList=input.refunds.map(refund=>{
    if(!refund||!validDate(refund.date)||!validMoney(refund.amount)||refund.amount<=0||refund.date<(input.paymentDate??""))throw Error("Each refund requires an amount and date on or after payment.");
    return {date:refund.date,amount:refund.amount};
  });
  const finance:Finance={paymentStatus:input.paymentStatus,method:input.paymentStatus==="cancelled"?null:input.method,paymentDate:paid?input.paymentDate:null,baseAmount,deliveryCharge:input.deliveryCharge,vatAmount:input.vatAmount,refunds:refundList};
  if(refundsTotal(finance)>totalAmount(finance))throw Error("Refunds cannot exceed the amount paid.");
  if(finance.vatAmount!==null&&(finance.baseAmount===null||finance.vatAmount>totalAmount(finance)))throw Error("VAT cannot exceed the total amount.");
  return finance;
}
export type Period="daily"|"weekly"|"monthly"|"custom";
export function dateRange(period:Period, day=restaurantDate()){
  const start=new Date(day+"T00:00:00Z"), end=new Date(start);
  if(period==="weekly"){start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);end.setTime(start.getTime());end.setUTCDate(end.getUTCDate()+6);}
  if(period==="monthly"){start.setUTCDate(1);end.setUTCMonth(end.getUTCMonth()+1,0);}
  return {start:start.toISOString().slice(0,10),end:end.toISOString().slice(0,10)};
}
export function recordDate(value:unknown){
  if(!value)return "";
  const date=typeof value==="object"&&"toDate" in value&&typeof value.toDate==="function"?value.toDate():new Date(value as string|number);
  return date instanceof Date&&Number.isFinite(date.getTime())?restaurantDate(date):"";
}
export const within=(date:string,start:string,end:string)=>!!date && date>=start && date<=end;
export function salesSummary(records:FinancialRecord[],start:string,end:string){
  let sales=0,refunds=0,vat=0,delivery=0,unknownVat=0,completed=0,cancelled=0,pending=0,unrecorded=0;
  const days=new Map<string,number>();
  for(const record of records){
    const created=recordDate(record.createdAt),finance=record.finance;
    if(within(created,start,end)){
      if(record.status==="completed")completed++;else if(["cancelled","declined"].includes(record.status))cancelled++;else pending++;
      if(!finance)unrecorded++;
    }
    // All amounts are recorded EUR payments, not an estimate from order status.
    if(record.currency&&record.currency!=="EUR"||finance?.paymentStatus!=="paid")continue;
    if(finance.paymentDate&&within(finance.paymentDate,start,end)){
      const amount=cents(totalAmount(finance));sales+=amount;delivery+=cents(finance.deliveryCharge);
      days.set(finance.paymentDate,(days.get(finance.paymentDate)??0)+amount);
      if(finance.vatAmount===null)unknownVat++;else vat+=cents(finance.vatAmount);
    }
    for(const refund of finance.refunds)if(within(refund.date,start,end)) refunds+=cents(refund.amount);
  }
  return {sales:sales/100,refunds:refunds/100,vat:vat/100,delivery:delivery/100,net:(sales-refunds)/100,unknownVat,completed,cancelled,pending,unrecorded,days:[...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,amount])=>({date,amount:amount/100}))};
}
