"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  collection,
  onSnapshot,
} from "firebase/firestore";

import {
  useRouter,
  useSearchParams,
} from "next/navigation";

import {
  Loader2,
  Search,
  X,
} from "lucide-react";

import {
  db,
} from "@/lib/firebase/client";
import { menuItemToAnalyticsItem, trackEcommerceEvent } from "@/lib/analytics/ga4";
import { useAnalyticsConsent } from "@/context/AnalyticsConsentContext";

import {
  isHiddenMenuRecord,
  menuItems as catalogMenuItems,
  menuImageById,
} from "@/data/menuData";

import { matchesMenuCategory, projectMenuClassification } from "@/data/menuCategories";

import type {
  MenuAddOn,
  MenuItem,
  MenuSize,
} from "@/types/menu";

import dynamic from "next/dynamic";
import { useMenuOperations } from "@/context/MenuOperationsContext";
import { categoryPairs, orderedFoods } from "@/data/menuOperations";

const FoodDetailsModal = dynamic(() => import("./FoodDetailsModal"));
import MenuItemImage from "./MenuItemImage";

type FilterCategory = string;
const DEFAULT_CATEGORY: FilterCategory = "MAIN DISH";

type FirestoreMenuRecord =
  Record<string, unknown>;


// Render the known catalogue immediately on the browse page. Prices and today’s
// availability remain gated until Firestore confirms the server snapshot.
const browseCatalogue = catalogMenuItems
  .filter(item => !item.archived && !isHiddenMenuRecord(item.id, item.category))
  .sort((a, b) => a.name.localeCompare(b.name));



function normalizeSizes(
  value: unknown
): MenuSize[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry) => {
      if (
        !entry ||
        typeof entry !==
          "object"
      ) {
        return null;
      }

      const record =
        entry as Record<
          string,
          unknown
        >;

      const label =
        typeof record.label ===
        "string"
          ? record.label
          : "";

      const price =
        typeof record.price ===
          "number" &&
        Number.isFinite(
          record.price
        )
          ? record.price
          : undefined;

      if (!label.trim()) {
        return null;
      }

      return {
        label,
        ...(price !==
        undefined
          ? {
              price,
            }
          : {}),
      };
    })
    .filter(
      (
        entry
      ): entry is MenuSize =>
        entry !== null
    );
}

function normalizeAddOns(
  value: unknown
): MenuAddOn[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry) => {
      if (
        !entry ||
        typeof entry !==
          "object"
      ) {
        return null;
      }

      const record =
        entry as Record<
          string,
          unknown
        >;

      const name =
        typeof record.name ===
        "string"
          ? record.name
          : "";

      const price =
        typeof record.price ===
          "number" &&
        Number.isFinite(
          record.price
        )
          ? record.price
          : undefined;

      if (!name.trim()) {
        return null;
      }

      return {
        name,
        ...(price !==
        undefined
          ? {
              price,
            }
          : {}),
      };
    })
    .filter(
      (
        entry
      ): entry is MenuAddOn =>
        entry !== null
    );
}

function mapFirestoreMenuItem(
  id: string,
  data: FirestoreMenuRecord
): MenuItem {
  const sizes =
    normalizeSizes(
      data.sizes
    );

  const classification = projectMenuClassification(id, data);

  const addOns =
    normalizeAddOns(
      data.addOns
    );

  const calculatedPricePending =
    sizes.length === 0 ||
    sizes.some(
      (size) =>
        typeof size.price !==
          "number" ||
        !Number.isFinite(
          size.price
        ) ||
        size.price <= 0
    );

  return {
    id,

    name:
      typeof data.name ===
      "string"
        ? (id === "plain-rice" && data.name === "Plain Rice" ? "White Rice" : data.name)
        : "Unnamed Food",

    estonianName:
      typeof data.estonianName ===
      "string"
        ? data.estonianName
        : undefined,

    description:
      typeof data.description ===
      "string"
        ? data.description
        : undefined,

    ...classification,

    sizes,

    addOns,


    available:
      data.available ===
      true,

    pricePending:
      data.pricePending ===
        true ||
      calculatedPricePending,

    image:
      id === "puff-puff" || id === "abula" || id === "jollof-rice" || id === "fried-rice" || id === "combo-peppered-fish-plantain-zobo-13"
        ? menuImageById[id]
        : typeof data.image ===
            "string"
          ? data.image
          : menuImageById[id],

    imagePublicId:
      typeof data.imagePublicId ===
      "string"
        ? data.imagePublicId
        : undefined,

    isTodayMenu:
      data.isTodayMenu ===
      true,

    isChefSpecial:
      classification.isChefSpecial === true || data.isChefSpecial === true,

    isCombo:
      data.isCombo ===
      true,

    archived:
      data.archived ===
      true,
  };
}

