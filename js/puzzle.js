// Pipeline Puzzle: the rules of the wiring board (no DOM). Each part has an ok port and sometimes a fail port.
(() => {
  CR.parts = {
    source: { ports: ['ok'] }, step: { ports: ['ok'] }, svc: { ports: ['ok', 'fail'] }, undo: { ports: ['ok'] }, end: { ports: [] },
    queue: { ports: ['ok'], label: 'Queue' }, topic: { ports: ['ok'], label: 'Topic', many: true }, join: { ports: ['ok'], label: 'Fan-in' },
  };
  const n = (id, type, label, col, row, extra) => ({ id, type, label, col, row, ...extra });
  const st = (id, label, col, row, takes, gives) => n(id, 'step', label, col, row, { takes, gives });

  // state[order] = { done: Set of effects, ended: [{ end, payload, t }] }
  const all = (state, orders, f) => orders.every(o => f(state[o]));
  const at = (s, end) => s.ended.filter(e => e.end === end);

  CR.puzzles = [
    {
      id: 'pz1', title: 'Word factory', keys: ['pipes'], palette: {},
      brief: 'A text file goes in, word counts come out. The filters lie on the floor in random order. Wire them into one line.',
      nodes: [n('in', 'source', 'Text file', 0, 2, { gives: 'a raw file' }), st('stem', 'Stem words', 2, 0, 'useful words', 'word stems'), st('read', 'Read lines', 4, 3, 'a raw file', 'lines'), st('count', 'Count', 2, 4, 'word stems', 'counts'), st('stop', 'Drop stop words', 5, 1, 'words', 'useful words'), st('tok', 'Split into words', 1, 3, 'lines', 'words'), n('out', 'end', 'Report', 7, 2)],
      orders: ['A'], solution: { wires: ['in>read', 'read>tok', 'tok>stop', 'stop>stem', 'stem>count', 'count>out'] },
      check: s => [['The report receives word counts', all(s, ['A'], o => at(o, 'out').some(e => e.payload === 'counts'))]],
    },
    {
      id: 'pz2', title: 'Three images, two crashes', keys: ['queue'], palette: { queue: 2 },
      brief: 'Images pass three workers. Resize and Thumbnail both restart while images are on the way. No image may get lost. You have two queues.',
      nodes: [n('in', 'source', 'Uploads', 0, 2), n('mark', 'step', 'Watermark', 2, 2), n('resize', 'step', 'Resize', 4, 2, { down: [2, 7] }), n('thumb', 'step', 'Thumbnail', 6, 2, { down: [8, 13] }), n('out', 'end', 'Gallery', 7, 4)],
      orders: ['A', 'B', 'C'], solution: { place: [['queue', 3, 1], ['queue', 5, 1]], wires: ['in>mark', 'mark>p1', 'p1>resize', 'resize>p2', 'p2>thumb', 'thumb>out'] },
      check: s => [['All three images reach the gallery', all(s, ['A', 'B', 'C'], o => at(o, 'out').length === 1)], ['Every image is watermarked, resized and has a thumbnail', all(s, ['A', 'B', 'C'], o => ['mark', 'resize', 'thumb'].every(x => o.done.has(x)))]],
    },
    {
      id: 'pz3', title: 'The poisoned message', keys: ['queue', 'pubsub'], palette: { queue: 1 },
      brief: 'Order B is damaged and can never be parsed. The queue in front of the parser redelivers whatever fails. Do not let one bad message stop the good ones.',
      nodes: [n('in', 'source', 'Orders', 0, 2), n('parse', 'svc', 'Parser', 4, 2, { rejects: ['B'] }), n('out', 'end', 'Warehouse', 7, 1), n('dlq', 'end', 'Dead-letter queue', 7, 3)],
      orders: ['A', 'B', 'C'], needsQueue: 'parse', solution: { place: [['queue', 2, 2]], wires: ['in>p1', 'p1>parse', 'parse>out', 'parse!dlq'] },
      check: (s, t) => [['Orders A and C reach the warehouse', all(s, ['A', 'C'], o => at(o, 'out').length === 1)], ['Order B is kept for inspection, not lost', at(s.B, 'dlq').length === 1], ['The parser is fed by a queue', t.viaQueue.has('parse')]],
    },
    {
      id: 'pz4', title: 'One photo, three listeners', keys: ['pubsub', 'queue'], palette: { topic: 1, queue: 1, join: 1 },
      brief: 'One upload must trigger the email, the thumbnail and the photo filter. The upload service has a single output and must not know who listens. The filter service is restarting.',
      nodes: [n('in', 'source', 'Photos', 0, 2), n('up', 'step', 'Upload service', 1, 2), n('mail', 'end', 'Email', 7, 0), n('thumb', 'end', 'Thumbnail', 7, 2), n('filter', 'end', 'Photo filter', 7, 4, { down: [0, 9] })],
      orders: ['A', 'B'], solution: { place: [['topic', 3, 2], ['queue', 5, 4]], wires: ['in>up', 'up>p1', 'p1>mail', 'p1>thumb', 'p1>p2', 'p2>filter'] },
      check: s => [['Every photo sends an email', all(s, ['A', 'B'], o => at(o, 'mail').length === 1)], ['Every photo gets a thumbnail', all(s, ['A', 'B'], o => at(o, 'thumb').length === 1)], ['Every photo reaches the filter, even late', all(s, ['A', 'B'], o => at(o, 'filter').length === 1)]],
    },
    {
      id: 'pz5', title: 'Dashboard in a hurry', keys: ['fanout'], palette: { topic: 1, join: 1, queue: 1 },
      brief: 'Posts, likes and shares each need a slow calculation. The dashboard wants one complete report, and the last tick it accepts is tick 9.',
      nodes: [n('in', 'source', 'Activity', 0, 2), n('posts', 'step', 'Posts stats', 4, 0, { time: 3 }), n('likes', 'step', 'Likes stats', 4, 2, { time: 3 }), n('shares', 'step', 'Shares stats', 4, 4, { time: 3 }), n('out', 'end', 'Dashboard', 7, 2)],
      orders: ['A'], solution: { place: [['topic', 2, 2], ['join', 6, 2]], wires: ['in>p1', 'p1>posts', 'p1>likes', 'p1>shares', 'posts>p2', 'likes>p2', 'shares>p2', 'p2>out'] },
      check: s => [['The dashboard gets exactly one report', at(s.A, 'out').length === 1], ['The report contains posts, likes and shares', at(s.A, 'out').some(e => ['posts', 'likes', 'shares'].every(x => e.parts.includes(x)))], ['It arrives by tick 9', at(s.A, 'out').some(e => e.t <= 9)]],
    },
    {
      id: 'pz6', title: 'Money back', keys: ['saga'], palette: {},
      brief: 'Order A is fine. Order B gets paid, then stock runs out. Order C has its card declined. Nobody may stay charged for a failed order, and nobody gets money back they never paid.',
      nodes: [n('in', 'source', 'Checkout', 0, 1), n('order', 'step', 'Create order', 1, 1), n('pay', 'svc', 'Charge card', 3, 1, { rejects: ['C'] }), n('stock', 'svc', 'Reserve stock', 5, 1, { rejects: ['B'] }), n('done', 'end', 'Shipped', 7, 1), n('cancel', 'undo', 'Cancel order', 2, 4, { undoes: 'order' }), n('refund', 'undo', 'Refund card', 5, 4, { undoes: 'pay' }), n('no', 'end', 'Rejected', 0, 4)],
      orders: ['A', 'B', 'C'], solution: { wires: ['in>order', 'order>pay', 'pay>stock', 'stock>done', 'stock!refund', 'refund>cancel', 'pay!cancel', 'cancel>no'] },
      check: s => [['Order A ships, paid and reserved', at(s.A, 'done').length === 1 && s.A.done.has('pay') && s.A.done.has('stock')], ['Order B ends as rejected with nothing left behind', at(s.B, 'no').length === 1 && !s.B.done.size], ['Order C ends as rejected with nothing left behind', at(s.C, 'no').length === 1 && !s.C.done.size], ['No refund without a charge', !s.B.wrong && !s.C.wrong]],
    },
    {
      id: 'pz7', title: 'The whole checkout', keys: ['saga', 'pubsub', 'queue'], palette: { topic: 1, queue: 1 },
      brief: 'Put it all together. Paid orders go to shipping and to email, but email is down for a while. If stock runs out (order B), undo the charge and the order.',
      nodes: [n('in', 'source', 'Checkout', 0, 1), n('order', 'step', 'Create order', 1, 2), n('pay', 'step', 'Charge card', 2, 0), n('stock', 'svc', 'Reserve stock', 3, 2, { rejects: ['B'] }), n('ship', 'end', 'Shipping', 7, 0), n('mail', 'end', 'Email', 7, 2, { down: [0, 12] }), n('refund', 'undo', 'Refund card', 5, 4, { undoes: 'pay' }), n('cancel', 'undo', 'Cancel order', 2, 4, { undoes: 'order' }), n('no', 'end', 'Rejected', 0, 4)],
      orders: ['A', 'B'], solution: { place: [['topic', 5, 1], ['queue', 6, 3]], wires: ['in>order', 'order>pay', 'pay>stock', 'stock>p1', 'p1>ship', 'p1>p2', 'p2>mail', 'stock!refund', 'refund>cancel', 'cancel>no'] },
      check: s => [['Order A is paid, reserved and shipped once', at(s.A, 'ship').length === 1 && s.A.done.has('pay') && s.A.done.has('stock')], ['Order A gets its email', at(s.A, 'mail').length === 1], ['Order B ends as rejected with nothing left behind', at(s.B, 'no').length === 1 && !s.B.done.size && !s.B.wrong], ['Order B is never shipped', !at(s.B, 'ship').length]],
    },
  ];

  // nodes: [{id,type,...}], wires: ['a>b' ok port, 'a!b' fail port]. Returns hops for the animation and the final state.
  CR.runPuzzle = (nodes, wires, orders) => {
    const by = Object.fromEntries(nodes.map(x => [x.id, x]));
    const links = wires.map(w => { const [, from, port, to] = w.match(/^(\w+)([>!])(\w+)$/); return { from, port: port === '>' ? 'ok' : 'fail', to }; });
    const out = (id, port) => links.filter(l => l.from === id && l.port === port).map(l => l.to);
    const state = Object.fromEntries(orders.map(o => [o, { done: new Set(), ended: [], wrong: false }]));
    const hops = [], notes = [], viaQueue = new Set(), held = {}, joined = {};
    const todo = [];
    const later = (t, fn) => { todo.push({ t, fn, i: todo.length }); };
    const note = (t, order, node, text, bad = true) => notes.push({ t, order, node, text, bad });
    const isDown = (x, t) => x.down && t >= x.down[0] && t < x.down[1];

    const send = (from, port, tok, t) => {
      const to = out(from.id, port);
      if (!to.length) return note(t, tok.order, from.id, port === 'fail' ? `${from.label} failed for order ${tok.order} and nothing handles the failure` : `Order ${tok.order} is stuck: ${from.label} has no outgoing wire`);
      for (const id of to) { hops.push({ t0: t, t1: t + 1, from: from.id, to: id, order: tok.order, bad: port === 'fail' }); later(t + 1, () => receive(by[id], { ...tok, from: from.id }, t + 1)); }
    };
    // a queue hands over one message at a time and keeps it until the receiver is done
    const drain = (q, t) => {
      const h = held[q.id], tok = h.items[0], id = out(q.id, 'ok')[0];
      if (h.busy || !tok) return;
      if (!id) return note(t, tok.order, q.id, `Order ${tok.order} is stuck: ${q.label} has no outgoing wire`);
      const x = by[id];
      if (isDown(x, t + 1)) { if (!h.told) { h.told = true; note(t, tok.order, q.id, `${q.label} holds messages while ${x.label} is down`, false); } h.busy = true; return later(t + 1, () => { h.busy = false; drain(q, t + 1); }); }
      if ((x.rejects || []).includes(tok.order) && !out(id, 'fail').length) {
        h.busy = true;
        h.tries = (h.tries || 0) + 1;
        hops.push({ t0: t, t1: t + 1, from: q.id, to: id, order: tok.order }, { t0: t + 1, t1: t + 2, from: id, to: q.id, order: tok.order, bad: true });
        if (h.tries > 3) return note(t, tok.order, id, `${x.label} fails on order ${tok.order} again and again. Everything behind it waits forever`);
        return later(t + 2, () => { h.busy = false; drain(q, t + 2); });
      }
      h.items.shift();
      h.busy = true;
      viaQueue.add(id);
      hops.push({ t0: t, t1: t + 1, from: q.id, to: id, order: tok.order });
      later(t + 1, () => { receive(x, { ...tok, from: q.id }, t + 1); h.busy = false; drain(q, t + 1); });
    };
    const receive = (x, tok, t) => {
      if (tok.age > 40) return;
      tok = { ...tok, age: (tok.age || 0) + 1 };
      const s = state[tok.order];
      if (isDown(x, t)) return note(t, tok.order, x.id, `${x.label} is down. Order ${tok.order} is lost`);
      if (x.type === 'queue') { const h = held[x.id] ||= { items: [] }; h.items.push(tok); return drain(x, t); }
      if (x.type === 'topic') return send(x, 'ok', tok, t);
      if (x.type === 'join') {
        const need = new Set(links.filter(l => l.to === x.id).map(l => l.from)), got = (joined[x.id + tok.order] ||= new Map());
        got.set(tok.from, tok.parts || []);
        return got.size === need.size ? send(x, 'ok', { ...tok, parts: [...got.values()].flat() }, t) : undefined;
      }
      if (x.type === 'end') { s.ended.push({ end: x.id, payload: tok.payload, parts: tok.parts || [], t }); return note(t, tok.order, x.id, `Order ${tok.order} reached ${x.label} at tick ${t}`, false); }
      if (x.takes && x.takes !== tok.payload) return note(t, tok.order, x.id, `${x.label} jams: it got ${tok.payload}, not what it can work with`);
      if ((x.rejects || []).includes(tok.order)) return send(x, 'fail', tok, t + 1);
      if (x.undoes) {
        if (!s.done.delete(x.undoes)) { s.wrong = true; note(t, tok.order, x.id, `${x.label} ran for order ${tok.order}, but there was nothing to undo`); }
      } else s.done.add(x.id);
      send(x, 'ok', { ...tok, payload: x.gives || tok.payload, parts: [...(tok.parts || []), x.id] }, t + (x.time || 1));
    };

    orders.forEach((order, i) => { const src = nodes.find(x => x.type === 'source'); later(i, () => send(src, 'ok', { order, payload: src.gives }, i)); });
    for (let guard = 0; todo.length && guard < 2000; guard++) {
      todo.sort((a, b) => a.t - b.t || a.i - b.i);
      todo.shift().fn();
    }
    return { state, hops, notes: notes.sort((a, b) => a.t - b.t), viaQueue };
  };
  CR.placeParts = (p, place) => [...p.nodes, ...(place || []).map(([type, col, row], i) => ({ id: 'p' + (i + 1), type, label: CR.parts[type].label, col, row }))];
})();
