// Saboteur: take a well-built system down with few moves. You win only if you know what holds it together.
CR.playSaboteur = (root, L) => {
  const h = CR.h, chosen = [];
  let tries = 3, running = false, message = '';
  const host = h('div'), list = h('div.hand'), side = h('div.side'), log = new CR.LogView('Their event log');
  const share = new CR.Strip('Requests they still serve', { max: 100, unit: '%', goal: CR.outage });
  root.append(h('div.game.sab', h('header.game-head', h('div', h('p.kicker', 'Saboteur'), h('h1', L.title)), h('p.lead', L.brief)), h('div.game-body', list, h('div', host, CR.legend(['read', 'order', 'static', 'job', 'attack'])), side)));

  const cost = () => chosen.reduce((a, m) => a + CR.moveCost(m), 0);
  const name = m => m.startsWith('strip:') ? `${CR.shortName(m.slice(6).split('@')[0])}, ${CR.sockets[m.split('@')[1]].label.toLowerCase()}` : CR.moves[m].label;
  const stage = new CR.Stage(host, {
    onBeat: sim => { if (stage.playing) { share.push(sim.t, sim.metrics().share); log.show(sim); } },
    onFrame: sim => { if (running && sim.t >= CR.SABOTAGE) finish(sim); else if (!running && sim.t > 60) scout(); },
  });
  const scout = () => { share.data = []; stage.load(CR.make(CR.sabotageSpec(L, []), { seed: 7 })); };

  const toggle = m => { const i = chosen.indexOf(m); if (i >= 0) chosen.splice(i, 1); else if (cost() + CR.moveCost(m) <= L.points) chosen.push(m); paint(); };
  const option = m => { const on = chosen.includes(m), sealed = m.startsWith('strip:') && L.sealed.includes(m.slice(6)); return h('button.move', { type: 'button', 'aria-pressed': String(on), disabled: running || sealed || (!on && cost() + CR.moveCost(m) > L.points), onclick: () => toggle(m) }, h('span', name(m)), h('b', sealed ? 'sealed' : CR.moveCost(m))); };
  const paint = () => {
    CR.put(list, h('div.hand-top', h('h3', 'Plan the raid'), h('p', message || 'Removed parts are gone before you start. Attacks then follow in the order you picked them.')),
      h('div.moves', h('div', h('h4', 'Attack'), Object.keys(CR.moves).map(option)), h('div', h('h4', 'Remove a protection first'), L.placed.map(k => option('strip:' + k)))));
    CR.put(side, 
      h('section.panel.forecast', h('p.kicker', 'Target'), h('h2', `Push them under ${CR.outage}%`), h('p', `The raid works if they serve fewer than ${CR.outage}% of requests after your last blow.`)),
      h('section.panel.wallet', h('div', h('small', 'Points left'), h('b.num', L.points - cost())), h('div', h('small', 'Raids left'), h('b.num', '◆'.repeat(tries), h('i', '◇'.repeat(3 - tries))))),
      h('section.panel', share.el),
      h('button.btn.primary.big', { type: 'button', disabled: running || !chosen.length, onclick: start }, running ? 'Raid in progress' : 'Start the raid'), log.el);
  };
  const start = () => { running = true; message = ''; share.data = []; stage.load(CR.make(CR.sabotageSpec(L, chosen), { seed: 7 })); stage.speed = 1.6; paint(); host.scrollIntoView({ block: 'nearest' }); };
  const finish = sim => {
    running = false;
    const s = CR.sabotageShare(sim), won = s < CR.outage;
    if (!won) tries--;
    if (won || !tries) return end(won, s);
    message = `They still served ${Math.round(s)}% of requests. Something absorbed the blow. Read their log, then plan again.`;
    chosen.length = 0;
    paint();
    log.show(sim);
    stage.playing = true;
    scout();
  };
  const end = (won, s) => {
    const rows = L.keys.map(k => ({ id: k, ok: won, text: L.reasons[k] }));
    root.replaceChildren(CR.debrief({ won, game: L.id, stars: tries, title: won ? `They are down to ${Math.round(s)}%` : 'They never noticed you', text: L.lesson, rows, again: () => CR.route() }));
    root.firstChild.focus();
    CR.refresh();
  };
  scout();
  paint();
};