function getStartingPrice(
  item: MenuItem
) {
  const prices =
    item.sizes
      .map(
        (size) =>
          size.price
      )
      .filter(
        (
          price
        ): price is number =>
          typeof price ===
            "number" &&
          Number.isFinite(
            price
          ) &&
          price > 0
      );

  if (
    prices.length === 0
  ) {
    return null;
  }

  return Math.min(
    ...prices
  );
}

function canOrderImmediately(
  item: MenuItem
) {
  const startingPrice =
    getStartingPrice(
      item
    );

  return (
    item.archived !==
      true &&
    item.isTodayMenu ===
      true &&
    item.available ===
      true &&
    item.pricePending !==
      true &&
    startingPrice !==
      null
  );
}

export default function MenuSection({ fixedFilter }: { fixedFilter?: "today" } = {}) {
  const router =
    useRouter();

  const searchParams =
    useSearchParams();
  const { consent } = useAnalyticsConsent();
  const {config, ready: operationsReady, error: operationsError, refresh: refreshOperations} = useMenuOperations();

  const requestedFilter = fixedFilter ?? searchParams.get("filter");
  const specialFilter =
    requestedFilter === "today" ||
    requestedFilter === "chef" ||
    requestedFilter === "vegan" ||
    requestedFilter === "combo"
      ? requestedFilter
      : null;

  const MenuHeading = fixedFilter ? "h1" : "h2";

  const [
    menuItems,
    setMenuItems,
  ] = useState<
    MenuItem[]
  >(browseCatalogue);

  const [
    loading,
    setLoading,
  ] = useState(true);

  const [
    loadError,
    setLoadError,
  ] = useState("");

  const [
    activeCategory,
    setActiveCategory,
  ] =
    useState<FilterCategory>("");

  const [
    search,
    setSearch,
  ] = useState("");

  const [
    selectedItem,
    setSelectedItem,
  ] =
    useState<MenuItem | null>(
      null
    );

  const lastViewedListRef = useRef("");

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setLoadError("Live prices and availability could not be confirmed. You can still browse the catalogue; ordering will resume when we reconnect.");
      setLoading(false);
    }, 8000);
    const unsubscribe =
      onSnapshot(
        collection(
          db,
          "menuItems"
        ),
        { includeMetadataChanges: true },
        (snapshot) => {
          // The cached snapshot can contain outdated prices or availability.
          if (snapshot.metadata.fromCache) return;
          window.clearTimeout(timeout);
          const remoteItems =
            snapshot.docs
              .filter(
                (menuDocument) => {
                  return !isHiddenMenuRecord(menuDocument.id, menuDocument.data().category);
                }
              )
              .map(
              (menuDocument) =>
                mapFirestoreMenuItem(
                  menuDocument.id,
                  menuDocument.data()
                )
              );

          const remoteIds = new Set(
            snapshot.docs.map((item) => item.id)
          );

          const items =
            [
              ...remoteItems,
              ...catalogMenuItems.filter(
                (item) =>
                  !remoteIds.has(item.id) &&
                  !isHiddenMenuRecord(item.id, item.category)
              ).map(item => ({ ...item, isTodayMenu: false, available: false })),
            ]
              .filter(
                (item) =>
                  item.archived !==
                  true
              )
              .sort(
                (
                  first,
                  second
                ) =>
                  first.name.localeCompare(
                    second.name
                  )
              );

          setMenuItems(
            items
          );
          void refreshOperations();

          setLoadError("");

          setLoading(
            false
          );
        },
        (error) => {
          window.clearTimeout(timeout);
          console.error(
            "Public menu Firestore error:",
            error
          );

          setLoadError(
            "Live prices and availability could not be confirmed. Please try again shortly."
          );

          setLoading(
            false
          );
        }
      );

    return () => {
      window.clearTimeout(timeout);
      unsubscribe();
    };
  }, [refreshOperations]);

  const specialFilterDetails =
    useMemo(() => {
      switch (
        specialFilter
      ) {
        case "today":
          return {
            title:
              "Today's Menu",

            description:
              "Meals selected by the restaurant for today's service. Only available dishes with a priced portion can be ordered immediately.",
          };

        case "chef":
          return {
            title:
              "Chef's Special",

            description:
              "Special selections chosen by the restaurant.",
          };

        case "vegan":
          return {
            title:
              "Vegan Food",

            description:
              "Explore dishes marked as vegan options by the restaurant.",
          };

        case "combo":
          return {
            title:
              "Combo Options",

            description:
              "Browse the restaurant's combo meal options.",
          };

        default:
          return null;
      }
    }, [
      specialFilter,
    ]);

  const categories = categoryPairs(config,menuItems);
  const categoryLabels = Object.fromEntries(categories);
  const effectiveCategory = categories.some(([id]) => id === activeCategory) ? activeCategory :
    (specialFilter === "today" ? categories.find(([id]) => menuItems.some(item => item.isTodayMenu && matchesMenuCategory(item,id)))?.[0] : undefined) ?? categories[0]?.[0] ?? DEFAULT_CATEGORY;
  const filteredItems =
    (() => {
      const searchValue =
        search
          .trim()
          .toLowerCase();

      return orderedFoods(menuItems,effectiveCategory,config).filter(
        (item) => {
          let matchesSpecialFilter =
            true;

          if (
            specialFilter ===
            "today"
          ) {
            matchesSpecialFilter =
              item.isTodayMenu ===
              true;
          }

          if (
            specialFilter ===
            "chef"
          ) {
            matchesSpecialFilter =
              item.isChefSpecial ===
                true ||
              item.tags?.includes(
                "CHEF'S SPECIAL"
              ) === true;
          }

          if (
            specialFilter ===
            "vegan"
          ) {
            matchesSpecialFilter =
              matchesMenuCategory(item, "VEGAN OPTIONS");
          }

          if (
            specialFilter ===
            "combo"
          ) {
            matchesSpecialFilter =
              item.isCombo ===
                true ||
              item.category ===
                "COMBO OPTIONS" ||
              item.tags?.includes(
                "COMBO OPTIONS"
              ) === true;
          }

          const matchesCategory = (specialFilter !== null && specialFilter !== "today") || matchesMenuCategory(item, effectiveCategory);

          const matchesSearch =
            !searchValue ||
            item.name
              .toLowerCase()
              .includes(
                searchValue
              ) ||
            item.estonianName
              ?.toLowerCase()
              .includes(
                searchValue
              ) ||
            item.description
              ?.toLowerCase()
              .includes(
                searchValue
              );

          return (
            matchesSpecialFilter &&
            matchesCategory &&
            Boolean(
              matchesSearch
            )
          );
        }
      );
    })();

  const analyticsListId = specialFilter === "today" ? `today-${effectiveCategory.toLowerCase().replaceAll(" ", "-")}` : specialFilter || effectiveCategory.toLowerCase().replaceAll(" ", "-");
  const analyticsListName = specialFilterDetails?.title || categoryLabels[effectiveCategory] || activeCategory;

  useEffect(() => {
    if (loading || loadError || !consent || filteredItems.length === 0) return;

    const analyticsItems = filteredItems
      .map((item) => {
        const analyticsItem = menuItemToAnalyticsItem(item, getStartingPrice(item) ?? 0);
        return analyticsItem
          ? { ...analyticsItem, item_list_id: analyticsListId, item_list_name: analyticsListName }
          : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (analyticsItems.length === 0) return;

    const listKey = `${analyticsListId}:${search.trim().toLowerCase()}:${analyticsItems.map((item) => `${item.item_id}:${item.price}`).join(",")}`;
    if (lastViewedListRef.current === listKey) return;
    lastViewedListRef.current = listKey;

    trackEcommerceEvent("view_item_list", analyticsItems, undefined, {
      item_list_id: analyticsListId,
      item_list_name: analyticsListName,
    });
  }, [analyticsListId, analyticsListName, consent, filteredItems, loading, loadError, search]);

  function selectMenuItem(item: MenuItem) {
    const analyticsItem = menuItemToAnalyticsItem(item, getStartingPrice(item) ?? 0);
    if (analyticsItem) {
      trackEcommerceEvent("select_item", [{ ...analyticsItem, item_list_id: analyticsListId, item_list_name: analyticsListName }], undefined, {
        item_list_id: analyticsListId,
        item_list_name: analyticsListName,
      });
    }
    setSelectedItem(item);
  }

  function chooseCategory(
    category:
      FilterCategory
  ) {
    setActiveCategory(
      category
    );

    if (specialFilter && specialFilter !== "today") {
      router.push(
        "/menu"
      );
    }
  }

  if (loading && specialFilter) {
    return (
      <section className="flex min-h-[500px] items-center justify-center bg-white px-5 py-14">

        <div className="text-center">

          <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#321B29]" />

          <p className="mt-4 text-sm font-bold text-[#321B29]/60">
            {fixedFilter === "today" ? "Loading today’s menu..." : "Loading restaurant menu..."}
          </p>

        </div>

      </section>
    );
  }

  return (
    <>
      <section className="bg-white px-5 py-14 sm:px-8 lg:px-10">

        <div className="mx-auto max-w-[1500px]">

          <div className="mx-auto max-w-[800px] text-center">

            <p className="text-sm font-extrabold uppercase tracking-[0.22em] text-[#B9472E]">
              {fixedFilter ? "African Restaurant Estonia" : "Our Menu"}
            </p>

            <MenuHeading className="mt-2 font-[var(--font-cormorant)] text-4xl font-bold text-[#321B29] sm:text-5xl md:text-6xl">

              {specialFilterDetails
                ? specialFilterDetails.title
                : "Find Something You'll Love"}

            </MenuHeading>

            <p className="mx-auto mt-3 max-w-[680px] text-sm font-semibold leading-6 text-[#151313]/65 sm:text-base">

              {specialFilterDetails
                ? specialFilterDetails.description
                : "Choose a category to explore our dishes. Foods not selected for today's service can still be requested for catering, events and gifting."}

            </p>

            {specialFilterDetails && (
              <button
                type="button"
                onClick={() =>
                  router.push(
                    "/menu"
                  )
                }
                className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full border border-[#321B29]/15 bg-[#FFF8EC] px-4 py-2 text-sm font-bold text-[#321B29]"
              >
                <X
                  size={15}
                />

                Browse Menu Categories
              </button>
            )}

          </div>

          {loadError && (
            <div className="mx-auto mt-8 max-w-[720px] rounded-2xl border border-[#B9472E]/20 bg-[#B9472E]/10 px-5 py-4 text-center text-sm font-bold leading-6 text-[#B9472E]">
              {loadError}
            </div>
          )}

          {operationsError && <div role="alert" className="mt-4 text-center text-sm font-bold text-[#B9472E]">{operationsError} <button onClick={()=>void refreshOperations()} className="underline">Retry</button></div>}
          {loading && !specialFilter && (
            <p role="status" className="mx-auto mt-4 text-center text-xs font-semibold text-[#321B29]/65">Checking live prices and availability…</p>
          )}

          {(!loadError || !specialFilter) && (
            <>
              <div className="mx-auto mt-8 max-w-[660px]">

                <div className="flex items-center gap-3 rounded-xl border border-[#321B29]/15 bg-[#FFF8EC] px-4 py-3">

                  <Search
                    size={19}
                    className="shrink-0 text-[#B9472E]"
                  />

                  <input
                    type="text"
                    aria-label="Search menu"
                    value={
                      search
                    }
                    onChange={(
                      event
                    ) =>
                      setSearch(
                        event.target.value
                      )
                    }
                    placeholder={`Search ${specialFilterDetails?.title ?? categoryLabels[effectiveCategory]}...`}
                    className="w-full bg-transparent text-sm font-semibold text-[#151313] outline-none placeholder:text-[#151313]/40"
                  />

                </div>

              </div>

              {(!specialFilter || specialFilter === "today") && (
                <div role="group" aria-label="Menu categories" className="mx-auto mt-7 flex min-w-0 flex-nowrap gap-1.5 overflow-x-auto px-1 py-1">

                  {categories.map(([category,label]) => {
                    const active = effectiveCategory === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() => chooseCategory(category)}
                        aria-pressed={active}
                        className={`min-h-10 shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-xs font-bold first:ml-auto last:mr-auto sm:min-h-8 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#321B29] ${
                          active
                            ? "border-[#321B29] bg-[#321B29] text-white"
                            : "border-[#321B29]/15 bg-[#FFF8EC] text-[#321B29] hover:border-[#D89A27]"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredItems.length >
              0 ? (
                <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">

                  {filteredItems.map((item) => {
                    const live = !loading && !loadError && operationsReady;
                    const startingPrice = live ? getStartingPrice(item) : null;
                    const canChoose = live && canOrderImmediately(item);
                    const hasVariablePrice = startingPrice !== null && item.sizes.some(
                      (size) => typeof size.price === "number" && Number.isFinite(size.price) && size.price > startingPrice
                    );
                    const description = [item.estonianName, item.description].filter(Boolean).join(" · ");
                    const status = !live
                      ? "Availability pending"
                      : canChoose
                      ? "Available today"
                      : item.pricePending && startingPrice !== null
                        ? "Price pending"
                        : "Unavailable today";

                    return (
                      <article
                        key={item.id}
                        className={`group flex min-w-0 flex-col overflow-hidden rounded-[18px] border bg-[#FFF8EC] shadow-[0_5px_18px_rgba(50,27,41,0.06)] transition duration-300 ${
                          canChoose
                            ? item.isVegan
                              ? "border-[#294B73]/45 hover:border-[#294B73] hover:shadow-md"
                              : "border-[#321B29]/10 hover:shadow-md"
                            : "border-[#321B29]/10"
                        }`}
                      >
                        <div className="relative aspect-[2/1] max-h-32 w-full overflow-hidden bg-[#321B29]/5">
                          <MenuItemImage
                            name={item.name}
                            image={item.image || "/images/hero/hero-food.webp"}
                            className="h-full w-full transition duration-500 group-hover:scale-105"
                            sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, (max-width: 1279px) 33vw, 25vw"
                          />
                          <span
                            className={`absolute right-2 top-2 rounded-full px-2.5 py-1 text-[10px] font-extrabold shadow-sm ${
                              canChoose
                                ? "bg-white text-green-700"
                                : item.pricePending && startingPrice !== null
                                  ? "bg-[#D89A27] text-[#321B29]"
                                  : "bg-[#B9472E] text-white"
                            }`}
                          >
                            {status}
                          </span>
                        </div>

                        <div className="flex flex-1 flex-col gap-2 p-3">
                          <h3 className="break-words font-[var(--font-cormorant)] text-2xl font-bold leading-tight text-[#321B29]">
                            {item.name}
                          </h3>
                          {description && (
                            <p title={description} className="line-clamp-1 text-xs font-semibold leading-5 text-[#151313]/65">
                              {description}
                            </p>
                          )}

                          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-baseline gap-1 text-[#321B29]">
                              {startingPrice !== null ? (
                                <>
                                  {(hasVariablePrice || item.pricePending) && (
                                    <span className="text-xs font-semibold text-[#321B29]/65">From</span>
                                  )}
                                  <span className="text-xl font-extrabold leading-tight">€{startingPrice.toFixed(2)}</span>
                                </>
                              ) : (
                                <span className="text-sm font-bold">{live ? "Price pending" : "Checking price"}</span>
                              )}
                            </div>
                            {canChoose ? (
                              <button
                                type="button"
                                disabled={!canChoose}
                                onClick={() => selectMenuItem(item)}
                                className="min-h-10 rounded-lg bg-[#321B29] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#D89A27] hover:text-[#321B29] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#321B29]"
                              >
                                Choose
                              </button>
                            ) : (
                              <span title="Catering, events or gifting on request" className="text-xs font-semibold text-[#321B29]/65">
                                {live ? "Catering on request" : "Ordering pending"}
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}

                </div>
              ) : (
                <div className="mt-10 rounded-[20px] border border-dashed border-[#321B29]/20 bg-[#FFF8EC] px-6 py-10 text-center">

                  <h3 className="font-[var(--font-cormorant)] text-3xl font-bold text-[#321B29]">

                    {specialFilter ===
                    "today"
                      ? "Today's Menu has not been selected yet"
                      : specialFilter ===
                          "chef"
                        ? "No Chef's Special selected yet"
                        : "Nothing found here"}

                  </h3>

                  <p className="mx-auto mt-2 max-w-md text-sm font-semibold leading-6 text-[#151313]/55">

                    {specialFilter ===
                    "today"
                      ? "The restaurant will select the dishes being served today from the admin dashboard."
                      : "Try another category or search term."}

                  </p>

                </div>
              )}
            </>
          )}

        </div>

      </section>

      {selectedItem && !loading && !loadError && operationsReady && <FoodDetailsModal
        item={
          selectedItem
        }
        onClose={() =>
          setSelectedItem(
            null
          )
        }
      />}

    </>
  );
}
