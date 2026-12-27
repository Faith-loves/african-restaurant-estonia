"use client";

import {
  ChevronDown,
  Minus,
  Plus,
  X,
} from "lucide-react";

import {
  useEffect,
  useMemo,
  useState,
} from "react";

import { MenuItem } from "@/types/menu";
import { CartItem } from "@/types/cart";
import { useCart } from "@/context/CartContext";
import { canonicalAddOnName } from "@/data/menuAddOnGroups";
import { addOnCost, addOnQuantity, MAX_ADD_ON_QUANTITY } from "@/lib/cartAddOns";
import { menuItemToAnalyticsItem, trackEcommerceEvent } from "@/lib/analytics/ga4";
import MenuItemImage from "./MenuItemImage";
import { useMenuOperations } from "@/context/MenuOperationsContext";
import { effectiveAddOnGroups } from "@/data/menuOperations";
import { useAnalyticsConsent } from "@/context/AnalyticsConsentContext";

type FoodDetailsModalProps = {
  item: MenuItem | null;
  onClose: () => void;
  editingItem?: CartItem | null;
};

type MenuSizeEntry =
  MenuItem["sizes"][number];

type MenuAddOnEntry =
  NonNullable<
    MenuItem["addOns"]
  >[number];

type PricedSize =
  MenuSizeEntry & {
    price: number;
  };

type PricedAddOn =
  MenuAddOnEntry & {
    price: number;
  };

const MAX_QUANTITY = 99;

function hasValidSizePrice(
  size: MenuSizeEntry
): size is PricedSize {
  return (
    typeof size.price === "number" &&
    Number.isFinite(size.price) &&
    size.price > 0
  );
}

function hasValidAddOnPrice(
  addOn: MenuAddOnEntry
): addOn is PricedAddOn {
  return (
    typeof addOn.price === "number" &&
    Number.isFinite(addOn.price) &&
    addOn.price >= 0
  );
}

export default function FoodDetailsModal(props: FoodDetailsModalProps) {
  if (!props.item) return null;
  return <FoodSelection key={JSON.stringify([props.item.id, props.editingItem?.id])} {...props} />;
}

