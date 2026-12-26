import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const jsx = (type, props, key) => ({ type, props, key });
const runtime = { jsx, jsxs: jsx, Fragment: 'fragment' };
function load(file, deps = {}) {
  const exports = {};
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', output)(name => {
    if (name === 'react/jsx-runtime') return runtime;
    assert.ok(name in deps, name);
    return deps[name];
  }, exports);
  return exports;
}
const categories = load('src/data/menuCategories.ts');
const oldAddOns = load('src/data/menuAddOns.ts', { '@/data/menuCategories': categories });
const groups = load('src/data/menuAddOnGroups.ts', { '@/data/menuCategories': categories, '@/data/menuAddOns': oldAddOns });
const ops = load("src/data/menuOperations.ts",{"@/data/menuCategories":categories,"@/data/menuAddOnGroups":groups});
const cartAddOns = load('src/lib/cartAddOns.ts');
const catalogue = load('src/data/menuData.ts', { '@/data/menuCategories': categories, '@/data/menuAddOns': oldAddOns }).menuItems;
const labels = food => groups.getMenuAddOnGroups(food).map(group => group.label);
for (const food of catalogue.filter(food => !['SWALLOW/FUFU', 'DRINKS'].includes(food.category))) {
  const result = groups.getMenuAddOnGroups(food);
  assert.ok(result.some(group => group.label === 'Drinks'), food.id);
  assert.ok(result.some(group => group.label === 'Cutlery'), food.id);
  assert.equal(result.find(group => group.label === 'Cutlery').items[0].price, 0.4, food.id);
  assert.equal(result.some(group => group.label === 'Extra Protein'), !food.isVegan && !['PROTEIN', 'BBQ'].includes(food.category), food.id);
  assert.equal(result.some(group => group.label === 'Swallow'), !food.isVegan && groups.isSoup(food), food.id);
  const primaryGroups = result.map(group => group.label).filter(label => label !== 'Other Extras');
  if (!food.isVegan && !['PROTEIN', 'BBQ'].includes(food.category)) {
    assert.deepEqual(primaryGroups, ['Drinks', 'Sauce', 'Cutlery', 'Sides', 'Extra Protein', ...(groups.isSoup(food) ? ['Swallow'] : [])], food.id);
  }
  if (['PROTEIN', 'BBQ'].includes(food.category)) assert.deepEqual(primaryGroups, ['Drinks', 'Sides', 'Cutlery'], food.id);
  assert.equal(new Set(result.flatMap(group => group.items.map(item => item.name.toLowerCase()))).size, result.flatMap(group => group.items).length, food.id);
  if (food.isVegan) {
    assert.deepEqual(labels(food), ['Drinks', 'Sides', 'Cutlery']);
    assert.deepEqual(result.find(group => group.label === 'Sides').items.map(item => item.name), ['Fried Yam', 'Potato Chips', 'Boiled Plantain']);
  }
}
const soup = catalogue.find(food => food.id === 'egusi-soup');
const protein = groups.getMenuAddOnGroups(soup).find(group => group.label === 'Extra Protein').items;
assert.deepEqual(protein.map(item => item.name).sort(), ['Beef', 'Chicken', 'Egg', 'Fish', 'Gizzard', 'Goat Meat', 'Pomo', 'Turkey']);
assert.equal(protein.find(item => item.name === 'Chicken').price, 6.5);
assert.equal(protein.find(item => item.name === 'Goat Meat').price, undefined);
assert.deepEqual(groups.getMenuAddOnGroups(soup).find(group => group.label === 'Swallow').items.map(item => item.name), ['Eba', 'Semo', 'Pounded Yam', 'Amala', 'Plantain Fufu', 'Cassava Fufu']);
assert.deepEqual(groups.getMenuAddOnGroups({ id: 'custom', category: 'SAUCE' }).find(group => group.label === 'Sides').items.map(item => item.name), ['Ofada Rice', 'White Rice', 'Fried Yam', 'Potato Chips']);
for (const category of ['PROTEIN', 'BBQ']) {
  const result = groups.getMenuAddOnGroups({ id: 'custom', category, addOns: [{ name: 'Peppered Chicken (Small)', price: 6.5 }] });
  assert.deepEqual(result.map(group => group.label), ['Drinks', 'Sides', 'Cutlery']);
  assert.deepEqual(result.find(group => group.label === 'Sides').items.map(item => item.name), ['Jollof Rice', 'Fried Rice', 'Ofada Rice', 'White Rice', 'Fried Yam', 'Potato Chips', 'Fried Plantain']);
  assert.equal(result.find(group => group.label === 'Sides').items.find(item => item.name === 'Jollof Rice').price, 9.5);
  assert.equal(result.find(group => group.label === 'Sides').items.find(item => item.name === 'Fried Rice').price, 10);
}
const defaultFood = groups.getMenuAddOnGroups({ id: 'custom', category: 'MAIN DISH', addOns: [{ name: 'Beef Sauce', price: 12 }] });
assert.deepEqual(defaultFood.map(group => group.label), ['Drinks', 'Sauce', 'Cutlery', 'Sides', 'Extra Protein']);
assert.ok(defaultFood.find(group => group.label === 'Sauce').items.some(item => item.name === 'Beef Sauce' && item.price === 12));
assert.ok(defaultFood.find(group => group.label === 'Sauce').items.some(item => item.name === 'Tomato Sauce' && item.price === undefined));
assert.equal(defaultFood.find(group => group.label === 'Sides').items.length, 9);
assert.ok(!groups.getMenuAddOns({ id: 'custom', category: 'PROTEIN', addOns: [{ name: 'Beef Sauce', price: 12 }] }).some(item => item.name === 'Beef Sauce'));
const legacyPlantain = groups.getMenuAddOns({ id: 'main', category: 'MAIN DISH', addOns: [{ name: 'FRIED PLANTAINS', price: 5 }] });
assert.equal(legacyPlantain.find(item => item.name === 'Fried Plantain').price, 5);
assert.deepEqual(labels({ id: 'vegan-custom', category: 'MAIN DISH', isVegan: true, addOns: [{name: 'Chicken', price: 4}, {name: 'EBA', price: 5}] }), ['Drinks', 'Sides', 'Cutlery']);
assert.equal(groups.getMenuAddOns({ id: 'custom', category: 'MAIN DISH', addOns: [{name: 'Chicken', price: 3}, {name:'Cutlery',price:1}] }).find(item => item.name === 'Chicken').price, 3);
assert.equal(groups.getMenuAddOns({ id: 'custom', category: 'MAIN DISH', addOns: [{name: 'Chicken'}] }).find(item => item.name === 'Chicken').price, undefined);
assert.equal(groups.getMenuAddOns({ id: 'custom', category: 'DRINKS' }).length, 0);
assert.equal(cartAddOns.addOnCost({price: 6.5, quantity: 3}), 19.5);
assert.equal(cartAddOns.addOnCost({price: 6.5}), 6.5);
console.log('PASS: category policy for entire catalogue, protein/sides/swallow lists, saved prices, pending prices, legacy quantities.');

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}
const state = [];
let index = 0;
let saved;
const { default: Modal } = load('src/components/menu/FoodDetailsModal.tsx', {
  react: {
    useState: initial => {
      const i = index++;
      if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
      return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }];
    },
    useMemo: fn => fn(),
    useEffect: () => {},
  },
  'lucide-react': {},
  './MenuItemImage': { default: 'MenuItemImage' },
  '@/data/menuOperations':ops,
  '@/context/MenuOperationsContext':{useMenuOperations:()=>({config:ops.defaultMenuOperations,ready:true})},
  '@/context/CartContext': { useCart: () => ({ addItems: value => { saved = value; }, updateItems: (id, value) => { saved = value; }, openCart: () => {} }) },
  '@/data/menuAddOnGroups': groups,
  '@/lib/cartAddOns': cartAddOns,
  '@/lib/analytics/ga4': {},
  '@/context/AnalyticsConsentContext': { useAnalyticsConsent: () => ({ consent: false }) },
});
let item = { ...soup, sizes: [{ label: 'Regular', price: 10 }], available: true, pricePending: false, isTodayMenu: true };
let editingItem = null;
function render() {
  index = 0;
  const component = Modal({ item, editingItem, onClose() {} });
  return nodes(component.type(component.props));
}
let tree = render();
function openGroup(label) {
  const button = tree.find(node => node.type === 'button' && node.key === label);
  assert.ok(button, label);
  if (!button.props['aria-expanded']) button.props.onClick();
  tree = render();
}
openGroup('Extra Protein');
let increase = tree.find(node => node.props?.['aria-label'] === 'Increase Chicken');
assert.equal(increase.props.disabled, false);
increase.props.onClick(); increase.props.onClick(); increase.props.onClick();
tree = render();
assert.ok(tree.find(node => node.props?.['aria-label'] === 'Increase Goat Meat').props.disabled);
openGroup('Drinks');
const drinks = tree.find(node => node.props?.['aria-label'] === 'Increase Coca-Cola 0.50 L');
drinks.props.onClick(); drinks.props.onClick();
tree = render();
const save = tree.find(node => node.type === 'button' && node.props.children === 'Add to Cart') ??
  tree.find(node => node.type === 'button' && JSON.stringify(node.props.children).includes('Add to Cart'));
