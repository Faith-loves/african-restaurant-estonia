import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

function load(file, dependencies, globals = {}) {
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const loaded = { exports: {} };
  new Function('require', 'exports', ...Object.keys(globals), output)(name => {
    assert.ok(name in dependencies, name);
    return dependencies[name];
  }, loaded.exports, ...Object.values(globals));
  return loaded.exports;
}

const menuCategories = load("src/data/menuCategories.ts", {});
const menuAddOns = load("src/data/menuAddOns.ts", { "@/data/menuCategories": menuCategories });
const menuAddOnGroups = load("src/data/menuAddOnGroups.ts", { "@/data/menuCategories": menuCategories, "@/data/menuAddOns": menuAddOns });

const ops=load('src/data/menuOperations.ts',{'@/data/menuCategories':menuCategories,'@/data/menuAddOnGroups':menuAddOnGroups});
const settings={...ops.defaultMenuOperations,addOns:[{group:"Cutlery",name:"Cutlery",price:0.75,available:true}]};
const settingsDeps={'next/link':{default:'Link'},'@/data/menuOperations':ops,'@/context/MenuOperationsContext':{useMenuOperations:()=>({config:settings,ready:true})}};
async function checkSave({ image = false, fail = false } = {}) {
  let index = 0;
  let saved = false;
  let closed = false;
  let uploads = 0;
  let cleanup = 0;
  let releaseCleanup;
  const item = { id: 'test-meal', name: 'Meal', image: '/original.jpg', imagePublicId: 'old-image', category: 'MAIN DISH', sizes: [{ label: 'Regular', price: 12 }] };
  const jsx = (type, props) => ({ type, props });
  const { default: Form } = load('src/components/admin/AdminFoodForm.tsx', {
    ...settingsDeps,
    'react': { useState: value => { const position = index++; return [position === 6 && image ? new File(['photo'], 'food.jpg', { type: 'image/jpeg' }) : value, () => {}]; }, useMemo: fn => fn(), useEffect: () => {} },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'next/image': {},
    'lucide-react': {},
    '@/lib/firebase/client': { db: {} },
    '@/data/menuCategories': menuCategories,
    '@/data/menuAddOnGroups': menuAddOnGroups,
    'firebase/firestore': { doc: () => ({}), collection: () => ({}), serverTimestamp: () => 'timestamp', setDoc: async () => { if (fail) throw Error('Save rejected'); saved = true; }, addDoc: async () => { throw Error('Unexpected create'); } },
    '@/lib/cloudinaryUpload': { uploadMenuImage: async () => { uploads++; return { secureUrl: 'https://res.cloudinary.com/new.webp', publicId: 'new-image' }; }, deleteMenuImage: id => { cleanup++; assert.equal(id, fail ? 'new-image' : 'old-image'); return fail ? Promise.resolve() : new Promise(resolve => { releaseCleanup = resolve; }); } },
  }, { console: { ...console, error: () => {} } });
  const tree = Form({ item, onClose: () => { assert.ok(saved); closed = true; } });
  const queue = [tree];
  let form;
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== 'object') continue;
    if (node.type === 'form') { form = node; break; }
    const children = node.props?.children;
    queue.push(...(Array.isArray(children) ? children.flat(Infinity) : [children]));
  }
  assert.ok(form, 'Form is reachable');
  await Promise.race([form.props.onSubmit({ preventDefault() {} }), new Promise((_, reject) => { const timer = setTimeout(() => reject(Error('Save waited for image cleanup')), 1000); timer.unref(); })]);
  assert.equal(closed, !fail);
  assert.equal(uploads, image ? 1 : 0);
  assert.equal(cleanup, image ? 1 : 0);
  releaseCleanup?.();
}
await checkSave();
await checkSave({ image: true });
await checkSave({ image: true, fail: true });

// Enter a previously pending add-on price through the real admin form.
{
  const state = [];
  let index = 0;
  let savedPayload;
  const jsx = (type, props, key) => ({type, props, key});
  const { default: Form } = load('src/components/admin/AdminFoodForm.tsx', {
    ...settingsDeps,
    react: { useState: value => {
      const i = index++;
      if (!(i in state)) state[i] = value;
      return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
    }, useMemo: fn => fn(), useEffect: () => {} },
    'react/jsx-runtime': { jsx, jsxs: jsx }, 'next/image': {}, 'lucide-react': {},
    '@/lib/firebase/client': { db: {} },
    '@/data/menuCategories': menuCategories, '@/data/menuAddOnGroups': menuAddOnGroups,
    'firebase/firestore': { doc: () => ({}), collection: () => ({}), serverTimestamp: () => 'timestamp', setDoc: async (_, payload) => { savedPayload = payload; } },
    '@/lib/cloudinaryUpload': {},
  });
  const item = { id: 'test-meal', name: 'Meal', category: 'MAIN DISH', sizes: [{ label: 'Regular', price: 12 }], addOns: [] };
  function nodes(tree) { return Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : []; }
  function render() { index = 0; return nodes(Form({item, onClose() {}})); }
  let tree = render();
  const pills = tree.find(node => node.props?.['aria-label'] === 'Add-on groups');
  assert.ok(pills.props.className.includes('flex-nowrap') && pills.props.className.includes('overflow-x-auto'));
  const groupButtons = nodes(pills).filter(node => node.type === 'button');
  assert.ok(groupButtons.every(node => node.props.className.includes('rounded-full')));
  assert.equal(groupButtons.length, 5);
  assert.ok(!tree.some(node => node.props?.['aria-label'] === 'Cutlery price'));
  const selectGroup = label => tree.find(node => node.type === 'button' && node.key === label).props.onClick();
  selectGroup('Cutlery');
  tree = render();
  assert.ok(!tree.some(node => node.type === 'input' && node.props['aria-label'] === 'Cutlery price'));
  assert.ok(tree.some(node => node.type === 'Link' && node.props.href === '/admin/addons'));
  const section=tree.find(node=>node.props?.['aria-label']==='Cutlery prices');
  assert.ok(JSON.stringify(section).includes('0.75'));
  await tree.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
  assert.deepEqual(savedPayload.addOns, [], 'Do not stamp global prices into individual foods');
}
console.log('PASS: global add-on prices appear read-only in individual food editor without overwriting per-dish legacy records.');

const input = new File([new Uint8Array(500000)], 'food.jpg', { type: 'image/jpeg' });
let closed = 0;
const canvas = { width: 0, height: 0, getContext: () => ({ drawImage() {} }), toBlob: callback => callback(new Blob([new Uint8Array(50000)], { type: 'image/webp' })) };
const { prepareMenuImage } = load('src/lib/prepareMenuImage.ts', {}, { createImageBitmap: async () => ({ width: 4000, height: 3000, close: () => closed++ }), document: { createElement: () => canvas } });
const compressed = await prepareMenuImage(input);
assert.equal(compressed.type, 'image/webp');
assert.ok(compressed.size < input.size);
assert.equal(canvas.width, 1600);
assert.equal(canvas.height, 1200);
assert.equal(closed, 1);
const small = new File(['small'], 'small.jpg', { type: 'image/jpeg' });
assert.equal(await prepareMenuImage(small), small);
canvas.toBlob = callback => callback(null);
assert.equal(await prepareMenuImage(input), input, 'Failed conversion keeps the original');
console.log('PASS: text-only save, nonblocking image cleanup, rejected save recovery, image resize/compression, and original-file fallback.');
