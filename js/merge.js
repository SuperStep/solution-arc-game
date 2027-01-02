// Reconciles two progress copies. See spec progress-sync - "Merge keeps the best of both copies".
globalThis.CR = globalThis.CR || {};
(() => {
  const copy = x => ({ m: x?.m || {}, studied: x?.studied || {}, won: x?.won || {} });
  const ids = (x, y) => new Set([...Object.keys(x), ...Object.keys(y)]);

  // The higher level wins and brings its own recall date; a tie takes the sooner recall.
  // Spreading both sides first keeps any field only one copy carries.
  const bestMastery = (x, y) => {
    if (!x || !y) return { ...(x || y) };
    const win = x.lv > y.lv || (x.lv === y.lv && x.due <= y.due) ? x : y;
    return { ...y, ...x, ...win, last: Math.max(x.last || 0, y.last || 0) };
  };

  CR.mergeProgress = (local, cloud) => {
    const a = copy(local), b = copy(cloud), out = { m: {}, studied: {}, won: {} };
    for (const id of ids(a.m, b.m)) out.m[id] = bestMastery(a.m[id], b.m[id]);
    for (const id of ids(a.studied, b.studied)) out.studied[id] = Math.min(a.studied[id] ?? Infinity, b.studied[id] ?? Infinity);
    for (const g of ids(a.won, b.won)) out.won[g] = Math.max(a.won[g] || 0, b.won[g] || 0);
    return out;
  };

  // Key order must not count as a difference: a merged copy is rebuilt in its own order.
  const norm = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(n => [n, v[n]])) : v);
  CR.sameProgress = (a, b) => norm(copy(a)) === norm(copy(b));
})();
