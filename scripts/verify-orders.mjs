import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

// Exercise checkout without sending emails or touching the live Firebase project.
const source = fs.readFileSync('src/app/api/orders/route.ts', 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const menuCategories = {};
new Function('exports', ts.transpileModule(fs.readFileSync('src/data/menuCategories.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(menuCategories);
function load(file, deps = {}) {
  const exports = {};
  new Function('require', 'exports', ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(name => {
    assert.ok(name in deps, name);
    return deps[name];
  }, exports);
  return exports;
}
const menuAddOns = load('src/data/menuAddOns.ts', { '@/data/menuCategories': menuCategories });
const menuAddOnGroups = load('src/data/menuAddOnGroups.ts', { '@/data/menuCategories': menuCategories, '@/data/menuAddOns': menuAddOns });
const ops = load('src/data/menuOperations.ts',{'@/data/menuCategories':menuCategories,'@/data/menuAddOnGroups':menuAddOnGroups});
const cartAddOns = load('src/lib/cartAddOns.ts');
async function scenario({ unavailable = false, failEmail = false, invalid = false, itemId = 'jollof', category, isVegan = false, extras = [{ name: 'Plantain', price: 0 }], expectedStatus, expectedSubtotal = 48, mixedSizes = false, config, otherFoods=[], confirmCurrentPrices = false } = {}) {
  let saved;
  let batchReads = 0;
  let emailStarts = 0;
  const waits = [];
  const menu = { category, isVegan, name: 'Jollof', available: !unavailable, isTodayMenu: true, sizes: mixedSizes ? [{label:'Small',price:15},{label:'Large',price:25}] : [{ label: 'Regular', price: 10 }], addOns: [{ name: 'Plantain', price: 2 }, { name: 'Chicken', price: 4.25 }] };
  const db = {
    collection: name => ({get:async()=>({docs:[{id:itemId,data:()=>menu},...otherFoods.map(food=>({id:food.id,data:()=>food}))]}), doc: id => ({ id, get: async () => name==="settings" && config ? ({exists:true,data:()=>config}) : ({ exists: false }), create: async value => { saved = value; }, update: async () => {} }) }),
    getAll: async (...refs) => { batchReads++; assert.equal(refs.length, 1); return refs.map(ref => ({ id: ref.id, exists: true, data: () => menu })); },
  };
  async function email() {
    emailStarts++;
    if (emailStarts === 2) waits.forEach(resolve => resolve());
    else await new Promise(resolve => waits.push(resolve));
    if (failEmail) throw new Error('Simulated email outage');
  }
  const dependencies = {
    'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'timestamp' } },
    '@/data/menuCategories': menuCategories,
    '@/data/menuAddOnGroups': menuAddOnGroups,
    '@/data/menuOperations':ops,
    '@/lib/server/menuOperations':load('src/lib/server/menuOperations.ts',{'@/lib/firebase/admin':{adminDb:db},'@/data/menuOperations':ops,'@/data/menuCategories':menuCategories,'@/data/menuData':{isHiddenMenuRecord:()=>false}}),
    '@/lib/cartAddOns': cartAddOns,
    '@/lib/firebase/admin': { adminDb: db, adminAuth: {} },
    '@/lib/email/orderEmails': { sendRestaurantOrderEmail: email, sendCustomerOrderConfirmation: email },
    '@/lib/admin/notifications': { createAdminNotification: async () => {} },
    '@/lib/server/rateLimit': { allowPublicMutation: () => ({ allowed: true }) },
    '@/lib/server/guestSession': { getGuestTokenFromRequest: () => '', hashGuestToken: () => '' },
  };
  const loadedModule = { exports: {} };
  const errors = [];
  new Function('require', 'module', 'exports', 'console', compiled)(name => {
    assert.ok(name in dependencies, name);
    return dependencies[name];
  }, loadedModule, loadedModule.exports, { ...console, error: (...args) => errors.push(args) });
  const item = { menuItemId: itemId, quantity: 2, size: { label: 'Regular', price: 0.01 }, addOns: extras };
  const response = await loadedModule.exports.POST(new Request('https://example.com/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idempotencyKey: '12345678-1234-1234-1234-123456789012', confirmCurrentPrices, details: { fulfilment: 'pickup', name: 'Test Customer', phone: '+3721234567', email: 'test@example.com' }, items: invalid ? [null] : mixedSizes ? [{...item, quantity:1, size:{label:'Small',price:0.01}},{...item, quantity:3,size:{label:'Large',price:0.01}}] : [item, item] }) }));
  const blocked = menuCategories.retiredMenuIds.has(itemId) || category === "SWALLOW/FUFU" || category === "EXTRA PROTEIN";
  assert.equal(response.status, expectedStatus ?? (invalid ? 400 : unavailable || blocked ? 409 : 201));
  if (response.status === 201) {
    assert.equal(response.body.subtotal, expectedSubtotal, 'Use database prices, ignoring submitted prices');
    if (extras.length) assert.equal(saved.items[0].addOns[0]?.quantity, extras[0]?.quantity ?? 1);
    else assert.equal(saved.items[0].addOns.length, 0);
    assert.equal(saved.items.length, 2, 'Keep separate order lines');
    if (mixedSizes) {
      assert.deepEqual(saved.items.map(line => [line.size.label,line.size.price,line.quantity]), [['Small',15,1],['Large',25,3]]);
      assert.deepEqual(saved.items.map(line => line.lineTotal), extras.length ? [15.4,76.2] : [15,75]);
    }
    assert.equal(batchReads, 1);
    assert.equal(errors.length, failEmail ? 2 : 0);
    assert.equal(emailStarts, 2, 'Attempt both emails even during an outage');
  } else assert.equal(saved, undefined);
}
await Promise.race([
  (async () => { await scenario(); await scenario({ unavailable: true }); await scenario({ invalid: true }); await scenario({ failEmail: true }); await scenario({ itemId: "cowleg" }); await scenario({ itemId: "hake" }); await scenario({ itemId: "mackerel" }); await scenario({ itemId: "fried-fish" }); await scenario({ itemId: "egg", category: "PROTEIN" }); await scenario({ itemId: "fish", category: "PROTEIN" }); await scenario({ itemId: "eba", category: "SWALLOW/FUFU" }); await scenario({ itemId: "extra", category: "EXTRA PROTEIN" });
    await scenario({ mixedSizes:true, itemId:'achi-soup', extras:[], expectedSubtotal:90 });
    await scenario({ mixedSizes:true, itemId:'achi-soup', extras:[{name:'Cutlery',quantity:1,price:0.01}], expectedSubtotal:91.6 });
    await scenario({config:{...ops.defaultMenuOperations,addOns:[{group:"Extra Protein",name:"Chicken",price:8,available:true}]},extras:[{name:"Chicken",quantity:1}],expectedSubtotal:72});
    await scenario({config:{...ops.defaultMenuOperations,addOns:[{group:"Extra Protein",name:"Chicken",price:8,available:false}]},extras:[{name:"Chicken"}],expectedStatus:409});
    await scenario({confirmCurrentPrices:true,extras:[],expectedStatus:409});
    await scenario({category:"MAIN DISH",otherFoods:[{id:"extra-source",category:"MAIN DISH",addOns:[{name:"EXTRA CRUNCH",price:2}]}],extras:[{name:"Extra Crunch",quantity:2}],expectedSubtotal:56});
    await scenario({category:"MAIN DISH",config:{...ops.defaultMenuOperations,addOns:[{group:"Extra Protein",name:"Chicken",displayName:"Roasted Chicken",price:8,available:true,sizes:[{label:"Large",price:14,available:true}]}]},extras:[{name:"Roasted Chicken — Large",quantity:2}],expectedSubtotal:152});
    await scenario({category:"MAIN DISH",config:{...ops.defaultMenuOperations,addOns:[{group:"Drinks",name:"Coca-Cola Can 0.33 L",price:2.45,available:false}]},extras:[{name:"Coca-Cola Can 0.33 L"}],expectedStatus:409});
    await scenario({ extras: [{ name: "Chicken", quantity: 3, price: 0.01 }], expectedSubtotal: 91 });
    await scenario({ extras: [{ name: "Chicken", quantity: 0 }], expectedStatus: 400 });
    await scenario({ extras: [{ name: "Chicken", quantity: 1.5 }], expectedStatus: 400 });
    await scenario({ extras: [{ name: "Chicken", quantity: 100 }], expectedStatus: 400 });
    await scenario({ extras: [{ name: "Chicken" }, { name: "Peppered Chicken (Small)" }], expectedStatus: 400 });
    await scenario({ extras: [{ name: "Chicken" }], category: "VEGAN OPTIONS", isVegan: true, expectedStatus: 409 });
    await scenario({ extras: [{ name: "Eba" }], expectedStatus: 409 });
    await scenario({ extras: [{ name: "Goat Meat" }], expectedStatus: 409 });
    await scenario({ extras: [{ name: "Cutlery", quantity: 3, price: 0.01 }], expectedSubtotal: 44.8 });
    await scenario({ extras: [{ name: "Cutlery", quantity: 2 }], expectedSubtotal: 43.2 });
    await scenario({ extras: [{ name: "Cutlery", quantity: 1 }], expectedSubtotal: 41.6 });
    await scenario({ extras: [], expectedSubtotal: 40 });
    await scenario({ extras: [{ name: "Eba", quantity: 2 }], itemId: "egusi-soup", expectedSubtotal: 80 });
    await scenario({ itemId: "chicken", category: "PROTEIN", extras: [], expectedSubtotal: 40 });
    await scenario({ itemId: "chicken", category: "PROTEIN", extras: [{ name: "Jollof Rice", quantity: 2, price: 0.01 }], expectedSubtotal: 116 });
    await scenario({ itemId: "chicken", category: "PROTEIN", extras: [{ name: "Chicken" }], expectedStatus: 409 });
    await scenario({ itemId: "bbq-catfish", category: "BBQ", extras: [{ name: "Fried Rice", quantity: 1 }], expectedSubtotal: 80 });
    await scenario({ category: "MAIN DISH", extras: [{ name: "Egg Sauce", quantity: 2, price: 0.01 }], expectedSubtotal: 120 });
    await scenario({ category: "MAIN DISH", extras: [{ name: "Fried Yam", quantity: 2, price: 0.01 }], expectedSubtotal: 116 });
    await scenario({ itemId: "bbq-catfish", category: "BBQ", extras: [{ name: "Egg Sauce" }], expectedStatus: 409 });
    await scenario({ category: "VEGAN OPTIONS", isVegan: true, extras: [{ name: "Egg Sauce" }], expectedStatus: 409 }); })(),
  new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Checkout verification timed out')), 5000); timer.unref(); }),
]);
console.log('PASS: validated prices, repeated meals, unavailable meals, malformed items, and concurrent email failure handling.');
