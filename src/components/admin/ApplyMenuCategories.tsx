"use client";

import { useRef, useState } from "react";
import { applyMenuCategoryUpdates } from "@/lib/firebase/menuCategoryUpdate";

export default function ApplyMenuCategories({ disabled }: { disabled: boolean }) {
  const busy = useRef(false);
  const [applying, setApplying] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function apply() {
    if (busy.current || !window.confirm("Save the approved categories, add the new unpriced items and archive superseded fish entries and the duplicate Cow Leg (Nkwobi)? Existing prices and images will be preserved.")) return;
    busy.current = true;
    setApplying(true);
    setError("");
    setMessage("");
    try {
      const count = await applyMenuCategoryUpdates();
      setMessage(count ? `Saved category changes for ${count} menu records.` : "Categories are already up to date.");
    } catch (failure) {
      console.error("Menu category update failed:", failure);
      setError("Could not finish saving categories. Check your connection and menu permissions, then retry.");
    } finally {
      busy.current = false;
      setApplying(false);
    }
  }
  return (
    <aside className="mb-6 rounded-2xl border border-[#321B29]/10 bg-white p-5">
      <p className="font-extrabold text-[#321B29]">Approved menu categories</p>
      <p className="mt-2 text-sm leading-6 text-[#321B29]/75">Save the new food groups and vegan classifications. New items stay unavailable until priced. Superseded fish entries and the duplicate Nkwobi are archived rather than deleted.</p>
      <button type="button" disabled={disabled || applying} onClick={() => void apply()} className="mt-4 min-h-11 rounded-xl bg-[#321B29] px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#D89A27] hover:text-[#321B29] disabled:opacity-50">
        {applying ? "Saving categories…" : "Apply category changes"}
      </button>
      {message && <p role="status" className="mt-3 text-sm font-bold text-[#321B29]">{message}</p>}
      {error && <p role="alert" className="mt-3 text-sm font-bold text-[#B9472E]">{error}</p>}
    </aside>
  );
}
