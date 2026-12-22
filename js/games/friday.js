// Survive Black Friday: place pattern cards before each wave, then watch the design hold or break.
CR.playFriday = (root, L) => {
  const h = CR.h, id = L.id;
  const cards = new Set(), given = new Set(L.given), tried = {}, proven = new Set();
  let wave = 0, shields = 3, picked = null, running = false, judged = false;

  const host = h('div'), hand = h('div.hand'), side = h('div.side'), log = new CR.LogView('What happened');
  const share = new CR.Strip('Requests served', { max: 100, unit: '%' });
  root.append(h('div.game', h('header.game-head', h('div', h('p.kicker', 'Survive Black Friday'), h('h1', L.title)), h('p.lead', L.intro)), h('div.game-body', hand, h('div', host, CR.legend(['read', 'order', 'static', 'job', 'attack'])), side)));

  const all = () => new Set([...given, ...cards]);
  const left = () => L.budget[wave] - CR.price(cards);
  const inSocket = s => [...all()].filter(k => k.endsWith('@' + s));
  const score = h('b'), bar = h('div.bar', h('i'));

  const stage = new CR.Stage(host, {
    onBeat: sim => { if (!running) return; share.push(sim.t, sim.metrics().share); log.show(sim); const r = CR.score(sim); score.textContent = `${Math.round(r.share)}% served so far`; bar.firstChild.style.width = Math.min(100, (sim.t / CR.WAVE) * 100) + '%'; },
    onFrame: sim => { if (running && sim.t >= CR.WAVE) finish(sim); },
  });
  stage.speed = 1.6;

  const plan = message => {
    running = judged = false;
    stage.playing = false;
    stage.load(CR.make(CR.shop(all(), L.waves[wave]), { seed: 7, load: L.waves[wave].load }));
    pins();
    paint(message);
  };

  // socket plates on the board
  const pins = () => {
    const g = stage.board.over, NS = 'http://www.w3.org/2000/svg';
    g.replaceChildren();
    for (const [s, d] of Object.entries(CR.sockets)) {
      const mine = inSocket(s), full = mine.length >= d.room;
      const box = document.createElementNS(NS, 'foreignObject');
      const tall = 60;
      for (const [k, v] of Object.entries({ x: d.x - 76, y: d.y - tall / 2, width: 152, height: tall })) box.setAttribute(k, v);
      box.append(h('button.socket' + (mine.length ? '.has' : '') + (picked && !full ? '.ready' : ''), { type: 'button', 'aria-label': `${d.label}: ${mine.map(k => CR.pattern[k.split('@')[0]].name).join(', ') || 'empty'}`, onclick: () => drop(s) },
        h('small', d.label), h('b', mine.length ? mine.map(k => CR.shortName(k.split('@')[0])).join(' + ') : full ? '' : 'empty')));
      g.append(box);
    }
  };
  const drop = s => {
    if (running || judged) return;
    if (!picked) { const mine = inSocket(s).filter(k => cards.has(k)); if (mine.length) { cards.delete(mine.pop()); plan(); } else paint('Pick a card first, then a place on the board.'); return; }
    const key = picked + '@' + s;
    if (all().has(key)) return paint('This card is already there.');
    if (inSocket(s).length >= CR.sockets[s].room) return paint(`${CR.sockets[s].label} has no free slot. Click it to take a card back.`);
    if (CR.cards[picked].price > left()) return paint('Not enough credits. Take a card back first.');
    cards.add(key);
    picked = null;
    plan();
  };

  const paint = message => {
    const w = L.waves[wave];
    CR.put(hand, h('div.hand-top', h('h3', running ? 'The wave is running' : judged ? 'The wave is over' : 'Your cards'), h('p', running ? 'No changes until it is over.' : judged ? 'Read the result, then plan again.' : message || (picked ? 'Now choose a place on the board.' : 'Pick a card, then a place on the board. Click a place to take a card back, with a full refund.'))),
      h('div.cards', L.hand.map(c => CR.card(c, { 'aria-pressed': String(picked === c), disabled: running || judged || CR.cards[c].price > left(), onclick: () => { picked = picked === c ? null : c; pins(); paint(); } }, h('span.price', CR.cards[c].price)))));
    CR.put(side, 
      h('section.panel.forecast', h('p.kicker', `Wave ${wave + 1} of ${L.waves.length}`), h('h2', w.name), h('p', w.forecast),
        h('p.goal', `Serve at least ${w.goal}% of all requests` + (w.orders ? ` and ${w.orders}% of the orders.` : '.'))),
      h('section.panel.wallet', h('div', h('small', 'Credits left'), h('b.num', left())), h('div', h('small', 'Shields'), h('b.num', '◆'.repeat(shields), h('i', '◇'.repeat(3 - shields))))),
      running ? h('section.panel', score, bar, share.el, h('button.btn', { type: 'button', onclick: e => { const fast = stage.speed < 3; stage.speed = fast ? 5 : 1.6; e.target.textContent = fast ? 'Normal speed' : 'Fast forward'; } }, 'Fast forward'))
        : h('button.btn.primary.big', { type: 'button', onclick: start }, 'Open the gates'),
      running || log.sim ? log.el : null);
  };

  const start = () => {
    running = true;
    picked = null;
    share.data = [];
    for (const k of cards) (tried[k] ||= []).push(wave);
    stage.load(CR.make(CR.shop(all(), L.waves[wave]), { seed: 7, load: L.waves[wave].load }));
    stage.playing = true;
    stage.speed = 1.6;
    paint();
    host.scrollIntoView({ block: 'nearest' });
  };

  const finish = sim => {
    running = false;
    stage.playing = false;
    const w = L.waves[wave], r = CR.score(sim), ok = CR.passed(w, r);
    const line = `${Math.round(r.share)}% of all requests served` + (w.orders ? `, ${Math.round(r.orders)}% of the orders` : '') + `. The goal was ${w.goal}%` + (w.orders ? ` and ${w.orders}%.` : '.');
    if (ok) for (const k of cards) if (CR.fits(k)) proven.add(k.split('@')[0]);
    if (!ok) shields--;
    if (!shields || (ok && wave === L.waves.length - 1)) return end(ok);
    judged = true;
    paint();
    log.show(sim);
    CR.put(side, h('section.panel.result' + (ok ? '.good' : '.bad'), h('p.kicker', ok ? 'The shop held' : 'The shop went down'), h('h2', line),
      h('p', ok ? 'The next wave brings more credits. You can also move cards you already placed.' : `You lose a shield, ${shields} left. The log shows where it started. Change the plan and face the same wave again.`),
      h('button.btn.primary.big', { type: 'button', onclick: () => { if (ok) wave++; plan(); } }, ok ? 'Plan the next wave' : 'Change the plan')), log.el);
  };

  const end = won => {
    const wasted = Object.keys(tried).filter(k => !CR.fits(k)), rows = [];
    for (const c of L.keys) {
      if (proven.has(c)) rows.push({ id: c, ok: true, text: CR.pattern[c].rule });
      else if (!won) rows.push({ id: c, ok: false, text: 'This was missing when it mattered. ' + CR.pattern[c].breaks });
    }
    for (const k of wasted) { const [c, s] = k.split('@'); if (!rows.some(r => r.id === c && !r.ok)) rows.push({ id: proven.has(c) ? null : c, ok: false, text: `${CR.pattern[c].name} at “${CR.sockets[s].label}” did nothing. ` + (CR.misfit[k] || CR.pattern[c].rule) }); }
    if (!rows.length) rows.push({ id: null, ok: true, text: 'You found your own way through. Compare it with the patterns of this sector in the lab.' });
    root.replaceChildren(CR.debrief({ won, game: id, stars: shields, title: won ? `“${L.title}” is over, and the shop still sells` : 'The shop is closed for tonight', text: won ? 'These rules carried the night.' : 'Your shields are gone. These rules would have held it.', rows, again: () => CR.route() }));
    root.firstChild.focus();
    CR.refresh();
  };
  plan();
};
