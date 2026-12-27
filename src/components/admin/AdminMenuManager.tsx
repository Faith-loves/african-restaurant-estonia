"use client";

import { FIRESTORE_QUOTA_MESSAGE, isFirestoreQuotaError } from "@/lib/firebase/errors";
import { subscribeToLiveMenu } from "@/lib/firebase/sharedMenu";

import {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  doc,
  serverTimestamp,
  setDoc,
  type DocumentData,
  type QuerySnapshot,
} from "firebase/firestore";

import {
  useRouter,
} from "next/navigation";

import {
  Archive,
  ArrowLeft,
  ChefHat,
  Edit3,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  UtensilsCrossed,
} from "lucide-react";

import { db, auth } from "@/lib/firebase/client";
import { useMenuOperations } from "@/context/MenuOperationsContext";
import { categoryPairs, operationsCategoryLabel, orderedFoods } from "@/data/menuOperations";
import Link from "next/link";

import {
  isHiddenMenuRecord,
  menuItems as catalogMenuItems,
  menuImageById,
} from "@/data/menuData";

import { matchesMenuCategory, projectMenuClassification } from "@/data/menuCategories";
import AdminFoodForm, {
  AdminFoodItem,
} from "@/components/admin/AdminFoodForm";
import { useDragOrder } from "./DragHandle";
import MenuItemImage from "@/components/menu/MenuItemImage";
import { useAdminAuth } from "@/context/AdminAuthContext";

const MENU_LOAD_TIMEOUT_MS = 10_000;
type FilterCategory = string;
const DEFAULT_CATEGORY: FilterCategory = "MAIN DISH";

