import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { requireAdminPermission } from "@/lib/server/requireAdmin";
import { defaultMenuOperations, validateMenuOperations, validateAddOnDisplayNames } from "@/data/menuOperations";

import { loadMenuOperations } from "@/lib/server/menuOperations";

const document = () => adminDb.collection("settings").doc("menuOperations");
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return NextResponse.json(await loadMenuOperations(), {headers:{"Cache-Control":"no-store"}});
  } catch {
    return NextResponse.json({error:"Unable to load menu settings."},{status:503});
  }
}
export async function PATCH(request: Request) {
  try { await requireAdminPermission(request,"manageMenu"); } catch {
    return NextResponse.json({error:"Menu management permission required."},{status:403});
  }
  try {
    const next = validateMenuOperations(await request.json());
    const {catalogue}=await loadMenuOperations();
    validateAddOnDisplayNames({...next,catalogue});
    const saved = await adminDb.runTransaction(async transaction => {
      const snapshot = await transaction.get(document());
      const current = snapshot.exists ? validateMenuOperations(snapshot.data()) : defaultMenuOperations;
      if (next.version !== current.version) throw Error("Settings changed elsewhere. Reload and try again.");
      for (const category of current.categories.filter(category => !next.categories.some(entry => entry.id === category.id))) {
        const assigned = await transaction.get(adminDb.collection("menuItems").where("category","==",category.id).limit(1));
        if (!assigned.empty) throw Error("Reassign all foods in this category before deleting it.");
      }
      const updated = {...next,version:next.version+1};
      transaction.set(document(),updated);
      transaction.set(adminDb.collection("settings").doc("public"),{menuOperationsRevision:updated.version},{merge:true});
      return updated;
    });
    return NextResponse.json({...saved,catalogue},{headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    return NextResponse.json({error:error instanceof Error ? error.message : "Unable to save menu settings."},{status:400});
  }
}