assert.ok(save, 'Order button is present');
save.props.onClick();
assert.deepEqual(saved[0].addOns, [{ name: 'Coca-Cola 0.50 L', price: 3, quantity: 2 }, { name: 'Chicken', price: 6.5, quantity: 3 }]);
console.log('PASS: actual modal quantity controls, pending-price guard, and saved cart quantities.');

// Exercise both controls for each priced add-on group, including fractional cutlery.
state.length = 0;
tree = render();
function control(label) { return tree.find(node => node.props?.['aria-label'] === label); }
function orderTotal() {
  return tree.find(node => node.type === 'button' && typeof node.props.children === 'string' && node.props.children.startsWith('Add to Cart · €')).props.children;
}
assert.equal(orderTotal(), 'Add to Cart · €10.00');
for (const [group, name, price] of [['Extra Protein','Chicken', 6.5], ['Drinks','Coca-Cola 0.50 L', 3], ['Sauce','Egg Sauce', 10], ['Sides','Fried Yam', 9.5], ['Swallow','Eba', 5], ['Cutlery','Cutlery', 0.4]]) {
  openGroup(group);
  assert.equal(control('Decrease ' + name).props.disabled, true);
  for (let qty = 1; qty <= 7; qty++) {
    control('Increase ' + name).props.onClick(); tree = render();
    assert.equal(orderTotal(), 'Add to Cart · €' + (10 + price * qty).toFixed(2), name);
  }
  for (let qty = 6; qty >= 0; qty--) {
    control('Decrease ' + name).props.onClick(); tree = render();
    assert.equal(orderTotal(), 'Add to Cart · €' + (10 + price * qty).toFixed(2), name);
  }
  assert.equal(control('Decrease ' + name).props.disabled, true);
}
control('Increase Cutlery').props.onClick(); tree = render();
control('Increase Regular quantity').props.onClick(); tree = render();
assert.equal(orderTotal(), 'Add to Cart · €20.80');
control('Decrease Regular quantity').props.onClick(); tree = render();
assert.equal(orderTotal(), 'Add to Cart · €10.40');
console.log('PASS: all six add-on group quantity increases/decreases, cutlery at €0.40, and meal quantity totals.');

