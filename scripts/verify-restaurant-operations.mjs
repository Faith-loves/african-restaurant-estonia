import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const deps=new Map();
function load(file) {
 const exports={};
 const output=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 new Function("require","exports",output)(name=>{
  if(deps.has(name))return deps.get(name);
  assert.ok(name.startsWith("@/"),name);
  return load("src/"+name.slice(2)+".ts");
 },exports);
 return exports;
}
const cats=load("src/data/menuCategories.ts"),ops=load("src/data/menuOperations.ts");
const finance=load("src/lib/orderFinance.ts");
const base=ops.defaultMenuOperations;
const soup={id:"egusi-soup",category:"SOUP",addOns:[{name:"Chicken",price:4}]};
assert.equal(cats.projectMenuClassification("egusi-soup",{category:"MAIN DISH",menuCategoryRevision:"owner-category-groups-v1"}).category,"SOUP");
assert.equal(cats.projectMenuClassification("goat-meat-peppersoup",{category:"STARTER",menuCategoryRevision:"owner-category-groups-v1"}).category,"STARTER");
const custom={id:"CUSTOM:grill-specials",label:"Grill Specials",groups:["Drinks","Sides"]};
const config=ops.validateMenuOperations({...base,categories:[...base.categories,custom],addOns:[
 {group:"Extra Protein",name:"Chicken",price:8,available:true},
 {group:"Drinks",name:"Coca-Cola 0.50 L",price:3,available:false},
 {group:"Sauce",name:"Ketchup",price:null,available:false,deleted:true},
 {group:"Sides",name:"Garlic Bread",price:4,available:true}
]});
const byName=(food,name,cfg=config)=>ops.effectiveAddOnGroups(food,cfg).flatMap(group=>group.items).find(item=>item.name===name);
assert.equal(byName(soup,"Chicken").price,8);
assert.equal(byName({id:"rice",category:"MAIN DISH",addOns:[{name:"Chicken",price:6}]},"Chicken").price,8);
assert.equal(byName(soup,"Coca-Cola 0.50 L"),undefined);
assert.equal(byName(soup,"Ketchup"),undefined);
assert.equal(byName(soup,"Garlic Bread").price,4);
assert.equal(byName({id:"vegan",category:"VEGAN OPTIONS",isVegan:true},"Garlic Bread"),undefined);
assert.equal(byName({id:"protein",category:"PROTEIN"},"Chicken"),undefined);
assert.equal(byName({id:"drink",category:"DRINKS"},"Garlic Bread"),undefined);
assert.deepEqual(ops.effectiveAddOnGroups({id:"custom",category:custom.id},config).map(group=>group.label),["Drinks","Sides"]);
assert.equal(cats.projectMenuClassification("new",{category:custom.id,menuCategoryRevision:cats.MENU_CATEGORY_REVISION}).category,custom.id);
assert.ok(ops.categoryPairs(config).some(([id,label])=>id===custom.id&&label===custom.label));
assert.throws(()=>ops.validateMenuOperations({...config,categories:config.categories.filter(item=>item.id!=="SOUP")}));
assert.throws(()=>ops.validateMenuOperations({...config,addOns:[{group:"Drinks",name:"Bad",price:-1,available:true}]}));
const availabilityOnly={...base,addOns:[{group:"Extra Protein",name:"Chicken",price:null,available:true,priceOverride:false}]};
assert.equal(byName(soup,"Chicken",availabilityOnly).price,4);
assert.equal(byName(soup,"Chicken",{...availabilityOnly,addOns:[{...availabilityOnly.addOns[0],available:false}]}),undefined);
console.log("PASS: traditional soup migration, custom categories, central overrides, availability, archival, vegan/BBQ rules and preserved legacy prices.");

