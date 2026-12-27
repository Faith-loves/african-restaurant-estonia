"use client";
import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { defaultMenuOperations, type MenuOperations } from "@/data/menuOperations";
import { doc,onSnapshot } from "firebase/firestore";
import { auth,db } from "@/lib/firebase/client";

const MenuOperationsContext = createContext({
  config: defaultMenuOperations, ready: false, error: "", refresh: async () => {},
  save: async (config: MenuOperations): Promise<void> => { void config; throw Error("Menu settings unavailable."); },
});
export function MenuOperationsProvider({children}:{children:React.ReactNode}) {
  const [config,setConfig] = useState(defaultMenuOperations);
  const [ready,setReady] = useState(false);
  const [error,setError] = useState("");
  const requestId=useRef(0);
  const refresh = useCallback(async () => {
    const id=++requestId.current;
    try {
      const response = await fetch("/api/menu-operations",{cache:"no-store"});
      if (!response.ok) throw Error("Menu settings could not be loaded.");
      const next = await response.json() as MenuOperations;
      if(id!==requestId.current)return;
      setConfig(current => next.version >= current.version ? next : current);
      setReady(true); setError("");
    } catch { if(id!==requestId.current)return; setReady(false); setError("Could not load the latest menu settings. Please retry."); }
  },[]);
  useEffect(() => {
    const initial = window.setTimeout(refresh,0);
    const interval = window.setInterval(()=>{if(document.visibilityState==="visible")void refresh();},60000);
    let revision:number|undefined;
    const unsubscribe=onSnapshot(doc(db,"settings","public"),snapshot=>{
      const next=Number(snapshot.data()?.menuOperationsRevision??0);
      if(revision!==undefined&&revision!==next)void refresh();
      revision=next;
    },()=>{ /* polling remains available if the listener fails */ });
    const visible=()=>{if(document.visibilityState==="visible")void refresh();};
    window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",visible);
    return () => { window.clearTimeout(initial); window.clearInterval(interval); window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",visible);unsubscribe(); };
  },[refresh]);
  const save = async (next:MenuOperations) => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw Error("Sign in again.");
    const response = await fetch("/api/menu-operations",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify(next)});
    const result = await response.json();
    if (!response.ok) throw Error(result.error ?? "Unable to save menu settings.");
    ++requestId.current;setConfig(current=>result.version>=current.version?result:current); setReady(true); setError("");
  };
  return <MenuOperationsContext.Provider value={{config,ready,error,refresh,save}}>{children}</MenuOperationsContext.Provider>;
}
export function useMenuOperations(){return useContext(MenuOperationsContext);}
