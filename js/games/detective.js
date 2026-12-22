// Outage Detective: read logs, pin evidence, repair the system. Works for every pattern in the lab.
CR.playDetective = (root, pid) => {
  const h = CR.h, p = CR.pattern[pid], sc = CR.scenes[pid], rnd = Math.random;
  const LIMIT = 30, shuffle = a => a.map(x => [rnd(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const spec = CR.spec(pid, false), nodes = spec.nodes;
  let minutes = 0, card = null, place = null, deployed = 0, fixed = false, over = false;
  const opened = new Map(), pinned = new Set(), clueText = new Set(p.clues.map(c => c[1]));

  // decoys never include patterns that could also be a sensible answer
  const pool = CR.patterns.filter(x => x.id !== pid && !p.alt.includes(x.id) && !x.alt.includes(pid));
  const known = pool.filter(x => CR.progress.patternOpen(x.id));
  const options = shuffle([p, ...shuffle(known.length >= 5 ? known : pool).slice(0, 5)]);
  const places = shuffle([sc.spot, ...sc.decoys]);
  const noiseFor = n => { const own = CR.noise[n.kind] || CR.noise.other; return shuffle(own).slice(0, 2); };

  const host = h('div'), side = h('div.side'), book = h('div.hand'), bench = h('div');
  const share = new CR.Strip(sc.ripple ? 'Parts left intact' : 'Requests served', { max: 100, unit: '%' });
  root.append(h('div.game', h('header.game-head', h('div', h('p.kicker', 'Outage Detective'), h('h1', 'Case: ' + CR.caseName(pid))), h('p.lead.ticket', '“' + p.ticket + '”')), h('div.game-body', book, h('div', host, bench), side)));

  let clock = 0;
  const stage = new CR.Stage(host, { view: CR.view(pid), onNode: n => open(n), onBeat: (sim, playing) => { if (playing) share.push(clock += 0.25, sim.metrics().share); if (fixed && !over && sim.t > 9) end(true); } });
  stage.load(CR.make(spec, { seed: 7 }));

  const spend = m => { minutes += m; if (minutes >= LIMIT && !fixed) { end(false); return false; } return true; };
  const open = id => {
    if (over || fixed) return;
    if (!opened.has(id)) {
      opened.set(id, shuffle([...p.clues.filter(c => c[0] === id).map(c => c[1]), ...noiseFor(nodes[id])]));
      if (!spend(1)) return;
    }
    paint(id);
  };
  const pin = t => { if (pinned.has(t)) pinned.delete(t); else if (pinned.size < 2) pinned.add(t); paint(); };

  let shown = null, note = '';
  const paint = id => {
    if (id) shown = id;
    CR.put(side, 
      h('section.panel.clock', h('small', 'Outage so far'), h('b.num', `${minutes} min`), h('div.bar', h('i', { style: `width:${Math.min(100, (minutes / LIMIT) * 100)}%` })), h('small', `The contract allows ${LIMIT} minutes. Reading logs costs 1, a repair costs 7.`)),
      h('section.panel', share.el),
      h('section.panel', h('h3', shown ? `Logs of ${nodes[shown].label}` : 'Logs'), shown ? h('ul.loglines', opened.get(shown).map(t => h('li', h('button', { type: 'button', 'aria-pressed': String(pinned.has(t)), onclick: () => pin(t) }, h('code', t))))) : h('p', 'Click a machine on the board to read its logs. Then click the lines that prove your theory.')),
      h('section.panel', h('h3', `Pinned evidence ${pinned.size}/2`), pinned.size ? h('ul.loglines', [...pinned].map(t => h('li', h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => pin(t) }, h('code', t))))) : h('p', 'Nothing pinned yet.')));
    CR.put(book, h('div.hand-top', h('h3', 'Repair'), h('p', note || 'Choose the pattern that is missing and the place where it belongs.')),
      h('div.cards', options.map(o => CR.card(o.id, { 'aria-pressed': String(card === o.id), onclick: () => { card = card === o.id ? null : o.id; paint(); } }))));
    CR.put(bench, h('div.places', h('span', 'Apply it at'), places.map(x => h('button.btn' + (place === x ? '.on' : ''), { type: 'button', 'aria-pressed': String(place === x), onclick: () => { place = x; paint(); } }, nodes[x].label)),
        h('button.btn.primary', { type: 'button', disabled: !card || !place || fixed, onclick: deploy }, 'Deploy the repair')));
  };

  const deploy = () => {
    deployed++;
    if (card === pid && place === sc.spot) {
      fixed = true;
      minutes += 7;
      stage.load(CR.make(CR.spec(pid, true), { seed: 7 }));
      share.mark('Repair');
      note = 'The repair is live. Watch the board.';
      return paint();
    }
    share.mark('Repair');
    note = card === pid ? `${p.name} went live at ${nodes[place].label}. The customers still complain.` : `${CR.pattern[card].name} went live at ${nodes[place].label}. Nothing changed for the customers.`;
    wrongs.push(card);
    card = place = null;
    if (spend(7)) paint();
  };
  const wrongs = [];

  const end = won => {
    if (over) return;
    over = true;
    const proof = [...pinned].filter(t => clueText.has(t)).length;
    const stars = deployed === 1 ? (proof === 2 ? 3 : 2) : 1;
    const rows = [{ id: pid, ok: won && deployed === 1, text: `${p.breaks} ${p.rule}` }, { id: null, ok: proof === 2, text: 'The two lines that prove it: ' + p.clues.map(c => `“${c[1]}” (${nodes[c[0]].label})`).join(' and ') + '.' }];
    for (const w of new Set(wrongs)) if (w !== pid) rows.push({ id: null, ok: false, text: `${CR.pattern[w].name} solves another problem: ${CR.pattern[w].purpose}` });
    root.replaceChildren(CR.debrief({ won, game: 'det:' + pid, stars, title: won ? `Solved in ${minutes} minutes: ${p.name}` : `Contract broken. It was: ${p.name}`,
      text: won ? (stars === 3 ? 'Right repair, first try, and you can prove it.' : deployed === 1 ? 'Right repair on the first try, but the evidence was thin.' : 'It works again, after some guessing on a live system.') : `The outage took longer than ${LIMIT} minutes. The repair belongs at ${nodes[sc.spot].label}.`, rows, again: () => CR.route() }));
    root.firstChild.focus();
    CR.refresh();
  };
  paint();
};
