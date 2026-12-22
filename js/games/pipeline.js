// Pipeline Puzzle: wire parts on a board, run messages through, see what breaks.
CR.playPuzzle = (root, L) => {
  const h = CR.h, NS = 'http://www.w3.org/2000/svg', CW = 145, RH = 124, W = CW * 8, H = RH * 5 + 10;
  const svgEl = (tag, attrs, parent, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; parent && parent.append(e); return e; };
  let placed = [], wires = [], armed = null, part = null, runs = 0, busy = false, drag = null, dead = false, serial = 0;
  CR.onLeave(() => { dead = true; });

  const nodes = () => [...L.nodes, ...placed];
  const cx = n => n.col * CW + CW / 2, cy = n => n.row * RH + RH / 2 + 5;
  const portAt = (n, port) => port === 'ok' ? [cx(n) + 58, cy(n)] : [cx(n), cy(n) + 34];

  const board = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Wiring board' });
  const side = h('div.side'), tray = h('div.hand');
  const colorOf = { A: CR.colors.read, B: CR.colors.order, C: CR.colors.static };
  root.append(h('div.game.puzzle', h('header.game-head', h('div', h('p.kicker', 'Pipeline Puzzle'), h('h1', L.title)), h('p.lead', L.brief)), h('div.game-body.two', h('div', h('div.board', h('div.board-in', board)), tray), side)));

  // a wire that goes back in the same row arches over the parts instead of running through them
  const curve = (a, b, port) => port === 'ok' && b[0] < a[0] && Math.abs(a[1] - b[1]) < 40
    ? `M${a[0]} ${a[1]}C${a[0] + 80} ${a[1] - 105} ${b[0] - 80} ${b[1] - 105} ${b[0]} ${b[1]}`
    : port === 'ok'
    ? `M${a[0]} ${a[1]}C${a[0] + Math.max(50, Math.abs(b[0] - a[0]) / 2)} ${a[1]} ${b[0] - Math.max(50, Math.abs(b[0] - a[0]) / 2)} ${b[1]} ${b[0]} ${b[1]}`
    : `M${a[0]} ${a[1]}C${a[0]} ${a[1] + 60} ${b[0] - 70} ${b[1]} ${b[0]} ${b[1]}`;
  const inlet = n => [cx(n) - 60, cy(n)];

  const connect = (from, port, to) => {
    if (busy || from === to) return;
    const src = nodes().find(n => n.id === from), dst = nodes().find(n => n.id === to), sign = port === 'ok' ? '>' : '!';
    if (dst.type === 'source') return say('The source only sends. It cannot receive.');
    if (!CR.parts[src.type].many) wires = wires.filter(w => !w.startsWith(from + sign));
    if (!wires.includes(from + sign + to)) wires.push(from + sign + to);
    armed = null;
    draw();
  };
  let text = '';
  const say = t => { text = t; paint(); };

  let layer;
  const draw = () => {
    board.replaceChildren();
    svgEl('defs', {}, board).innerHTML = '<pattern id="ptiles" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="var(--board)"/><path d="M40 0H0V40" fill="none" stroke="var(--seam)" stroke-width="1.500"/></pattern>';
    svgEl('rect', { width: W, height: H, fill: 'url(#ptiles)' }, board);
    if (part) for (let c = 0; c < 8; c++) for (let r = 0; r < 5; r++) if (!nodes().some(n => n.col === c && n.row === r)) {
      const cell = svgEl('rect', { x: c * CW + 14, y: r * RH + 34, width: CW - 28, height: 66, rx: 5, class: 'cell', role: 'button', tabindex: 0, 'aria-label': `Place at column ${c + 1}, row ${r + 1}` }, board);
      const put = () => { placed.push({ id: 'p' + ++serial, type: part, label: CR.parts[part].label, col: c, row: r }); part = null; draw(); };
      cell.addEventListener('click', put);
      cell.addEventListener('keydown', e => { if (e.key === 'Enter') put(); });
    }
    for (const w of wires) {
      const [, from, sign, to] = w.match(/^(\w+)([>!])(\w+)$/), a = nodes().find(n => n.id === from), b = nodes().find(n => n.id === to), port = sign === '>' ? 'ok' : 'fail';
      const d = curve(portAt(a, port), inlet(b), port);
      svgEl('path', { d, class: 'cable ' + port }, board);
      const hit = svgEl('path', { d, class: 'cable-hit', role: 'button', tabindex: 0, 'aria-label': `Remove wire from ${a.label} to ${b.label}` }, board);
      const cut = () => { if (busy) return; wires = wires.filter(x => x !== w); draw(); };
      hit.addEventListener('click', cut);
      hit.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Delete') cut(); });
    }
    for (const n of nodes()) {
      const g = svgEl('g', { class: `part t-${n.type}`, transform: `translate(${cx(n)} ${cy(n)})`, 'data-id': n.id, role: 'button', tabindex: 0, 'aria-label': n.label }, board);
      svgEl('rect', { x: -58, y: -34, width: 116, height: 68, rx: n.type === 'source' || n.type === 'end' ? 30 : 5, class: 'plate' }, g);
      const rows = CR.wrapLabel(n.label, 13);
      rows.forEach((t, i) => svgEl('text', { y: 5 - (rows.length - 1) * 8 + i * 16, 'text-anchor': 'middle', class: 'name' }, g, t));
      if (n.down) svgEl('text', { y: -42, 'text-anchor': 'middle', class: 'tag' }, g, `down, tick ${n.down[0]} to ${n.down[1]}`);
      if (n.type !== 'source') svgEl('circle', { cx: -58, cy: 0, r: 5, class: 'inlet' }, g);
      const act = () => {
        if (busy) return;
        if (armed && armed.from !== n.id) return connect(armed.from, armed.port, n.id);
        if (placed.includes(n)) { placed = placed.filter(x => x !== n); wires = wires.filter(w => !w.split(/[>!]/).includes(n.id)); draw(); }
      };
      g.addEventListener('click', e => { if (!e.target.closest('.port')) act(); });
      g.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.target.closest('.port')) act(); });
      for (const port of CR.parts[n.type].ports) {
        const [x, y] = port === 'ok' ? [58, 0] : [0, 34];
        const pg = svgEl('g', { class: `port ${port}` + (armed && armed.from === n.id && armed.port === port ? ' armed' : ''), role: 'button', tabindex: 0, 'aria-label': `${n.label}, ${port === 'ok' ? 'output' : 'output when it fails'}` }, g);
        svgEl('circle', { cx: x, cy: y, r: 20, fill: 'transparent' }, pg);
        svgEl('circle', { cx: x, cy: y, r: 9, class: 'dot' }, pg);
        svgEl('path', { d: port === 'ok' ? `M${x - 3} ${y - 4}l5 4-5 4` : `M${x - 3} ${y - 3}l6 6m0-6-6 6`, class: 'sign' }, pg);
        const arm = () => { armed = armed && armed.from === n.id && armed.port === port ? null : { from: n.id, port }; };
        pg.addEventListener('pointerdown', e => { if (busy) return; e.preventDefault(); drag = { from: n.id, port, x: e.clientX, y: e.clientY }; });
        pg.addEventListener('keydown', e => { if (e.key === 'Enter' && !busy) { e.stopPropagation(); arm(); draw(); } });
        pg.arm = arm;
      }
    }
    layer = svgEl('g', { 'pointer-events': 'none' }, board);
    paint();
  };

  // Wires work both ways: drag from port to part, or click the port and then the part.
  const toBoard = e => { const r = board.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
  const move = e => {
    if (!drag) return;
    const n = nodes().find(x => x.id === drag.from);
    layer.replaceChildren();
    svgEl('path', { d: curve(portAt(n, drag.port), toBoard(e), drag.port), class: 'cable live ' + drag.port }, layer);
  };
  const up = e => {
    if (!drag) return;
    const d = drag, moved = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8;
    drag = null;
    const hit = document.elementFromPoint(e.clientX, e.clientY), target = hit && hit.closest && hit.closest('[data-id]');
    if (moved && target && target.dataset.id !== d.from) return connect(d.from, d.port, target.dataset.id);
    armed = moved || (armed && armed.from === d.from && armed.port === d.port) ? null : { from: d.from, port: d.port };
    draw();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  CR.onLeave(() => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); });

  let result = null, notes = [];
  const paint = () => {
    const goals = result || L.check(...(() => { const r = CR.runPuzzle(nodes(), [], L.orders); return [r.state, r]; })()).map(c => [c[0], null]);
    CR.put(side, 
      h('section.panel', h('h3', 'What must be true at the end'), h('ul.reasons.small', goals.map(([t, ok]) => h('li' + (ok === null ? '' : ok ? '.good' : '.bad'), h('i', ok === null ? '○' : ok ? '✓' : '✕'), h('p', t))))),
      h('button.btn.primary.big', { type: 'button', disabled: busy || !wires.length, onclick: run }, busy ? 'Running' : 'Send the messages'),
      h('section.panel', h('div.legend', L.orders.map(o => h('span', h('i.token', { style: `background:${colorOf[o]}` }, o), 'Order ' + o))), notes.length ? h('ol.log', notes.map(n => h('li' + (n.bad ? '.bad' : '.good'), h('i', n.bad ? '✕' : '✓'), h('span.when', 'tick ' + n.t), h('span', n.text)))) : h('p', 'Nothing has run yet.')),
      runs >= 3 && h('button.btn', { type: 'button', onclick: () => end(false) }, 'Give up and show the solution'));
    const kinds = Object.entries(L.palette);
    CR.put(tray, h('div.hand-top', h('h3', kinds.length ? 'Parts and wires' : 'Wires'), h('p', text || (armed ? 'Now click the part that should receive it.' : part ? 'Click a free cell on the board.' : 'Drag from an output (▸) to a part, or click both. Click a wire to cut it.' + (kinds.length ? ' Click a placed part to remove it.' : '')))),
      h('div.places', kinds.map(([k, n]) => { const left = n - placed.filter(p => p.type === k).length; return h('button.btn' + (part === k ? '.on' : ''), { type: 'button', disabled: busy || !left, 'aria-pressed': String(part === k), onclick: () => { part = part === k ? null : k; armed = null; draw(); } }, `${CR.parts[k].label} (${left} left)`); }),
        h('button.btn', { type: 'button', disabled: busy || !wires.length, onclick: () => { wires = []; draw(); } }, 'Cut all wires')));
    text = '';
  };

  const run = () => {
    busy = true; runs++; armed = part = null; result = null; notes = [];
    draw();
    const r = CR.runPuzzle(nodes(), wires, L.orders), by = Object.fromEntries(nodes().map(n => [n.id, n])), last = Math.max(1, ...r.hops.map(x => x.t1), ...r.notes.map(x => x.t)) + 0.5;
    // reuse the drawn cables as tracks for the tokens
    const tracks = r.hops.map(x => { const port = x.bad && wires.includes(x.from + '!' + x.to) ? 'fail' : 'ok', forth = wires.includes(x.from + (port === 'ok' ? '>' : '!') + x.to); const p = svgEl('path', { d: forth ? curve(portAt(by[x.from], port), inlet(by[x.to]), port) : curve(portAt(by[x.to], 'ok'), inlet(by[x.from]), 'ok'), fill: 'none' }, layer); return { ...x, p, forth, len: p.getTotalLength() }; });
    const tokens = svgEl('g', {}, layer);
    const t0 = performance.now(), pace = 480;
    let shown = 0;
    const frame = now => {
      if (dead) return;
      const t = (now - t0) / pace;
      tokens.replaceChildren();
      for (const x of tracks) if (t >= x.t0 && t < x.t1) {
        const f = (t - x.t0) / (x.t1 - x.t0), pt = x.p.getPointAtLength(x.len * (x.forth ? f : 1 - f)), g = svgEl('g', { transform: `translate(${pt.x} ${pt.y})`, class: 'tok' + (x.bad ? ' bad' : '') }, tokens);
        svgEl('circle', { r: 13, fill: colorOf[x.order] }, g);
        svgEl('text', { y: 5, 'text-anchor': 'middle' }, g, x.order);
      }
      const due = r.notes.filter(n => n.t <= t);
      if (due.length !== shown) {
        shown = due.length; notes = due.slice().reverse(); paint();
        for (const n of due) if (n.bad) { const g = board.querySelector(`[data-id="${n.node}"]`); g && g.classList.add('hurt'); }
      }
      if (t < last) return requestAnimationFrame(frame);
      busy = false;
      result = L.check(r.state, r);
      tokens.replaceChildren();
      if (result.every(c => c[1])) { paint(); return setTimeout(() => !dead && end(true), 900); }
      text = 'Not there yet. The log shows where a message got stuck or lost.';
      paint();
    };
    requestAnimationFrame(frame);
  };

  const end = won => {
    if (dead) return;
    const p = CR.pattern[L.keys[0]], byId = Object.fromEntries(CR.placeParts(L, L.solution.place).map(n => [n.id, n.label]));
    const rows = L.keys.map(k => ({ id: k, ok: won, text: CR.pattern[k].rule }));
    if (!won) rows.push({ id: null, ok: true, text: 'One solution: ' + L.solution.wires.map(w => { const [a, b] = w.split(/[>!]/); return `${byId[a]} → ${byId[b]}${w.includes('!') ? ' (when it fails)' : ''}`; }).join(', ') + '.' });
    root.replaceChildren(CR.debrief({ won, game: L.id, stars: runs <= 2 ? 3 : runs <= 4 ? 2 : 1, title: won ? `Solved after ${runs} ${runs === 1 ? 'run' : 'runs'}` : 'The board wins this time', text: p.hook, rows, again: () => CR.route() }));
    root.firstChild.focus();
    CR.refresh();
  };
  draw();
};
