import { NextResponse } from "next/server";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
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
    const pageSize=100;
    let updated=0,skipped=0,lastId:string|undefined;
    // Pages are read exactly once, in a transaction, instead of first scanning
    // every record and then re-reading the same documents for each batch.
    while(true){
      let query=adminDb.collection("menuItems").orderBy(FieldPath.documentId()).limit(pageSize);
      if(lastId)query=query.startAfter(lastId);
      const result = await adminDb.runTransaction(async tx=>{
        const {docs}=await tx.get(query);let count=0,unpriced=0;
        for(const doc of docs){
          const data=doc.data();if(!data || data.archived || isHiddenMenuRecord(doc.id,data.category))continue;
          if(category && !matchesMenuCategory(projectMenuClassification(doc.id,data),category))continue;
          const priced=Array.isArray(data.sizes)&&data.sizes.length>0&&data.sizes.some((size:{price?:number})=>!!size&&typeof size.price==="number"&&Number.isFinite(size.price)&&size.price>0);
          if(available && !priced){unpriced++;if(data.available===true){tx.update(doc.ref,{available:false,updatedAt:FieldValue.serverTimestamp()});count++;}continue;}
          if(data.available===available && (!available||data.pricePending!==true))continue;
          tx.update(doc.ref,{available,...(available?{pricePending:false}:{}),updatedAt:FieldValue.serverTimestamp()});count++;
        }
        return {count,unpriced,nextId:docs.at(-1)?.id,readCount:docs.length};
      });
      updated+=result.count;skipped+=result.unpriced;
      if(result.readCount<pageSize||!result.nextId)break;
      lastId=result.nextId;
    }
    return NextResponse.json({updated,skipped});
  } catch (error) {return databaseFailureResponse(error,"Bulk update could not finish. Refresh the menu before trying again.");}
}
