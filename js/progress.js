// Mastery, spaced return and campaign locks. This browser is the source of truth;
// js/auth.js mirrors it to an account. See spec progress-sync.
(() => {
  const KEY = 'control-room.v1', DAY = 864e5, GAP = [0, 1, 3, 7, 16, 35];
  const blank = () => ({ m: {}, studied: {}, won: {} });
  let s = blank(), mirror = null;
  try { s = { ...s, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* first visit or storage blocked */ }
  // push=false for state that came from the cloud or is being wiped: neither may write back.
  const save = (push = true) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* play on without saving */ } if (push && mirror) mirror(); };
  const get = id => s.m[id] || { lv: 0, due: Infinity, last: 0 };

  CR.progress = {
    MAX: 5,
    get,
    studied: id => !!s.studied[id],
    study(id) { if (s.studied[id]) return; s.studied[id] = Date.now(); s.m[id] ||= { lv: 1, due: Date.now() + DAY, last: Date.now() }; save(); },
    // Patterns the campaign has not taught yet are never scored.
    // Winning again on the same day does not raise mastery: only recall after a pause does.
    hit(id) { if (!s.studied[id]) return; const m = get(id), now = Date.now(), lv = m.lv < 2 || m.due <= now ? Math.min(5, m.lv + 1) : m.lv; s.m[id] = { lv, due: lv === m.lv ? m.due : now + GAP[lv] * DAY, last: now }; save(); },
    miss(id) { if (!s.studied[id]) return; const m = get(id); s.m[id] = { lv: Math.max(1, m.lv - 2), due: Date.now(), last: Date.now() }; save(); },
    due: () => CR.patterns.filter(p => get(p.id).due <= Date.now()).map(p => p.id),
    hintless: id => get(id).lv >= 2, // the one-line purpose disappears from cards
    stars: g => s.won[g] || 0,
    win(g, stars) { s.won[g] = Math.max(s.won[g] || 0, stars); save(); },
    missionDone: i => { const m = CR.campaign[i]; return m.patterns.every(p => s.studied[p]) && m.games.every(g => s.won[g]); },
    missionOpen: i => i === 0 || CR.progress.missionDone(i - 1),
    current: () => { const i = CR.campaign.findIndex((_, i) => !CR.progress.missionDone(i)); return i < 0 ? CR.campaign.length - 1 : i; },
    patternOpen: id => CR.progress.missionOpen(CR.campaign.findIndex(m => m.patterns.includes(id))),
    gameOpen: g => { const i = CR.campaign.findIndex(m => m.games.includes(g)); return i < 0 ? CR.progress.patternOpen(g.slice(4)) : CR.progress.missionOpen(i) && CR.campaign[i].patterns.every(p => s.studied[p]); },

    // ---- cloud seam ----
    state: () => s,
    watch(fn) { mirror = fn; }, // called after every local write
    adopt(next) { if (CR.sameProgress(next, s)) return false; s = { ...blank(), ...next }; save(false); return true; },
    clear() { s = blank(); save(false); },
  };
})();
