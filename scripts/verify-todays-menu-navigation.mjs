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
const items = [
  { id: 'today', name: 'Today dish', category: 'MAIN DISH', isTodayMenu: true, available: true, sizes: [{ price: 10 }] },
  { id: 'sold-out', name: 'Sold out dish', category: 'MAIN DISH', isTodayMenu: true, available: false, sizes: [{ price: 10 }] },
  { id: 'other', name: 'Other dish', category: 'SIDES', isVegan: true, isTodayMenu: false, available: true, sizes: [{ price: 10 }] },
];
function renderMenu(query, fixedFilter) {
  let stateIndex = 0;
  const navigations = [];
  const MenuSection = load('src/components/menu/MenuSection.tsx', {
    react: {
      useState: value => [stateIndex++ === 0 ? items : stateIndex === 2 ? false : value, () => {}],
      useEffect: () => {}, useMemo: fn => fn(), useRef: value => ({ current: value }),
    },
    'firebase/firestore': {}, 'next/navigation': {
      useRouter: () => ({ push: href => navigations.push(href) }),
      useSearchParams: () => new URLSearchParams(query),
    },
    'lucide-react': {}, '@/lib/firebase/client': {}, '@/lib/analytics/ga4': {},
    '@/context/AnalyticsConsentContext': { useAnalyticsConsent: () => ({ consent: false }) },
    '@/data/menuData': { menuItems: [], isHiddenMenuRecord: () => false, menuImageById: {} },
    '@/data/menuCategories': menuCategories,
    'next/dynamic': { default: () => 'FoodDetailsModal' }, './MenuItemImage': { default: 'MenuItemImage' },
  });
  return { tree: nodes(MenuSection({ fixedFilter })), navigations };
}
const today = renderMenu('filter=chef', 'today');
const todayCards = today.tree.filter(node => node.type === 'article');
assert.deepEqual(todayCards.map(node => node.key), ['today', 'sold-out']);
assert.ok(today.tree.some(node => node.type === 'h1' && node.props.children === "Today's Menu"));
assert.deepEqual(todayCards.map(card => nodes(card).find(node => node.type === 'button').props.disabled), [false, true]);
const back = today.tree.find(node => node.type === 'button' && node.props.children?.includes('View Full Menu'));
assert.ok(back);
back.props.onClick();
assert.deepEqual(today.navigations, ['/menu']);
assert.equal(renderMenu('', undefined).tree.filter(node => node.type === 'article').length, 3);
assert.equal(renderMenu('filter=today', undefined).tree.filter(node => node.type === 'article').length, 2);
const vegan = renderMenu('filter=vegan', undefined);
assert.deepEqual(vegan.tree.filter(node => node.type === 'article').map(node => node.key), ['other']);
assert.ok(renderMenu('', undefined).tree.some(node => node.type === 'button' && node.props.children === 'Sides'));
console.log('PASS: Today’s Menu links, dedicated route, fixed filter, order availability, full-menu navigation, and legacy filter.');
