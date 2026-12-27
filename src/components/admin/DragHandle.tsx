"use client";
import { useRef, useState } from "react";
import { GripVertical } from "lucide-react";

export function moveItem(ids: readonly string[], from: string, to: string) {
  const next=[...ids], start=next.indexOf(from), end=next.indexOf(to);
  if(start<0||end<0||start===end)return next;
  next.splice(start,1); next.splice(end,0,from); return next;
}

// Pointer capture supports mouse, touch and pen; the handle alone owns the gesture.
export function useDragOrder(ids: readonly string[], onReorder: (ids:string[])=>void, disabled=false) {
  const gesture=useRef<{from:string;to:string;pointer:number}|null>(null);
  const [target,setTarget]=useState<string|null>(null);
  const [dragging,setDragging]=useState<string|null>(null);
  function clear(){gesture.current=null;setTarget(null);setDragging(null);}
  return {
    rowProps:(id:string)=>({"data-sort-id":id, className:target===id&&dragging!==id?"ring-2 ring-[#D89A27]":dragging===id?"opacity-50":""}),
    handle:(id:string,label:string)=><button type="button" disabled={disabled} title="Drag to reorder (or use arrow keys)" aria-label={`Drag ${label} to reorder`} className={`touch-none select-none rounded-lg p-2 text-[#321B29]/60 hover:bg-[#321B29]/10 focus-visible:ring-2 focus-visible:ring-[#D89A27] disabled:opacity-30 ${dragging===id?"cursor-grabbing":"cursor-grab"}`}
      onPointerDown={event=>{if(disabled||event.button!==0)return;event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);gesture.current={from:id,to:id,pointer:event.pointerId};setDragging(id);setTarget(id);}}
      onPointerMove={event=>{const active=gesture.current;if(!active||active.pointer!==event.pointerId)return;const row=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>("[data-sort-id]");const to=row?.dataset.sortId;if(to&&ids.includes(to)){active.to=to;setTarget(to);}if(event.clientY<70)window.scrollBy(0,-18);else if(event.clientY>window.innerHeight-70)window.scrollBy(0,18);}}
      onPointerUp={event=>{const active=gesture.current;if(!active||active.pointer!==event.pointerId)return;clear();if(active.from!==active.to)onReorder(moveItem(ids,active.from,active.to));}}
      onPointerCancel={clear} onLostPointerCapture={clear}
      onKeyDown={event=>{if(disabled||!["ArrowUp","ArrowDown","Home","End"].includes(event.key))return;event.preventDefault();const index=ids.indexOf(id);const next=event.key==="Home"?0:event.key==="End"?ids.length-1:index+(event.key==="ArrowUp"?-1:1);if(ids[next])onReorder(moveItem(ids,id,ids[next]));}}>
      <GripVertical size={20}/>
    </button>,
  };
}
