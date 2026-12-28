import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import {createHash,randomUUID} from "node:crypto";
const deps=new Map([["node:crypto",{createHash,randomUUID}]]);
function load(file){
 const exports={};
 const code=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","exports",code)(name=>{
   if(!deps.has(name)){assert.ok(name.startsWith("@/"),name);deps.set(name,load("src/"+name.slice(2)+".ts"));}
   return deps.get(name);
 },exports);return exports;
}
const docs=new Map();let listReads=0,markerReads=0,authReads=0,commits=0;
const ref=(collection,id)=>({collection,id,key:collection+"/"+id});
const snapshot=reference=>({id:reference.id,ref:reference,exists:docs.has(reference.key),data:()=>docs.get(reference.key)});
function writer(){
 const pending=[];
 return {set:(reference,body)=>pending.push(()=>docs.set(reference.key,body)),
 create:(reference,body)=>pending.push(()=>{assert.ok(!docs.has(reference.key));docs.set(reference.key,body);}),
 update:(reference,field,value,_,timestamp)=>pending.push(()=>{const old=docs.get(reference.key);docs.set(reference.key,{...old,readBy:{...old.readBy,[field.parts[1]]:value},updatedAt:timestamp});}),
 get:async reference=>snapshot(reference),
 commit:async()=>{pending.forEach(fn=>fn());commits++;}};
}
const db={
 collection:name=>({doc:id=>ref(name,id),orderBy:()=>({limit:()=>({get:async()=>{listReads++;return{docs:[...docs.keys()].filter(k=>k.startsWith("adminNotifications/")).map(k=>snapshot(ref("adminNotifications",k.split("/")[1])))};}})})}),
 getAll:async(...refs)=>{markerReads+=refs.length;return refs.map(snapshot);},
 batch:writer,
 runTransaction:async fn=>{const tx=writer();const response=await fn(tx);await tx.commit();return response;},
};
let admin={role:"owner",active:true},uid="admin-1",allowed=true;
deps.set("@/lib/firebase/admin",{adminDb:db});
deps.set("firebase-admin/firestore",{FieldValue:{serverTimestamp:()=>({toDate:()=>new Date("2026-12-28T09:00:00Z")})},FieldPath:class{constructor(...parts){this.parts=parts;}}});
deps.set("@/lib/server/requireAdmin",{getAdminAuthorization:async()=>{authReads++;if(!allowed)throw Error("FORBIDDEN");return{admin,decodedToken:{uid}};}});
deps.set("next/server",{NextResponse:{json:(body,options={})=>({status:options.status??200,body,headers:options.headers})}});
const route=load("src/app/api/admin/notifications/route.ts");
const notification=load("src/lib/admin/notifications.ts");
const get=revision=>route.GET(new Request("https://example.test/api/admin/notifications"+(revision?"?revision="+revision:"")));
const patch=id=>route.PATCH(new Request("https://example.test/api/admin/notifications",{method:"PATCH",body:JSON.stringify({id})}));
await notification.createAdminNotification({type:"order",resourceId:"fixture1",reference:"test"});
await notification.createAdminNotification({type:"catering",resourceId:"fixture2",reference:"event"});
assert.equal(commits,2);
assert.equal(docs.size,4,"one small revision document for each authorized category");
let r=await get();assert.equal(r.status,200);assert.equal(r.body.unreadCount,2);
const original=r.body.revision;
const initialListReads=listReads,initialMarkers=markerReads;
for(let i=0;i<10;i++){const unchanged=await get(original);assert.equal(unchanged.body.unchanged,true);}
assert.equal(listReads,initialListReads,"quiet polls must not download notification list");
assert.equal(markerReads-initialMarkers,20,"owner polls only two revision docs plus current auth");
assert.equal(authReads,11,"every request rechecks admin permission");
await notification.createAdminNotification({type:"order",resourceId:"fixture3",reference:"test2"});
r=await get(original);assert.equal(r.body.unreadCount,3);assert.notEqual(r.body.revision,original);
const beforeMark=r.body.revision;
docs.get("adminNotifications/order_fixture1").readBy["other-admin"]=true;
assert.equal((await patch("order_fixture1")).status,200);
r=await get(beforeMark);assert.equal(r.body.unreadCount,2);
assert.equal(docs.get("adminNotifications/order_fixture1").readBy["other-admin"],true,"marking read preserves another admin's receipt");
assert.equal(docs.get("adminNotifications/order_fixture1").readBy[uid],true);
const beforeRepeatedMark=r.body.revision;
assert.equal((await patch("order_fixture1")).status,200);
assert.equal((await get(beforeRepeatedMark)).body.unchanged,true,"already-read notification does not bump marker");
admin={role:"admin",active:true,permissions:{manageOrders:true}};
r=await get(beforeRepeatedMark);assert.equal(r.body.notifications.length,2);assert.ok(r.body.notifications.every(n=>n.type==="order"));
const orderOnlyRevision=r.body.revision;
assert.equal((await patch("catering_fixture2")).status,404);
await notification.createAdminNotification({type:"catering",resourceId:"fixture4",reference:"event2"});
assert.equal((await get(orderOnlyRevision)).body.unchanged,true,"unrelated role changes do not expose activity");
uid="admin-2";r=await get(orderOnlyRevision);assert.equal(r.body.unreadCount,2);assert.notEqual(r.body.revision,orderOnlyRevision);
admin={role:"admin",active:true,permissions:{manageMenu:true}};
const beforeNoPermission=markerReads;
r=await get();assert.equal(r.body.unreadCount,0);assert.equal(markerReads,beforeNoPermission);
allowed=false;const beforeDenied=markerReads;assert.equal((await get()).status,403);assert.equal(markerReads,beforeDenied);
console.log("PASS: atomic notification/revision creation, quiet polls skip list scans, per-role and per-user isolation, new events and read receipts update, duplicate read no-op, denied accounts read no markers.");
