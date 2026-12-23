import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const cache = new Map();
const deps = new Map();
const jsx = (type, props, key) => ({ type, props, key });
deps.set('react/jsx-runtime', { jsx, jsxs: jsx, Fragment: 'fragment' });
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {};
  cache.set(file, exports);
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', compiled)(name => {
    if (deps.has(name)) return deps.get(name);
    assert.ok(name.startsWith('@/'), name);
    const path = 'src/' + name.slice(2);
    return load(fs.existsSync(path + '.ts') ? path + '.ts' : path + '.tsx');
  }, exports);
  return exports;
}
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}
const { menuItems, isHiddenMenuRecord } = load('src/data/menuData.ts');
const { menuCategoryGroups, matchesMenuCategory, projectMenuClassification, MENU_CATEGORY_REVISION, plainProteinItems, retiredMenuIds } = load('src/data/menuCategories.ts');
const items = menuItems.filter(item => !isHiddenMenuRecord(item.id, item.category));
const byId = new Map(items.map(item => [item.id, item]));
assert.equal(items.length, 104, '99 previously grouped items minus three fish rows plus eight plain proteins');
assert.equal(new Set(items.map(item => item.id)).size, items.length);
const expected = {
  'ASSORTED MEAT & FINGER FOODS': 8, 'MAIN DISH': 24, 'COMBO OPTIONS': 19, DRINKS: 10,
  STARTER: 6, SAUCE: 9, 'VEGAN OPTIONS': 2, PROTEIN: 8, BBQ: 2, SIDES: 9, SNACKS: 7,
};
for (const [category] of menuCategoryGroups) assert.equal(items.filter(item => item.category === category).length, expected[category], category);
for (const id of ['fried-yam', 'boiled-yam', 'fried-plantain', 'boiled-plantains', 'roasted-plantains', 'plain-rice', 'ofada-rice', 'potato-chips']) {
  assert.equal(byId.get(id).category, 'SIDES', id);
  assert.ok(matchesMenuCategory(byId.get(id), 'VEGAN OPTIONS'), id);
}
assert.equal(byId.get('plain-rice').name, 'White Rice');
assert.equal(byId.get('bean-cake').category, 'STARTER');
assert.equal(byId.get('puff-puff').category, 'SNACKS');
assert.equal(byId.get('nkwobi').category, 'ASSORTED MEAT & FINGER FOODS');
for (const id of retiredMenuIds) { assert.ok(!byId.has(id)); assert.ok(isHiddenMenuRecord(id, 'PROTEIN')); }
assert.deepEqual(items.filter(item => item.category === 'PROTEIN').map(item => item.name).sort(), plainProteinItems.map(([, name]) => name).sort());
for (const [id] of plainProteinItems) { assert.equal(byId.get(id).isVegan, false); assert.equal(projectMenuClassification(id, { category: 'EXTRA PROTEIN' }).category, 'PROTEIN'); }
assert.equal(byId.get('egg-sauce').category, 'SAUCE');
for (const id of ['coleslaw', 'potato-chips', 'tomato-sauce', 'ketchup', ...plainProteinItems.map(([id]) => id)]) {
  const item = byId.get(id);
  assert.equal(item.available, false);
  assert.equal(item.pricePending, true);
  assert.ok(item.sizes.every(size => size.price === undefined));
}
for (const id of ['coleslaw', 'jollof-rice', 'fried-rice', 'bean-pudding', 'seafood-okro', 'peppered-chicken', 'egg-sauce']) assert.equal(byId.get(id).isVegan, false, id);
for (const id of ['vegan-jollof-rice', 'vegan-fried-rice', 'bean-cake', 'puff-puff', 'peanuts', 'tomato-sauce', 'ketchup', 'combo-fried-yam-plantain-tomato-zobo-23']) assert.equal(byId.get(id).isVegan, true, id);
assert.equal(projectMenuClassification('peppered-chicken', { category: 'PROTEIN', isVegan: true }).isVegan, false);
assert.equal(projectMenuClassification('boiled-yam', { category: 'MAIN DISH', isVegan: false }).category, 'SIDES');
assert.equal(projectMenuClassification('boiled-yam', { category: 'MAIN DISH', isVegan: false }).isVegan, true);
assert.equal(projectMenuClassification('boiled-yam', { category: 'MAIN DISH', isVegan: false, menuCategoryRevision: MENU_CATEGORY_REVISION }).category, 'MAIN DISH');
assert.equal(projectMenuClassification('boiled-yam', { category: 'MAIN DISH', isVegan: false, menuCategoryRevision: MENU_CATEGORY_REVISION }).isVegan, false);
assert.ok(isHiddenMenuRecord('eba', 'SWALLOW/FUFU'));
assert.ok(isHiddenMenuRecord('extra', 'EXTRA PROTEIN'));
assert.equal(byId.get('egusi-soup').addOns.find(addOn => addOn.name === 'EBA').price, 5);
assert.deepEqual(byId.get('egusi-soup').addOns.find(addOn => addOn.name === 'CASSAVA FUFU'), { name: 'CASSAVA FUFU' });
console.log('PASS: all 104 unique rows assigned, dual vegan categories, deduplication, new unpriced foods, and existing add-on prices.');

