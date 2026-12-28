import { NextResponse } from "next/server";
import { unstable_cache, revalidateTag } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { requireAdminPermission } from "@/lib/server/requireAdmin";
import { adminFailureResponse, databaseFailureResponse } from "@/lib/server/adminErrors";
import { isFirestoreQuotaError, firebaseErrorCode, FIRESTORE_QUOTA_RETRY_SECONDS } from "@/lib/firebase/errors";
import { addOnNameStructure, defaultMenuOperations, validateMenuOperations, validateAddOnDisplayNames } from "@/data/menuOperations";
import { catalogueFromMenuSnapshot, loadMenuConfiguration, loadMenuOperations } from "@/lib/server/menuOperations";

const document = () => adminDb.collection("settings").doc("menuOperations");
const legacyTag = "public-menu-operations-legacy";
// Keep older open tabs compatible while eliminating their per-request full-menu scan.
const cachedLegacyOperations = unstable_cache(loadMenuOperations, ["menu-operations-legacy-v2"], { tags: [legacyTag], revalidate: 300 });
let quotaRetryAt = 0;
let settingsRequest: ReturnType<typeof loadMenuConfiguration> | undefined;
let legacyRequest: ReturnType<typeof loadMenuOperations> | undefined;
function coalescedLoad(settingsOnly: boolean) {
  if (settingsOnly) {
    settingsRequest ??= loadMenuConfiguration().finally(() => { settingsRequest = undefined; });
    return settingsRequest;
  }
  legacyRequest ??= cachedLegacyOperations().finally(() => { legacyRequest = undefined; });
  return legacyRequest;
}
function quotaFailure(error: unknown) {
  if (isFirestoreQuotaError(error)) quotaRetryAt = Date.now() + FIRESTORE_QUOTA_RETRY_SECONDS * 1000;
  return databaseFailureResponse(error, "Could not load the latest menu settings. Please retry shortly.");
}

export async function GET(request: Request) {
  if (Date.now() < quotaRetryAt) return databaseFailureResponse({code:"resource-exhausted"});
  try {
    const settingsOnly = new URL(request.url).searchParams.get("settingsOnly") === "1";
    const config = await coalescedLoad(settingsOnly);
    return NextResponse.json(config, {headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    return quotaFailure(error);
  }
}
export async function PATCH(request: Request) {
  try { await requireAdminPermission(request,"manageMenu"); } catch (error) {
    return adminFailureResponse(error,"Menu management permission required.");
  }
  try {
    const next = validateMenuOperations(await request.json());
    const settingsOnly = new URL(request.url).searchParams.get("settingsOnly") === "1";
    const saved = await adminDb.runTransaction(async transaction => {
      const snapshot = await transaction.get(document());
      const current = snapshot.exists ? validateMenuOperations(snapshot.data()) : defaultMenuOperations;
      if (next.version !== current.version) throw Error("Settings changed elsewhere. Reload and try again.");
      // A normal reorder, price edit or availability change does not need
      // another catalogue read. New names/size labels still use current
      // authoritative documents inside the transaction, never client data.
      const catalogue = !settingsOnly || addOnNameStructure(current)!==addOnNameStructure(next)
        ? catalogueFromMenuSnapshot(await transaction.get(adminDb.collection("menuItems")))
        : undefined;
      if(catalogue) validateAddOnDisplayNames({...next,catalogue});
      for (const category of current.categories.filter(category => !next.categories.some(entry => entry.id === category.id))) {
        const assigned = await transaction.get(adminDb.collection("menuItems").where("category","==",category.id).limit(1));
        if (!assigned.empty) throw Error("Reassign all foods in this category before deleting it.");
      }
      // Do not issue two writes (nor bump revision) for an identical save.
      if(JSON.stringify(validateMenuOperations(current))===JSON.stringify(next))
        return {...current,...(catalogue?{catalogue}:{})};
      const updated = {...next,version:next.version+1};
      transaction.set(document(),updated);
      transaction.set(adminDb.collection("settings").doc("public"),{menuOperationsRevision:updated.version},{merge:true});
      return {...updated,...(catalogue?{catalogue}:{})};
    });
    quotaRetryAt=0;
    // The write is already committed; a cache failure must not report save failure.
    try { revalidateTag(legacyTag,{expire:0}); } catch { console.warn("Could not invalidate legacy menu cache."); }
    return NextResponse.json(saved,{headers:{"Cache-Control":"no-store"}});
  } catch (error) {
    if (firebaseErrorCode(error) || isFirestoreQuotaError(error)) return quotaFailure(error);
    const message = error instanceof Error ? error.message : "Unable to save menu settings.";
    return NextResponse.json({error:message},{status:message.startsWith("Settings changed elsewhere")?409:400});
  }
}