const paid={paymentStatus:"paid",method:"card",paymentDate:"2026-12-20",baseAmount:45,deliveryCharge:5,vatAmount:9,refunds:[{date:"2026-12-21",amount:10},{date:"2026-12-22",amount:5}]};
assert.equal(finance.validateFinance({...paid,baseAmount:0},45).baseAmount,45,"food subtotal is authoritative");
assert.equal(finance.totalAmount(paid),50);
assert.equal(finance.paymentLabel(paid),"Partially refunded");
assert.throws(()=>finance.validateFinance({...paid,refunds:[{date:"2026-12-22",amount:51}]}));
assert.throws(()=>finance.validateFinance({...paid,method:null}));
assert.throws(()=>finance.validateFinance({...paid,paymentStatus:"pending"}));
assert.throws(()=>finance.validateFinance({...paid,vatAmount:51}));
assert.throws(()=>finance.validateFinance({...paid,deliveryCharge:-4}));
assert.deepEqual(finance.dateRange("weekly","2026-12-23"),{start:"2026-12-21",end:"2026-12-27"});
assert.deepEqual(finance.dateRange("monthly","2026-12-23"),{start:"2026-12-01",end:"2026-12-31"});
assert.equal(finance.restaurantDate(new Date("2026-12-20T23:30:00Z")),"2026-12-21");
const records=[{id:"one",status:"completed",createdAt:"2026-12-20T10:00:00Z",finance:paid},{id:"two",status:"cancelled",createdAt:"2026-12-21T10:00:00Z"},{id:"three",status:"preparing",createdAt:"2026-12-22T10:00:00Z",finance:{...paid,paymentStatus:"pending",refunds:[]}}];
const summary=finance.salesSummary(records,"2026-12-01","2026-12-31");
assert.deepEqual([summary.sales,summary.refunds,summary.vat,summary.delivery,summary.net,summary.completed,summary.cancelled,summary.pending],[50,15,9,5,35,1,1,1]);
assert.equal(finance.salesSummary(records,"2026-12-21","2026-12-27").sales,0);
assert.equal(finance.salesSummary(records,"2026-12-21","2026-12-27").refunds,15);
console.log("PASS: authoritative subtotal, payment/refund validation, Tallinn date ranges and accurate daily/weekly/monthly financial totals.");