const rows = new Map([
  ['boiled-yam', { name: 'Boiled Yam', category: 'MAIN DISH', isVegan: false, image: 'custom', available: true, isTodayMenu: true, sizes: [{ label: 'Medium', price: 12 }] }],
  ['egusi-soup', { name: 'Egusi', category: 'SOUP', addOns: [{ name: 'EBA', price: 9 }], available: true }],
  ['cowleg', { name: 'Cow Leg', category: 'PROTEIN', available: true, isTodayMenu: true, image: 'history' }],
  ['hake', { name: 'Hake', category: 'PROTEIN', available: true, isTodayMenu: true, sizes: [{ label: 'Regular', price: 8 }] }],
  ['mackerel', { name: 'Mackerel', category: 'PROTEIN', available: true }],
  ['fried-fish', { name: 'Fried Fish', category: 'PROTEIN', available: true }],
  ['egg', { name: 'Egg', category: 'PROTEIN', available: true }],
  ['chicken', { name: 'Chicken', category: 'EXTRA PROTEIN', available: false, addOns: [{name: 'Custom', price: 3}] }],
  ['eba', { name: 'Eba', category: 'SWALLOW/FUFU', available: false }],
  ['plain-rice', { name: 'Plain Rice', category: 'MAIN DISH' }],
  ['custom', { name: 'Custom', category: 'MAIN DISHES', isVegan: false, sizes: [{ label: 'Regular', price: 4 }] }],
]);
deps.set('@/lib/firebase/client', { db: {} });
deps.set('firebase/firestore', {
  collection: () => ({}), doc: (_, __, id) => ({ id }), serverTimestamp: () => 'timestamp',
  getDocs: async () => ({ docs: [...rows.keys()].map(id => ({ id })) }),
  runTransaction: async (_, callback) => callback({
    get: async ref => ({ ref, data: () => rows.get(ref.id) }),
    set: (ref, value) => rows.set(ref.id, value),
    update: (ref, value) => rows.set(ref.id, { ...rows.get(ref.id), ...value }),
  }),
});
const { applyMenuCategoryUpdates } = load('src/lib/firebase/menuCategoryUpdate.ts');
assert.equal(await applyMenuCategoryUpdates(), 20);
assert.equal(rows.get("chicken").category, "PROTEIN");
assert.deepEqual(rows.get("chicken").addOns, [{name: "Custom", price: 3}]);
for (const id of ["hake", "mackerel", "fried-fish"]) assert.equal(rows.get(id).archived, true);
assert.equal(rows.get("egg").category, "PROTEIN");
assert.notEqual(rows.get("egg").archived, true);
assert.equal(rows.get("egg").isVegan, false);
assert.equal(rows.get("hake").sizes[0].price, 8);
assert.equal(rows.get("fish").pricePending, true);
assert.equal(rows.get("fish").sizes[0].price, undefined);
assert.equal(rows.get('boiled-yam').category, 'SIDES');
assert.equal(rows.get('boiled-yam').image, 'custom');
assert.equal(rows.get('boiled-yam').available, true);
assert.equal(rows.get('boiled-yam').isTodayMenu, true);
assert.equal(rows.get('boiled-yam').sizes[0].price, 12);
assert.equal(rows.get('egusi-soup').category, 'MAIN DISH');
assert.equal(rows.get('egusi-soup').addOns.find(addOn => addOn.name === 'EBA').price, 9);
assert.equal(rows.get('cowleg').archived, true);
assert.equal(rows.get('cowleg').image, 'history');
assert.equal(rows.get('cowleg').isTodayMenu, false);
assert.equal(rows.get('plain-rice').name, 'White Rice');
assert.equal(rows.get('eba').menuCategoryRevision, undefined);
assert.ok(!rows.has('jollof-rice'), 'Do not republish missing old meals');
assert.equal(rows.get('coleslaw').pricePending, true);
rows.get('boiled-yam').category = 'MAIN DISH';
rows.get('boiled-yam').isVegan = false;
assert.equal(await applyMenuCategoryUpdates(), 0);
assert.equal(rows.get('boiled-yam').category, 'MAIN DISH');
assert.equal(rows.get('boiled-yam').isVegan, false);
console.log('PASS: safe saved-data updates, archival without deletion, new items, preserved edits and repeat safety.');

// Render the admin grouping component with its actual catalogue and mocked external dependencies.
deps.set('react', { useState: value => [typeof value === 'function' ? value() : value, () => {}], useEffect: () => {}, useMemo: fn => fn() });
deps.set('next/navigation', { useRouter: () => ({ push() {} }) });
deps.set('lucide-react', {});
deps.set('@/context/AdminAuthContext', { useAdminAuth: () => ({ loading: false }) });
for (const moduleName of ['@/components/admin/AdminFoodForm', '@/components/admin/ApplyMenuCategories', '@/components/admin/ApplyMenuUpdates', '@/components/menu/MenuItemImage']) deps.set(moduleName, { default: moduleName });
const { default: AdminMenuManager } = load('src/components/admin/AdminMenuManager.tsx');
const adminTree = nodes(AdminMenuManager());
const groups = adminTree.filter(node => node.type === 'details');
assert.equal(groups.length, 12, 'Eleven food sections plus the swallow add-on section');
const groupLabels = groups.map(group => nodes(group).find(node => node.type === 'summary')?.props.children?.[0]);
assert.ok(!groupLabels.includes('Extra Protein'));
const proteinGroup = groups.find(group => nodes(group).find(node => node.type === 'summary')?.props.children?.[0] === 'Protein');
assert.deepEqual(nodes(proteinGroup).filter(node => node.type === 'article').map(node => node.key).sort(), plainProteinItems.map(([id]) => id).sort());
const veganGroup = groups.find(group => nodes(group).find(node => node.type === 'summary')?.props.children?.[0] === 'Vegan Food');
assert.ok(veganGroup);
assert.ok(nodes(veganGroup).filter(node => node.type === 'article').some(node => node.key === 'fried-yam'));
assert.ok(!nodes(veganGroup).filter(node => node.type === 'article').some(node => node.key === 'coleslaw'));
console.log('PASS: actual admin rendering groups the catalogue and lists vegan sides without duplicating stored foods.');
