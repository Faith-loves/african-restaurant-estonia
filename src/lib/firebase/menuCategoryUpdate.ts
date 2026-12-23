import { collection, doc, getDocs, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { ensureSwallowAddOns } from "@/data/menuAddOns";
import type { MenuAddOn } from "@/types/menu";
import { isHiddenMenuRecord, menuItems } from "@/data/menuData";
import { retiredMenuIds, newCategoryItemIds, MENU_CATEGORY_REVISION, projectMenuClassification } from "@/data/menuCategories";

/** Save classification metadata without overwriting prices, availability, images or later edits. */
export async function applyMenuCategoryUpdates() {
  const catalogue = new Map(menuItems.filter(item => !isHiddenMenuRecord(item.id, item.category)).map(item => [item.id, item]));
  const snapshot = await getDocs(collection(db, "menuItems"));
  const existingIds = new Set(snapshot.docs.map(item => item.id));
  const ids = [...new Set([...catalogue.keys(), ...existingIds])];
  let count = 0;
  // The transaction re-reads each record so a concurrent menu edit is not lost.
  for (let offset = 0; offset < ids.length; offset += 100) {
    const chunk = ids.slice(offset, offset + 100);
    count += await runTransaction(db, async transaction => {
      const records = await Promise.all(chunk.map(id => transaction.get(doc(db, "menuItems", id))));
      let updated = 0;
      for (const [index, record] of records.entries()) {
        const id = chunk[index];
        const saved = record.data();
        const item = catalogue.get(id);
        if (retiredMenuIds.has(id)) {
          if (saved && (saved.archived !== true || saved.available === true || saved.isTodayMenu === true)) {
            transaction.update(record.ref, { archived: true, available: false, isTodayMenu: false, updatedAt: serverTimestamp() });
            updated++;
          }
          continue;
        }
        if (isHiddenMenuRecord(id, saved?.category ?? item?.category)) continue;
        if (saved) {
          if (saved.menuCategoryRevision === MENU_CATEGORY_REVISION) continue;
          const existingAddOns = Array.isArray(saved.addOns) ? saved.addOns as MenuAddOn[] : [];
          const addOns = ensureSwallowAddOns(id, saved.category, existingAddOns);
          transaction.update(record.ref, {
            ...projectMenuClassification(id, saved),
            ...(addOns.length > existingAddOns.length ? { addOns } : {}),
            ...(id === "plain-rice" && saved.name === "Plain Rice" ? { name: "White Rice" } : {}),
            menuCategoryRevision: MENU_CATEGORY_REVISION,
            updatedAt: serverTimestamp(),
          });
          updated++;
        } else if (item) {
          // Only seed newly requested foods; do not republish missing old meals.
          if (!newCategoryItemIds.has(id)) continue;
          transaction.set(record.ref, {
            ...item, available: false, pricePending: true, isTodayMenu: false,
            isChefSpecial: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
          });
          updated++;
        }
      }
      return updated;
    });
  }
  return count;
}
