import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const deps=new Map();
function load(file){
 const exports={};
 const compiled=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 new Function("require","exports",compiled)(name=>{
  if(deps.has(name))return deps.get(name);
  assert.ok(name.startsWith("@/"),name);
  const value=load("src/"+name.slice(2)+".ts");deps.set(name,value);return value;
 },exports);
 return exports;
}
const ops=load("src/data/menuOperations.ts");
const base=ops.defaultMenuOperations;
const sourceFoods=[
 {id:"egusi-soup",category:"SOUP",name:"Egusi Soup",addOns:[{name:"EXTRA CRUNCH",price:2},{name:"Chicken",price:5}]},
 {id:"afang-soup",category:"SOUP",name:"Afang Soup",addOns:[{name:"ICE PACK",price:1},{name:"Chicken",price:6}]},
 {id:"peppered-chicken",category:"PROTEIN",name:"Peppered Chicken",sizes:[{label:"Small",price:6.5},{label:"Medium",price:13},{label:"Large",price:26}]},
 {id:"coke",category:"DRINKS",name:"Coca-Cola",sizes:[{label:"Can 0.33 L",price:2.45},{label:"0.50 L",price:3},{label:"1.50 L",price:5}]},
];
const namedVariant={id:"meal",category:"MAIN DISH",addOns:[{name:"Peppered Chicken (Large)",price:20}]};
const namedConfig={...base,catalogue:ops.discoverAddOnCatalogue([...sourceFoods,namedVariant])};
const namedProtein=ops.effectiveAddOnGroups(namedVariant,namedConfig).find(group=>group.label==="Extra Protein").items;
assert.equal(namedProtein.find(item=>item.name==="Peppered Chicken (Large)").price,20);
assert.ok(!namedProtein.some(item=>item.name==="Chicken — Large"),"Do not duplicate an existing saved size");
assert.ok(!ops.effectiveAddOnGroups({id:"bbq",category:"BBQ",addOns:namedVariant.addOns},namedConfig).some(group=>group.items.some(item=>item.name==="Peppered Chicken (Large)")));
const catalogue=ops.discoverAddOnCatalogue(sourceFoods);
const config={...base,catalogue};
const extras=food=>ops.effectiveAddOnGroups(food,config).find(group=>group.label==="Other Extras")?.items;
assert.equal(extras(sourceFoods[0]).find(item=>item.name==="Ice Pack").price,1);
assert.equal(extras(sourceFoods[1]).find(item=>item.name==="Extra Crunch").price,2);
assert.equal(extras({id:"rice",category:"MAIN DISH"}).length,2);
assert.equal(extras({id:"bbq",category:"BBQ"}),undefined);
assert.equal(extras({id:"vegan",category:"VEGAN OPTIONS"}),undefined);
const option=(food,name,cfg=config)=>ops.effectiveAddOnGroups(food,cfg).flatMap(group=>group.items).find(item=>item.name===name);
assert.deepEqual([option(sourceFoods[0],"Chicken").price,option(sourceFoods[1],"Chicken").price],[5,6]);
assert.equal(option(sourceFoods[0],"Chicken — Large").price,26);
assert.equal(option(sourceFoods[0],"Coca-Cola 1.50 L").price,5);
const drinkFamily=ops.addOnFamilies(ops.orderedAddOns(ops.getGlobalAddOnCatalogue(config),"Drinks",config)).find(row=>row.label==="Coca-Cola");
assert.equal(drinkFamily.items.length,3);
const disabled={...config,addOns:drinkFamily.items.map(item=>({...item,available:false,priceOverride:false}))};
for(const item of drinkFamily.items)assert.equal(option(sourceFoods[0],item.name,disabled),undefined);
assert.equal(option(sourceFoods[0],"Coca-Cola Zero 0.50 L",disabled).price,3);
const renamed={...config,addOns:[{group:"Extra Protein",name:"Chicken",displayName:"Grilled Chicken",price:null,available:true,priceOverride:false,sizes:[{label:"Large",price:15,available:true},{label:"Medium",price:10,available:false}]}]};
const persisted=ops.validateMenuOperations(renamed);
assert.equal(persisted.catalogue,undefined,"Derived data must never be written over saved menu data");
assert.equal(option(sourceFoods[0],"Grilled Chicken",renamed).price,5,"Rename-only preserves per-food price");
assert.equal(option(sourceFoods[1],"Grilled Chicken",renamed).price,6);
assert.equal(option(sourceFoods[0],"Grilled Chicken — Large",renamed).price,15);
assert.equal(option(sourceFoods[0],"Grilled Chicken — Medium",renamed),undefined);
assert.equal(option(sourceFoods[0],"Chicken",renamed),undefined);
assert.throws(()=>ops.validateAddOnDisplayNames({...config,addOns:[{group:"Extra Protein",name:"Chicken",displayName:"Cutlery",price:5,available:true}]}));
const ordered=ops.validateMenuOperations({...config,foodOrder:{SOUP:["afang-soup","egusi-soup"]},addOnOrder:{Drinks:[ops.addOnKey("Drinks","Evian Water 0.50 L"),...drinkFamily.items.map(item=>ops.addOnKey(item.group,item.name))]}});
assert.deepEqual(ops.orderedFoods(sourceFoods.slice(0,2),"SOUP",ordered).map(food=>food.id),["afang-soup","egusi-soup"]);
assert.equal(ops.effectiveAddOnGroups(sourceFoods[0],{...ordered,catalogue}).find(group=>group.label==="Drinks").items[0].name,"Evian Water 0.50 L");
console.log("PASS: all global Other Extras, legacy mixed prices, grouped drink sizes, family and variant availability, renaming, customer add-on ordering and food ordering.");

