import { adminDb } from "@/lib/firebase/admin";
import { defaultMenuOperations, discoverAddOnCatalogue, validateMenuOperations } from "@/data/menuOperations";
import { projectMenuClassification } from "@/data/menuCategories";
import { isHiddenMenuRecord } from "@/data/menuData";
import type { MenuItem } from "@/types/menu";

// Never persist this derived catalogue: it must always reflect the live menu.
export async function loadMenuOperations() {
  const [snapshot, menu] = await Promise.all([
    adminDb.collection("settings").doc("menuOperations").get(),
    adminDb.collection("menuItems").get(),
  ]);
  const config = snapshot.exists ? validateMenuOperations(snapshot.data()) : defaultMenuOperations;
  const foods = menu.docs.flatMap(doc=>{
    const data=doc.data();
    if(data.archived || isHiddenMenuRecord(doc.id,data.category))return [];
    return [{...data,...projectMenuClassification(doc.id,data),id:doc.id} as MenuItem];
  });
  return {...config,catalogue:discoverAddOnCatalogue(foods)};
}
