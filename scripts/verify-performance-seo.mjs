import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
function load(file, deps = {}) {
  const exports = {};
  const jsx = (type, props) => ({ type, props });
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function('require', 'exports', js)(name => {
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'fragment' };
    assert.ok(name in deps, name);
    return deps[name];
  }, exports);
  return exports;
}
let auth = { user: null, loading: true };
let guest = { guestActive: false, ready: false, startGuestSession: async () => true };
let path = '/menu';
const gate = load('src/components/entry/CustomerEntryGate.tsx', {
  'next/image': { default: 'Image' }, 'next/link': { default: 'Link' },
  'next/navigation': { usePathname: () => path },
  react: { useState: initial => [initial, () => {}] },
  '@/context/AuthContext': { useAuth: () => auth },
  '@/context/GuestSessionContext': { useGuestSession: () => guest },
}).default;
const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' ? [value, ...nodes(value.props?.children)] : [];
const render = () => nodes(gate({children: {type:'main', props:{children:'page'}}}));
assert.ok(render().some(node => node.type === 'main'));
assert.ok(!render().some(node => node.type === 'Image'));
auth = {user: null, loading: false};
guest = {...guest, ready:true};
assert.ok(render().some(node => node.props?.role === 'dialog'));
assert.deepEqual(render().filter(node => node.type === 'Link').map(node => node.props.href), ['/login','/signup']);
assert.ok(render().some(node => node.type === 'button' && node.props.children === 'Continue as Guest'));
guest = {...guest, guestActive:true};
assert.ok(!render().some(node => node.props?.role === 'dialog'));
guest = {...guest, guestActive:false};
path = '/admin/orders';
assert.ok(!render().some(node => node.props?.role === 'dialog'));
path = '/menu';
auth.user = {uid:'existing'};
assert.ok(!render().some(node => node.props?.role === 'dialog'));
assert.ok(!fs.readFileSync('src/app/layout.tsx','utf8').includes('entryPending'));
assert.ok(!fs.readFileSync('src/app/globals.css','utf8').includes('data-entry-pending'));
const sitemap = load('src/app/sitemap.ts').default();
assert.deepEqual(sitemap.map(entry => entry.url.replace('https://www.africanrestaurant.ee','')), ['', '/menu', '/todays-menu', '/gallery', '/catering', '/contact', '/market', '/privacy', '/terms']);
assert.equal(sitemap.find(entry => entry.url.endsWith('/todays-menu')).changeFrequency, 'daily');
const schema = load('src/components/seo/RestaurantJsonLd.tsx').default();
assert.equal(JSON.parse(schema.props.dangerouslySetInnerHTML.__html).hasMenu, 'https://www.africanrestaurant.ee/menu');
console.log('PASS: immediate page visibility, retained entry controls, no returning-user overlay, sitemap coverage and restaurant menu structured data.');
