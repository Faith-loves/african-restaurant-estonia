import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const jsx = (type, props, key) => ({ type, props, key });
const jsxRuntime = { jsx, jsxs: jsx, Fragment: 'fragment' };
function load(file, deps, named = false) {
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', output)(name => {
    if (name === 'react/jsx-runtime') return jsxRuntime;
    assert.ok(name in deps, name);
    return deps[name];
  }, exports);
  return named ? exports : exports.default;
}

function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}
const links = {
  'next/link': { default: 'Link' },
  'next/image': { default: 'Image' },
  'lucide-react': {},
  '@/context/LanguageContext': { useLanguage: () => ({ t: key => key }) },
};
const Hero = load('src/components/home/Hero.tsx', {
  ...links, react: { useState: value => [value, () => {}], useEffect: () => {} },
});
const heroLinks = nodes(Hero()).filter(node => node.type === 'Link');
assert.equal(heroLinks.find(link => link.props.children === 'hero.todayMenu').props.href, '/todays-menu');
assert.deepEqual(heroLinks.filter(link => link.props.children?.[0] === 'hero.startOrder').map(link => link.props.href), ['/menu?filter=today', '/menu']);
const MenuHighlights = load('src/components/home/MenuHighlights.tsx', links);
const highlightLinks = nodes(MenuHighlights({ comboPreviewImage: '/combo.jpg' })).filter(node => node.type === 'Link');
assert.deepEqual(highlightLinks.map(link => link.props.href), ['/menu', '/todays-menu', '/menu?filter=chef', '/menu?filter=vegan', '/menu?filter=combo']);

const Page = load('src/app/todays-menu/page.tsx', {
  react: { Suspense: 'Suspense' },
  '@/components/layout/SiteHeader': { default: 'SiteHeader' },
  '@/components/menu/MenuSection': { default: 'MenuSection' },
});
const page = nodes(Page());
assert.ok(page.some(node => node.type === 'SiteHeader'));
assert.equal(page.find(node => node.type === 'MenuSection').props.fixedFilter, 'today');