// Mixed portions are saved as separate cart lines, using actual selected sizes.
function chooseSize(label, count) {
  for (let n = 0; n < count; n++) {
    control('Increase ' + label + ' quantity').props.onClick();
    tree = render();
  }
}
function saveSelection() {
  tree.find(node => node.type === 'button' && typeof node.props.children === 'string' &&
    /^(Add to Cart|Update Cart) · €/.test(node.props.children)).props.onClick();
}
item = { ...item, id: 'achi-soup', name: 'Achi Soup', sizes: [{label:'Small',price:15},{label:'Large',price:25}] };
state.length = 0; tree = render();
assert.equal(orderTotal(), 'Add to Cart · €0.00');
chooseSize('Small', 1); chooseSize('Large', 3);
assert.equal(orderTotal(), 'Add to Cart · €90.00');
control('Decrease Large quantity').props.onClick(); tree = render();
assert.equal(orderTotal(), 'Add to Cart · €65.00');
chooseSize('Large', 1);
saveSelection();
assert.deepEqual(saved.map(line => [line.size.label,line.quantity,line.size.price]), [['Small',1,15],['Large',3,25]]);
openGroup('Cutlery');
control('Increase Cutlery').props.onClick(); tree = render();
assert.equal(orderTotal(), 'Add to Cart · €91.60');
saveSelection();
assert.ok(saved.every(line => line.addOns[0].quantity === 1));
editingItem = { ...saved[1], id:'large-cart-line' }; state.length = 0; tree = render();
assert.equal(control('Small quantity').props.children, 0);
assert.equal(control('Large quantity').props.children, 3);
chooseSize('Small', 1);
saveSelection();
assert.deepEqual(saved.map(line => [line.size.label,line.quantity]), [['Small',1],['Large',3]]);
editingItem = null;

// The same component supports all product categories and all saved portion labels.
for (const food of catalogue.filter(food => food.sizes.length > 1)) {
  item = { ...food, available:true, isTodayMenu:true, pricePending:false, archived:false,
    sizes: food.sizes.map((size,index) => ({...size, price:index+2})) };
  state.length = 0; tree = render();
  chooseSize(item.sizes[0].label,5);
  chooseSize(item.sizes[1].label,7);
  assert.equal(orderTotal(),'Add to Cart · €31.00',food.id);
  saveSelection();
  assert.deepEqual(saved.map(line => line.quantity),[5,7],food.id);
}
item = { ...catalogue.find(food => food.id === 'coca-cola-can'), available:true, isTodayMenu:true, pricePending:false };
state.length = 0; tree = render();
chooseSize('Can 0.33 L',5); chooseSize('0.50 L',2);
assert.equal(orderTotal(),'Add to Cart · €18.25');
saveSelection();
assert.deepEqual(saved.map(line => [line.size.label,line.quantity]), [['Can 0.33 L',5],['0.50 L',2]]);
for(let n=0;n<5;n++){control('Decrease Can 0.33 L quantity').props.onClick(); tree=render();}
assert.equal(orderTotal(),'Add to Cart · €6.00');
saveSelection();
assert.deepEqual(saved.map(line=>line.quantity),[2]);
console.log('PASS: mixed portions, quantity independence, editing, every multi-size catalogue item and simultaneous Coke volumes.');