function sortMenuItems(items: AdminFoodItem[]) {
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

function getInitialMenuItems() {
  return sortMenuItems(
    catalogMenuItems
      .filter((item) => !isHiddenMenuRecord(item.id, item.category))
      .map((item) => ({ ...item }))
  );
}

function mergeMenuSnapshot(snapshot: QuerySnapshot<DocumentData>) {
  const recordsById = new Map<string, AdminFoodItem>(
    getInitialMenuItems().map((item) => [item.id, item])
  );

  snapshot.docs
    .filter((menuDocument) => {
      const data = menuDocument.data();

      if (isHiddenMenuRecord(menuDocument.id, data.category)) {
        recordsById.delete(menuDocument.id);
        return false;
      }
      return true;
    })
    .forEach((menuDocument) => {
      const data = menuDocument.data();
      const catalogItem = catalogMenuItems.find((item) => item.id === menuDocument.id);
      recordsById.set(menuDocument.id, {
        ...catalogItem,
        ...data,
        id: menuDocument.id,
        name:
          typeof data.name === "string" && data.name.trim()
            ? data.name
            : catalogItem?.name ?? "Unnamed Food",
        ...projectMenuClassification(menuDocument.id, { ...catalogItem, ...data, menuCategoryRevision: data.menuCategoryRevision }),
        ...(menuDocument.id === "plain-rice" && data.name === "Plain Rice" ? { name: "White Rice" } : {}),
        image:
          menuDocument.id === "puff-puff" || menuDocument.id === "abula" || menuDocument.id === "jollof-rice" || menuDocument.id === "fried-rice" || menuDocument.id === "combo-peppered-fish-plantain-zobo-13"
            ? menuImageById[menuDocument.id]
            : data.image || menuImageById[menuDocument.id],
      } as unknown as AdminFoodItem);
    });

  return sortMenuItems(Array.from(recordsById.values()));
}

export default function AdminMenuManager() {
  const router =
    useRouter();

  const { loading: adminLoading } = useAdminAuth();
  const {config,save,ready,error:operationsError,refresh:refreshOperations} = useMenuOperations();
  const [bulkBusy,setBulkBusy] = useState(false);
  const [bulkMessage,setBulkMessage] = useState("");
  const checkingAdmin = adminLoading;

  const [
    syncingMenu,
    setSyncingMenu,
  ] = useState(true);

  const [
    error,
    setError,
  ] = useState("");

  const [
    syncError,
    setSyncError,
  ] = useState("");

  const [
    menuSyncAttempt,
    setMenuSyncAttempt,
  ] = useState(0);

  const [
    search,
    setSearch,
  ] = useState("");

  const [activeCategory, setActiveCategory] = useState<FilterCategory>(DEFAULT_CATEGORY);

  const [
    showArchived,
    setShowArchived,
  ] = useState(false);

  const [
    items,
    setItems,
  ] = useState<AdminFoodItem[]>(getInitialMenuItems);

  const [
    editingItem,
    setEditingItem,
  ] = useState<
    AdminFoodItem | null
  >(null);

  const [
    addingFood,
    setAddingFood,
  ] = useState(false);

  useEffect(() => {
    if (checkingAdmin) {
      return;
    }

    let active = true;
    let initialLoadSettled = false;
    let unsubscribe = () => {};

    const clearLoadTimeout = () => {
      window.clearTimeout(timeoutId);
    };

    const finishWithError = (message: string) => {
      if (!active) {
        return;
      }

      active = false;
      initialLoadSettled = true;
      clearLoadTimeout();
      unsubscribe();
      setSyncError(message);
      setSyncingMenu(false);
    };

    const timeoutId = window.setTimeout(() => {
      if (!active || initialLoadSettled) {
        return;
      }

      // A slow connection is not a terminal listener error. Keep listening so
      // Firestore can deliver the menu when the connection recovers.
      setSyncError("The menu connection is slow. Reconnecting automatically; you can also retry.");
      setSyncingMenu(false);
    }, MENU_LOAD_TIMEOUT_MS);

    try {
      unsubscribe = subscribeToLiveMenu(
        (snapshot) => {
          if(snapshot.metadata.fromCache)return;
          if (!active) {
            return;
          }

          let nextItems: AdminFoodItem[];
          try {
            nextItems = mergeMenuSnapshot(snapshot);
          } catch (mergeError) {
            console.error("Unable to read menu data:", mergeError);
            finishWithError("Unable to read the saved menu. Please retry.");
            return;
          }

          if (!initialLoadSettled) {
            initialLoadSettled = true;
            clearLoadTimeout();
          }
          setItems(nextItems);
          setSyncError("");
          setSyncingMenu(false);
        },
        (snapshotError) => {
          console.error(
            snapshotError
          );

          // The shared listener can reconnect after the quota/network cool-down.
          initialLoadSettled = true;
          clearLoadTimeout();
          setSyncError(isFirestoreQuotaError(snapshotError) ? FIRESTORE_QUOTA_MESSAGE : "Unable to load the menu from Firestore. Please retry.");
          setSyncingMenu(false);
        }
      );
    } catch (snapshotError) {
      console.error(
        snapshotError
      );

      finishWithError(
        "Unable to load the menu from Firestore."
      );
    }

    return () => {
      active = false;
      initialLoadSettled = true;
      clearLoadTimeout();
      unsubscribe();
    };
  }, [checkingAdmin, menuSyncAttempt]);

  const visibleItems =
    useMemo(() => {
      const term =
        search
          .trim()
          .toLowerCase();

      return items.filter(
        (item) => {
          const archived =
            item.archived ===
            true;

          if (
            showArchived
              ? !archived
              : archived
          ) {
            return false;
          }

          if (!term) {
            return true;
          }

          return (
            item.name
              .toLowerCase()
              .includes(
                term
              ) ||
            operationsCategoryLabel(item.category,config).toLowerCase().includes(term) ||
            (item.isVegan === true && "vegan food".includes(term))
          );
        }
      );
    }, [
      items,
      search,
      showArchived,
      config,
    ]);

  const categoryResults = categoryPairs(config,items).map(([category, label]) => ({
    category,
    label,
    items: visibleItems.filter(item => matchesMenuCategory(item, category)),
  }));
  const effectiveCategory = categoryResults.some(group => group.category === activeCategory) ? activeCategory : categoryResults[0]?.category ?? DEFAULT_CATEGORY;
  const selectedItems = orderedFoods(categoryResults.find(group => group.category === effectiveCategory)?.items ?? [],effectiveCategory,config);
  const drag=useDragOrder(selectedItems.map(item=>item.id),async ids=>{
    setBulkBusy(true);setError("");setBulkMessage("");
    try{await save({...config,foodOrder:{...config.foodOrder,[effectiveCategory]:ids}});setBulkMessage("Food arrangement saved.");}
    catch(error){setError(error instanceof Error?error.message:"Could not save arrangement.");}
    finally{setBulkBusy(false);}
  },!ready||bulkBusy||syncingMenu||!!syncError||showArchived||!!search.trim());

  const activeItems =
    items.filter(
      (item) =>
        item.archived !==
        true
    );

  const archivedItems =
    items.filter(
      (item) =>
        item.archived ===
        true
    );

  async function bulkAvailability(available:boolean, category?:string) {
    if (!window.confirm(`Make ${category ? operationsCategoryLabel(category,config) : "all active foods"} ${available ? "available" : "unavailable"}? Today's Menu selection is unchanged; unpriced/archived foods stay protected.`)) return;
    setBulkBusy(true); setError("");setBulkMessage("");
    try {
      const user=auth.currentUser;if(!user)throw Error("Sign in again.");
      const send=async(force:boolean)=>fetch("/api/admin/menu/availability",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${await user.getIdToken(force)}`},body:JSON.stringify({available,category})});
      let response=await send(false);
      if(response.status===401)response=await send(true);
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Bulk update failed.");
      setBulkMessage(`Updated ${data.updated} food(s). ${data.skipped??0} without a valid price remain unavailable. Today’s Menu selection was preserved.`);
    } catch (error) {setError(error instanceof Error ? error.message : "Bulk update failed.");}
    finally {setBulkBusy(false);}
  }

  async function toggleField(
    item: AdminFoodItem,
    field:
      | "available"
      | "isTodayMenu"
      | "isChefSpecial"
  ) {
    setError("");


    try {
      await setDoc(
        doc(
          db,
          "menuItems",
          item.id
        ),
        {
          [field]:
            item[field] !==
            true,

          updatedAt:
            serverTimestamp(),
        },
        { merge: true }
      );
    } catch (updateError) {
      console.error(
        updateError
      );

      setError(
        `Unable to update ${item.name}.`
      );
    }
  }

  async function toggleArchive(
    item: AdminFoodItem
  ) {
    setError("");

    const archiving =
      item.archived !== true;

    if (
      archiving &&
      !window.confirm(
        `Archive ${item.name}? It will be hidden from the customer menu once the public menu is connected to Firestore.`
      )
    ) {
      return;
    }

    try {
      await setDoc(
        doc(
          db,
          "menuItems",
          item.id
        ),
        {
          archived:
            archiving,

          available:
            archiving
              ? false
              : item.available ??
                false,

          isTodayMenu:
            archiving
              ? false
              : item.isTodayMenu ??
                false,

          updatedAt:
            serverTimestamp(),
        },
        { merge: true }
      );
    } catch (archiveError) {
      console.error(
        archiveError
      );

      setError(
        `Unable to ${
          archiving
            ? "archive"
            : "restore"
        } ${item.name}.`
      );
    }
  }

  if (checkingAdmin) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FFF8EC]">

        <div className="text-center">

          <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#321B29]" />

          <p className="mt-4 text-sm font-bold text-[#321B29]/60">
            Loading Menu Management...
          </p>

        </div>

      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#FFF8EC]">

      <header className="border-b border-[#321B29]/10 bg-white">

        <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-5 py-5 sm:px-8 lg:flex-row lg:items-center lg:justify-between lg:px-12">

          <div className="flex items-center gap-4">

            <button
              type="button"
              onClick={() =>
                router.push(
                  "/admin"
                )
              }
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#321B29]/10 text-[#321B29] transition hover:bg-[#321B29] hover:text-white"
            >
              <ArrowLeft
                size={18}
              />
            </button>

            <div className="min-w-0">

              <p className="truncate text-xs font-extrabold uppercase tracking-[0.18em] text-[#B9472E]">
                African Restaurant Estonia
              </p>

              <h1 className="font-[var(--font-cormorant)] text-3xl font-bold text-[#321B29]">
                Menu Management
              </h1>

            </div>

          </div>

          {syncingMenu && (
            <div className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#321B29]/10 bg-white px-4 py-3 text-sm font-bold text-[#321B29]/65">
              <Loader2 className="h-4 w-4 animate-spin" />
              Syncing menu…
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              setAddingFood(
                true
              )
            }
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#321B29] px-5 py-3.5 text-sm font-extrabold text-white transition hover:bg-[#D89A27] hover:text-[#321B29]"
          >
            <Plus
              size={17}
            />

            Add Food
          </button>

        </div>

      </header>

      <section className="mx-auto max-w-[1400px] px-5 py-8 sm:px-8 lg:px-12">

        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-[#321B29]/10 bg-white p-3">
          <Link href="/admin/categories" className="rounded-xl border px-4 py-2.5 text-sm font-bold">Categories</Link>
          <Link href="/admin/addons" className="rounded-xl border px-4 py-2.5 text-sm font-bold">Add-on Management</Link>
          <button disabled={bulkBusy || syncingMenu || !!syncError} onClick={()=>void bulkAvailability(true)} className="rounded-xl bg-green-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Make all available</button>
          <button disabled={bulkBusy || syncingMenu || !!syncError} onClick={()=>void bulkAvailability(false)} className="rounded-xl bg-[#B9472E] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Make all unavailable</button>
          {bulkBusy && <span role="status" className="text-xs font-bold">Updating…</span>}{bulkMessage && <p role="status" className="w-full text-xs font-bold text-green-700">{bulkMessage}</p>}
          {!showArchived&&<div className="flex w-full flex-wrap items-center gap-2 border-t pt-2 text-xs"><span className="font-bold">{operationsCategoryLabel(effectiveCategory,config)}</span>
            <button disabled={bulkBusy || syncingMenu || !!syncError} onClick={()=>void bulkAvailability(true,effectiveCategory)} className="rounded-lg border border-green-700/30 px-3 py-2 font-bold text-green-700 disabled:opacity-50">Make category available</button>
            <button disabled={bulkBusy || syncingMenu || !!syncError} onClick={()=>void bulkAvailability(false,effectiveCategory)} className="rounded-lg border border-[#B9472E]/30 px-3 py-2 font-bold text-[#B9472E] disabled:opacity-50">Make category unavailable</button>
          </div>}
        </div>

        {operationsError && <div role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-800">{operationsError} <button type="button" className="underline" onClick={()=>void refreshOperations()}>Retry</button></div>}
          {syncError && (
          <div className="mb-6 rounded-2xl border border-[#D89A27]/40 bg-[#D89A27]/15 px-5 py-4 text-sm font-bold leading-6 text-[#321B29]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => {
                  setSyncError("");
                  setSyncingMenu(true);
                  setMenuSyncAttempt((current) => current + 1);
                }}
                className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg bg-[#321B29] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#D89A27] hover:text-[#321B29]"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-6 rounded-2xl border border-[#B9472E]/20 bg-[#B9472E]/10 px-5 py-4 text-sm font-bold leading-6 text-[#B9472E]">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

          <StatCard
            label="Active Foods"
            value={
              activeItems.length
            }
          />

          <StatCard
            label="Available"
            value={
              activeItems.filter(
                (item) =>
                  item.available ===
                  true
              ).length
            }
          />

          <StatCard
            label="Price Pending"
            value={
              activeItems.filter(
                (item) =>
                  item.pricePending ===
                  true
              ).length
            }
          />

          <StatCard
            label="Archived"
            value={
              archivedItems.length
            }
          />

        </div>

        <div className="mt-7 rounded-[24px] border border-[#321B29]/10 bg-white p-5 sm:p-6">

          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">

            <div>

              <h2 className="font-[var(--font-cormorant)] text-3xl font-bold text-[#321B29]">
                {showArchived
                  ? "Archived Foods"
                  : "Restaurant Menu"}
              </h2>

              <p className="mt-1 text-sm font-semibold text-[#151313]/50">
                Edit food information, prices, availability and menu features.
              </p>

            </div>

            <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto">

              <button
                type="button"
                onClick={() =>
                  setShowArchived(
                    (current) =>
                      !current
                  )
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#321B29]/10 px-4 py-3 text-xs font-extrabold text-[#321B29]"
              >
                {showArchived ? (
                  <>
                    <UtensilsCrossed
                      size={15}
                    />
                    Active Menu
                  </>
                ) : (
                  <>
                    <Archive
                      size={15}
                    />
                    Archived
                  </>
                )}
              </button>

              <div className="relative min-w-0 sm:w-[300px]">

                <Search
                  size={17}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-[#321B29]/40"
                />

                <input
                  type="search"
                  aria-label="Search food across categories"
                  value={search}
                  onChange={(
                    event
                  ) =>
                    setSearch(
                      event.target.value
                    )
                  }
                  placeholder="Search food..."
                  className="admin-input pl-11"
                />

              </div>

            </div>

          </div>

          <div role="group" aria-label="Menu categories" className="mt-6 flex min-w-0 flex-nowrap gap-1.5 overflow-x-auto px-1 py-1">
            {categoryResults.map(({ category, label, items: groupItems }) => {
              const active = effectiveCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActiveCategory(category)}
                  className={`inline-flex min-h-10 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-xs font-bold sm:min-h-8 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#321B29] ${
                    active
                      ? "border-[#321B29] bg-[#321B29] text-white"
                      : "border-[#321B29]/15 bg-[#FFF8EC] text-[#321B29] hover:border-[#D89A27]"
                  }`}
                >
                  {label}
                  <span className={`text-[10px] ${active ? "text-white/75" : "text-[#321B29]/60"}`}>({groupItems.length})</span>
                </button>
              );
            })}
          </div>


          <div className="mt-6 space-y-3">
            {selectedItems.length === 0 ? (
              <div className="rounded-2xl bg-[#FFF8EC] px-5 py-10 text-center">
                <p className="font-[var(--font-cormorant)] text-2xl font-bold text-[#321B29]">
                  No {showArchived ? "archived " : ""}food found in {operationsCategoryLabel(effectiveCategory,config)}
                </p>
                {search.trim() && (
                  <p className="mt-2 text-sm text-[#321B29]/65">
                    Try another category or clear your search.
                  </p>
                )}
              </div>
            ) : (
              selectedItems.map((item) => (
                  <article
                    key={
                      item.id
                    }
                    data-sort-id={item.id}
                    className={`rounded-2xl border border-[#321B29]/10 bg-[#FFF8EC] p-4 ${drag.rowProps(item.id).className} ${
                      item.archived
                        ? "opacity-65"
                        : ""
                    }`}
                  >

                    <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">

                      <div className="flex min-w-0 items-start gap-3">{!showArchived&&drag.handle(item.id,item.name)}

                        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white">

                          <MenuItemImage
                            name={item.name}
                            image={item.image}
                            sizes="80px"
                          />

                        </div>

                        <div className="min-w-0">

                          <div className="flex flex-wrap items-center gap-2">

                            <h3 className="font-[var(--font-cormorant)] text-2xl font-bold text-[#321B29]">
                              {
                                item.name
                              }
                            </h3>

                            {item.pricePending && (
                              <span className="rounded-full bg-[#B9472E]/10 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#B9472E]">
                                Price Pending
                              </span>
                            )}

                            {item.archived && (
                              <span className="rounded-full bg-[#321B29]/10 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#321B29]">
                                Archived
                              </span>
                            )}

                          </div>

                          <p className="mt-1 text-xs font-extrabold uppercase tracking-[0.12em] text-[#321B29]/45">
                            {operationsCategoryLabel(item.category,config)}
                            {item.isVegan && item.category !== "VEGAN OPTIONS" && " · Vegan"}
                          </p>

                          <div className="mt-3 flex flex-wrap gap-2">

                            {item.sizes?.map(
                              (
                                size,
                                index
                              ) => (
                                <span
                                  key={`${item.id}-${index}`}
                                  className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-[#321B29]/65"
                                >
                                  {
                                    size.label
                                  }

                                  {typeof size.price ===
                                  "number"
                                    ? ` · €${size.price.toFixed(
                                        2
                                      )}`
                                    : " · Pending"}
                                </span>
                              )
                            )}

                          </div>

                        </div>

                      </div>

                      <div className="flex flex-wrap gap-2">

                        {!item.archived && (
                          <>
                            <SmallToggle
                              active={
                                item.available ===
                                true
                              }
                              disabled={false}
                              onClick={() =>
                                toggleField(
                                  item,
                                  "available"
                                )
                              }
                              label={
                                item.available
                                  ? "Available"
                                  : "Unavailable"
                              }
                              icon={
                                UtensilsCrossed
                              }
                            />

                            <SmallToggle
                              active={
                                item.isTodayMenu ===
                                true
                              }
                              disabled={false}
                              onClick={() =>
                                toggleField(
                                  item,
                                  "isTodayMenu"
                                )
                              }
                              label="Today's Menu"
                              icon={
                                Sparkles
                              }
                            />

                            <SmallToggle
                              active={
                                item.isChefSpecial ===
                                true
                              }
                              onClick={() =>
                                toggleField(
                                  item,
                                  "isChefSpecial"
                                )
                              }
                              label="Chef Special"
                              icon={
                                ChefHat
                              }
                            />

                            <ActionButton
                              label="Edit"
                              icon={Edit3}
                              onClick={() =>
                                setEditingItem(
                                  item
                                )
                              }
                            />
                          </>
                        )}

                        <ActionButton
                          label={
                            item.archived
                              ? "Restore"
                              : "Archive"
                          }
                          icon={
                            item.archived
                              ? RotateCcw
                              : Archive
                          }
                          onClick={() =>
                            toggleArchive(
                              item
                            )
                          }
                        />

                      </div>

                    </div>

                  </article>
              ))
            )}
            {!showArchived && !search.trim() && (
              <p className="pt-2 text-sm text-[#321B29]/65">
                <strong>Swallow / Fufu:</strong> Manage portions and prices centrally in Add-on Management.
              </p>
            )}

          </div>

        </div>

      </section>

      {addingFood && (
        <AdminFoodForm
          onClose={() =>
            setAddingFood(
              false
            )
          }
        />
      )}

      {editingItem && (
        <AdminFoodForm
          item={
            editingItem
          }
          onClose={() =>
            setEditingItem(
              null
            )
          }
        />
      )}

    </main>
  );
}

function StatCard({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-[20px] border border-[#321B29]/10 bg-white p-5">

      <p className="text-xs font-extrabold uppercase tracking-[0.15em] text-[#321B29]/45">
        {label}
      </p>

      <p className="mt-2 font-[var(--font-cormorant)] text-4xl font-bold text-[#321B29]">
        {value}
      </p>

    </div>
  );
}

function SmallToggle({
  active,
  disabled = false,
  onClick,
  label,
  icon: Icon,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  label: string;
  icon: React.ComponentType<{
    size?: number;
  }>;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-extrabold transition ${
        active
          ? "border-[#321B29] bg-[#321B29] text-white"
          : "border-[#321B29]/10 bg-white text-[#321B29]/60"
      } ${
        disabled
          ? "cursor-not-allowed opacity-35"
          : ""
      }`}
    >
      <Icon
        size={14}
      />

      {label}
    </button>
  );
}

function ActionButton({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
  icon: React.ComponentType<{
    size?: number;
  }>;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-xl border border-[#321B29]/10 bg-white px-3.5 py-2.5 text-xs font-extrabold text-[#321B29] transition hover:border-[#D89A27]"
    >
      <Icon
        size={14}
      />

      {label}
    </button>
  );
}

