"use client";
import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { defaultMenuOperations, type MenuOperations } from "@/data/menuOperations";
import { auth } from "@/lib/firebase/client";

const MenuOperationsContext = createContext({
  config: defaultMenuOperations, ready: false, error: "", refresh: async () => {},
  save: async (config: MenuOperations): Promise<void> => { void config; throw Error("Menu settings unavailable."); },
});
export function MenuOperationsProvider({children}:{children:React.ReactNode}) {
  const [config,setConfig] = useState(defaultMenuOperations);
  const [ready,setReady] = useState(false);
  const [error,setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/menu-operations",{cache:"no-store"});
      if (!response.ok) throw Error("Menu settings could not be loaded.");
      const next = await response.json() as MenuOperations;
      setConfig(current => next.version >= current.version ? next : current);
      setReady(true); setError("");
    } catch { setReady(false); setError("Could not load the latest menu settings. Please retry."); }
  },[]);
  useEffect(() => {
    const initial = window.setTimeout(refresh,0);
    const interval = window.setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return () => { window.clearTimeout(initial); window.clearInterval(interval); window.removeEventListener("focus",refresh); };
  },[refresh]);
  const save = async (next:MenuOperations) => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw Error("Sign in again.");
    const response = await fetch("/api/menu-operations",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify(next)});
    const result = await response.json();
    if (!response.ok) throw Error(result.error ?? "Unable to save menu settings.");
    setConfig(result); setReady(true); setError("");
  };
  return <MenuOperationsContext.Provider value={{config,ready,error,refresh,save}}>{children}</MenuOperationsContext.Provider>;
}
export function useMenuOperations(){return useContext(MenuOperationsContext);}
