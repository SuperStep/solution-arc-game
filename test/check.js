// Run: node test/check.js  - proves that every broken rule really hurts and every game level is winnable.
const assert = require('assert'), path = require('path'), fs = require('fs');
const load = f => (0, eval)(fs.readFileSync(path.join(__dirname, '../js', f), 'utf8'));
['engine.js', 'scenes.js'].forEach(load);

const run = (spec, seconds, seed = 7) => { const s = CR.make(spec, { seed }); for (let i = 0; i < seconds * 20; i++) s.tick(0.05); return s; };
const judge = (s, tell) => {
  const c = s.count, m = s.metrics(60);
  return { share: 100 * c.ok / Math.max(1, c.ok + c.bad), order: s.kinds?.order ? 100 * s.kinds.order.ok / (s.kinds.order.ok + s.kinds.order.bad) : 0, p95: m.p95, hits: m.hits, stale: c.stale, sessions: c.sessions, torn: c.torn, leak: c.leak }[tell];
};
const higherIsBetter = { share: 1, order: 1 };

console.log('scene         tell       in force   broken   (share in force / broken)');
let bad = 0;
for (const [id, sc] of Object.entries(CR.scenes)) {
  const T = sc.ripple ? 7 : 34, a = run(CR.spec(id, true), T), b = run(CR.spec(id, false), T);
  const x = judge(a, sc.tell), y = judge(b, sc.tell), sa = judge(a, 'share'), sb = judge(b, 'share');
  const fine = higherIsBetter[sc.tell] ? x - y >= 12 && x >= (id === 'dr' ? 80 : 92) /* a region failover always costs some downtime */ : y > x * 1.4 && y - x >= 2;
  if (!fine) bad++;
  const n = CR.spec(id, false).nodes;
  for (const s of [sc.spot, ...sc.decoys]) if (!n[s]) { console.log('  missing node', id, s); bad++; }
  console.log((fine ? '  ' : '✗ ') + id.padEnd(12), sc.tell.padEnd(9), String(Math.round(x)).padStart(7), String(Math.round(y)).padStart(9), `   ${Math.round(sa)} / ${Math.round(sb)}`);
}
assert.equal(bad, 0, bad + ' scenes do not show their lesson');

// ---- levels: brute force ----
['shop.js', 'levels.js'].forEach(load);
const problems = [];
const subsets = a => a.reduce((acc, x) => acc.concat(acc.map(s => [...s, x])), [[]]);
console.log('\nBlack Friday: wave, plans that fit the budget and pass / all affordable plans, cheapest winning plan');
for (const L of CR.friday) L.waves.forEach((w, i) => {
  const keys = L.hand.flatMap(c => CR.cards[c].fits.map(s => c + '@' + s)).filter(k => !/bulkhead@(pay|mail)|breaker@mail/.test(k));
  const plans = subsets(keys).filter(p => CR.price(p) <= L.budget[i] && Object.entries(CR.sockets).every(([s, d]) => [...L.given, ...p].filter(k => k.endsWith('@' + s)).length <= d.room));
  // big decks: only look at plans that spend nearly everything
  const pool = plans.length > 400 ? plans.filter(p => CR.price(p) >= L.budget[i] - 1).filter((_, j, a) => j % Math.ceil(a.length / 260) === 0 || a.length < 260) : plans;
  const scored = pool.map(p => [p, CR.runWave(new Set([...L.given, ...p]), w)]).sort((a, b) => b[1].share - a[1].share);
  const wins = scored.filter(([, r]) => CR.passed(w, r)).map(x => x[0]).sort((a, b) => CR.price(a) - CR.price(b));
  const idle = CR.runWave(new Set(L.given), w);
  console.log(' ', L.id, i + 1, `${wins.length}/${pool.length}`.padEnd(9), 'idle', Math.round(idle.share) + '%', ' best:', wins[0] ? `${wins[0].join(' ')} (${CR.price(wins[0])} of ${L.budget[i]})` : 'NONE, closest ' + scored.slice(0, 3).map(([p, r]) => `${p.join(' ')}=${Math.round(r.share)}/${Math.round(r.orders)}`).join(' | '));
  if (!wins.length) problems.push(`${L.id} wave ${i + 1} cannot be won`);
  if (CR.passed(w, idle)) problems.push(`${L.id} wave ${i + 1} is won by doing nothing`);
  if (wins.length > pool.length * 0.5) problems.push(`${L.id} wave ${i + 1} is too easy`);
});
console.log('\nSaboteur: winning raids / all raids');
for (const L of CR.sabotage) {
  const moves = [...L.placed.filter(k => !L.sealed.includes(k)).map(k => 'strip:' + k), ...Object.keys(CR.moves)];
  const raids = subsets(moves.slice(0, 15)).filter(r => r.length && r.reduce((a, m) => a + CR.moveCost(m), 0) <= L.points);
  const wins = raids.map(r => [r, CR.sabotageShare(run(CR.sabotageSpec(L, r), CR.SABOTAGE))]).filter(x => x[1] < CR.outage).sort((a, b) => a[1] - b[1]);
  console.log(' ', L.id, `${wins.length}/${raids.length}`, wins.slice(0, 5).map(([r, s]) => `${r.join('+')}=${Math.round(s)}%`).join('  '));
  if (!wins.length || wins.length > raids.length * 0.35) problems.push(L.id + ' is unbalanced');
}
assert.deepEqual(problems, []);
console.log('\nAll good.');

