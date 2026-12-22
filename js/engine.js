// Simulation engine. No DOM here, so the check in test/ can run it in Node.
globalThis.CR = globalThis.CR || {};

// 1 simulated second is slow enough to watch; the player sees it as 100 ms.
CR.MS = 100;
CR.HOP = 0.35;

CR.rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

class Clock {
  constructor() { this.t = 0; this.timers = []; }
  // timers stay sorted latest-first, so pop() is the next one due
  after(delay, fn) {
    const at = this.t + delay, a = this.timers;
    let lo = 0, hi = a.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid].at > at) lo = mid + 1; else hi = mid; }
    a.splice(lo, 0, { at, fn });
  }
  tick(dt) {
    const end = this.t + dt, a = this.timers;
    while (a.length && a[a.length - 1].at <= end) { const x = a.pop(); this.t = x.at; x.fn(); }
    this.t = end;
  }
}

class SimBase extends Clock {
  constructor(spec, seed) {
    super();
    this.spec = spec;
    this.rand = CR.rng(seed);
    this.packets = new Set();
    this.log = [];
    this.saidAt = {};
    this.nodes = {};
    this.edges = [];
  }
  say(level, text, key = text, every = 7) {
    if (this.t - (this.saidAt[key] ?? -99) < every) return;
    this.saidAt[key] = this.t;
    this.log.push({ t: this.t, level, text });
    if (this.log.length > 120) this.log.shift();
  }
  fly(from, to, kind, state, fn, dur = CR.HOP) {
    const p = { from, to, kind, state, t0: this.t, dur };
    this.packets.add(p);
    this.after(dur, () => { this.packets.delete(p); fn(); });
  }
  edge(a, b, dashed) {
    if (a !== b && this.nodes[a] && this.nodes[b] && !this.edges.some(e => e.a === a && e.b === b)) this.edges.push({ a, b, dashed: !!dashed });
  }
}

