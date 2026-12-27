import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const deps = new Map();
function load(file) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function("require", "exports", source)(name => {
    if (!deps.has(name)) {
      assert.ok(name.startsWith("@/"), name);
      deps.set(name, load("src/" + name.slice(2) + ".ts"));
    }
    return deps.get(name);
  }, exports);
  return exports;
}
const errors = load("src/lib/firebase/errors.ts");
for (const error of [{code:8},{code:429},{code:"resource-exhausted"},Error("Quota exceeded.")]) assert.equal(errors.isFirestoreQuotaError(error), true);
assert.equal(errors.isFirestoreQuotaError(Error("FORBIDDEN")), false);
deps.set("next/server",{NextResponse:{json:(body,options={})=>({body,status:options.status??200,headers:options.headers})}});
const replies=load("src/lib/server/adminErrors.ts");
assert.equal(replies.adminFailureResponse(Error("FORBIDDEN")).status,403);
assert.equal(replies.adminFailureResponse(Error("UNAUTHORIZED")).status,401);
assert.equal(replies.adminFailureResponse({code:8}).status,429);
assert.equal(replies.adminFailureResponse({code:8}).headers["Retry-After"],"900");
assert.equal(replies.adminFailureResponse({code:14}).status,503);
console.log("PASS: quota errors are distinct from missing permissions or expired sessions.");
let settingsReads=0, menuReads=0, quota=false, authError=null;
deps.set("@/lib/firebase/admin",{adminDb:{collection(name){if(name==="settings")return{doc(){return{get:async()=>{settingsReads++;if(quota)throw {code:8};return{exists:false};}};}};assert.equal(name,"menuItems");return{get:async()=>{menuReads++;return{docs:[]};}};}}});
deps.set("@/lib/server/requireAdmin",{requireAdminPermission:async()=>{if(authError)throw authError;}});
deps.set("next/cache",{unstable_cache:fn=>{let cached;return()=>cached??=fn();},revalidateTag(){}});
const route=load("src/app/api/menu-operations/route.ts");
const settingsRequest=new Request("https://example.invalid/api/menu-operations?settingsOnly=1");
const legacyRequest=new Request("https://example.invalid/api/menu-operations");
assert.equal((await Promise.all([route.GET(settingsRequest),route.GET(settingsRequest)]))[0].status,200);
assert.equal(settingsReads,1);
assert.equal(menuReads,0);
await Promise.all([route.GET(legacyRequest),route.GET(legacyRequest)]);
await route.GET(legacyRequest);
assert.equal(menuReads,1);
authError={code:8};
assert.equal((await route.PATCH(settingsRequest)).status,429);
authError=Error("FORBIDDEN");
assert.equal((await route.PATCH(settingsRequest)).status,403);
quota=true;
assert.equal((await route.GET(settingsRequest)).status,429);
const previousReads=settingsReads;
assert.equal((await route.GET(settingsRequest)).status,429);
assert.equal(settingsReads,previousReads);
console.log("PASS: configuration needs one read, concurrent requests deduplicate, legacy scan caches, quota cooldown avoids repeated reads.");
deps.set("@/lib/firebase/client",{db:{}});
let connections=0, emit, fail;
deps.set("firebase/firestore",{collection:()=>({}),onSnapshot:(_query,_options,next,error)=>{connections++;emit=next;fail=error;return()=>{};}});
const shared=load("src/lib/firebase/sharedMenu.ts");
let a=0,b=0,failures=0;
const releaseA=shared.subscribeToLiveMenu(()=>a++,()=>failures++);
const releaseB=shared.subscribeToLiveMenu(()=>b++,()=>failures++);
assert.equal(connections,1);
const snap=(cached,pending,changes)=>({metadata:{fromCache:cached,hasPendingWrites:pending},docChanges:()=>Array(changes)});
emit(snap(true,false,1));assert.deepEqual([a,b],[0,0]);
emit(snap(false,false,1));assert.deepEqual([a,b],[1,1]);
emit(snap(false,false,0));assert.deepEqual([a,b],[1,1]);
emit(snap(false,true,1));assert.deepEqual([a,b],[1,1]);
emit(snap(false,false,0));assert.deepEqual([a,b],[2,2]);
fail({code:"resource-exhausted"});
assert.equal(failures,2);
shared.retryLiveMenu();shared.retryLiveMenu();assert.equal(connections,1);
const originalSetTimeout=globalThis.setTimeout;
globalThis.setTimeout=(fn,ms)=>{const t=originalSetTimeout(fn,ms);t.unref();return t;};
releaseA();releaseB();
globalThis.setTimeout=originalSetTimeout;
console.log("PASS: one shared listener, no cached/pending data replaces confirmed menu, server-confirmed changes propagate, quota retries are suppressed.");
