import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

function load(file, deps) {
  const exports = {};
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', output)(name => {
    assert.ok(name in deps, name);
    return deps[name];
  }, exports);
  return exports;
}
// Mock digests to exercise the exact policy without putting customer references
// in test fixtures or connecting to production.
const helperFile = 'src/lib/server/approvedTestOrders.ts';
const hashes = [...fs.readFileSync(helperFile,'utf8').matchAll(/"[a-f0-9]{64}"/g)].map(match => match[0].slice(1,-1));
assert.equal(hashes.length, 14);
const hashMap = new Map(hashes.map((hash,i) => [i===13 ? 'retain' : 'test-'+i,hash]));
const helper = load(helperFile, {
  'node:crypto': { createHash: () => ({ update: value => ({ digest: () => hashMap.get(value) ?? 'not-approved' }) }) },
});
const record = (id, reference, name) => ({ id, data: {reference, customer: {name}}, ref: 'orders/'+id });
const retain = record('kelvin', 'retain', 'Kelvin');
const tests = Array.from({length:13}, (_,i) => record('test-'+i, 'test-'+i, 'Test User'));
const unrelated = record('other', 'unrelated', 'New customer');
const records = [retain, ...tests, unrelated];
assert.deepEqual(helper.planApprovedTestCleanup(records), tests);
assert.deepEqual(helper.planApprovedTestCleanup([retain, unrelated]), []);
assert.throws(() => helper.planApprovedTestCleanup(tests));
assert.throws(() => helper.planApprovedTestCleanup([...records, record('duplicate','test-0','Test User')]));
assert.throws(() => helper.planApprovedTestCleanup([retain, record('wrong-owner','test-0','Kelvin')]));
assert.throws(() => helper.planApprovedTestCleanup([record('wrong','retain','Other'), ...tests]));

let authorized = true;
let writes = [];
let inputRecords = records;
const db = {
  collection: name => ({ name, doc: id => name+'/'+id }),
  runTransaction: async callback => {
    const staged = [];
    const result = await callback({
      get: async query => {
        assert.equal(query.name, 'orders');
        return {docs: inputRecords.map(entry => ({...entry, data: () => entry.data}))};
      },
      delete: ref => staged.push(ref),
    });
    writes.push(...staged);
    return result;
  },
};
const { POST } = load('src/app/api/admin/orders/cleanup-tests/route.ts', {
  'next/server': { NextResponse: { json: (body, options) => ({body,status:options?.status ?? 200}) } },
  '@/lib/firebase/admin': {adminDb:db}, '@/lib/server/approvedTestOrders': helper,
  '@/lib/admin/notificationRevision': {bumpNotificationRevision: (_writer,scope)=>{assert.equal(scope,'order');}},
  '@/lib/server/requireAdmin': { requireOwner: async () => { if(!authorized) throw new Error('FORBIDDEN'); } },
});
const request = confirmation => new Request('https://example.test/api/admin/orders/cleanup-tests', {method:'POST',body: JSON.stringify({confirmation})});
authorized = false;
assert.equal((await POST(request('DELETE APPROVED TEST ORDERS'))).status,403);
authorized = true;
assert.equal((await POST(request('NO'))).status,400);
assert.deepEqual(writes,[]);
const result = await POST(request('DELETE APPROVED TEST ORDERS'));
assert.equal(result.body.deleted,13);
assert.deepEqual(writes, tests.flatMap(record => [record.ref, 'adminNotifications/order_'+record.id]));
inputRecords = [retain, unrelated];
writes = [];
assert.equal((await POST(request('DELETE APPROVED TEST ORDERS'))).body.deleted,0);
assert.deepEqual(writes,[]);
console.log('PASS: fixed 13-reference allowlist, verified Kelvin, owner authorization, explicit confirmation, atomic order/notification cleanup, idempotence and unrelated records untouched.');

// Catering cleanup is restricted to the two approved ID/reference pairs.
const cateringFile = 'src/app/api/admin/orders/cleanup-catering/route.ts';
const cateringHashes = [...fs.readFileSync(cateringFile,'utf8').matchAll(/"[a-f0-9]{64}"/g)].map(match => match[0].slice(1,-1));
assert.equal(cateringHashes.length, 2);
const cateringRecords = [
  { id: 'a', reference: 'approved-a', serviceType: 'corporate' },
  { id: 'b', reference: 'approved-b', serviceType: 'corporate' },
  { id: 'new', reference: 'new', serviceType: 'corporate' },
  { id: 'gift', reference: 'gift', serviceType: 'gift-box' },
  { id: 'alias', reference: 'approved-a', serviceType: 'corporate' },
];
let cateringWrites = [];
let cateringInput = cateringRecords;
const { POST: cateringPOST } = load(cateringFile, {
  'node:crypto': {createHash: () => ({update: value => ({digest: () => ({'a:approved-a': cateringHashes[0], 'b:approved-b': cateringHashes[1]})[value] ?? 'not-approved'})})},
  'next/server': {NextResponse: {json: (body, options) => ({body, status: options?.status ?? 200})}},
  '@/lib/admin/notificationRevision': {bumpNotificationRevision: (_writer,scope)=>{assert.equal(scope,'catering');}},
  '@/lib/server/requireAdmin': {requireOwner: async () => {if (!authorized) throw new Error('FORBIDDEN');}},
  '@/lib/firebase/admin': {adminDb: {
    collection: name => ({name, doc: id => name+'/'+id}),
    runTransaction: async callback => callback({
      get: async query => {
        assert.equal(query.name,'cateringRequests');
        return {docs: cateringInput.map(record => ({id: record.id, data: () => record, ref: 'cateringRequests/'+record.id}))};
      },
      delete: ref => cateringWrites.push(ref),
    }),
  }},
});
authorized = false;
assert.equal((await cateringPOST(request('DELETE APPROVED CATERING REQUESTS'))).status,403);
authorized = true;
assert.equal((await cateringPOST(request('NO'))).status,400);
assert.deepEqual(cateringWrites,[]);
assert.equal((await cateringPOST(request('DELETE APPROVED CATERING REQUESTS'))).body.deleted,2);
assert.deepEqual(cateringWrites,['cateringRequests/a','adminNotifications/catering_a','cateringRequests/b','adminNotifications/catering_b']);
cateringInput = cateringRecords.slice(2);
cateringWrites = [];
assert.equal((await cateringPOST(request('DELETE APPROVED CATERING REQUESTS'))).body.deleted,0);
assert.deepEqual(cateringWrites,[]);
console.log('PASS: owner-only confirmed catering cleanup, exact pair matching, unrelated requests and gift boxes preserved, idempotent.');
