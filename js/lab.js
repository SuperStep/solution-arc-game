// Lab: watch a pattern work, break its rule, see the damage, repair it.
CR.lab = (root, id) => {
  const h = CR.h, P = CR.progress, p = CR.pattern[id], sc = CR.scenes[id];
  let on = true, variant = sc.variant && sc.variant.options[0][0], load = 1, brokenFor = 0, sawBroken = false;

  const host = h('div'), log = new CR.LogView();
  const share = new CR.Strip(sc.ripple ? 'Parts left intact' : 'Requests served', { max: 100, unit: '%' });
  const speed = !sc.ripple && new CR.Strip('Slowest answers (95th percentile)', { unit: ' ms' });
  const facts = h('dl.facts');

  const lever = h('button.lever', { type: 'button', role: 'switch', 'aria-checked': 'true', onclick: () => { on = !on; rebuild(on ? 'Rule restored' : 'Rule broken'); } });
  const steps = h('ol.steps');
  const paint = () => {
    lever.setAttribute('aria-checked', on);
    lever.replaceChildren(h('span.throw', h('span.knob')), h('span.lever-text', h('b', on ? 'Rule in force' : 'Rule broken'), h('small', on ? 'Pull the lever to break it' : 'Push the lever back to repair it')));
    root.querySelector('.lab').classList.toggle('broken', !on);
    const done = P.studied(id), s = [['Watch it run', true], ['Break the rule and see the damage', done || sawBroken], ['Put the rule back', done]];
    steps.replaceChildren(...s.map(([t, ok]) => h('li' + (ok ? '.done' : ''), t)));
    verdict.textContent = on ? p.rule : p.breaks;
    verdictTitle.textContent = on ? 'The rule' : 'What is going wrong';
  };
  const verdict = h('p'), verdictTitle = h('h3');

  const extra = sim => {
    const m = sim.metrics(), c = sim.count;
    const rows = sc.ripple ? [['Hit by the last event', `${m.hits} of ${m.total}`]] : [['Traffic', m.rps.toFixed(1) + ' per s'], ['Running cost', '$' + m.cost.toFixed(1) + ' per min']];
    const add = (key, label) => { if (sc.tell === key || c[key]) rows.push([label, c[key], c[key] > 0]); };
    if (!sc.ripple) {
      add('stale', 'Old content served'); add('sessions', 'Carts lost'); add('torn', 'Charged without an order'); add('leak', 'Data leaks between tenants'); add('lost', 'Writes lost for good'); add('blocked', 'Attacks blocked');
      if (sc.tell === 'order') rows.push(['Orders served', Math.round(m.order) + '%', m.order < 90]);
      if (m.backlog || id === 'jobobserver') rows.push(['Messages waiting', m.backlog, m.backlog > 25]);
      if (c.degraded) rows.push(['Pages without extras', c.degraded]);
    }
    facts.replaceChildren(...rows.flatMap(([k, v, bad]) => [h('dt', k), h('dd' + (bad ? '.bad' : ''), String(v))]));
  };

  const list = h('nav.shelf', { 'aria-label': 'Patterns' }, CR.campaign.map((m, i) => [
    h('h3', `${i + 1}. ${m.title}`),
    m.patterns.map(x => P.patternOpen(x)
      ? h('a' + (x === id ? '.here' : ''), { href: '#/lab/' + x, 'aria-current': x === id ? 'page' : null }, h('i.pip' + (P.studied(x) ? '.on' : '')), CR.pattern[x].name)
      : h('span.locked', h('i.pip'), CR.pattern[x].name)),
  ]));

  root.append(h('div.lab', list, h('div.lab-main',
    h('header.lab-head', h('div', h('h1', p.name), h('p.lead', p.purpose)), steps),
    host,
    h('div.controls', lever,
      sc.variant && h('fieldset.seg', h('legend', sc.variant.label), sc.variant.options.map(([v, t]) => h('label', h('input', { type: 'radio', name: 'variant', value: v, checked: v === variant, onchange: () => { variant = v; rebuild(t); } }), h('span', t)))),
      !sc.ripple && h('label.slider', h('span', 'Traffic'), h('input', { type: 'range', min: 0.5, max: 3, step: 0.1, value: 1, oninput: e => { load = +e.target.value; stage.sim.load = load; out.textContent = load.toFixed(1) + '×'; } }), h('output', '1.0×')),
      h('button.btn', { type: 'button', onclick: e => { stage.playing = !stage.playing; e.target.textContent = stage.playing ? 'Pause' : 'Resume'; } }, 'Pause')),
    !sc.ripple && h('div.under', CR.legend([...new Set(CR.spec(id, true).flows.map(f => f.color || f.kind))]), h('p', 'Click a machine to crash it or bring it back.')),
    h('div.readout', h('section.panel.verdict', verdictTitle, verdict), h('section.panel.gauges', share.el, speed && speed.el, facts), log.el),
    h('div.notes', h('section', h('h3', 'What it costs you'), h('p', p.cost)), h('section', h('h3', 'Hook for your memory'), h('p.hook', p.hook)), h('section', h('h3', 'In the book'), h('p', CR.book(p) + '.'))))));
  const out = root.querySelector('output') || {};

  const stage = new CR.Stage(host, {
    view: CR.view(id),
    onNode: sc.ripple ? null : n => stage.sim.toggle(n),
    onBeat: (sim, playing) => {
      if (!playing) return;
      const m = sim.metrics();
      clock += 0.25;
      share.push(clock, m.share);
      if (speed) speed.push(clock, m.p95);
      extra(sim);
      log.show(sim);
      if (!on && !sawBroken && (brokenFor += 0.25) >= 6) { sawBroken = true; paint(); }
    },
  });
  let clock = 0;
  const rebuild = why => {
    stage.load(CR.make(CR.spec(id, on, variant), { seed: 7, load }));
    if (why) { share.mark(why); speed && speed.mark(why); }
    if (on && sawBroken && !P.studied(id)) { P.study(id); list.querySelector('.here .pip').classList.add('on'); CR.refresh(); CR.toast(`${p.name} is studied.`, next()); }
    paint();
  };
  const next = () => {
    const m = CR.campaign.find(x => x.patterns.includes(id)), left = m.patterns.find(x => !P.studied(x));
    return left ? ['Next: ' + CR.pattern[left].name, '#/lab/' + left] : ['Play: ' + CR.gameName(m.games[0]), '#/play/' + m.games[0]];
  };
  rebuild();
};
