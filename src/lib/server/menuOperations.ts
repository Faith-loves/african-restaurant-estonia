import type { QuerySnapshot } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { defaultMenuOperations, discoverAddOnCatalogue, validateMenuOperations } from "@/data/menuOperations";
import { projectMenuClassification } from "@/data/menuCategories";
import { isHiddenMenuRecord } from "@/data/menuData";
import type { MenuItem } from "@/types/menu";

// Lightweight read for interactive clients. The live Firestore menu listener
// already has the food records necessary to derive the catalogue.
export async function loadMenuConfiguration() {
  const snapshot = await adminDb.collection("settings").doc("menuOperations").get();
  return snapshot.exists ? validateMenuOperations(snapshot.data()) : defaultMenuOperations;
}

// Checkout and explicit settings writes must validate against current saved
// data. Never use a stale cache to approve a customer's price or a mutation.
export async function loadMenuOperations() {
  const [config, menu] = await Promise.all([
    loadMenuConfiguration(),
    adminDb.collection("menuItems").get(),
  ]);
  return {...config,catalogue:catalogueFromMenuSnapshot(menu)};
}

export function catalogueFromMenuSnapshot(menu: QuerySnapshot) {
  const foods = menu.docs.flatMap(doc=>{
    const data=doc.data();
    if(data.archived || isHiddenMenuRecord(doc.id,data.category))return [];
    return [{...data,...projectMenuClassification(doc.id,data),id:doc.id} as MenuItem];
  });
  return discoverAddOnCatalogue(foods);
}