function FoodSelection({
  item,
  onClose,
  editingItem = null,
}: FoodDetailsModalProps) {
  const {
    addItems,
    updateItems,
    openCart,
  } = useCart();
  const { consent } = useAnalyticsConsent();
  const { config, ready } = useMenuOperations();

  const validSizes = useMemo<PricedSize[]>(() => {
    const seen = new Set<string>();
    return (item?.sizes ?? []).filter(size => {
      if (!size || typeof size.label !== "string") return false;
      const label = size.label.trim().toLowerCase();
      if (!label || seen.has(label)) return false;
      seen.add(label);
      return hasValidSizePrice(size);
    }).filter(hasValidSizePrice);
  }, [item]);
  const addOnGroups = useMemo(() => item ? effectiveAddOnGroups(item,config) : [], [item,config]);
  const validAddOns = useMemo(() => addOnGroups.flatMap(group => group.items).filter(hasValidAddOnPrice), [addOnGroups]);

  const [sizeQuantities, setSizeQuantities] = useState<Record<string, number>>(() => {
    if (editingItem) {
      const matchingSize = validSizes.find(size => size.label.trim().toLowerCase() === editingItem.size.label.trim().toLowerCase());
      return matchingSize ? { [matchingSize.label]: Math.min(MAX_QUANTITY, Math.max(1, editingItem.quantity)) } : {};
    }
    return validSizes.length === 1 ? { [validSizes[0].label]: 1 } : {};
  });
  const [selectedAddOns, setSelectedAddOns] = useState<Record<string, number>>(() =>
    Object.fromEntries((editingItem?.addOns ?? [])
       .flatMap(addOn => {
        const match=validAddOns.find(option=>option.name.toLowerCase()===addOn.name.toLowerCase())??validAddOns.find(option=>option.name===canonicalAddOnName(addOn.name));
        return match?[[match.name,Math.min(MAX_ADD_ON_QUANTITY,Math.max(1,addOnQuantity(addOn)))]]:[];
      }))
  );
  const [activeAddOnGroup, setActiveAddOnGroup] = useState<string | null>(null);

  useEffect(() => {
    if (!item || editingItem) return;

    const startingPrice = item.sizes
      .map((size) => size.price)
      .filter((price): price is number => typeof price === "number" && Number.isFinite(price) && price > 0)
      .sort((first, second) => first - second)[0];
    const analyticsItem = menuItemToAnalyticsItem(item, startingPrice ?? 0);
    if (analyticsItem) trackEcommerceEvent("view_item", [analyticsItem]);
  }, [consent, editingItem, item]);

  const chosenAddOns = validAddOns
    .filter(addOn => (selectedAddOns[addOn.name] ?? 0) > 0)
    .map(addOn => ({ ...addOn, quantity: selectedAddOns[addOn.name] }));
  const addOnTotal = chosenAddOns.reduce((sum, addOn) => sum + addOnCost(addOn), 0);
  const selectedPortions = validSizes
    .map(size => ({ size, quantity: sizeQuantities[size.label] ?? 0 }))
    .filter(portion => portion.quantity > 0);
  const portionCount = selectedPortions.reduce((sum, portion) => sum + portion.quantity, 0);
  const total = selectedPortions.reduce((sum, { size, quantity }) =>
    sum + (Math.round(size.price * 100) + Math.round(addOnTotal * 100)) * quantity, 0) / 100;
  const selectedGroup = addOnGroups.find(group => group.label === activeAddOnGroup);

  if (!item) return null;
  const currentItem = item;
  const available = ready && currentItem.available && currentItem.isTodayMenu === true &&
    currentItem.pricePending !== true && currentItem.archived !== true;
  const canOrder = available && portionCount > 0 && total > 0;

  function changeAddOnQuantity(name: string, delta: number) {
    setSelectedAddOns(current => ({
      ...current,
      [name]: Math.max(0, Math.min(MAX_ADD_ON_QUANTITY, (current[name] ?? 0) + delta)),
    }));
  }

  function changeSizeQuantity(label: string, delta: number) {
    setSizeQuantities(current => ({
      ...current,
      [label]: Math.max(0, Math.min(MAX_QUANTITY, (current[label] ?? 0) + delta)),
    }));
  }

  function handleSave() {
    if (!canOrder) return;
    const cartItems = selectedPortions.map(({ size, quantity }) => ({
      menuItemId: currentItem.id,
      name: currentItem.name,
      estonianName: currentItem.estonianName,
      image: currentItem.image,
      size: { label: size.label, price: size.price },
      addOns: chosenAddOns.map(({ name, price, quantity }) => ({ name, price, quantity })),
      quantity,
    }));
    if (editingItem) updateItems(editingItem.id, cartItems);
    else addItems(cartItems);
    onClose();
    openCart();
  }

  return (
    <div
      className="fixed inset-0 z-[160] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="food-details-title"
        className="no-scrollbar max-h-[92vh] w-full overflow-x-hidden overflow-y-auto overscroll-contain rounded-t-[28px] bg-[#FFF8EC] shadow-2xl sm:max-w-[620px] sm:rounded-[28px]"
        onClick={(
          event
        ) =>
          event.stopPropagation()
        }
      >

        {/* HEADER */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#321B29]/10 bg-[#FFF8EC] px-5 py-5 sm:px-6">

          <div className="flex min-w-0 items-center gap-3">
            {currentItem.image && <MenuItemImage name={currentItem.name} image={currentItem.image}
              sizes="72px" className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-xl" />}
            <div className="min-w-0">
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#B9472E]">
                {editingItem ? "Edit your meal" : "Build your meal"}
              </p>
              <h2 id="food-details-title" className="mt-1 break-words font-[var(--font-cormorant)] text-3xl font-bold leading-tight text-[#321B29]">
                {currentItem.name}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#321B29]/10 text-[#321B29] transition hover:bg-[#321B29] hover:text-white"
            aria-label="Close"
          >
            <X size={20} />
          </button>

        </div>

        <div className="px-5 py-6 sm:px-6">

          {!ready && <p role="alert" className="mb-3 text-sm font-bold text-[#B9472E]">Checking current menu prices and availability…</p>}
          {/* DESCRIPTION */}
          <p className="text-sm font-semibold leading-6 text-[#151313]/65">
            {currentItem.description}
          </p>

          {/* SOLD OUT */}
          {(!currentItem.available || currentItem.isTodayMenu !== true || currentItem.archived === true) && (
            <div className="mt-5 rounded-xl border border-[#B9472E]/20 bg-[#B9472E]/10 px-4 py-3">

              <p className="font-extrabold text-[#B9472E]">
                Not available today
              </p>

              <p className="mt-1 text-xs font-semibold leading-5 text-[#151313]/60">
                This meal is currently unavailable and cannot be added to the cart.
              </p>

            </div>
          )}

          {/* PRICE PENDING */}
          {currentItem.available &&
            (currentItem.pricePending === true || validSizes.length === 0) && (
              <div className="mt-5 rounded-xl border border-[#D89A27]/30 bg-[#D89A27]/10 px-4 py-3">

                <p className="font-extrabold text-[#321B29]">
                  Price not available yet
                </p>

                <p className="mt-1 text-xs font-semibold leading-5 text-[#151313]/60">
                  This meal is listed on the menu, but its confirmed price has not been added yet.
                </p>

              </div>
            )}

          {validSizes.length > 0 && (
            <section className="mt-5">
              <h3 className="font-[var(--font-cormorant)] text-2xl font-bold text-[#321B29]">
                Select portion and quantity
              </h3>
              <div className="mt-3 space-y-2">
                {validSizes.map(size => {
                  const count = sizeQuantities[size.label] ?? 0;
                  return (
                    <div key={size.label} className={`rounded-xl border bg-white px-4 py-3 ${count ? "border-[#D89A27]" : "border-[#321B29]/10"}`}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-words text-sm font-bold text-[#321B29]">{size.label}</p>
                          <p className="mt-1 text-xs font-semibold text-[#B9472E]">€{size.price.toFixed(2)} each</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button type="button" aria-label={`Decrease ${size.label} quantity`} disabled={!available || count === 0}
                            onClick={() => changeSizeQuantity(size.label, -1)} className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#321B29]/15 text-[#321B29] disabled:opacity-30"><Minus size={16}/></button>
                          <span aria-live="polite" aria-label={`${size.label} quantity`} className="w-7 text-center text-sm font-bold tabular-nums text-[#321B29]">{count}</span>
                          <button type="button" aria-label={`Increase ${size.label} quantity`} disabled={!available || count >= MAX_QUANTITY}
                            onClick={() => changeSizeQuantity(size.label, 1)} className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#321B29] text-white disabled:opacity-30"><Plus size={16}/></button>
                        </div>
                      </div>
                      <p className="mt-2 text-right text-sm font-bold tabular-nums text-[#321B29]">€{(size.price * count).toFixed(2)}</p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {addOnGroups.length > 0 && validSizes.length > 0 && (
            <section className="mt-5">
              <h3 className="font-[var(--font-cormorant)] text-2xl font-bold text-[#321B29]">Add-ons</h3>
              <p className="mt-1 text-xs font-semibold text-[#151313]/65">Optional · selected extras are included with each portion.</p>
              <div role="group" aria-label="Add-on groups" className="mt-2 flex flex-nowrap gap-2 overflow-x-auto py-1">
                {addOnGroups.map(group => {
                  const count = group.items.reduce((sum, addOn) => sum + (selectedAddOns[addOn.name] ?? 0), 0);
                  return <button type="button" key={group.label} aria-expanded={selectedGroup?.label === group.label}
                    onClick={() => setActiveAddOnGroup(current => current === group.label ? null : group.label)}
                    className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-bold ${selectedGroup?.label === group.label ? "border-[#321B29] bg-[#321B29] text-white" : "border-[#321B29]/15 bg-white text-[#321B29]"}`}>
                    {group.label}{count > 0 && <span>({count})</span>}<ChevronDown size={13}/>
                  </button>;
                })}
              </div>
              {selectedGroup && <div aria-label={`${selectedGroup.label} options`} className="mt-2 divide-y divide-[#321B29]/10 rounded-xl border border-[#321B29]/10 bg-white px-3">
                {selectedGroup.items.map(addOn => {
                  const count = selectedAddOns[addOn.name] ?? 0;
                  const priced = hasValidAddOnPrice(addOn);
                  return (
                    <div key={addOn.name} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[#321B29]">{addOn.name}</p>
                        <p className="text-xs font-semibold text-[#B9472E]">{priced ? `€${addOn.price.toFixed(2)} each` : "Price pending"}</p>
                        {priced && count > 0 && <p className="text-xs font-bold text-[#321B29]">€{addOnCost({price: addOn.price, quantity: count}).toFixed(2)} per portion</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" aria-label={`Decrease ${addOn.name}`} disabled={!available || !priced || count === 0} onClick={() => changeAddOnQuantity(addOn.name, -1)} className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#321B29]/15 text-[#321B29] disabled:opacity-30"><Minus size={16}/></button>
                        <span aria-live="polite" className="w-6 text-center text-sm font-bold text-[#321B29]">{count}</span>
                        <button type="button" aria-label={`Increase ${addOn.name}`} disabled={!available || !priced || count >= MAX_ADD_ON_QUANTITY} onClick={() => changeAddOnQuantity(addOn.name, 1)} className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#321B29] text-white disabled:opacity-30"><Plus size={16}/></button>
                      </div>
                    </div>
                  );
                })}
              </div>}
            </section>
          )}

          {validSizes.length > 0 && (
            <section className="mt-5 border-t border-[#321B29]/10 pt-4" aria-label="Order summary">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#321B29]/65">Order summary</h3>
              {portionCount === 0 && <p className="mt-2 text-sm text-[#321B29]/65">Select at least one portion to order.</p>}
              {selectedPortions.map(({ size, quantity }) => (
                <div key={size.label} className="mt-2 flex items-start justify-between gap-3 text-sm font-semibold text-[#321B29]">
                  <span>{quantity} × {size.label} {currentItem.name}</span>
                  <span className="shrink-0 tabular-nums">€{(size.price * quantity).toFixed(2)}</span>
                </div>
              ))}
              {portionCount > 0 && chosenAddOns.map(addOn => (
                <div key={addOn.name} className="mt-2 flex justify-between gap-3 text-xs text-[#321B29]/80">
                  <span>{addOn.quantity * portionCount} × {addOn.name}</span>
                  <span className="shrink-0 tabular-nums">€{(addOnCost(addOn) * portionCount).toFixed(2)}</span>
                </div>
              ))}
              <div className="mt-4 flex items-center justify-between border-t border-[#321B29]/10 pt-3" aria-live="polite">
                <p className="text-sm font-bold text-[#321B29]">Total · {portionCount} {portionCount === 1 ? "portion" : "portions"}</p>
                <p className="font-[var(--font-cormorant)] text-4xl font-bold tabular-nums text-[#321B29]">€{total.toFixed(2)}</p>
              </div>
            </section>
          )}

          {/* SAVE BUTTON */}
          <button
            type="button"
            onClick={
              handleSave
            }
            disabled={
              !canOrder
            }
            className="mt-6 w-full rounded-xl bg-[#321B29] px-5 py-4 text-sm font-extrabold text-white transition hover:bg-[#D89A27] hover:text-[#321B29] disabled:cursor-not-allowed disabled:bg-[#321B29]/30 disabled:text-white"
          >
            {!currentItem.available || currentItem.isTodayMenu !== true || currentItem.archived === true
              ? "Currently Unavailable"
              : currentItem.pricePending === true || validSizes.length === 0
                ? "Price Pending"
                : editingItem
                  ? `Update Cart · €${total.toFixed(
                      2
                    )}`
                  : `Add to Cart · €${total.toFixed(
                      2
                    )}`}
          </button>

        </div>
      </div>
    </div>
  );
}