let authorized=true,permission,stored=null,publicSettings={restaurantName:"Client name"},financeRow={subtotal:45},history=[];
const reply=(body,options)=>({body,status:options?.status??200});
deps.set("next/server",{NextResponse:{json:reply}});
deps.set("next/cache",{unstable_cache:fn=>fn,revalidateTag:()=>{}});
deps.set("firebase-admin/firestore",{FieldValue:{serverTimestamp:()=>"server-timestamp"},FieldPath:{documentId:()=>"id"}});
deps.set("@/lib/server/requireAdmin",{requireAdminPermission:async(_,key)=>{permission=key;if(!authorized)throw Error("FORBIDDEN");return{decodedToken:{uid:"admin"}};}});
const menuRows=new Map([["priced",{name:"Meal",category:"MAIN DISH",available:false,sizes:[{price:10}],isTodayMenu:false}],["partial",{name:"Partially priced",category:"MAIN DISH",available:false,pricePending:true,sizes:[{label:"Small",price:9},{label:"Large"}]}],["unpriced",{category:"MAIN DISH",available:false,sizes:[{}]}],["archived",{category:"MAIN DISH",archived:true,available:false,sizes:[{price:10}]}],["egusi-soup",{category:"MAIN DISH",menuCategoryRevision:"owner-category-groups-v1",available:true,isTodayMenu:true,sizes:[{price:15}]}]]);
const menuRef=id=>({id,kind:"menu"});
const opsRef={kind:"ops"},orderRef={kind:"order",collection:()=>({doc:()=>({kind:"history"})})};
let menuScans=0, menuDocumentsRead=0, settingsWrites=0;
const documents=(after="",limit=Infinity)=>{const docs=[...menuRows.keys()].sort().filter(id=>id>after).slice(0,limit).map(id=>({id,ref:menuRef(id),data:()=>menuRows.get(id)}));menuScans++;menuDocumentsRead+=docs.length;return{docs};};
const db={
 collection:name=>name==="menuItems"?{kind:"menu",get:async()=>documents(),orderBy:()=>({limit:n=>({kind:"page",limit:n,startAfter:after=>({kind:"page",limit:n,after})})}),where:(_field,_op,value)=>({limit:()=>({kind:"query",value})})}:name==="settings"?{doc:id=>id==="public"?{kind:"public"}:({...opsRef,get:async()=>({exists:!!stored,data:()=>stored})})}:{doc:()=>orderRef},
 runTransaction:async fn=>fn({
  get:async ref=>ref.kind==="ops"?{exists:!!stored,data:()=>stored}:ref.kind==="menu"?documents():ref.kind==="page"?documents(ref.after,ref.limit):ref.kind==="query"?{empty:![...menuRows.values()].some(row=>row.category===ref.value)}:{data:()=>financeRow},
  getAll:async(...refs)=>refs.map(ref=>({id:ref.id,ref,data:()=>menuRows.get(ref.id)})),
  set:(ref,value)=>{if(ref.kind==="ops"){stored=value;settingsWrites++;}else if(ref.kind==="public")publicSettings={...publicSettings,...value};else history.push(value);},
  update:(ref,value)=>{if(ref.kind==="order")financeRow={...financeRow,...value};else menuRows.set(ref.id,{...menuRows.get(ref.id),...value});},
 })
};
deps.set("@/lib/firebase/admin",{adminDb:db});
const request=body=>new Request("https://example.com",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
const configRoute=load("src/app/api/menu-operations/route.ts");
authorized=false;assert.equal((await configRoute.PATCH(request(config))).status,403);
authorized=true;assert.equal((await configRoute.PATCH(request(config))).status,200);
assert.equal(permission,"manageMenu");assert.equal(publicSettings.restaurantName,"Client name");assert.equal(publicSettings.menuOperationsRevision,1);assert.equal((await configRoute.GET(new Request("https://example.com/api/menu-operations?settingsOnly=1"))).body.version,1);
assert.equal((await configRoute.PATCH(request(config))).status,409,"reject stale settings write");
menuRows.set("custom",{category:custom.id,available:true,sizes:[{price:9}]});
assert.equal((await configRoute.PATCH(request({...stored,categories:stored.categories.filter(item=>item.id!==custom.id)}))).status,400);

const saveRequest=body=>new Request("https://example.com/api/menu-operations?settingsOnly=1",{method:"PATCH",body:JSON.stringify(body)});
let beforeScans=menuScans, beforeWrites=settingsWrites;
assert.equal((await configRoute.PATCH(saveRequest(stored))).status,200);
assert.equal(settingsWrites,beforeWrites,"identical save does not write");assert.equal(menuScans,beforeScans,"identical save does not scan");
const previousVersion=stored.version;
assert.equal((await configRoute.PATCH(saveRequest({...stored,foodOrder:{"MAIN DISH":["priced","partial"]}}))).status,200);
assert.equal(stored.version,previousVersion+1);assert.equal(menuScans,beforeScans,"reorder does not scan");
const priceChange={...stored,addOns:stored.addOns.map((x,i)=>i===0?{...x,price:9}:x)};
assert.equal((await configRoute.PATCH(saveRequest(priceChange))).status,200);
assert.equal(menuScans,beforeScans,"existing price change does not scan");
const nameChange={...stored,addOns:stored.addOns.map((x,i)=>i===0?{...x,displayName:"Distinct Fixture Add-on"}:x)};
assert.equal((await configRoute.PATCH(saveRequest(nameChange))).status,200);
assert.equal(menuScans,beforeScans+1,"name change must use authoritative catalogue");
beforeScans=menuScans;
assert.equal((await configRoute.PATCH(saveRequest({...nameChange,version:nameChange.version-1}))).status,409);
assert.equal(menuScans,beforeScans,"stale write rejected before scanning");

const defaultName=ops.getGlobalAddOnCatalogue(ops.defaultMenuOperations).find(x=>!stored.addOns.some(y=>ops.addOnKey(x.group,x.name)===ops.addOnKey(y.group,y.name)));
assert.ok(defaultName);
const defaultOverride={...stored,addOns:[...stored.addOns,{name:defaultName.name,group:defaultName.group,price:3,available:false}]};
assert.equal((await configRoute.PATCH(saveRequest(defaultOverride))).status,200);
assert.equal(menuScans,beforeScans,"first price/availability override of a known standard add-on does not scan");
const bulk=load("src/app/api/admin/menu/availability/route.ts");
authorized=false;assert.equal((await bulk.POST(request({available:true}))).status,403);
authorized=true;const beforeRead=menuDocumentsRead;assert.equal((await bulk.POST(request({available:true}))).status,200);
assert.equal(menuDocumentsRead-beforeRead,menuRows.size,"bulk read each item once");
assert.equal(menuRows.get("priced").available,true);assert.equal(menuRows.get("priced").isTodayMenu,false);
assert.equal(menuRows.get("partial").available,true);assert.equal(menuRows.get("partial").pricePending,false);assert.equal(menuRows.get("unpriced").available,false);assert.equal(menuRows.get("archived").available,false);
assert.equal((await bulk.POST(request({available:false,category:"SOUP"}))).status,200);
assert.equal(menuRows.get("egusi-soup").available,false);assert.equal(menuRows.get("egusi-soup").isTodayMenu,true);
assert.equal(menuRows.get("priced").available,true);
for(let i=0;i<205;i++)menuRows.set("pagination-"+String(i).padStart(3,"0"),{name:"Fixture",category:"SIDES",available:false,sizes:[{price:1}]});
const priorPageReads=menuDocumentsRead;assert.equal((await bulk.POST(request({available:true}))).status,200);
assert.equal(menuDocumentsRead-priorPageReads,menuRows.size,"pagination reads each record once");
assert.ok([...menuRows].filter(([id])=>id.startsWith("pagination-")).every(([,row])=>row.available));
const payment=load("src/app/api/admin/orders/finance/route.ts");
authorized=false;assert.equal((await payment.POST(request({collection:"orders",id:"one",finance:paid}))).status,403);
authorized=true;assert.equal((await payment.POST(request({collection:"orders",id:"one",finance:{...paid,baseAmount:1},previous:null}))).status,200);
assert.equal(permission,"manageOrders");assert.equal(financeRow.total,50);assert.equal(history.length,1);
assert.equal((await payment.POST(request({collection:"orders",id:"one",finance:paid,previous:null}))).status,400);
assert.equal(history.length,1);
console.log("PASS: authorized settings and finance endpoints, rejected stale writes, assigned-category deletion guard, bulk availability protections and audited payment history.");

// Render the real admin Today's Menu component with unsaved selection state.
const jsx=(type,props,key)=>({type,props,key});
deps.set("react/jsx-runtime",{jsx,jsxs:jsx,Fragment:"fragment"});
const rows=[{id:"rice",name:"Rice",category:"MAIN DISH",available:true},{id:"soup",name:"Egusi",category:"SOUP",available:true},{id:"custom",name:"Grill",category:custom.id,available:true}];
const state=["MAIN DISH",false,false,rows,new Set(),new Set(),"","","",false];let index=0;
deps.set("react",{useState:initial=>{const pos=index++;if(!(pos in state))state[pos]=typeof initial==="function"?initial():initial;return[state[pos],next=>{state[pos]=typeof next==="function"?next(state[pos]):next;}];},useEffect:()=>{},useRef:value=>({current:value})});
deps.set("firebase/firestore",{});
deps.set("next/navigation",{useRouter:()=>({push(){}})});
deps.set("lucide-react",{});
deps.set("@/context/AdminAuthContext",{useAdminAuth:()=>({loading:false})});
deps.set("@/context/MenuOperationsContext",{useMenuOperations:()=>({config,ready:true})});
deps.set("@/components/menu/MenuItemImage",{default:"MenuItemImage"});
deps.set("@/lib/firebase/client",{db:{}});
const Today=load("src/components/admin/AdminTodayMenu.tsx").default;
function nodes(tree){return Array.isArray(tree)?tree.flatMap(nodes):tree&&typeof tree==="object"?[tree,...nodes(tree.props?.children)]:[];}
function render(){index=0;return nodes(Today());}
let tree=render();
const click=key=>tree.find(node=>node.type==="button"&&node.key===key).props.onClick();
assert.ok(tree.some(node=>node.key==="rice")&&!tree.some(node=>node.key==="soup"));
click("rice");tree=render();click("SOUP");tree=render();
assert.ok(tree.some(node=>node.key==="soup")&&!tree.some(node=>node.key==="rice"));
click("soup");tree=render();click(custom.id);tree=render();
assert.ok(tree.some(node=>node.key==="custom"));click("custom");
assert.deepEqual([...state[4]],["rice","soup","custom"]);
console.log("PASS: admin Today's Menu category switching preserves multi-category unsaved selections.");
