// Run: node test/merge.js  - proves a sign-in merge never drops progress either copy holds.
const assert = require('assert'), path = require('path'), fs = require('fs');
(0, eval)(fs.readFileSync(path.join(__dirname, '../js/merge.js'), 'utf8'));
const merge = globalThis.CR.mergeProgress, same = globalThis.CR.sameProgress;

const EMPTY = { m: {}, studied: {}, won: {} };
const local = {
  m: { lb: { lv: 4, due: 400, last: 40 }, cdn: { lv: 2, due: 200, last: 20 } },
  studied: { lb: 100, cdn: 150 },
  won: { bf1: 3, bf2: 1 },
};
const cloud = {
  m: { lb: { lv: 2, due: 900, last: 90 }, queue: { lv: 5, due: 500, last: 50 } },
  studied: { lb: 80, queue: 120 },
  won: { bf1: 2, pz1: 2 },
};

// no key in either copy may be missing from the result
const covers = (out, ...inputs) => {
  for (const f of ['m', 'studied', 'won']) for (const src of inputs) for (const k of Object.keys(src[f] || {})) assert(k in out[f], `${f}.${k} was dropped`);
  for (const k of Object.keys(out.m)) for (const f of ['lv', 'due', 'last']) assert(f in out.m[k], `m.${k}.${f} was dropped`);
};

// both copies populated
const both = merge(local, cloud);
covers(both, local, cloud);
assert.equal(both.m.lb.lv, 4, 'higher mastery level must win');
assert.equal(both.m.lb.due, 400, 'recall date must follow the level that won');
assert.equal(both.m.lb.last, 90, 'last seen takes the later time');
assert.equal(both.m.queue.lv, 5, 'a pattern only the cloud knows must survive');
assert.equal(both.m.cdn.lv, 2, 'a pattern only this browser knows must survive');
assert.equal(both.studied.lb, 80, 'studied keeps the earlier time');
assert.deepEqual(both.won, { bf1: 3, bf2: 1, pz1: 2 }, 'stars take the higher count per game');
assert(same(both, merge(cloud, local)), 'merge must not depend on argument order');

// empty cloud copy: a first sign-in adopts local progress whole
assert(same(merge(local, EMPTY), local), 'empty cloud copy must leave local progress untouched');
assert(same(merge(local, null), local), 'a missing cloud document is an empty copy');

// empty local copy: a second browser restores the account
assert(same(merge(EMPTY, cloud), cloud), 'empty local copy must restore the cloud copy whole');
assert(same(merge(undefined, cloud), cloud), 'a missing local copy is an empty copy');
assert(same(merge(EMPTY, EMPTY), EMPTY), 'two empty copies merge to empty');

// conflicting level with differing recall date
assert.equal(merge({ m: { lb: { lv: 1, due: 10, last: 1 } } }, { m: { lb: { lv: 3, due: 99, last: 2 } } }).m.lb.due, 99);
assert.equal(merge({ m: { lb: { lv: 3, due: 10, last: 1 } } }, { m: { lb: { lv: 3, due: 99, last: 2 } } }).m.lb.due, 10, 'equal levels take the sooner recall');

// disjoint studied sets
const dis = merge({ studied: { a: 1, b: 2 } }, { studied: { c: 3 } });
assert.deepEqual(dis.studied, { a: 1, b: 2, c: 3 });

// key order alone is not a change
assert(same({ won: { a: 1, b: 2 } }, { won: { b: 2, a: 1 } }), 'key order must not read as a difference');
assert(!same({ won: { a: 1 } }, { won: { a: 2 } }), 'a real difference must be seen');

console.log('Merge: best of both copies kept, nothing dropped.');
