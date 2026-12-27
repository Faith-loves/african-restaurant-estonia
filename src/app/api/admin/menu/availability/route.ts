import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { adminFailureResponse, databaseFailureResponse } from "@/lib/server/adminErrors";
import { requireAdminPermission } from "@/lib/server/requireAdmin";
import { projectMenuClassification, matchesMenuCategory } from "@/data/menuCategories";
import { isHiddenMenuRecord } from "@/data/menuData";
export async function POST(request:Request) {
  try {await requireAdminPermission(request,"manageMenu");} catch (error) {return adminFailureResponse(error,"Menu management permission required.");}
  try {
    const {available,category} = await request.json();
    if (typeof available !== "boolean" || (category !== undefined && typeof category !== "string")) return NextResponse.json({error:"Invalid availability update."},{status:400});
    const records = await adminDb.collection("menuItems").get();
    let updated=0,skipped=0;
    for(let offset=0;offset<records.docs.length;offset+=100){
      const refs=records.docs.slice(offset,offset+100).map(record=>record.ref);
      const result = await adminDb.runTransaction(async tx=>{
        const docs=await tx.getAll(...refs);let count=0,unpriced=0;
        for(const doc of docs){
          const data=doc.data();if(!data || data.archived || isHiddenMenuRecord(doc.id,data.category))continue;
          if(category && !matchesMenuCategory(projectMenuClassification(doc.id,data),category))continue;
          const priced=Array.isArray(data.sizes)&&data.sizes.length>0&&data.sizes.some((size:{price?:number})=>!!size&&typeof size.price==="number"&&Number.isFinite(size.price)&&size.price>0);
          if(available && !priced){unpriced++;if(data.available===true){tx.update(doc.ref,{available:false,updatedAt:FieldValue.serverTimestamp()});count++;}continue;}
          if(data.available===available && (!available||data.pricePending!==true))continue;
          tx.update(doc.ref,{available,...(available?{pricePending:false}:{}),updatedAt:FieldValue.serverTimestamp()});count++;
        }
        return {count,unpriced};
      });
      updated+=result.count;skipped+=result.unpriced;
    }
    return NextResponse.json({updated,skipped});
  } catch (error) {return databaseFailureResponse(error,"Bulk update could not finish. Refresh the menu before trying again.");}
}
