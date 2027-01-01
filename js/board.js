// Draws a running simulation: SVG for nodes and lines, canvas on top for the moving requests.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  CR.colors = { read: '#3987e5', order: '#c98500', static: '#9085e9', job: '#199e70', attack: '#e5484d' };
  CR.kindNames = { read: 'Page view', order: 'Order', static: 'Image or file', job: 'Job or message', attack: 'Attack' };

  const ICON = {
    users: 'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8 1a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM1 20c0-4 3-7 7-7s7 3 7 7M16 14c4 0 6 2 6 6',
    attacker: 'M12 3 2 20h20L12 3Zm0 6v5m0 3v.5', server: 'M3 4h18v7H3zM3 13h18v7H3zM6 7.5h2M6 16.5h2',
    db: 'M4 6c0-2 4-3 8-3s8 1 8 3v12c0 2-4 3-8 3s-8-1-8-3V6Zm0 0c0 2 4 3 8 3s8-1 8-3M4 12c0 2 4 3 8 3s8-1 8-3',
    cache: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z', cdn: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM2 12h20M12 2c4 4 4 16 0 20M12 2c-4 4-4 16 0 20',
    lb: 'M2 12h6m0 0 6-7h7m-13 7h13m-13 0 6 7h7M18 2l3 3-3 3m0 1 3 3-3 3m0 1 3 3-3 3', queue: 'M2 6h20v12H2zM7 6v12M12 6v12M17 6v12',
    topic: 'M12 12h.01M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14', waf: 'M12 2 4 5v6c0 5 3 9 8 11 5-2 8-6 8-11V5l-8-3Z',
    ext: 'M7 18a5 5 0 0 1 0-10 6 6 0 0 1 11 1 4.500 4.500 0 0 1 0 9H7Z', dns: 'M12 2v20M12 5h8l2 3-2 3h-8M12 12H4l-2 3 2 3h8', func: 'M5 21 12 7l6 14M8 3h3l1 4',
    phone: 'M7 2h10v20H7zM11 18.500h2', site: 'M3 21V9l6 4V9l6 4V4h6v17H3Z', module: 'M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 10L3 7m9 5 9-5m-9 5v10', box: 'M2 6h20v13H2zM7 6v13M12 6v13M17 6v13',
  };
  CR.icon = (kind, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${ICON[kind] || ICON.server}"/></svg>`;

  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.append(e);
    return e;
  };
  CR.wrapLabel = (text, max = 11) => {
    const lines = [''];
    for (const w of text.split(' ')) { const cur = lines[lines.length - 1]; if (cur && (cur + ' ' + w).length > max) lines.push(w); else lines[lines.length - 1] = cur ? cur + ' ' + w : w; }
    return lines.slice(0, 2);
  };

  // what the lamp and the small text on a node say
  const status = (n, sim) => {
    if (n.ripple) return n.hit ? ['bad', 'HIT'] : ['ok', 'intact'];
    if (n.boot) return ['wait', 'starting'];
    if (n.off) return ['off', 'not running'];
    if (!n.up) return ['bad', 'DOWN'];
    if (n.hang) return ['bad', 'HANGS'];
    if (n.kind === 'users') return ['ok', ''];
    if (n.kind === 'attacker') return sim.attack ? ['bad', 'attacking'] : ['off', 'quiet'];
    if (n.feeds) return [n.items.length > 25 ? 'bad' : n.items.length > 8 ? 'wait' : 'ok', `${n.items.length} waiting`];
    if (n.kind === 'waf') return ['ok', `${sim.count.blocked} blocked`];
    if (n.kind === 'cache' || n.kind === 'cdn') return ['ok', n.store.size ? `${n.store.size} stored` : 'ready'];
    if (n.slots >= 200) return ['ok', 'routing'];
    const q = n.wait.length, text = q ? `${q} waiting` : `${n.busy} of ${n.slots}`;
    // a node with pools only sinks when every pool is jammed
    if (n.pools) {
      const pools = Object.entries(n.pools), jam = pools.filter(([k, cap]) => (n.use[k] || 0) >= cap);
      return [jam.length === pools.length && q >= n.line * 0.8 ? 'bad' : jam.length ? 'wait' : 'ok', text];
    }
    return [q >= n.line * 0.8 ? 'bad' : q || n.busy >= n.slots * 0.9 ? 'wait' : 'ok', text];
  };
  CR.nodeStatus = status;

  CR.Board = class {
    constructor(host, { onNode, view = [-16, 0, 1212, 640] } = {}) {
      this.onNode = onNode;
      this.view = view; // x, y, width, height
      host.innerHTML = `<div class="board"><div class="board-in" style="max-width:calc(62vh * ${view[2] / view[3]})"><svg viewBox="${view.join(' ')}" role="group" aria-label="System diagram"></svg><canvas aria-hidden="true"></canvas></div></div>`;
      this.svg = host.querySelector('svg');
      this.canvas = host.querySelector('canvas');
      this.ctx = this.canvas.getContext('2d');
      this.fit = new ResizeObserver(() => this.resize());
      this.fit.observe(this.svg);
      this.parts = {};
    }
    destroy() { this.fit.disconnect(); }
    resize() {
      const r = this.svg.getBoundingClientRect(), d = window.devicePixelRatio || 1;
      this.canvas.width = r.width * d;
      this.canvas.height = r.height * d;
      this.scale = (r.width * d) / this.view[2];
    }

    show(sim) {
      this.sim = sim;
      this.svg.replaceChildren();
      this.parts = {};
      this.paths = {};
      const defs = el('defs', {}, this.svg);
      defs.innerHTML = '<pattern id="tiles" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="var(--board)"/><path d="M40 0H0V40" fill="none" stroke="var(--seam)" stroke-width="1.500"/></pattern>';
      const [x, y, width, height] = this.view;
      el('rect', { x, y, width, height, fill: 'url(#tiles)' }, this.svg);
      this.beds = el('g', {}, this.svg);
      const lines = el('g', {}, this.svg), nodes = el('g', {}, this.svg);
      this.over = el('g', {}, this.svg);
      for (const e of sim.edges) this.line(e, lines);
      for (const n of Object.values(sim.nodes)) this.node(n, nodes);
      this.draw();
    }

    // Lines leave a node, run along a short bus and enter the target straight, like a mimic panel.
    route(a, b) {
      const s = Math.sign(b.x - a.x), dx = Math.abs(b.x - a.x);
      const mx = dx < 160 ? (a.x + b.x) / 2 : a.x + 80 * s;
      const pts = a.y === b.y || a.x === b.x ? [[a.x, a.y], [b.x, b.y]] : [[a.x, a.y], [mx, a.y], [mx, b.y], [b.x, b.y]];
      const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
      return { pts, seg, len: seg.reduce((x, y) => x + y, 0) };
    }
    path(from, to) {
      const k = from + '>' + to;
      return this.paths[k] ||= this.route(this.sim.nodes[from], this.sim.nodes[to]);
    }
    point(p, f) {
      let d = p.len * f;
      for (let i = 0; i < p.seg.length; i++) {
        if (d <= p.seg[i] || i === p.seg.length - 1) {
          const [a, b] = [p.pts[i], p.pts[i + 1]], u = p.seg[i] ? Math.min(1, d / p.seg[i]) : 0;
          return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / (p.seg[i] || 1), (b[1] - a[1]) / (p.seg[i] || 1)];
        }
        d -= p.seg[i];
      }
    }

    line(e, g) {
      const p = this.path(e.a, e.b), d = 'M' + p.pts.map(x => x.join(' ')).join('L');
      el('path', { d, class: 'wire-bed' }, this.beds);
      e.el = el('path', { d, class: 'wire' + (e.dashed ? ' dashed' : '') }, g);
      const b = this.sim.nodes[e.b], a = this.sim.nodes[e.a];
      const s = Math.sign(b.x - a.x) || 1;
      const x = a.x === b.x ? b.x : b.x - 82 * s, y = a.x === b.x ? (a.y + b.y) / 2 : b.y;
      if (e.guard) el('path', { d: 'M0 -15 12 -10V0C12 8 7 13 0 16-7 13-12 8-12 0V-10Z', transform: `translate(${x} ${y})`, class: 'guard' }, g);
      e.badge = el('g', { class: 'badge', transform: `translate(${x} ${y})`, visibility: 'hidden' }, g);
      el('rect', { x: -24, y: -11, width: 48, height: 22, rx: 3 }, e.badge);
      el('text', { y: 5, 'text-anchor': 'middle' }, e.badge).textContent = 'OPEN';
    }

    node(n, parent) {
      const click = this.onNode && n.kind !== 'users';
      const g = el('g', { class: 'node k-' + n.kind + (click ? ' can' : ''), transform: `translate(${n.x} ${n.y})` }, parent);
      el('rect', { x: -60, y: -40, width: 120, height: 80, rx: 5, class: 'plate' }, g);
      const ic = el('g', { transform: 'translate(-53 -34) scale(.8)', class: 'ico' }, g);
      el('path', { d: ICON[n.kind] || ICON.server }, ic);
      const small = el('text', { x: -28, y: -20, class: 'small' }, g);
      el('circle', { cx: 48, cy: -28, r: 10, class: 'halo' }, g);
      el('circle', { cx: 48, cy: -28, r: 5, class: 'lamp' }, g);
      const rows = CR.wrapLabel(n.label);
      rows.forEach((t, i) => { el('text', { x: 0, y: (rows.length > 1 ? 4 : 13) + i * 19, 'text-anchor': 'middle', class: 'name' + (t.length > 11 ? ' tight' : '') }, g).textContent = t; });
      const meter = !n.ripple && n.slots < 200 && n.kind !== 'users';
      // one bar per worker pool, so a bulkhead is visible on the plate
      const pools = n.pools ? Object.entries(n.pools) : [[null, n.slots]];
      const gap = 8, w = (104 - gap * (pools.length - 1)) / pools.length;
      const bars = meter ? pools.map(([pool, cap], i) => {
        const x = -52 + i * (w + gap);
        el('rect', { x, y: 30, width: w, height: 4, class: 'meter' }, g);
        return { pool, cap, w, el: el('rect', { x, y: 30, width: w, height: 4, class: 'fill' }, g) };
      }) : [];
      this.parts[n.id] = { g, small, bars, last: '' };
      if (click) {
        g.setAttribute('role', 'button');
        g.setAttribute('tabindex', '0');
        const go = () => this.onNode(n.id);
        g.addEventListener('click', go);
        g.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
      }
    }

    draw() {
      const { sim } = this;
      if (!sim) return;
      for (const n of Object.values(sim.nodes)) {
        const p = this.parts[n.id], [lamp, text] = status(n, sim);
        const loads = p.bars.map(b => Math.round(Math.min(1, (b.pool ? n.use[b.pool] || 0 : n.busy) / b.cap) * 26) / 26);
        const key = lamp + text + loads.join(',');
        if (key === p.last) continue;
        p.last = key;
        p.g.dataset.lamp = lamp;
        p.small.textContent = text;
        p.g.setAttribute('aria-label', `${n.label}, ${text || lamp}`);
        p.bars.forEach((b, i) => b.el.setAttribute('width', b.w * loads[i]));
      }
      for (const e of sim.edges) {
        const b = sim.breakers && sim.breakers[e.a + '>' + e.b], open = !!(b && b.open), held = e.held !== undefined && sim.t - e.held < 1.5;
        const cls = 'wire' + (e.dashed ? ' dashed' : '') + (open ? ' open' : '') + (held ? ' held' : '');
        if (e.cls !== cls) { e.cls = cls; e.el.setAttribute('class', cls); e.badge.setAttribute('visibility', open ? 'visible' : 'hidden'); }
      }
      this.packets();
    }

    packets() {
      const { ctx, sim, scale: k = 1 } = this;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.setTransform(k, 0, 0, k, -this.view[0] * k, -this.view[1] * k);
      const plates = Object.values(sim.nodes);
      for (const p of sim.packets) {
        if (!sim.nodes[p.from] || !sim.nodes[p.to]) continue;
        const f = Math.min(1, (sim.t - p.t0) / p.dur);
        // answers travel back over the line the request used
        const back = p.state !== 'req', path = back ? this.path(p.to, p.from) : this.path(p.from, p.to);
        const [x, y, ux, uy] = this.point(path, back ? 1 - f : f), side = back ? -5 : 5;
        const px = x - uy * side, py = y + ux * side, color = CR.colors[p.kind] || CR.colors.read;
        if (plates.some(n => Math.abs(px - n.x) < 60 && Math.abs(py - n.y) < 40)) continue; // inside a machine
        if (p.state === 'bad') {
          ctx.strokeStyle = '#ff8a7d';
          ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.moveTo(px - 5, py - 5); ctx.lineTo(px + 5, py + 5); ctx.moveTo(px + 5, py - 5); ctx.lineTo(px - 5, py + 5); ctx.stroke();
        } else if (back) {
          ctx.fillStyle = color; ctx.globalAlpha = 0.75;
          ctx.beginPath(); ctx.arc(px, py, 3, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = color; ctx.globalAlpha = 0.28;
          ctx.beginPath(); ctx.arc(px, py, 11, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
          CR.glyph(ctx, p.kind, px, py, 6);
        }
      }
    }
  };

  // Each kind of request has its own shape, so color is never the only sign.
  CR.glyph = (ctx, kind, x, y, r) => {
    ctx.beginPath();
    if (kind === 'order') { ctx.moveTo(x, y - r * 1.25); ctx.lineTo(x + r * 1.25, y); ctx.lineTo(x, y + r * 1.25); ctx.lineTo(x - r * 1.25, y); } else if (kind === 'static') ctx.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
    else if (kind === 'attack') { ctx.moveTo(x, y - r * 1.3); ctx.lineTo(x + r * 1.2, y + r); ctx.lineTo(x - r * 1.2, y + r); } else if (kind === 'job') ctx.rect(x - r * 1.3, y - r * 0.75, r * 2.6, r * 1.5);
    else ctx.arc(x, y, r, 0, 7);
    ctx.closePath();
    ctx.fill();
  };
})();
