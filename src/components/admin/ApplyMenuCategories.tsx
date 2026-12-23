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
    <aside className="mb-3 flex flex-col gap-2 rounded-xl border border-[#321B29]/10 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="text-sm font-extrabold text-[#321B29]">Approved menu categories</p>
        <p className="mt-0.5 text-xs leading-5 text-[#321B29]/75">Save food groups, archive duplicates and keep existing prices and photos.</p>
        {message && <p role="status" className="mt-1 text-xs font-bold text-[#321B29]">{message}</p>}
        {error && <p role="alert" className="mt-1 text-xs font-bold text-[#B9472E]">{error}</p>}
      </div>
      <button type="button" disabled={disabled || applying} onClick={() => void apply()} className="shrink-0 self-start sm:self-center min-h-11 rounded-xl bg-[#321B29] px-5 py-3 text-sm font-extrabold text-white transition hover:bg-[#D89A27] hover:text-[#321B29] disabled:opacity-50">
        {applying ? "Saving categories…" : "Apply category changes"}
      </button>
    </aside>
  );
}
