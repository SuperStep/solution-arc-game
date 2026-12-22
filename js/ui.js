// Small shared UI pieces.
(() => {
  // h('button.primary', { onclick }, 'Text', child)
  CR.h = (tag, attrs, ...kids) => {
    if (attrs instanceof Node || typeof attrs !== 'object' || attrs === null || Array.isArray(attrs)) { kids.unshift(attrs); attrs = {}; }
    const [name, ...cls] = tag.split('.'), e = document.createElement(name || 'div');
    if (cls.length) e.className = cls.join(' ');
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v === null || v === undefined) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...kids.flat(3).filter(k => k !== null && k !== undefined && k !== false));
    return e;
  };
  CR.put = (e, ...kids) => e.replaceChildren(...kids.flat(3).filter(k => k !== null && k !== undefined && k !== false));
  const h = CR.h;

  // Board plus clock. Every page that shows a simulation uses this.
  CR.Stage = class {
    constructor(host, { onNode, onBeat, onFrame, view } = {}) {
      this.board = new CR.Board(host, { onNode, view });
      this.speed = 1.3;
      this.playing = true;
      this.beat = 0;
      let last = performance.now();
      const frame = now => {
        if (this.dead) return;
        this.raf = requestAnimationFrame(frame);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (!this.sim) return;
        if (this.playing) { this.sim.tick(dt * this.speed); onFrame && onFrame(this.sim); }
        if (this.dead) return;
        this.board.draw();
        if (now - this.beat > 250) { this.beat = now; onBeat && onBeat(this.sim, this.playing); }
      };
      this.raf = requestAnimationFrame(frame);
      CR.onLeave(() => this.stop());
    }
    load(sim) { this.sim = sim; this.board.show(sim); }
    stop() { this.dead = true; cancelAnimationFrame(this.raf); this.board.destroy(); }
  };

  // One value over time, with a hover readout. marks: [{t, label}]
  CR.Strip = class {
    constructor(title, { max, unit = '', goal } = {}) {
      Object.assign(this, { max, unit, goal, data: [], marks: [] });
      this.value = h('b.num', '–');
      this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.svg.setAttribute('viewBox', '0 0 300 70');
      this.svg.setAttribute('preserveAspectRatio', 'none');
      this.tip = h('span.tip', { hidden: true });
      this.el = h('div.strip', h('div.strip-top', h('span', title), this.value), h('div.strip-plot', this.svg, this.tip));
      this.svg.addEventListener('pointermove', e => { const r = this.svg.getBoundingClientRect(); this.hover = (e.clientX - r.left) / r.width; this.draw(); });
      this.svg.addEventListener('pointerleave', () => { this.hover = null; this.draw(); });
    }
    push(t, v) { if (Number.isNaN(v)) { this.value.textContent = 'no answers'; return; } this.data.push({ t, v }); if (this.data.length > 160) this.data.shift(); this.value.textContent = Math.round(v) + this.unit; this.draw(); }
    mark(label) { this.marks.push({ i: this.data.length ? this.data[this.data.length - 1].t : 0, label }); }
    draw() {
      const d = this.data;
      if (d.length < 2) return;
      const t0 = d[0].t, span = Math.max(20, d[d.length - 1].t - t0), max = this.max || Math.max(100, ...d.map(p => p.v)) * 1.1;
      const x = t => ((t - t0) / span) * 300, y = v => 66 - (Math.min(v, max) / max) * 60;
      const line = 'M' + d.map(p => `${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join('L');
      const near = this.hover != null && d.reduce((a, p) => Math.abs(x(p.t) / 300 - this.hover) < Math.abs(x(a.t) / 300 - this.hover) ? p : a);
      this.svg.innerHTML = `<path class="base" d="M0 66H300"/>${this.goal ? `<path class="goal" d="M0 ${y(this.goal)}H300"/>` : ''}${this.marks.filter(m => m.i >= t0).map(m => `<path class="mark" d="M${x(m.i)} 4V66"/>`).join('')}<path class="val" d="${line}"/>${near ? `<path class="cross" d="M${x(near.t)} 4V66"/>` : ''}`;
      this.tip.hidden = !near;
      if (near) { this.tip.textContent = `${Math.round(near.v)}${this.unit}, ${Math.round(d[d.length - 1].t - near.t)} s ago`; this.tip.style.left = Math.min(70, (x(near.t) / 300) * 100) + '%'; }
    }
  };

  const MARK = { good: '✓', bad: '✕', warn: '!', info: '·' };
  CR.LogView = class {
    constructor(title = 'Event log') { this.list = h('ol.log', { 'aria-live': 'off' }); this.el = h('section.panel.logbox', h('h3', title), this.list); }
    show(sim) {
      const last = sim.log[sim.log.length - 1];
      if (last === this.last && sim === this.sim) return;
      this.last = last; this.sim = sim;
      this.list.replaceChildren(...sim.log.slice(-40).reverse().map(l => h('li.' + l.level, h('i', MARK[l.level]), h('span.when', l.t.toFixed(0) + ' s'), h('span', l.text))));
    }
  };

  CR.legend = kinds => h('div.legend', kinds.map(k => {
    const c = h('canvas', { width: 36, height: 36, 'aria-hidden': 'true' }), ctx = c.getContext('2d');
    ctx.fillStyle = CR.colors[k];
    CR.glyph(ctx, k, 18, 18, 10);
    return h('span', c, CR.kindNames[k]);
  }), h('span', h('i.x', '✕'), 'Failed answer'));

  CR.stars = n => h('span.stars', { 'aria-label': `${n} of 3 stars` }, '★★★'.slice(0, n), h('i', '★★★'.slice(n)));
  CR.book = p => `Chapter ${p.ch}, “${p.sec}”`;

  // A pattern card. The purpose line fades out once the player has recalled the pattern.
  CR.card = (id, extra = {}, ...kids) => {
    const p = CR.pattern[id], known = CR.progress.hintless(id);
    return h('button.card', { type: 'button', ...extra }, h('b', p.name), h('small', known ? 'Purpose hidden: you know this one.' : p.purpose), kids);
  };

  // Shared end-of-game page. rows: [{ id, ok, text }]
  CR.debrief = ({ won, title, text, stars, rows, game, again }) => {
    if (won) CR.progress.win(game, stars);
    for (const r of rows) if (r.id) CR.progress[r.ok ? 'hit' : 'miss'](r.id);
    const i = CR.campaign.findIndex(m => m.games.includes(game));
    const next = won && i >= 0 && CR.campaign[i].games.find(g => !CR.progress.stars(g));
    const open = won && i >= 0 && CR.progress.missionDone(i);
    return h('section.debrief', { tabindex: '-1' },
      h('p.kicker', won ? 'Shift report: held' : 'Shift report: lost'), h('h2', title), won && CR.stars(stars), h('p.lead', text),
      h('h3', 'What decided it'),
      h('ul.reasons', rows.map(r => { const p = CR.pattern[r.id]; return h('li' + (r.ok ? '.good' : '.bad'), h('i', r.ok ? '✓' : '✕'), h('div', p && h('b', p.name), h('p', r.text), p && h('p.ref', CR.book(p) + ' · ', h('a', { href: '#/lab/' + p.id }, 'Open in the lab')))); })),
      open && h('p.unlocked', i + 1 < CR.campaign.length ? `Sector ${i + 1} is secured. Sector ${i + 2}, “${CR.campaign[i + 1].title}”, is open.` : 'All twelve sectors are secured.'),
      h('div.row', next && h('a.btn.primary', { href: '#/play/' + next }, 'Next game'), h('button.btn' + (won ? '' : '.primary'), { type: 'button', onclick: again }, won ? 'Play again' : 'Try again'), h('a.btn' + (open ? '.primary' : ''), { href: '#/' }, 'Back to the campaign')));
  };
})();
