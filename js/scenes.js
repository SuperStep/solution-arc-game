// One scene per pattern. build(on, variant) returns the system with the rule in force or broken.
// tell: the metric that gives the broken rule away. spot: where the pattern belongs (Detective).
(() => {
  const at = (kind, label, x, y, extra) => ({ kind, label, x, y, ...extra });
  const users = (y = 320, label = 'Customers', x = 60) => at('users', label, x, y, { slots: 999, ms: 0, cost: 0 });
  const srv = (label, x, y, e) => at('server', label, x, y, e);
  const lb = (x, y, e) => at('lb', 'Load balancer', x, y, { slots: 400, ms: 0.05, cost: 1, ...e });
  const db = (label, x, y, e) => at('db', label, x, y, { slots: 8, ms: 0.8, line: 16, cost: 4, isDb: true, ...e });
  const cache = (label, x, y, e) => at('cache', label, x, y, { slots: 300, ms: 0.05, cost: 1.5, ttl: 20, ...e });
  const queue = (label, x, y, feeds, e) => at('queue', label, x, y, { cost: 0.5, feeds, ...e });
  const mod = (kind, label, x, y) => at(kind, label, x, y);
  const nums = (n, f) => Object.fromEntries(Array.from({ length: n }, (_, i) => f(i + 1)));
  const read = (rate, step, from = 'users', e) => ({ kind: 'read', rate, from, step, ...e });
  const order = (rate, step, from = 'users', e) => ({ kind: 'order', rate, from, step, write: true, ...e });
  const crash = (node, t = 5, back = 15) => [{ t, do: 'kill', node }, { t: back, do: 'revive', node }];

  CR.scenes = {
    ntier: {
      tell: 'share', spot: 'box', decoys: ['users'],
      build: on => on ? {
        nodes: { users: users(), web1: srv('Web 1', 260, 200, { slots: 30, ms: 0.2 }), web2: srv('Web 2', 260, 440, { slots: 30, ms: 0.2 }), app1: srv('App 1', 580, 200, { slots: 14 }), app2: srv('App 2', 580, 440, { slots: 14 }), db: db('Database', 940, 320) },
        flows: [read(5, { to: ['web1', 'web2'] })],
        ...plan({ web1: [{ to: ['app1', 'app2'] }], web2: [{ to: ['app1', 'app2'] }], app1: [{ to: 'db' }], app2: [{ to: 'db' }] }),
        events: crash('app1'), loop: 30,
      } : {
        nodes: { users: users(), box: srv('Web + app + data', 580, 320, { ms: 1.4, slots: 10, cost: 6 }) },
        flows: [read(5, { to: 'box' })], events: crash('box'), loop: 30,
      },
    },

    lb: {
      tell: 'share', spot: 'web', decoys: ['app1', 'users'],
      build: on => {
        const apps = ['app1', 'app2', 'app3', 'app4'], step = { to: apps, balance: on ? 'healthy' : 'wired' };
        return {
          nodes: { users: users(), web: srv('Web server', 260, 320, { slots: 60, ms: 0.2 }), ...(on && { lb: lb(500, 320) }), ...nums(4, i => ['app' + i, srv('App ' + i, 860, 80 + (i - 1) * 160)]) },
          flows: [read(8, { to: 'web' })],
          ...plan({ web: [on ? { to: 'lb' } : step], lb: [step] }),
          events: crash('app2', 4, 21), loop: 24,
        };
      },
    },

    stateless: {
      tell: 'sessions', spot: 'app1', decoys: ['lb', 'users'],
      build: on => ({
        nodes: { users: users(), lb: lb(300, 320), ...nums(3, i => ['app' + i, srv('App ' + i, 580, 120 + (i - 1) * 200)]), ...(on && { sess: at('cache', 'Session store', 940, 320, { slots: 200, ms: 0.1, cost: 1 }) }) },
        flows: [read(7, { to: 'lb' })],
        ...plan({ lb: [{ to: ['app1', 'app2', 'app3'], balance: on ? 'healthy' : 'sticky' }], ...(on && nums(3, i => ['app' + i, [{ to: 'sess' }]])) }),
        events: [...crash('app1', 5, 10), ...crash('app2', 14, 19)], loop: 24,
      }),
    },

    autoscale: {
      tell: 'share', spot: 'app1', decoys: ['lb', 'users'],
      build: on => ({
        nodes: { users: users(), lb: lb(300, 320), ...nums(6, i => ['app' + i, srv('App ' + i, i > 3 ? 900 : 640, 120 + ((i - 1) % 3) * 200, { off: i > 2, ms: 1.4, slots: 6 })]) },
        flows: [read(5, { to: 'lb' })],
        ...plan({ lb: [{ to: ['app1', 'app2', 'app3', 'app4', 'app5', 'app6'] }] }),
        scale: on ? [{ group: ['app1', 'app2', 'app3', 'app4', 'app5', 'app6'], min: 2, max: 6, up: 0.6, down: 0.25, delay: 1.5 }] : [],
        events: [{ t: 6, do: 'surge', x: 3.6, say: 'Evening peak: traffic is almost four times higher.' }, { t: 26, do: 'surge', x: 1, say: 'The peak is over.' }], loop: 40,
      }),
    },

    cdn: {
      tell: 'p95', spot: 'users', decoys: ['web1', 'db'],
      build: on => ({
        nodes: { users: users(), ...(on && { cdn: at('cdn', 'CDN edge', 340, 120, { slots: 400, ms: 0.05, cost: 1, ttl: 30, does: { static: [{ to: 'web1' }] } }) }),
          web1: srv('Web server', 660, 320, { slots: 12, line: 30, ms: 0.5, weight: { static: 3 } }), db: db('Database', 980, 320) },
        flows: [{ kind: 'static', rate: 9, from: 'users', step: { to: on ? 'cdn' : 'web1' } }, read(3, { to: 'web1' })],
        ...plan({ web1: { read: [{ to: 'db' }], static: [] } }),
      }),
    },

    rename: {
      tell: 'stale', spot: 'cdn', decoys: ['web', 'users'],
      build: on => ({
        nodes: { users: users(), cdn: at('cdn', 'CDN edge', 380, 320, { slots: 400, ms: 0.05, cost: 1, ttl: 12, does: { static: [{ to: 'web' }] } }), web: srv('Origin', 740, 320, { slots: 30 }), editor: at('users', 'Content editor', 1060, 320, { slots: 9, cost: 0 }) },
        flows: [{ kind: 'static', rate: 9, from: 'users', step: { to: 'cdn' } }],
        publish: { every: 7, from: 'editor', origin: 'web', cache: 'cdn', rename: on },
      }),
    },

    appcache: {
      tell: 'share', spot: 'db', decoys: ['lb', 'users'],
      variant: { label: 'Strategy', options: [['lazy', 'Lazy (cache-aside)'], ['through', 'Write-through']] },
      build: (on, v = 'lazy') => {
        const s = { to: 'db', via: on ? 'cache' : null, through: v === 'through' };
        return {
          nodes: { users: users(), lb: lb(260, 320), app1: srv('App 1', 540, 200, { slots: 18, ms: 0.3 }), app2: srv('App 2', 540, 440, { slots: 18, ms: 0.3 }), ...(on && { cache: cache('Cache', 860, 160) }), db: db('Database', 980, 440, { slots: 5, line: 14 }) },
          flows: [read(12, { to: 'lb' }, 'users', { keys: 30 }), order(1.2, { to: 'lb' }, 'users', { keys: 12 })],
          ...plan({ lb: [{ to: ['app1', 'app2'] }], app1: [s], app2: [s] }),
        };
      },
    },

    cacheproxy: {
      tell: 'share', spot: 'proxy1', decoys: ['web', 'users'],
      build: on => {
        const px = (i, y) => at('cache', 'Cache proxy ' + i, 480, y, { slots: 200, ms: 0.05, ttl: 15, does: { any: [{ to: 'web' }] } });
        return {
          nodes: { users: users(), proxy1: px(1, on ? 200 : 320), ...(on && { proxy2: px(2, 440) }), web: srv('Web app', 900, 320, { slots: 20 }) },
          flows: [read(10, { to: on ? ['proxy1', 'proxy2'] : 'proxy1' }, 'users', { keys: 20 })], events: crash('proxy1', 6, 16), loop: 24,
        };
      },
    },

    replica: {
      tell: 'share', spot: 'db', decoys: ['app', 'users'],
      build: on => ({
        nodes: { users: users(), app: srv('App fleet', 340, 320, { slots: 60, ms: 0.2 }), db: db('Primary', 700, on ? 160 : 320, { copies: on ? ['rep1', 'rep2'] : [], lagTime: 0.6 }),
          ...(on && { rep1: db('Read replica 1', 1000, 320, { isCopy: true }), rep2: db('Read replica 2', 1000, 520, { isCopy: true }) }) },
        flows: [read(13, { to: 'app' }), order(2, { to: 'app' })],
        ...plan({ app: { read: [{ to: on ? ['rep1', 'rep2'] : 'db' }], order: [{ to: 'db' }] }, db: on ? { any: [] } : null }),
        links: on ? [['db', 'rep1'], ['db', 'rep2']] : [],
      }),
    },

    sharding: {
      tell: 'share', spot: 'db', decoys: ['app', 'users'],
      build: on => {
        const names = { s1: 'Shard A–I', s2: 'Shard J–R', s3: 'Shard S–Z' };
        return {
          nodes: { users: users(), app: srv('App fleet', 360, 320, { slots: 70, ms: 0.2 }), ...(on ? Object.fromEntries(Object.entries(names).map(([id, l], i) => [id, db(l, 880, 120 + i * 200)])) : { db: db('All customers', 880, 320, { cost: 9 }) }) },
          flows: [order(15, { to: 'app' }, 'users', { keys: 60, skew: 1 })],
          ...plan({ app: [{ to: on ? ['s1', 's2', 's3'] : 'db', balance: on ? 'shard' : undefined }] }),
        };
      },
    },

    standby: {
      tell: 'share', spot: 'db', decoys: ['app', 'users'],
      build: on => ({
        nodes: { users: users(), app: srv('App fleet', 380, 320, { slots: 40, ms: 0.2 }), db: db('Primary', 760, on ? 200 : 320, { copies: on ? ['db2'] : [] }), ...(on && { db2: db('Standby', 1000, 480) }) },
        flows: [read(5, { to: 'app' }), order(2, { to: 'app' })],
        ...plan({ app: [{ to: 'db' }] }),
        failover: on ? [{ from: 'db', to: 'db2', delay: 0.7 }] : [],
        links: on ? [['db', 'db2']] : [],
        events: crash('db', 6, 20), loop: 28,
      }),
    },

    faulttol: {
      tell: 'share', spot: 'a1', decoys: ['lb', 'users'],
      build: on => {
        const per = on ? 4 : 2, zone = (z, x) => nums(per, i => [z + i, srv(`Zone ${z.toUpperCase()} · ${i}`, x, on ? 80 + (i - 1) * 160 : 200 + (i - 1) * 240)]);
        const ids = ['a', 'b'].flatMap(z => Array.from({ length: per }, (_, i) => z + (i + 1)));
        const all = (what, t) => ids.filter(id => id[0] === 'a').map(node => ({ t, do: what, node }));
        return {
          nodes: { users: users(), lb: lb(300, 320), ...zone('a', 620), ...zone('b', 940) },
          flows: [read(14, { to: 'lb' })],
          ...plan({ lb: [{ to: ids }] }, { server: { ms: 2, slots: 8, line: 8 } }),
          events: [{ t: 6, say: 'Zone A lost power.', level: 'bad' }, ...all('kill', 6), ...all('revive', 22)], loop: 30,
        };
      },
    },

    floatingip: {
      tell: 'share', spot: 'old', decoys: ['app', 'users'],
      build: on => ({
        nodes: { users: users(), app: srv('Legacy app', 380, 320, { slots: 40, ms: 0.2 }), old: srv('10.0.0.7 (old)', 800, 160, { slots: 20 }), fresh: srv(on ? '10.0.0.7 (new)' : '10.0.0.9 (new)', 800, 480, { slots: 20 }) },
        flows: [read(6, { to: 'app' })],
        ...plan({ app: [{ to: 'old' }] }),
        failover: [{ from: 'old', to: 'fresh', delay: on ? 1 : 14 }],
        events: [...crash('old', 5, 24), on ? { t: 6, say: 'The network interface moves to the new server. The address stays the same.' } : { t: 7, say: 'The new server has another IP. Every hardcoded config must be edited and retested.', level: 'warn' }], loop: 32,
      }),
    },

    immutable: {
      tell: 'share', spot: 'a1', decoys: ['lb', 'users'],
      build: on => ({
        nodes: { users: users(), lb: lb(300, 320), a1: srv('App 1 · v1', 640, 200), a2: srv('App 2 · v1', 640, 440, { failText: 'App 2 fails after the patch. App 1 with the same patch works.' }), ...(on && { n1: srv('App 1 · v2', 940, 200, { off: true }), n2: srv('App 2 · v2', 940, 440, { off: true }) }) },
        flows: [read(5, { to: 'lb' })],
        ...plan({ lb: [{ to: on ? ['a1', 'a2', 'n1', 'n2'] : ['a1', 'a2'] }] }),
        events: on
          ? [{ t: 4, say: 'Release v2: new servers start from the golden image.' }, { t: 4, do: 'boot', node: 'n1' }, { t: 4, do: 'boot', node: 'n2' }, { t: 9, say: 'Old servers are thrown away, not patched.' }, { t: 9, do: 'retire', node: 'a1' }, { t: 9, do: 'retire', node: 'a2' }]
          : [{ t: 4, say: 'Release v2: an admin patches both live servers by hand.' }, { t: 5, do: 'drift', node: 'a2', x: 0.6 }],
      }),
    },

    breaker: {
      tell: 'share', spot: 'recs', decoys: ['lb', 'db'],
      build: on => {
        const app = [{ to: 'db' }, { to: 'recs', breaker: on, fallback: on, timeout: on ? 1.5 : 10 }];
        return {
          nodes: { users: users(), lb: lb(260, 320), app1: srv('App 1', 540, 200, { slots: 12 }), app2: srv('App 2', 540, 440, { slots: 12 }), db: db('Database', 940, 160, { slots: 14 }), recs: at('ext', 'Recommendations', 940, 480, { slots: 40, ms: 0.4, cost: 1 }) },
          flows: [read(6, { to: 'lb' })],
          ...plan({ lb: [{ to: ['app1', 'app2'] }], app1: app, app2: app }),
          events: [{ t: 5, do: 'hang', node: 'recs' }, { t: 24, do: 'unhang', node: 'recs' }], loop: 36,
        };
      },
    },

    bulkhead: {
      tell: 'order', spot: 'app', decoys: ['search', 'users'],
      build: on => ({
        nodes: { users: users(200, 'Browsing'), buyers: users(440, 'Paying'), app: srv('Shop service', 460, 320, { slots: 16, line: 14, ...(on && { pools: { read: 9, order: 7 } }) }), search: at('ext', 'Search', 900, 160, { slots: 9, ms: 0.6, line: 40, cost: 2 }), pay: at('ext', 'Payment', 900, 480, { slots: 30, ms: 0.6, cost: 2 }) },
        flows: [read(7, { to: 'app' }), order(2, { to: 'app' }, 'buyers')],
        ...plan({ app: { read: [{ to: 'search' }], order: [{ to: 'pay' }] } }),
        events: [{ t: 5, do: 'slow', node: 'search', x: 14, say: 'Search became very slow.', level: 'warn' }, { t: 24, do: 'slow', node: 'search', x: 1, say: 'Search is fast again.' }], loop: 34,
      }),
    },

    mesh: {
      tell: 'share', spot: 'b', decoys: ['users', 'c'],
      build: on => {
        const r = on ? { retry: 3 } : {}, side = on ? ' + sidecar' : '';
        return {
          nodes: { users: users(), a: srv('Orders' + side, 340, 320, { slots: 40, ms: 0.3 }), b: srv('Pricing' + side, 660, 160, { slots: 40, ms: 0.3 }), c: srv('Stock' + side, 660, 480, { slots: 40, ms: 0.3 }), d: srv('Shipping' + side, 980, 320, { slots: 40, ms: 0.3 }) },
          flows: [read(5, { to: 'a' })],
          ...plan({ a: [{ to: 'b', ...r }, { to: 'c', ...r }], c: [{ to: 'd', ...r }] }),
          flaky: ['a>b', 'a>c', 'c>d'],
        };
      },
    },

    queue: {
      tell: 'share', spot: 'resize', decoys: ['users', 'thumb'],
      build: on => ({
        nodes: { users: users(320, 'Uploads'), mark: srv('Watermark', on ? 240 : 300, 320, { slots: 12, ms: 0.4 }), ...(on && { q1: queue('Queue 1', 420, 320, ['resize']), q2: queue('Queue 2', 780, 320, ['thumb'], { final: true }) }),
          resize: srv('Resize', 600, 320, { slots: 14, ms: 0.5 }), thumb: srv('Thumbnails', on ? 960 : 900, 320, { slots: 14, ms: 0.4 }) },
        flows: [{ kind: 'job', rate: 4, from: 'users', step: { to: 'mark' }, sla: on ? 40 : 0 }],
        ...plan(on ? { mark: [{ to: 'q1' }], resize: [{ to: 'q2' }] } : { mark: [{ to: 'resize' }], resize: [{ to: 'thumb' }] }),
        events: crash('resize', 5, 13), loop: 24,
      }),
    },

    jobobserver: {
      tell: 'share', spot: 'w1', decoys: ['q', 'users'],
      build: on => ({
        nodes: { users: users(320, 'Video uploads'), q: queue('Job queue', 360, 320, ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'], { final: true }), ...nums(6, i => ['w' + i, srv('Encoder ' + i, i > 3 ? 960 : 700, 120 + ((i - 1) % 3) * 200, { slots: 3, ms: 1.8, off: i > 1 })]) },
        flows: [{ kind: 'job', rate: 1.3, from: 'users', step: { to: 'q' }, sla: 9 }],
        scale: on ? [{ group: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'], queue: 'q', per: 2, up: 1, down: 0.4, min: 1, max: 6, delay: 1.2 }] : [],
        events: [{ t: 5, do: 'surge', x: 4.5, say: 'A viral challenge starts: uploads jump.' }, { t: 22, do: 'surge', x: 0.6, say: 'Uploads calm down.' }], loop: 44,
      }),
    },

    pipes: {
      tell: 'share', spot: 'all', decoys: ['users', 'out'],
      build: on => on ? {
        nodes: { users: users(320, 'Text files'), tok: srv('Filter: tokenize', 260, 320, { slots: 6, ms: 0.3, cost: 1 }), p1: queue('Pipe', 460, 320, ['st1', 'st2', 'st3']), ...nums(3, i => ['st' + i, srv('Filter: stem ' + i, 680, 120 + (i - 1) * 200, { slots: 3, ms: 1.8, cost: 1 })]), p2: queue('Pipe', 880, 320, ['cnt'], { final: true }), cnt: srv('Filter: count', 1080, 320, { slots: 6, ms: 0.3, cost: 1 }) },
        flows: [{ kind: 'job', rate: 3.5, from: 'users', step: { to: 'tok' }, sla: 20 }],
        ...plan({ tok: [{ to: 'p1' }], st1: [{ to: 'p2' }], st2: [{ to: 'p2' }], st3: [{ to: 'p2' }] }),
      } : {
        nodes: { users: users(320, 'Text files'), all: srv('One big text job', 560, 320, { slots: 4, ms: 2.4, line: 8, cost: 3 }), out: at('db', 'Word counts', 960, 320, { slots: 40, ms: 0.1 }) },
        flows: [{ kind: 'job', rate: 3.5, from: 'users', step: { to: 'all' } }],
        ...plan({ all: [{ to: 'out' }] }),
      },
    },

    pubsub: {
      tell: 'share', spot: 'up', decoys: ['mail', 'users'],
      build: on => ({
        nodes: { users: users(320, 'Photo uploads'), up: srv('Upload service', 300, 320, { slots: 14, ms: 0.3 }), ...(on && { topic: at('topic', 'Topic', 580, 320, { cost: 0.5, feeds: ['mail', 'thumb', 'filter'] }) }), mail: at('ext', 'Email', 920, 120, { slots: 12, ms: 0.5 }), thumb: srv('Thumbnails', 920, 320, { slots: 12, ms: 0.5 }), filter: srv('Photo filters', 920, 520, { slots: 14, ms: 0.9 }) },
        flows: [{ kind: 'job', rate: 4, from: 'users', step: { to: 'up' } }],
        ...plan({ up: on ? [{ to: 'topic' }] : [{ to: 'mail' }, { to: 'thumb' }, { to: 'filter' }] }),
        events: crash('mail', 5, 15), loop: 24,
      }),
    },

    fanout: {
      tell: 'p95', spot: 'agg', decoys: ['users', 'likes'],
      build: on => {
        const steps = ['posts', 'likes', 'shares', 'follows'].map(to => ({ to }));
        return {
          nodes: { users: users(320, 'Dashboard'), agg: srv(on ? 'Fan-in: aggregate' : 'Report service', 420, 320, { slots: 60, ms: 0.2 }), ...Object.fromEntries(['Posts', 'Likes', 'Shares', 'Follows'].map((l, i) => [l.toLowerCase(), srv(l, 880, 80 + i * 160, { slots: 16, ms: 0.7 })])) },
          flows: [read(3, { to: 'agg' })],
          ...plan({ agg: on ? [{ parallel: steps }] : steps }),
        };
      },
    },

    serverless: {
      tell: 'p95', spot: 'fn', decoys: ['api', 'db'],
      build: on => ({
        nodes: { users: users(), api: lb(300, 320, { label: 'API gateway' }), fn: at('func', on ? 'Functions (kept warm)' : 'Functions', 620, 320, { slots: 60, ms: 0.3, coldMs: 3.5, keepWarm: 1.6, provisioned: on ? 9 : 0, cost: on ? 2 : 1 }), db: db('NoSQL table', 960, 320, { slots: 60, ms: 0.2 }) },
        flows: [read(1.8, { to: 'api' })],
        ...plan({ api: [{ to: 'fn' }], fn: [{ to: 'db' }] }),
        events: [{ t: 8, do: 'surge', x: 3, say: 'Notifications burst after an idle time.' }, { t: 12, do: 'surge', x: 1 }], loop: 16,
      }),
    },

    saga: {
      tell: 'torn', spot: 'orders', decoys: ['stock', 'users'],
      build: on => ({
        nodes: { users: users(), orders: srv(on ? 'Order saga' : 'Order service', 340, 320, { slots: 40, ms: 0.3 }), pay: at('ext', 'Payment', 860, 120, { slots: 20, ms: 0.5 }), stock: srv('Stock', 860, 320, { slots: 20, ms: 0.5, failRate: 0.35, failText: 'Stock: the last item is already gone.' }), ship: srv('Shipping', 860, 520, { slots: 20, ms: 0.5 }) },
        flows: [order(3, { to: 'orders' })],
        ...plan({ orders: [{ to: 'pay', effect: 'the charge', undo: on }, { to: 'stock' }, { to: 'ship' }] }),
      }),
    },

    bff: {
      tell: 'p95', spot: 'phone', decoys: ['reviews', 'web'],
      build: on => {
        const parts = ['product', 'reviews', 'recs'].map(to => ({ to }));
        return {
          nodes: { users: users(200, 'Mobile users'), wusers: users(480, 'Web users'), phone: at('phone', 'Phone app', 260, 200, { slots: 99, ms: 0.1, cost: 0 }), web: at('phone', 'Web app', 260, 480, { slots: 99, ms: 0.1, cost: 0 }),
            ...(on && { mbff: srv('Mobile BFF', 600, 200, { slots: 40, ms: 0.2 }), wbff: srv('Web BFF', 600, 480, { slots: 40, ms: 0.2 }) }), product: srv('Product', 980, 120, { slots: 20, ms: 0.4 }), reviews: srv('Reviews', 980, 320, { slots: 20, ms: 0.4 }), recs: srv('Recommendations', 980, 520, { slots: 20, ms: 0.4 }) },
          flows: [read(2.5, { to: 'phone' }), read(2, { to: 'web' }, 'wusers')],
          ...plan({ phone: on ? [{ to: 'mbff' }] : parts, web: on ? [{ to: 'wbff' }] : parts, mbff: [{ parallel: parts }], wbff: [{ parallel: parts }] }),
          lag: Object.fromEntries(['mbff', 'product', 'reviews', 'recs'].flatMap(x => [[`phone>${x}`, 3], [`${x}>phone`, 3]])),
        };
      },
    },

    waf: {
      tell: 'share', spot: 'lb', decoys: ['db', 'app1'],
      build: on => ({
        nodes: { users: users(200), bots: at('attacker', 'Botnet', 60, 480, { slots: 9, cost: 0 }), ...(on && { waf: at('waf', 'WAF', 300, 320, { slots: 900, ms: 0.03, cost: 1.5, filter: 0.96 }) }), lb: lb(on ? 520 : 400, 320), app1: srv('App 1', 800, 200, { slots: 10 }), app2: srv('App 2', 800, 440, { slots: 10 }), db: db('Database', 1060, 320, { slots: 12 }) },
        flows: [read(5, { to: on ? 'waf' : 'lb' }), { kind: 'attack', rate: 0, from: 'bots', step: { to: on ? 'waf' : 'lb' } }],
        ...plan({ waf: [{ to: 'lb' }], lb: [{ to: ['app1', 'app2'] }], app1: [{ to: 'db' }], app2: [{ to: 'db' }] }),
        events: [{ t: 5, do: 'attack', x: 26, say: 'A botnet starts to flood the site.', level: 'bad' }, { t: 24, do: 'attack', x: 0, say: 'The attack stops.' }], loop: 34,
      }),
    },

    tenant: {
      tell: 'leak', spot: 'dal', decoys: ['app', 'usersA'],
      build: on => ({
        nodes: { usersA: users(160, 'Tenant A'), usersB: users(480, 'Tenant B'), app: srv('Shared app', 360, 320, { slots: 30, ms: 0.3 }), dal: srv(on ? 'Data access + tenant ID' : 'Data access', 660, 320, { slots: 30, ms: 0.2 }), db: db('Shared table', 960, 320, { slots: 20, noTenantFilter: !on }) },
        flows: [read(3, { to: 'app' }, 'usersA'), read(3, { to: 'app' }, 'usersB', { color: 'order' })],
        ...plan({ app: [{ to: 'dal' }], dal: [{ to: 'db' }] }),
      }),
    },

    dr: {
      tell: 'share', spot: 'siteA', decoys: ['dns', 'users'],
      variant: { label: 'DR plan', options: [['backup', 'Backup and restore'], ['pilot', 'Pilot light'], ['warm', 'Warm standby'], ['multi', 'Multi-site']] },
      build: (on, v = 'warm') => {
        const p = { backup: [16, 40, 0.3], pilot: [8, 6, 2], warm: [2.5, 4, 5], multi: [0.4, 0, 12] }[v];
        return {
          nodes: { users: users(), dns: at('dns', 'DNS router', 320, 320, { slots: 400, ms: 0.05, cost: 0.5 }), siteA: at('site', 'Region A', 700, 160, { slots: 40, ms: 1, cost: 12 }), ...(on && { siteB: at('site', 'Region B (recovery)', 700, 480, { slots: 40, ms: 1, cost: p[2], off: v === 'backup' || v === 'pilot' }) }) },
          flows: [read(5, { to: 'dns' }), order(2, { to: 'dns' })],
          ...plan({ dns: [{ to: 'siteA' }] }),
          failover: on ? [{ from: 'siteA', to: 'siteB', delay: p[0], rpo: p[1] }] : [],
          events: [{ t: 6, say: 'An earthquake takes the whole region out.', level: 'bad' }, ...crash('siteA', 6, 28)], loop: 36,
        };
      },
    },

    // ---- structural rules: watch how far one change travels ----
    leastpriv: ripple('web', ['db', 'users'], 'is compromised', 'The network boundary', on => ({
      nodes: { users: mod('attacker', 'Intruder', 60, 320), web: mod('server', 'Web server', 300, 320), app: mod('server', 'App server', 580, 160), admin: mod('server', 'Admin console', 580, 480), db: mod('db', 'Customer data', 900, 160), backup: mod('db', 'Backups', 900, 480) },
      deps: [['users', 'web'], ['web', 'app', on], ['web', 'admin', on], ['app', 'db', on], ['admin', 'backup', on]],
      pulses: [{ at: 'users', say: 'An intruder exploits a hole in the web server.' }],
    })),
    microdb: ripple('db', ['order', 'user'], 'breaks', 'The service API', on => ({
      nodes: on
        ? { user: mod('server', 'Accounts', 360, 120), cat: mod('server', 'Catalog', 360, 320), order: mod('server', 'Orders', 360, 520), udb: mod('db', 'Accounts DB', 780, 120), db: mod('db', 'Catalog DB', 780, 320), odb: mod('db', 'Orders DB', 780, 520) }
        : { user: mod('server', 'Accounts', 360, 120), cat: mod('server', 'Catalog', 360, 320), order: mod('server', 'Orders', 360, 520), db: mod('db', 'One shared DB', 780, 320) },
      deps: on ? [['udb', 'user'], ['db', 'cat'], ['odb', 'order'], ['cat', 'order', true], ['cat', 'user', true]] : [['db', 'user'], ['db', 'cat'], ['db', 'order']],
      pulses: [{ at: 'db', say: 'The catalog team renames a column.' }],
    })),
    containers: ripple('host', ['a', 'c'], 'crashes on start', 'The container image', on => ({
      nodes: { host: mod('server', 'Server OS', 300, 320), a: mod(on ? 'box' : 'module', 'Billing (Java 8)', 760, 120), b: mod(on ? 'box' : 'module', 'Search (Java 21)', 760, 320), c: mod(on ? 'box' : 'module', 'Reports (Python)', 760, 520) },
      deps: [['host', 'a', on], ['host', 'b', on], ['host', 'c', on]],
      pulses: [{ at: 'host', say: 'Someone upgrades the runtime on the server.' }],
    })),
    mvc: ripple('view', ['model', 'store'], 'must be rewritten', 'The controller', on => ({
      nodes: { view: mod('phone', on ? 'View: book page' : 'Page with SQL inside', 300, 320), ctrl: mod('module', on ? 'Controller' : 'Click handlers', 600, 160), model: mod('module', on ? 'Model: books' : 'Price rules in page', 600, 480), store: mod('db', 'Book data', 940, 320) },
      deps: [['view', 'ctrl', on], ['view', 'model', on], ['ctrl', 'model'], ['model', 'store']],
      pulses: [{ at: 'view', say: 'Design asks for a new book page layout.' }],
    })),
    ddd: ripple('billing', ['patient', 'gate'], 'gets a foreign concept in its model', 'The anti-corruption layer', on => ({
      nodes: { gate: mod('ext', 'Payment provider', 100, 320), ...(on && { acl: mod('module', 'Anti-corruption layer', 340, 320) }), billing: mod('module', 'Billing context', 620, 320), appt: mod('module', 'Appointments', 940, 160), patient: mod('module', 'Patients', 940, 480) },
      deps: on ? [['gate', 'acl'], ['acl', 'billing', true], ['billing', 'appt', true], ['billing', 'patient', true]] : [['gate', 'billing'], ['billing', 'appt'], ['billing', 'patient']],
      pulses: [{ at: 'gate', say: 'The payment provider renames its fields.' }],
    })),
    clean: ripple('use', ['web', 'db'], 'must change too', 'The port (interface)', on => ({
      nodes: { db: mod('db', 'Database driver', 100, 320), ...(on && { adapter: mod('module', 'Adapter', 340, 320) }), use: mod('module', 'Checkout use case', 640, 320), entity: mod('module', 'Book entity', 940, 160), web: mod('phone', 'Web API', 940, 480) },
      deps: on ? [['db', 'adapter'], ['adapter', 'use', true], ['use', 'entity', true], ['use', 'web', true]] : [['db', 'use'], ['use', 'entity'], ['use', 'web']],
      pulses: [{ at: 'db', say: 'The company replaces its SQL database.' }],
    })),
  };

  // Attach work plans to nodes: an array means "for every kind of request".
  function plan(map, byKind = {}) { return { _plan: map, _byKind: byKind }; }
  function ripple(spot, decoys, verb, guard, make) {
    return { tell: 'hits', spot, decoys, ripple: true, build: on => ({ verb, guard, ...make(on) }) };
  }

  // Same board size with the rule on and off, so the page does not jump.
  CR.view = id => {
    const all = [true, false].flatMap(on => Object.values(CR.scenes[id].build(on).nodes));
    const fit = (vals, pad, least) => { const a = Math.min(...vals) - pad, b = Math.max(...vals) + pad, size = Math.max(least, b - a); return [(a + b - size) / 2, size]; };
    const [x, w] = fit(all.map(n => n.x), 90, 940), [y, hgt] = fit(all.map(n => n.y), 64, 360);
    return [x, y, w, hgt];
  };

  CR.spec = (id, on, variant) => {
    const { _plan = {}, _byKind = {}, ...spec } = CR.scenes[id].build(on, variant);
    for (const [k, steps] of Object.entries(_plan)) if (steps && spec.nodes[k]) spec.nodes[k].does = Array.isArray(steps) ? { any: steps } : steps;
    for (const n of Object.values(spec.nodes)) Object.assign(n, _byKind[n.kind]);
    return spec;
  };
})();
