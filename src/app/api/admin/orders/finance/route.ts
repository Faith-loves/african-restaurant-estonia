import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { adminFailureResponse, databaseFailureResponse } from "@/lib/server/adminErrors";
import { firebaseErrorCode, isFirestoreQuotaError } from "@/lib/firebase/errors";
import { requireAdminPermission } from "@/lib/server/requireAdmin";
import { validateFinance,totalAmount } from "@/lib/orderFinance";
export async function POST(request:Request){
  let body;
  try{body=await request.json();}catch{return NextResponse.json({error:"Invalid payment details."},{status:400});}
  if(!body||!["orders","cateringRequests"].includes(body.collection)||typeof body.id!=="string"||!body.id||body.id.includes("/")||body.id.length>200)return NextResponse.json({error:"Invalid order."},{status:400});
  let actor: string;
  try{actor=(await requireAdminPermission(request,body.collection==="orders"?"manageOrders":"manageCatering")).decodedToken.uid;}catch(error){return adminFailureResponse(error,"Order payment management permission required.");}
  try{
    const ref=adminDb.collection(body.collection).doc(body.id);
    const finance=await adminDb.runTransaction(async tx=>{
      const doc=await tx.get(ref),data=doc.data();
      if(!data)throw Error("Order does not exist.");
      if(body.collection==="orders"&&(typeof data.subtotal!=="number"||!Number.isFinite(data.subtotal)))throw Error("The saved food subtotal is unavailable.");
      // Prevent stale forms from overwriting a payment saved in another browser.
      if(JSON.stringify(data.finance??null)!==JSON.stringify(body.previous??null)) {
        // Firestore map order may differ; compare stable canonical JSON instead.
        const stable=(value:unknown):string=>value===null||typeof value!=="object"?JSON.stringify(value):Array.isArray(value)?JSON.stringify(value.map(stable)):JSON.stringify(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)]));
        if(stable(data.finance??null)!==stable(body.previous??null))throw Error("Payment details changed. Reopen the order before editing.");
      }
      if(data.finance?.paymentStatus==="paid"&&(body.finance?.paymentStatus==="cancelled"||(["cancelled","declined"].includes(data.status)&&body.finance?.paymentStatus!=="paid")))throw Error("Keep the recorded payment and record any refund for this cancelled order.");
      if(["cancelled","declined"].includes(data.status)&&body.finance?.paymentStatus==="pending")throw Error("Select Cancelled / No Payment or record an actual payment.");
      const finance=validateFinance(body.finance,body.collection==="orders"?data.subtotal:undefined);
      tx.set(ref.collection("financeHistory").doc(),{previous:data.finance??null,next:finance,changedBy:actor,changedAt:FieldValue.serverTimestamp()});
      tx.update(ref,{finance,...(body.collection==="orders"?{deliveryCharge:finance.deliveryCharge,total:totalAmount(finance)}:{}),updatedAt:FieldValue.serverTimestamp()});
      return finance;
    });
    return NextResponse.json({finance});
  }catch(error){if(firebaseErrorCode(error)||isFirestoreQuotaError(error))return databaseFailureResponse(error);return NextResponse.json({error:error instanceof Error?error.message:"Payment details could not be saved."},{status:400});}
}
