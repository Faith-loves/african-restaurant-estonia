"use client";
import { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from "react";
import { defaultMenuOperations, discoverAddOnCatalogue, type GlobalAddOn, type MenuOperations } from "@/data/menuOperations";
import { projectMenuClassification } from "@/data/menuCategories";
import { isHiddenMenuRecord } from "@/data/menuData";
import type { MenuItem } from "@/types/menu";
import { doc,onSnapshot } from "firebase/firestore";
import { auth,db } from "@/lib/firebase/client";
import { FIRESTORE_QUOTA_MESSAGE, FIRESTORE_QUOTA_RETRY_SECONDS, isFirestoreQuotaError } from "@/lib/firebase/errors";
import { retryLiveMenu, subscribeToLiveMenu } from "@/lib/firebase/sharedMenu";

const REFRESH_INTERVAL_MS = 300_000;
const CONNECTED_REFRESH_MS = 1_800_000;
const FOCUS_REFRESH_MS = 120_000;
const MenuOperationsContext = createContext({
  config: defaultMenuOperations, ready: false, error: "", refresh: async () => {},
  acquire: () => () => {},
  save: async (config: MenuOperations): Promise<void> => { void config; throw Error("Menu settings unavailable."); },
});

type ApiFailure = { error?: string; code?: string };
async function responseData(response: Response): Promise<ApiFailure & Partial<MenuOperations>> {
  try { return await response.json(); } catch { return {}; }
}
function retryDelay(response: Response,data:ApiFailure) {
  const seconds=Number(response.headers.get("retry-after"));
  if (Number.isFinite(seconds)&&seconds>0) return Math.min(3600,seconds)*1000;
  return data.code==="FIRESTORE_QUOTA"||response.status===429?FIRESTORE_QUOTA_RETRY_SECONDS*1000:30_000;
}

export function MenuOperationsProvider({children}:{children:React.ReactNode}) {
  const [consumers,setConsumers]=useState(0);
  const [settings,setSettings]=useState(defaultMenuOperations);
  const [catalogue,setCatalogue]=useState<GlobalAddOn[]>([]);
  const [settingsReady,setSettingsReady]=useState(false);
  const [catalogueReady,setCatalogueReady]=useState(false);
  const [settingsError,setSettingsError]=useState("");
  const [catalogueError,setCatalogueError]=useState("");
  const enabled=consumers>0;
  const active=useRef(false);
  const requestId=useRef(0);
  const inFlight=useRef<Promise<void>|null>(null);
  const lastRequestAt=useRef(0);
  const retryAt=useRef(0);
  const currentVersion=useRef(0);
  const revisionConnected=useRef(false);
  const knownRevision=useRef<number|undefined>(undefined);
  const revisionRetry=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const retriedRevision=useRef<number|undefined>(undefined);

  const acquire=useCallback(()=>{
    setConsumers(count=>count+1);
    return ()=>setConsumers(count=>Math.max(0,count-1));
  },[]);

  const refresh=useCallback(async function refreshSettings() {
    if (!active.current) return;
    retryLiveMenu();
    if (inFlight.current) return inFlight.current;
    if (Date.now()<retryAt.current) return;
    const id=++requestId.current;
    lastRequestAt.current=Date.now();
    const pending=(async()=>{
      try {
        // Only one settings document. Catalogue comes from the shared live menu query.
        const response=await fetch("/api/menu-operations?settingsOnly=1",{cache:"no-store"});
        const data=await responseData(response);
        if(id!==requestId.current||!active.current)return;
        if(!response.ok){
          retryAt.current=Date.now()+retryDelay(response,data);
          setSettingsReady(false);
          setSettingsError(data.error || "Could not load the latest menu settings. Please retry.");
          return;
        }
        if(!Number.isSafeInteger(data.version)||!Array.isArray(data.categories)||!Array.isArray(data.addOns)){
          retryAt.current=Date.now()+30_000;
          setSettingsReady(false);setSettingsError("Menu settings could not be verified. Please retry.");return;
        }
        const next=data as MenuOperations;
        if(next.version>=currentVersion.current){
          currentVersion.current=next.version;
          setSettings(next);
        }
        retryAt.current=0;setSettingsError("");
        const staleRevision=knownRevision.current!==undefined&&currentVersion.current<knownRevision.current;
        setSettingsReady(!staleRevision);
        if(staleRevision&&!revisionRetry.current&&retriedRevision.current!==knownRevision.current){
          retriedRevision.current=knownRevision.current;
          revisionRetry.current=setTimeout(()=>{revisionRetry.current=undefined;void refreshSettings();},1000);
        }
      } catch {
        if(id!==requestId.current||!active.current)return;
        retryAt.current=Date.now()+30_000;
        setSettingsReady(false);
        setSettingsError("Could not load the latest menu settings. Please retry.");
      }
    })();
    inFlight.current=pending;
    try {await pending;} finally {if(inFlight.current===pending)inFlight.current=null;}
  },[]);

  useEffect(()=>{
    if(!enabled)return;
    active.current=true;
    queueMicrotask(()=>{if(active.current){setSettingsReady(false);setCatalogueReady(false);void refresh();}});

    const unsubscribeMenu=subscribeToLiveMenu(snapshot=>{
      try {
        const foods=snapshot.docs.flatMap(item=>{
          const data=item.data();
          if(data.archived||isHiddenMenuRecord(item.id,data.category))return [];
          return [{...data,...projectMenuClassification(item.id,data),id:item.id} as MenuItem];
        });
        setCatalogue(discoverAddOnCatalogue(foods));setCatalogueReady(true);setCatalogueError("");
      } catch {
        setCatalogueReady(false);setCatalogueError("The saved menu catalogue could not be verified. No changes have been made.");
      }
    },error=>{
      setCatalogueReady(false);
      setCatalogueError(isFirestoreQuotaError(error)?FIRESTORE_QUOTA_MESSAGE:"The live menu catalogue is unavailable. Please retry.");
    });
    const unsubscribeRevision=onSnapshot(doc(db,"settings","public"),{includeMetadataChanges:true},snapshot=>{
      revisionConnected.current=!snapshot.metadata.fromCache&&!snapshot.metadata.hasPendingWrites;
      if(!revisionConnected.current)return;
      const next=Number(snapshot.data()?.menuOperationsRevision??0);
      const changed=knownRevision.current!==undefined&&knownRevision.current!==next;
      if(changed)retriedRevision.current=undefined;
      knownRevision.current=next;
      if(changed||next>currentVersion.current){setSettingsReady(false);void refresh();}
    },()=>{ revisionConnected.current=false; });
    const refreshIfDue=()=>{
      if(document.visibilityState!=="visible")return;
      retryLiveMenu();
      const delay=revisionConnected.current&&!retryAt.current ? CONNECTED_REFRESH_MS : FOCUS_REFRESH_MS;
      if(document.visibilityState==="visible"&&Date.now()-lastRequestAt.current>=delay)void refresh();
    };
    const interval=window.setInterval(refreshIfDue,REFRESH_INTERVAL_MS);
    window.addEventListener("focus",refreshIfDue);document.addEventListener("visibilitychange",refreshIfDue);
    return ()=>{
      active.current=false;revisionConnected.current=false;++requestId.current;inFlight.current=null;
      clearTimeout(revisionRetry.current);revisionRetry.current=undefined;
      clearInterval(interval);unsubscribeMenu();unsubscribeRevision();
      window.removeEventListener("focus",refreshIfDue);document.removeEventListener("visibilitychange",refreshIfDue);
    };
  },[enabled,refresh]);

  const ready=enabled&&settingsReady&&catalogueReady;
  const config=useMemo(()=>({...settings,catalogue}),[settings,catalogue]);
  const error=settingsError||catalogueError;
  const save=async(next:MenuOperations)=>{
    if(!ready)throw Error(error||"The saved menu has not been verified. Please retry before making changes.");
    const user=auth.currentUser;
    if(!user)throw Error("Sign in again.");
    const send=async(forceRefresh:boolean)=>fetch("/api/menu-operations?settingsOnly=1",{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:`Bearer ${await user.getIdToken(forceRefresh)}`},body:JSON.stringify({...next,catalogue:undefined})});
    let response=await send(false);
    // A 401 is returned before mutation; refresh the token exactly once.
    if(response.status===401)response=await send(true);
    const result=await responseData(response);
    if(!response.ok){
      if(response.status===429||response.status>=500){
        retryAt.current=Date.now()+retryDelay(response,result);
        setSettingsReady(false);setSettingsError(result.error||"Menu settings are temporarily unavailable.");
      } else if(response.status===409) {
        setSettingsReady(false);void refresh();
      }
      throw Error(result.error||"Unable to save menu settings.");
    }
    if(!Number.isSafeInteger(result.version)||!Array.isArray(result.categories)||!Array.isArray(result.addOns)){
      setSettingsReady(false);void refresh();throw Error("The save result could not be confirmed. Reload the latest settings.");
    }
    ++requestId.current;currentVersion.current=result.version as number;
    setSettings(result as MenuOperations);setSettingsReady(true);setSettingsError("");retryAt.current=0;
  };
  return <MenuOperationsContext.Provider value={{config,ready,error,refresh,save,acquire}}>{children}</MenuOperationsContext.Provider>;
}
export function useMenuOperations(){
  const context=useContext(MenuOperationsContext);
  const {acquire}=context;
  useEffect(()=>acquire(),[acquire]);
  return context;
}