// ---- puzzles ----
load('puzzle.js');
for (const p of CR.puzzles) {
  const nodes = CR.placeParts(p, p.solution.place);
  const cells = nodes.map(n => n.col + ':' + n.row);
  assert.equal(new Set(cells).size, cells.length, p.id + ' has overlapping parts');
  const verdict = wires => { const r = CR.runPuzzle(nodes, wires, p.orders); return p.check(r.state, r); };
  assert.deepEqual(verdict(p.solution.wires).filter(c => !c[1]), [], p.id + ' reference solution fails');
  // every wire of the reference solution is needed
  for (const w of p.solution.wires) assert(verdict(p.solution.wires.filter(x => x !== w)).some(c => !c[1]), `${p.id}: wire ${w} is not needed`);
}
// the obvious wrong answers must fail
const wrong = (id, wires, place = []) => { const p = CR.puzzles.find(x => x.id === id), r = CR.runPuzzle(CR.placeParts(p, place), wires, p.orders); assert(p.check(r.state, r).some(c => !c[1]), id + ' accepts a wrong answer'); };
wrong('pz2', ['in>mark', 'mark>resize', 'resize>thumb', 'thumb>out']);
wrong('pz3', ['in>p1', 'p1>parse', 'parse>out'], [['queue', 2, 2]]);
wrong('pz5', ['in>posts', 'posts>likes', 'likes>shares', 'shares>out']);
wrong('pz6', ['in>order', 'order>pay', 'pay>stock', 'stock>done', 'stock!refund', 'refund>cancel', 'pay!refund', 'cancel>no']);
console.log('Puzzles: all solvable, wrong answers rejected.');

// ---- content ----
load('patterns.js');
const inCampaign = CR.campaign.flatMap(m => m.patterns);
assert.deepEqual([...inCampaign].sort(), CR.patterns.map(p => p.id).sort(), 'campaign and patterns differ');
assert.deepEqual(Object.keys(CR.scenes).sort(), CR.patterns.map(p => p.id).sort(), 'scenes and patterns differ');
const levelIds = new Set([...CR.friday, ...CR.sabotage, ...CR.puzzles].map(l => l.id));
for (const g of CR.campaign.flatMap(m => m.games)) assert(g.startsWith('det:') ? CR.pattern[g.slice(4)] : levelIds.has(g), 'unknown game ' + g);
for (const p of CR.patterns) {
  const nodes = CR.spec(p.id, false).nodes;
  for (const f of ['purpose', 'rule', 'breaks', 'cost', 'hook', 'ticket', 'sec']) assert(p[f], p.id + ' has no ' + f);
  for (const [n] of p.clues) assert(nodes[n], `${p.id}: clue on missing node ${n}`);
  for (const a of p.alt) assert(CR.pattern[a], `${p.id}: unknown alternative ${a}`);
}
// a level may only use patterns the campaign has already introduced
CR.campaign.forEach((m, i) => { const known = new Set(CR.campaign.slice(0, i + 1).flatMap(x => x.patterns)); for (const g of m.games) { const L = [...CR.friday, ...CR.sabotage, ...CR.puzzles].find(l => l.id === g); for (const k of L ? L.keys : [g.slice(4)]) assert(known.has(k), `${g} needs ${k} too early`); } });
console.log(`Content: ${CR.patterns.length} patterns, ${CR.campaign.length} missions, all references resolve.`);
