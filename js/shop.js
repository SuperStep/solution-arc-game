// The big shop used by Black Friday and Saboteur. Cards placed in sockets change how it is built.
(() => {
  // card id = pattern id. Values: sockets where the card really does its job.
  CR.cards = {
    cdn: { price: 2, fits: ['edge'] }, waf: { price: 3, fits: ['edge'] }, lb: { price: 2, fits: ['front'] },
    autoscale: { price: 3, fits: ['fleet'] }, stateless: { price: 2, fits: ['fleet'] }, bulkhead: { price: 2, fits: ['fleet', 'recs', 'pay', 'mail'] },
    appcache: { price: 3, fits: ['data'] }, replica: { price: 3, fits: ['db'] }, standby: { price: 4, fits: ['db'] },
    breaker: { price: 2, fits: ['recs', 'pay', 'mail'] }, queue: { price: 2, fits: ['pay', 'mail'] },
  };
  CR.sockets = {
    edge: { label: 'Internet edge', x: 220, y: 480, room: 2 }, front: { label: 'Front door', x: 380, y: 480, room: 1 }, fleet: { label: 'App fleet', x: 580, y: 600, room: 3 },
    data: { label: 'Data path', x: 780, y: 40, room: 1 }, db: { label: 'Database', x: 940, y: 40, room: 2 },
    recs: { label: 'Recommendations call', x: 780, y: 320, room: 1 }, pay: { label: 'Payment call', x: 780, y: 440, room: 1 }, mail: { label: 'Email call', x: 780, y: 560, room: 1 },
  };
  CR.fits = key => { const [card, socket] = key.split('@'); return CR.cards[card].fits.includes(socket); };

  // Why a plausible card does nothing where the player put it.
  CR.misfit = {
    'queue@recs': 'A page view needs the recommendations now. A queue delivers them after the user has left.',
    'queue@data': 'Users wait for product data on the page. A queue makes reads later, not faster.',
    'queue@db': 'A queue in the database socket does not add read capacity or a second copy.',
    'queue@front': 'Users wait for an answer. A queue at the front door cannot send pages back.',
    'breaker@data': 'Without the database the shop has nothing to fall back to, so failing fast only gives faster errors.',
    'breaker@db': 'A breaker does not bring a dead database back. A standby does.',
    'appcache@edge': 'The app cache sits between the app and the database. At the edge, a CDN does this job.',
    'appcache@db': 'The cache has to sit in front of the database, on the data path.',
    'cdn@data': 'A CDN keeps files near users. On the data path you need an application cache.',
    'cdn@front': 'A CDN caches files. It does not spread requests across servers.',
    'autoscale@db': 'A relational database cannot simply get more servers. Use a replica for reads.',
    'autoscale@front': 'Auto-scaling grows the app fleet. At the front door you need something that spreads the load.',
    'replica@data': 'A replica is a copy of the database, so it belongs in the database socket.',
    'lb@fleet': 'The load balancer stands in front of the fleet, not inside it.',
    'lb@edge': 'The load balancer belongs directly in front of the app fleet.',
    'waf@front': 'Filter attacks at the edge, before they reach your entry point.',
    'stateless@data': 'Sessions must leave the app servers, so this rule applies to the fleet.',
    'standby@data': 'A standby is a second database. Put it at the database.',
  };

  // placed: Set of "card@socket". wave: { load, mix, events }
  CR.shop = (placed, wave = {}) => {
    const has = (c, s) => placed.has(`${c}@${s}`) && CR.fits(`${c}@${s}`);
    const at = (kind, label, x, y, e) => ({ kind, label, x, y, ...e });
    const mix = { static: 4, read: 6, order: 1.5, ...wave.mix };
    const apps = ['app1', 'app2', 'app3', 'app4'];
    const fleet = has('stateless', 'fleet');
    const lb = has('lb', 'front'), cdn = has('cdn', 'edge'), waf = has('waf', 'edge');

    const toApps = { to: apps, balance: lb ? (fleet ? 'healthy' : 'sticky') : 'wired' };
    const door = lb ? { to: 'lb' } : toApps;
    const entry = waf ? { to: 'waf' } : door;

    // how the app calls another service, depending on the card in that socket
    const guard = (id, dflt) => {
      const s = { to: id, ...dflt };
      if (has('breaker', id)) Object.assign(s, { breaker: true, timeout: 1.5, fallback: id !== 'pay' });
      if (has('bulkhead', id)) s.limit = 5;
      if (has('queue', id)) s.to = 'q' + id;
      return s;
    };
    const dataStep = { to: has('replica', 'db') ? 'rep' : 'db', via: has('appcache', 'data') ? 'cache' : null };
    const session = fleet ? [{ to: 'sess' }] : [];
    const does = {
      static: [],
      read: [...session, dataStep, guard('recs')],
      order: [...session, { to: 'db' }, guard('pay'), guard('mail')],
      attack: [{ to: 'db' }],
    };
    const app = (i, y) => at('server', 'App ' + i, 580, y, { slots: 18, ms: 0.4, line: 12, cost: 2, off: i > 2, weight: { static: 3 }, does, ...(has('bulkhead', 'fleet') && { pools: { order: 6, other: 12 } }) });

    const nodes = {
      users: at('users', 'Customers', 60, 280, { slots: 999, ms: 0, cost: 0 }),
      app1: app(1, 80), app2: app(2, 200), app3: app(3, 320), app4: app(4, 440),
      db: at('db', 'Primary DB', 940, 120, { slots: 9, ms: 0.8, line: 14, cost: 4, isDb: true, copies: has('replica', 'db') ? ['rep'] : [], lagTime: 0.5 }),
      recs: at('ext', 'Recommendations', 1000, 320, { slots: 40, ms: 0.4, cost: 1 }),
      pay: at('ext', 'Payment', 1000, 440, { slots: 24, ms: 0.6, cost: 1 }),
      mail: at('ext', 'Email', 1000, 560, { slots: 24, ms: 0.4, cost: 1 }),
      ...(wave.bots && { bots: at('attacker', 'Botnet', 60, 440, { slots: 9, cost: 0 }) }),
      ...(cdn && { cdn: at('cdn', 'CDN edge', 220, 120, { slots: 500, ms: 0.05, cost: 1, ttl: 40, does: { any: [entry] } }) }),
      ...(waf && { waf: at('waf', 'WAF', 220, 280, { slots: 900, ms: 0.03, cost: 1, filter: 0.96, does: { any: [door] } }) }),
      ...(lb && { lb: at('lb', 'Load balancer', 380, 280, { slots: 600, ms: 0.04, cost: 1, does: { any: [toApps] } }) }),
      ...(fleet && { sess: at('cache', 'Session store', 780, 240, { slots: 300, ms: 0.05, cost: 1 }) }),
      ...(has('appcache', 'data') && { cache: at('cache', 'App cache', 780, 120, { slots: 300, ms: 0.05, ttl: 20, cost: 1.5 }) }),
      ...(has('replica', 'db') && { rep: at('db', 'Read replica', 1100, 200, { slots: 9, ms: 0.8, line: 14, cost: 3, isDb: true, isCopy: true }) }),
      ...(has('standby', 'db') && { db2: at('db', 'Standby DB', 1100, 80, { slots: 9, ms: 0.8, line: 14, cost: 3, isDb: true }) }),
      ...(has('queue', 'pay') && { qpay: at('queue', 'Payment queue', 780, 440, { cost: 0.5, feeds: ['pay'], final: true }) }),
      ...(has('queue', 'mail') && { qmail: at('queue', 'Email queue', 780, 560, { cost: 0.5, feeds: ['mail'], final: true }) }),
    };
    const flow = (kind, step, e) => ({ kind, rate: mix[kind], from: 'users', step, users: 40, ...e });
    return {
      nodes,
      flows: [flow('static', cdn ? { to: 'cdn' } : entry), flow('read', entry, { keys: 40 }), flow('order', entry, { write: true }), ...(wave.bots ? [{ kind: 'attack', rate: 0, from: 'bots', step: entry }] : [])],
      scale: has('autoscale', 'fleet') ? [{ group: apps, min: 2, max: 4, up: 0.55, down: 0.2, delay: 1.5 }] : [],
      failover: has('standby', 'db') ? [{ from: 'db', to: 'db2', delay: 0.8 }] : [],
      links: [...(has('standby', 'db') ? [['db', 'db2']] : []), ...(has('replica', 'db') ? [['db', 'rep']] : [])],
      events: wave.events || [],
    };
  };
})();