const menuCategories = load("src/data/menuCategories.ts", {}, true);
const oldAddOns=load('src/data/menuAddOns.ts',{'@/data/menuCategories':menuCategories},true);
const groups=load('src/data/menuAddOnGroups.ts',{'@/data/menuCategories':menuCategories,'@/data/menuAddOns':oldAddOns},true);
const ops=load('src/data/menuOperations.ts',{'@/data/menuCategories':menuCategories,'@/data/menuAddOnGroups':groups},true);
const items = [
  { id: 'today', name: 'Today dish', category: 'MAIN DISH', isTodayMenu: true, available: true, sizes: [{ price: 10 }] },
  { id: 'sold-out', name: 'Sold out dish', category: 'MAIN DISH', isTodayMenu: true, available: false, sizes: [{ price: 10 }] },
  { id: 'other', name: 'Other dish', category: 'SIDES', isVegan: true, isTodayMenu: false, available: true, sizes: [{ price: 10 }] },
];
function renderMenu(query, fixedFilter, fixtureItems = items, loading = false, loadError = "") {
  let stateIndex = 0;
  const navigations = [];
  const values = [fixtureItems, loading, loadError];
  const MenuSection = load('src/components/menu/MenuSection.tsx', {
    react: {
      useState: value => {
        const index = stateIndex++;
        if (!(index in values)) values[index] = value;
        return [values[index], next => { values[index] = next; }];
      },
      useEffect: () => {}, useMemo: fn => fn(), useRef: value => ({ current: value }),
    },
    'firebase/firestore': {}, 'next/navigation': {
      useRouter: () => ({ push: href => navigations.push(href) }),
      useSearchParams: () => new URLSearchParams(query),
    },
    'lucide-react': {}, '@/lib/firebase/client': {}, '@/lib/firebase/errors': load('src/lib/firebase/errors.ts', {}, true), '@/lib/firebase/sharedMenu': { subscribeToLiveMenu: () => () => {}, retryLiveMenu: () => {} }, '@/lib/analytics/ga4': { menuItemToAnalyticsItem: () => null },
    '@/context/AnalyticsConsentContext': { useAnalyticsConsent: () => ({ consent: false }) },
    '@/data/menuData': { menuItems: [], isHiddenMenuRecord: () => false, menuImageById: {} },
    '@/data/menuCategories': menuCategories,
    '@/data/menuOperations':ops,'@/context/MenuOperationsContext':{useMenuOperations:()=>({config:ops.defaultMenuOperations,ready:true})},
    'next/dynamic': { default: () => 'FoodDetailsModal' }, './MenuItemImage': { default: 'MenuItemImage' },
  });
  function render() {
    stateIndex = 0;
    return nodes(MenuSection({ fixedFilter }));
  }
  return { tree: render(), navigations, render };
}
const today = renderMenu('filter=chef', 'today');
const todayCards = today.tree.filter(node => node.type === 'article');
assert.deepEqual(todayCards.map(node => node.key), ['today', 'sold-out']);
assert.ok(today.tree.some(node => node.type === 'h1' && node.props.children === "Today's Menu"));
const chooseButton = nodes(todayCards[0]).find(node => node.type === 'button');
assert.equal(chooseButton.props.disabled, false);
assert.equal(chooseButton.props.children, 'Choose');
assert.ok(!nodes(todayCards[1]).some(node => node.type === 'button'), 'Unavailable foods offer no ordering button');
chooseButton.props.onClick();
assert.equal(today.render().find(node => node.type === 'FoodDetailsModal').props.item.id, 'today');
const soupToday=renderMenu('', 'today', [...items,{...items[0],id:'soup',category:'SOUP'}]);
soupToday.tree.find(node=>node.type==='button'&&node.props.children==='Traditional Soups').props.onClick();
assert.deepEqual(soupToday.render().filter(node=>node.type==='article').map(node=>node.key),['soup']);
assert.deepEqual(soupToday.navigations,[]);
const back = today.tree.find(node => node.type === 'button' && node.props.children?.includes('Browse Menu Categories'));
assert.ok(back);
back.props.onClick();
assert.deepEqual(today.navigations, ['/menu']);
const menu = renderMenu('', undefined);
const categoryGroup = menu.tree.find(node => node.props?.['aria-label'] === 'Menu categories');
assert.ok(categoryGroup);
assert.ok(categoryGroup.props.className.includes('flex-nowrap'));
assert.ok(categoryGroup.props.className.includes('overflow-x-auto'));
const categoryButtons = nodes(categoryGroup).filter(node => node.type === 'button');
assert.ok(categoryButtons.every(button => ['shrink-0', 'whitespace-nowrap', 'text-xs', 'sm:min-h-8'].every(token => button.props.className.includes(token))));
assert.deepEqual(categoryButtons.map(button => button.props.children), [
  'Main Dishes', 'Traditional Soups', 'Assorted Meat & Finger Foods', 'Combo', 'Drinks',
  'Starters', 'Sauce', 'Vegan Food', 'Protein', 'BBQ', 'Sides', 'Snacks',
]);
assert.deepEqual(categoryButtons.filter(button => button.props['aria-pressed']).map(button => button.props.children), ['Main Dishes']);
assert.deepEqual(menu.tree.filter(node => node.type === 'article').map(node => node.key), ['today', 'sold-out']);
categoryButtons.find(button => button.props.children === 'Sides').props.onClick();
const sides = menu.render();
assert.deepEqual(sides.filter(node => node.type === 'article').map(node => node.key), ['other']);
assert.deepEqual(sides.filter(node => node.props?.['aria-pressed']).map(node => node.props.children), ['Sides']);
assert.deepEqual(renderMenu('filter=all', undefined).tree.filter(node => node.type === 'article').map(node => node.key), ['today', 'sold-out']);
assert.deepEqual(renderMenu('filter=unknown', undefined).tree.filter(node => node.type === 'article').map(node => node.key), ['today', 'sold-out']);
assert.equal(renderMenu('filter=today', undefined).tree.filter(node => node.type === 'article').length, 2);
const vegan = renderMenu('filter=vegan', undefined);
assert.deepEqual(vegan.tree.filter(node => node.type === 'article').map(node => node.key), ['other']);
assert.ok(renderMenu('', undefined).tree.some(node => node.type === 'button' && node.props.children === 'Sides'));
console.log('PASS: Today’s Menu links, dedicated route, fixed filter, order availability, category navigation, all 12 visible filters, selected-category results, and legacy filters.');