// ---- Traffic: requests hold a worker slot while they wait for others ----
CR.Traffic = class extends SimBase {
  constructor(spec, { seed = 1, load = 1 } = {}) {
    super(spec, seed);
    this.load = load;
    this.surge = 1;
    this.truth = new Map();
    this.alias = {};
    this.breakers = {};
    this.calls = {};
    this.home = new Map();
    this.recent = [];
    this.spent = 0;
    this.count = { ok: 0, bad: 0, degraded: 0, stale: 0, leak: 0, torn: 0, sessions: 0, blocked: 0, lost: 0 };
    this.kinds = {};
    for (const [id, def] of Object.entries(spec.nodes)) {
      this.nodes[id] = { slots: 8, ms: 0.6, line: 10, cost: 2, ...def, id, up: true, off: !!def.off, hang: false, boot: false, slow: 1,
        busy: 0, use: {}, jobs: new Set(), wait: [], store: new Map(), data: new Map(), items: [], warm: [], served: 0, failed: 0 };
    }
    this.wireEdges();
    this.schedule();
    for (const f of spec.flows) this.after(this.rand() * 0.4, () => this.emit(f));
    for (const s of spec.scale || []) this.after(1, () => this.scaler(s));
    if (spec.publish) this.after(spec.publish.every, () => this.publish());
    this.after(0.1, () => this.pump());
  }

  wireEdges() {
    const targets = s => s.parallel ? s.parallel.flatMap(targets) : [].concat(s.via || [], s.to);
    for (const f of this.spec.flows) for (const to of targets(f.step)) this.edge(f.from, to);
    for (const n of Object.values(this.nodes)) {
      for (const steps of Object.values(n.does || {})) for (const s of steps) for (const to of targets(s)) this.edge(n.id, to);
      for (const to of n.feeds || []) this.edge(n.id, to);
    }
    for (const [a, b] of this.spec.links || []) this.edge(a, b, true);
    for (const f of this.spec.failover || []) {
      for (const e of [...this.edges]) if (e.b === f.from) this.edge(e.a, f.to, true);
    }
  }

  schedule() {
    const { events = [], loop } = this.spec;
    for (const e of events) this.after(e.t, () => this.event(e));
    if (loop) this.after(loop, () => this.schedule());
  }
  event(e) {
    const n = this.nodes[e.node];
    if (e.say) this.say(e.level || 'info', e.say, e.say, 1);
    if (e.do === 'kill') this.kill(e.node);
    if (e.do === 'revive') this.revive(e.node);
    if (e.do === 'surge') this.surge = e.x;
    if (e.do === 'slow') n.slow = e.x;
    if (e.do === 'drift') n.failRate = e.x;
    if (e.do === 'attack') this.attack = e.x;
    if (e.do === 'boot') this.bootNode(n, e.delay || 2);
    if (e.do === 'retire') { n.off = true; this.drop(n, 'retired'); }
    if (e.do === 'hang') { n.hang = true; this.say('bad', `${n.label} stopped answering. Calls to it just hang.`); }
    if (e.do === 'unhang') this.unhang(n);
  }
  unhang(n) {
    if (!n.hang) return;
    n.hang = false;
    this.drop(n, 'reset');
    this.say('good', `${n.label} answers again.`);
  }
  drop(n, why) {
    for (const job of [...n.jobs]) job.finish({ ok: false, why });
    for (const w of n.wait.splice(0)) w.done({ ok: false, why });
  }
  kill(id) {
    const n = this.nodes[id];
    if (!n.up) return;
    n.up = false;
    n.downAt = this.t;
    n.store.clear();
    n.warm = [];
    this.drop(n, 'crash');
    this.say('bad', `${n.label} is down.`, 'down' + id, 1);
    for (const f of this.spec.failover || []) if (f.from === id) {
      this.after(f.delay, () => {
        if (n.up) return;
        this.alias[id] = f.to;
        const s = this.nodes[f.to];
        if (s.off) { s.off = false; s.up = true; }
        if (f.rpo) { this.count.lost += f.rpo; this.say('warn', `${f.rpo} recent writes never reached ${s.label}. They are gone.`, 'rpo', 1); }
        this.say('good', `Traffic moved to ${s.label}.`, 'fo' + id, 1);
      });
    }
  }
  revive(id) {
    const n = this.nodes[id];
    if (n.up) return;
    n.up = true;
    n.boot = false;
    delete this.alias[id];
    this.say('good', `${n.label} is back.`, 'up' + id, 1);
  }
  bootNode(n, delay) {
    n.boot = true;
    this.after(delay, () => { if (!n.boot) return; n.boot = false; n.off = false; n.up = true; this.say('good', `${n.label} joined the fleet.`, 'boot' + n.id, 1); });
  }

  scaler(s) {
    const all = s.group.map(id => this.nodes[id]);
    const live = all.filter(n => n.up && !n.off), pending = all.filter(n => n.boot).length;
    const load = s.queue
      ? this.nodes[s.queue].items.length / Math.max(1, live.length * s.per)
      : live.reduce((a, n) => a + (n.busy + n.wait.length) / n.slots, 0) / Math.max(1, live.length);
    for (const n of all) if (!n.up && !n.off && !n.boot) this.bootNode(n, s.delay);
    if (load > s.up && live.length + pending < s.max) {
      const n = all.find(x => x.off && !x.boot);
      if (n) { this.bootNode(n, s.delay); this.say('info', `Auto-scaling: load is high, starting ${n.label}.`, 'scale' + n.id, 1); }
    }
    s.calm = load < s.down ? (s.calm || 0) + 1 : 0;
    if (s.calm > 4 && live.length > s.min) {
      const n = live.filter(x => !x.busy && !x.wait.length).pop();
      if (n) { n.off = true; s.calm = 0; this.say('info', `Auto-scaling: load is low, stopping ${n.label}.`, 'scale' + n.id, 1); }
    }
    this.after(1, () => this.scaler(s));
  }

  publish() {
    const p = this.spec.publish, keep = this.nodes[p.cache];
    for (let k = 0; k < 6; k++) this.bump('static' + k);
    this.fly(p.from, p.origin, 'order', 'req', () => {
      if (p.rename) for (let k = 0; k < 6; k++) keep.store.delete('static' + k);
      this.say('info', p.rename ? 'New version published under a new file name.' : 'New version published over the old file name.', 'pub', 1);
    });
    this.after(p.every, () => this.publish());
  }
  bump(key) { this.truth.set(key, (this.truth.get(key) || 0) + 1); }

  emit(f) {
    const rate = f.kind === 'attack' ? (this.attack || 0) : f.rate * this.load * (f.steady ? 1 : this.surge);
    if (rate <= 0) return this.after(0.3, () => this.emit(f));
    this.after((0.5 + this.rand()) / rate, () => this.emit(f));
    const isStatic = f.kind === 'static';
    const key = f.kind + Math.floor((isStatic ? 6 : f.keys || 40) * this.rand() ** (f.skew || 2));
    const root = { effects: [], t0: this.t, seen: 0 };
    const req = { kind: f.kind, color: f.color || f.kind, write: !!f.write, tenant: f.tenant, user: f.from + Math.floor(this.rand() * (f.users || 24)), key: f.write ? key.replace(f.kind, 'read') : key, root, sla: f.sla };
    root.seen = this.truth.get(req.key) || 0;
    this.step(this.nodes[f.from], f.step, req, r => {
      if (f.kind === 'attack') return;
      if (r.ok && f.sla) return;          // counted when the last worker finishes it
      this.record(req, r);
    });
  }

  record(req, r) {
    const c = this.count, k = this.kinds[req.kind] ||= { ok: 0, bad: 0 };
    const ok = !!r.ok;
    c[ok ? 'ok' : 'bad']++;
    k[ok ? 'ok' : 'bad']++;
    if (ok && r.deg) c.degraded++;
    if (ok && r.v !== undefined && r.v < req.root.seen) { c.stale++; this.say('warn', 'A user was served old content.', 'stale'); }
    if (ok && r.leak) { c.leak++; this.say('bad', "One tenant just saw another tenant's rows.", 'leak'); }
    if (r.why === 'session') { c.sessions++; this.say('bad', 'A user lost their cart: their session lived on the dead server.', 'sess'); }
    if (!ok && req.root.effects.length) { c.torn++; this.say('bad', 'Order failed, but the customer stays charged. Data is inconsistent.', 'torn'); }
    this.recent.push({ t: this.t, ok, ms: this.t - req.root.t0, kind: req.kind });
  }

  // ---- one node calling another ----
  run(n, steps, req, end) {
    const undo = [];
    let i = 0, deg = false, v, leak = false;
    const next = () => {
      if (i === steps.length) return end({ ok: true, deg, v, leak });
      const s = steps[i++];
      this.step(n, s, req, r => {
        if (r.v !== undefined) v = r.v;
        deg = deg || !!r.deg;
        leak = leak || !!r.leak;
        if (r.ok) {
          if (s.effect) req.root.effects.push(s.effect);
          if (s.undo) undo.push(s);
          return next();
        }
        if (s.fallback) { deg = true; return next(); }
        const back = () => {
          const u = undo.pop();
          if (!u) return end({ ok: false, why: r.why });
          this.call(n, u.to, { ...req, undo: true, color: 'job' }, () => {
            req.root.effects = req.root.effects.filter(e => e !== u.effect);
            this.say('info', `Compensation: ${u.effect} was undone.`, 'undo');
            back();
          });
        };
        back();
      });
    };
    next();
  }

  step(n, s, req, cb) {
    if (s.parallel) {
      let left = s.parallel.length, bad;
      for (const p of s.parallel) this.step(n, p, req, r => { if (!r.ok) bad = r; if (!--left) cb(bad || { ok: true }); });
      return;
    }
    if (s.via) {
      const c = this.nodes[s.via], direct = { ...s, via: null };
      if (req.write) return this.step(n, direct, req, r => {
        if (r.ok && s.through) { c.store.set(req.key, { v: r.v, exp: this.t + c.ttl }); this.fly(n.id, c.id, req.color, 'req', () => {}); }
        cb(r);
      });
      return this.call(n, s.via, { ...req, peek: true }, hit => hit.ok && hit.hit ? cb(hit)
        : this.step(n, direct, req, r => { if (r.ok && c.up) c.store.set(req.key, { v: r.v, exp: this.t + c.ttl }); cb(r); }));
    }
    const key = n.id + '>' + [].concat(s.to)[0];
    const b = s.breaker && (this.breakers[key] ||= { open: false, probe: false, until: 0, last: [], a: n.id, b: s.to });
    if (b && b.open && (this.t < b.until || b.probe)) return cb({ ok: false, why: 'open' });
    if (b && b.open) b.probe = true;
    if (s.limit && (this.calls[key] || 0) >= s.limit) { if (b) b.probe = false; return cb({ ok: false, why: 'compartment full' }); }
    this.calls[key] = (this.calls[key] || 0) + 1;

    const attempt = left => {
      const to = this.pick(s, req);
      if (!to) return finish({ ok: false, why: 'no healthy target' });
      if (to.lost) return finish({ ok: false, why: 'session' });
      this.call(n, to, req, r => !r.ok && left && r.why !== 'rejected' ? attempt(left - 1) : finish(r), s.timeout);
    };
    const finish = r => {
      this.calls[key]--;
      if (b) this.judge(b, r.ok, n);
      cb(r);
    };
    attempt(s.retry || 0);
  }

  judge(b, ok, n) {
    const to = this.nodes[b.b].label;
    if (b.open) {
      b.probe = false;
      if (ok) { b.open = false; b.last = []; this.say('good', `Circuit to ${to} closed again.`, 'cb' + b.b); }
      else b.until = this.t + 4;
      return;
    }
    b.last.push(ok);
    if (b.last.length > 8) b.last.shift();
    if (b.last.length >= 3 && b.last.filter(x => !x).length / b.last.length >= 0.5) {
      b.open = true;
      b.until = this.t + 4;
      this.say('warn', `Circuit to ${to} opened. Calls fail fast instead of waiting.`, 'cb' + b.b);
    }
  }

  pick(s, req) {
    if (!Array.isArray(s.to)) return s.to;
    const all = s.to.filter(id => !this.nodes[id].off), up = all.filter(id => this.nodes[id].up);
    const least = ids => ids.reduce((a, id) => !a || this.nodes[id].busy + this.nodes[id].wait.length < this.nodes[a].busy + this.nodes[a].wait.length ? id : a, null);
    const num = parseInt(String(req.user).replace(/\D/g, ''), 10) || 0;
    if (s.balance === 'wired') return all[num % all.length];
    if (s.balance === 'shard') return s.to[(parseInt(req.key.replace(/\D/g, ''), 10) || 0) % s.to.length];
    if (s.balance === 'sticky') {
      const h = this.home.get(req.user);
      if (h && up.includes(h)) return h;
      const id = least(up);
      if (!id) return null;
      this.home.set(req.user, id);
      return h ? { lost: true } : id;
    }
    return least(up);
  }

  call(n, toId, req, cb, timeout = 10) {
    const to = this.nodes[this.alias[toId] || toId];
    const slow = (this.spec.lag || {})[n.id + '>' + to.id] || 1;
    let over = false;
    const end = r => { if (over) return; over = true; cb(r); };
    this.after(timeout, () => { if (!over && n.kind !== 'users') this.say('warn', `${n.label} waited ${timeout * CR.MS} ms for ${to.label} and gave up.`, 'to' + n.id + to.id); end({ ok: false, why: 'timeout' }); });
    this.fly(n.id, to.id, req.color, 'req', () => {
      if (this.spec.flaky && this.spec.flaky.includes(n.id + '>' + to.id) && this.rand() < 0.2) {
        this.say('warn', `Network dropped a call from ${n.label} to ${to.label}.`, 'net');
        return end({ ok: false, why: 'network' });
      }
      if (!to.up && this.t - to.downAt > 1) this.say('bad', `${n.label}: calls still go to ${to.label}, which is down.`, 'dead' + n.id + to.id);
      this.arrive(to, req, r => this.fly(to.id, n.id, req.color, r.ok ? 'ok' : 'bad', () => end(r), CR.HOP * slow));
    }, CR.HOP * slow);
  }

  // ---- a node receiving work ----
  arrive(n, req, done) {
    if (!n.up || n.off) { n.failed++; return done({ ok: false, why: 'down' }); }
    if (n.filter && req.kind === 'attack' && this.rand() < n.filter) { this.count.blocked++; return done({ ok: false, why: 'rejected' }); }
    if (n.kind === 'queue' || n.kind === 'topic') {
      const copies = n.kind === 'topic' ? n.feeds : [null];
      for (const only of copies) n.items.push({ req, only, at: this.t });
      return done({ ok: true });
    }
    if (n.ttl && !req.write) {
      const hit = n.store.get(req.key);
      if (hit && hit.exp > this.t) { n.served++; return done({ ok: true, hit: true, v: hit.v }); }
      if (req.peek) return done({ ok: true, hit: false });
    }
    const pool = n.pools ? (n.pools[req.kind] ? req.kind : 'other') : 'all';
    const cap = n.pools ? n.pools[pool] : n.slots;
    const start = () => this.work(n, req, pool, done);
    if ((n.use[pool] || 0) < cap) return start();
    if (n.wait.length < n.line) {
      n.wait.push({ pool, cap, start, done, req });
      if (n.kind !== 'users') this.say('warn', `${n.label}: every worker is busy, requests are waiting.`, 'busy' + n.id);
      return;
    }
    n.failed++;
    this.say('bad', `${n.label} is full and rejects requests.`, 'full' + n.id);
    done({ ok: false, why: 'full' });
  }

  work(n, req, pool, done) {
    n.use[pool] = (n.use[pool] || 0) + 1;
    n.busy++;
    const job = { over: false };
    job.finish = r => {
      if (job.over) return;
      job.over = true;
      n.jobs.delete(job);
      n.use[pool]--;
      n.busy--;
      if (n.coldMs) n.warm.push(this.t + n.keepWarm);
      n[r.ok ? 'served' : 'failed']++;
      done(r);
      const i = n.wait.findIndex(w => (n.use[w.pool] || 0) < w.cap);
      if (i >= 0 && n.up) n.wait.splice(i, 1)[0].start();
    };
    n.jobs.add(job);
    if (n.hang) return;
    let ms = n.ms * (0.7 + 0.6 * this.rand()) * n.slow * ((n.weight || {})[req.kind] || 1);
    if (n.coldMs) {
      n.warm = n.warm.filter(t => t > this.t);
      if (n.warm.length) n.warm.pop();
      else if (n.busy > (n.provisioned || 0)) { ms += n.coldMs; this.say('warn', `${n.label}: cold start, the user waits for it to boot.`, 'cold' + n.id); }
    }
    this.after(ms, () => {
      if (job.over || n.hang) return;
      if (req.undo) return job.finish({ ok: true });
      if (n.failRate && this.rand() < n.failRate) {
        this.say('warn', n.failText || `${n.label} returned an error.`, 'err' + n.id);
        return job.finish({ ok: false, why: 'error' });
      }
      const plan = (n.does && (n.does[req.kind] || n.does.any)) || [];
      this.run(n, plan, req, r => {
        if (r.ok && n.data && n.isDb) r = { ...r, ...this.readWrite(n, req) };
        if (r.ok && n.ttl && !req.write) n.store.set(req.key, { v: r.v ?? this.truth.get(req.key) ?? 0, exp: this.t + n.ttl });
        job.finish(r);
      });
    });
  }

  readWrite(n, req) {
    if (req.write) {
      this.bump(req.key);
      const v = this.truth.get(req.key);
      n.data.set(req.key, v);
      for (const id of n.copies || []) this.after(n.lagTime || 0, () => this.nodes[id].data.set(req.key, v));
      return { v };
    }
    const lag = n.isCopy ? n.data.get(req.key) || 0 : this.truth.get(req.key) || 0;
    return { v: lag, leak: n.noTenantFilter && this.rand() < 0.35 };
  }

  // ---- queues and topics ----
  pump() {
    for (const q of Object.values(this.nodes)) {
      if (!q.feeds || !q.up) continue;
      for (const it of q.items) if (it.req.sla && !it.req.root.late && this.t - it.req.root.t0 > it.req.sla) {
        it.req.root.late = true;
        this.record(it.req, { ok: false, why: 'late' });
        this.say('warn', `Jobs wait in ${q.label} longer than promised.`, 'late' + q.id);
      }
      for (const id of q.feeds) {
        const w = this.nodes[id];
        let room = w.slots - w.busy - (w.incoming || 0);
        while (room-- > 0 && w.up && !w.off && !w.hang) {
          const i = q.items.findIndex(it => !it.only || it.only === id);
          if (i < 0) break;
          const it = q.items.splice(i, 1)[0];
          w.incoming = (w.incoming || 0) + 1;
          this.fly(q.id, id, 'job', 'req', () => {
            w.incoming--;
            this.arrive(w, it.req, r => {
              if (!r.ok) { q.items.unshift(it); this.say('info', `${q.label} kept the message and will deliver it again.`, 'keep' + q.id); return; }
              if (q.final && !it.req.root.late) { if (it.req.sla) this.record(it.req, { ok: true }); }
            });
          });
        }
      }
    }
    this.after(0.15, () => this.pump());
  }

  // ---- numbers for the gauges ----
  metrics(span = 8) {
    while (this.recent.length && this.recent[0].t < this.t - 60) this.recent.shift();
    const w = this.recent.filter(r => r.t >= this.t - span);
    const good = w.filter(r => r.ok), ms = good.map(r => r.ms).sort((a, b) => a - b);
    const live = Object.values(this.nodes).filter(n => !n.off);
    const share = kind => { const k = kind ? w.filter(r => r.kind === kind) : w; return k.length ? 100 * k.filter(r => r.ok).length / k.length : 100; };
    return {
      share: share(), order: share('order'),
      p95: ms.length ? ms[Math.floor(ms.length * 0.95)] * CR.MS : NaN,
      rps: w.length / Math.min(span, Math.max(1, this.t)),
      cost: live.reduce((a, n) => a + n.cost, 0),
      backlog: Object.values(this.nodes).reduce((a, n) => a + n.items.length, 0),
      ...this.count,
    };
  }
  toggle(id) {
    const n = this.nodes[id];
    if (n.kind === 'users' || n.off) return;
    if (n.hang) this.unhang(n); else if (n.up) this.kill(id); else this.revive(id);
  }
};