const hours=load("src/data/openingHours.ts");
assert.deepEqual(hours.weeklyHoursLines(hours.defaultOpeningHours),["Monday–Sunday: 09:00–23:00"]);
const special=hours.validateOpeningHours({...hours.defaultOpeningHours,exceptions:[
{id:"holiday",kind:"holiday",date:"2026-12-27",title:"Special holiday hours",open:"12:00",close:"20:00",closed:false,locations:["contact","footer"]},
{id:"break",kind:"break",date:"2026-12-27",title:"Kitchen break",open:"14:00",close:"15:00",closed:false,locations:["home","announcement"]}]});
assert.match(hours.hoursNotices(special,"contact",new Date("2026-12-27T10:00:00Z"))[0],/12:00–20:00/);
assert.equal(hours.hoursNotices(special,"home",new Date("2026-12-27T12:30:00Z")).length,1);
assert.equal(hours.hoursNotices(special,"home",new Date("2026-12-27T13:01:00Z")).length,0);
assert.equal(hours.hoursNotices(special,"footer",new Date("2026-12-28T00:00:00Z")).length,0);
assert.throws(()=>hours.validateOpeningHours({...special,exceptions:[{...special.exceptions[0],open:"23:00",close:"09:00"}]}));
console.log("PASS: opening hours defaults, holiday and break placements, Tallinn local time, expiry and input validation.");

const finance=load("src/lib/orderFinance.ts");
const order={id:"x",status:"cancelled",subtotal:30};
assert.equal(finance.defaultFinance(order).paymentStatus,"cancelled");
assert.equal(finance.paymentLabel(undefined,"cancelled"),"Cancelled / No Payment");
const paid={...finance.defaultFinance({...order,status:"confirmed"}),paymentStatus:"paid",method:"cash",paymentDate:"2026-12-20",refunds:[{date:"2026-12-21",amount:10}]};
assert.equal(finance.defaultFinance({...order,finance:paid}).paymentStatus,"paid");
assert.equal(finance.paymentLabel(paid,"cancelled"),"Partially refunded");
assert.equal(finance.validateFinance(finance.defaultFinance(order)).paymentStatus,"cancelled");
assert.equal(finance.salesSummary([{...order,finance:finance.defaultFinance(order),createdAt:"2026-12-20"}],"2026-12-01","2026-12-31").sales,0);
console.log("PASS: cancelled unpaid orders, preserved paid/refunded cancelled orders and excluded unpaid revenue.");

deps.set("react",{useState:initial=>[initial,()=>{}],useRef:initial=>({current:initial})});
deps.set("react/jsx-runtime",{jsx:(type,props)=>({type,props})});
deps.set("lucide-react",{GripVertical:"grip"});
const drag=load("src/components/admin/DragHandle.tsx");
assert.deepEqual(drag.moveItem(["a","b","c"],"a","c"),["b","c","a"]);
assert.deepEqual(drag.moveItem(["a","b","c"],"c","a"),["c","a","b"]);
let result;
const handle=drag.useDragOrder(["a","b","c"],ids=>result=ids).handle("a","Egusi").props;
assert.match(handle.className,/cursor-grab/);
globalThis.document={elementFromPoint:()=>({closest:()=>({dataset:{sortId:"c"}})})};
globalThis.window={innerHeight:800,scrollBy(){}};
handle.onPointerDown({button:0,pointerId:7,preventDefault(){},currentTarget:{setPointerCapture:id=>assert.equal(id,7)}});
handle.onPointerMove({pointerId:7,clientX:100,clientY:300});
handle.onPointerUp({pointerId:7});
assert.deepEqual(result,["b","c","a"],"Real pointer gesture saves the drag destination");
handle.onKeyDown({key:"ArrowDown",preventDefault(){}});
assert.deepEqual(result,["b","a","c"]);
delete globalThis.document;delete globalThis.window;
console.log("PASS: actual pointer-capture drag gesture, arbitrary drop position, grab cursor and keyboard fallback.");
