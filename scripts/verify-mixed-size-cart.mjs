import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

// Run the actual cart provider's state and mutations without a browser or live orders.
function load(file, deps = {}) {
  const exports = {};
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function('require', 'exports', output)(name => {
    assert.ok(name in deps, name);
    return deps[name];
  }, exports);
  return exports;
}
const state = [];
let index = 0;
const events = [];
const provider = load('src/context/CartContext.tsx', {
  react: {
    createContext: () => ({ Provider: 'provider' }),
    useState: value => {
      const i = index++;
      if (!(i in state)) state[i] = typeof value === 'function' ? value() : value;
      return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
    },
    useMemo: calculate => calculate(),
    useEffect: () => {},
  },
  'react/jsx-runtime': { jsx: (type, props) => ({ type, props }) },
  '@/lib/cartAddOns': load('src/lib/cartAddOns.ts'),
  '@/lib/analytics/ga4': {
    cartItemToAnalyticsItem: line => ({ variant: line.size.label, quantity: line.quantity }),
    trackEcommerceEvent: (name, lines) => events.push({ name, lines }),
  },
});
function render() {
  index = 0;
  return provider.CartProvider({children: null}).props.value;
}
const small = { menuItemId:'achi-soup', name:'Achi Soup', size:{label:'Small',price:15}, addOns:[{name:'Cutlery',price:0.4,quantity:1}],quantity:1 };
const large = { ...small, size:{label:'Large',price:25}, quantity:3 };
let cart = render();
cart.addItems([small, large]);
cart = render();
assert.equal(cart.itemCount,4);
assert.equal(cart.subtotal,91.6);
assert.deepEqual(cart.items.map(line => [line.size.label,line.quantity]), [['Small',1],['Large',3]]);
assert.deepEqual(events[0].lines,[{variant:'Small',quantity:1},{variant:'Large',quantity:3}]);
const smallId = cart.items[0].id;
const largeId = cart.items[1].id;
cart.increaseQuantity(largeId);
cart = render();
assert.equal(cart.subtotal,117);
cart.decreaseQuantity(largeId);
cart = render();
assert.equal(cart.subtotal,91.6);
cart.updateItems(smallId,[{...small,quantity:2},{...large,quantity:4}]);
cart = render();
assert.deepEqual(cart.items.map(line=>[line.size.label,line.quantity]),[['Large',7],['Small',2]]);
assert.equal(cart.itemCount,9);
assert.equal(cart.subtotal.toFixed(2),'208.60');
cart.addItems([{...large,quantity:99}]);
cart = render();
assert.deepEqual(cart.items.filter(line=>line.size.label==='Large').map(line=>line.quantity),[99,7]);
assert.equal(cart.itemCount,108);
assert.equal(new Set(cart.items.map(line=>line.id)).size,cart.items.length);
cart.clearCart();
cart = render();
assert.equal(cart.itemCount,0);
assert.equal(cart.subtotal,0);
console.log('PASS: batch cart insertion, independent lines, edit/merge, quantity changes, analytics and overflow without lost portions.');