// Compact cards preserve the actual photo, prices, availability, and the order modal.
const compact = renderMenu('', undefined, [
  { ...items[0], description: 'Full original food description', estonianName: 'Estonian name', image: '/images/abacha.webp' },
  { ...items[1], sizes: [{ price: 10 }, { price: 15 }] },
  { ...items[1], id: 'unpriced', sizes: [{ label: 'Regular' }], pricePending: true },
  { ...items[0], id: 'partially-priced', sizes: [{ price: 10 }, { label: 'Large' }], pricePending: true },
]);
const compactCards = compact.tree.filter(node => node.type === 'article');
function cardText(value) {
  if (Array.isArray(value)) return value.map(cardText).join(' ');
  if (value && typeof value === 'object') return cardText(value.props?.children);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}
for (const card of compactCards) {
  const image = nodes(card).find(node => node.type === 'MenuItemImage');
  assert.ok(image.props.className.includes('h-full w-full'), 'Image wrapper needs a nonzero size');
  assert.ok(nodes(card).some(node => node.props?.className?.includes('max-h-32')));
  assert.ok(!cardText(card).includes('Full details will be added'));
}
assert.equal(nodes(compactCards[0]).find(node => node.type === 'MenuItemImage').props.image, '/images/abacha.webp');
const description = nodes(compactCards[0]).find(node => node.type === 'p' && node.props.className.includes('line-clamp-1'));
assert.ok(description.props.title.includes('Full original food description'));
assert.ok(cardText(compactCards[0]).includes('€ 10.00'));
assert.ok(!cardText(compactCards[0]).includes('From'));
assert.ok(cardText(compactCards[1]).includes('From'));
assert.equal((cardText(compactCards[1]).match(/Unavailable today/g) || []).length, 1);
assert.ok(cardText(compactCards[2]).includes('Price pending'));
assert.ok(cardText(compactCards[3]).includes('Price pending'));
assert.ok(compactCards.slice(1).every(card => !nodes(card).some(node => node.type === 'button')));
console.log('PASS: compact cards, one-line descriptions, image dimensions, single availability label, flat and variable prices, pending prices, and safe ordering.');

// The first catalogue view remains usable without treating local seed prices as live.
const firstView = renderMenu('', undefined, items, true);
assert.equal(firstView.tree.filter(node => node.type === 'article').length, 2);
assert.ok(firstView.tree.some(node => node.props?.['aria-label'] === 'Menu categories'));
assert.ok(firstView.tree.some(node => node.props?.role === 'status'));
assert.ok(firstView.tree.filter(node => node.type === 'article').every(card => !nodes(card).some(node => node.type === 'button')));
assert.ok(firstView.tree.filter(node => node.type === 'article').every(card => cardText(card).includes('Checking price')));
const offline = renderMenu('', undefined, items, false, 'Live prices unavailable');
assert.ok(offline.tree.some(node => node.type === 'article'));
assert.ok(offline.tree.filter(node => node.type === 'article').every(card => !nodes(card).some(node => node.type === 'button')));
assert.equal(renderMenu('', 'today', items, true).tree.filter(node => node.type === 'article').length, 0);
console.log('PASS: immediate catalogue preview and offline browsing never expose stale prices or ordering actions.');