// ---- Ripple: how far one change, fault or intruder travels ----
CR.Ripple = class extends SimBase {
  constructor(spec, { seed = 1 } = {}) {
    super(spec, seed);
    this.count = { pulses: 0, hits: 0 };
    this.last = 0;
    for (const [id, def] of Object.entries(spec.nodes)) this.nodes[id] = { cost: 0, ...def, id, up: true, ripple: true, hit: false };
    for (const [a, b, guard] of spec.deps) { this.edge(a, b); const e = this.edges.find(x => x.a === a && x.b === b); if (e) e.guard = !!guard; }
    this.after(1.5, () => this.pulse(0));
  }
  pulse(i) {
    const p = this.spec.pulses[i % this.spec.pulses.length], seen = new Set();
    this.count.pulses++;
    this.last = 0;
    this.say('info', p.say, p.say, 1);
    const hit = id => {
      if (seen.has(id)) return;
      seen.add(id);
      this.nodes[id].hit = true;
      this.last++;
      this.count.hits++;
      if (id !== p.at) this.say('bad', `${this.nodes[id].label} ${this.spec.verb}.`, 'hit' + id, 1);
      for (const e of this.edges.filter(x => x.a === id)) this.after(0.5, () => this.fly(e.a, e.b, 'attack', 'req', () => {
        if (!e.guard) return hit(e.b);
        e.held = this.t;
        this.say('good', `${this.spec.guard} stops it before ${this.nodes[e.b].label}.`, 'g' + e.b, 1);
      }, 0.7));
    };
    hit(p.at);
    this.after(7, () => { for (const n of Object.values(this.nodes)) n.hit = false; });
    this.after(9, () => this.pulse(i + 1));
  }
  metrics() {
    const total = Object.keys(this.nodes).length;
    return { hits: this.last, total, avg: this.count.hits / Math.max(1, this.count.pulses), share: 100 * (1 - this.last / total), p95: 0, cost: 0 };
  }
  toggle(id) { this.nodes[id].hit = !this.nodes[id].hit; }
};

CR.make = (spec, opts) => spec.deps ? new CR.Ripple(spec, opts) : new CR.Traffic(spec, opts);
