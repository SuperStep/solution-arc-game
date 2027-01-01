// Levels for Black Friday and Saboteur. test/check.js proves by brute force that each can be won and that idling loses.
(() => {
  const kill = (node, t, back) => [{ t, do: 'kill', node }, ...(back ? [{ t: back, do: 'revive', node }] : [])];
  const hang = (node, t, back) => [{ t, do: 'hang', node }, ...(back ? [{ t: back, do: 'unhang', node }] : [])];
  const flood = (t, x) => [{ t, do: 'attack', x, say: 'A botnet floods the entry.', level: 'bad' }];

  CR.WAVE = 32; // simulated seconds per wave
  CR.friday = [
    {
      id: 'bf1', title: 'Opening night', hand: ['lb', 'stateless', 'cdn', 'queue'], given: [], budget: [2, 4, 4], keys: ['lb', 'stateless'],
      intro: 'A small shop opens tonight on two app servers. Keep it selling when hardware fails.',
      waves: [
        { name: 'Shaky server', forecast: 'Light traffic. App 1 has a bad disk and will probably die mid-evening.', load: 0.55, goal: 88, events: kill('app1', 6, 24) },
        { name: 'Rolling restarts', forecast: 'Operations restarts both app servers, one after the other. Several times. Customers keep carts open the whole time.', load: 0.42, goal: 80, events: [...kill('app1', 4, 9), ...kill('app2', 14, 19), ...kill('app1', 24, 29)] },
        { name: 'Busier, same luck', forecast: 'More visitors than before, and both servers crash again, one after the other.', load: 0.62, goal: 84, events: [...kill('app2', 8, 14), ...kill('app1', 19, 24)] },
      ],
    },
    {
      id: 'bf2', title: 'Sale season', hand: ['cdn', 'appcache', 'autoscale', 'replica', 'queue', 'standby'], given: ['lb@front', 'stateless@fleet'], budget: [3, 6, 11], keys: ['cdn', 'appcache', 'autoscale', 'replica'],
      intro: 'The front door is solid now. Marketing starts to send real crowds.',
      waves: [
        { name: 'Newsletter', forecast: 'Twice the browsing. People look at product pages and buy little.', load: 1.5, goal: 90 },
        { name: 'Photo contest', forecast: 'Huge product photos everywhere. Most requests are images.', load: 1.5, mix: { static: 13, read: 5 }, goal: 90 },
        { name: 'Flash sale', forecast: 'Three times the traffic: photos, product pages and orders together.', load: 2.9, goal: 90 },
      ],
    },
    {
      id: 'bf3', title: 'Hostile weather', hand: ['waf', 'breaker', 'queue', 'standby', 'bulkhead', 'cdn', 'appcache'], given: ['lb@front', 'stateless@fleet', 'autoscale@fleet'], budget: [2, 5, 8], keys: ['breaker', 'queue', 'waf', 'standby'],
      intro: 'The shop scales. Now everything around it starts to fail.',
      waves: [
        { name: 'Sleepy partner', forecast: 'The recommendations provider had hanging connections all week. It does not fail, it just never answers.', load: 1, goal: 92, events: hang('recs', 5) },
        { name: 'Mail is out, bots are in', forecast: 'The email provider announced an outage. Security sees a botnet warming up.', load: 1, bots: true, goal: 92, orders: 85, events: [...kill('mail', 4), ...flood(8, 30)] },
        { name: 'The disk dies', forecast: 'The primary database disk reports errors. Recommendations still hang, and email is still down.', load: 1, goal: 90, orders: 85, events: [...hang('recs', 4), ...kill('mail', 4), ...kill('db', 10)] },
      ],
    },
    {
      id: 'bf4', title: 'Black Friday', hand: ['cdn', 'waf', 'lb', 'autoscale', 'stateless', 'bulkhead', 'appcache', 'replica', 'standby', 'breaker', 'queue'], given: [], budget: [12, 14, 19, 24], keys: ['cdn', 'waf', 'lb', 'autoscale', 'stateless', 'appcache', 'standby', 'breaker', 'queue'],
      intro: 'Empty system. Full deck. Four waves, and the money never covers everything.',
      waves: [
        { name: 'Midnight', forecast: 'More than twice the traffic from the first second, mostly product pages.', load: 2.2, goal: 90 },
        { name: 'Partners give up', forecast: 'Recommendations hang and payment crashes for a while. Traffic stays high.', load: 1.7, goal: 90, orders: 80, events: [...hang('recs', 5), ...kill('pay', 7, 22)] },
        { name: 'Extortion', forecast: 'A botnet attacks at noon. At the same time one app server and the primary database go down.', load: 1.5, bots: true, goal: 90, events: [...flood(5, 32), ...kill('app1', 8), ...kill('db', 12)] },
        { name: 'The last hour', forecast: 'Everybody checks out at once. The database is sick, recommendations hang, email is down.', load: 2.1, goal: 90, orders: 85, events: [...hang('recs', 4), ...kill('mail', 5), ...kill('db', 12)] },
      ],
    },
  ];

  CR.runWave = (placed, wave) => { // headless run, same numbers as on screen
    const s = CR.make(CR.shop(placed, wave), { seed: 7, load: wave.load });
    for (let i = 0; i < CR.WAVE * 20; i++) s.tick(0.05);
    return CR.score(s);
  };
  CR.score = s => {
    const pct = k => k.ok + k.bad ? 100 * k.ok / (k.ok + k.bad) : 100;
    return { share: pct(s.count), orders: pct(s.kinds.order || { ok: 1, bad: 0 }) };
  };
  // judge on the numbers the player sees, not the raw fractions
  CR.passed = (wave, r) => Math.round(r.share) >= wave.goal && Math.round(r.orders) >= (wave.orders || 0);
  CR.price = keys => [...keys].reduce((a, k) => a + CR.cards[k.split('@')[0]].price, 0);

  // ---- Saboteur ----
  CR.sabotage = [
    {
      id: 'sab1', title: 'The confident startup', points: 2, keys: ['standby', 'lb', 'stateless'],
      brief: 'They bought every scaling tool they could find. "We can lose any server," the CTO says. Can they lose anything else?',
      lesson: 'Losing app servers did not matter: the load balancer, the session store and auto-scaling absorb that. The single primary database did. Everything hung on it and no standby was waiting.',
      reasons: { standby: 'There was no standby database, so one crash stopped every read and every order.', lb: 'The load balancer sent users to healthy servers. Crashing an app server was a wasted move.', stateless: 'Sessions lived outside the servers, so no cart died with them.' },
      placed: ['lb@front', 'stateless@fleet', 'autoscale@fleet', 'cdn@edge', 'breaker@recs', 'queue@pay', 'queue@mail'],
      sealed: ['queue@pay', 'queue@mail', 'lb@front'],
    },
    {
      id: 'sab2', title: 'Two locks', points: 3, keys: ['breaker', 'bulkhead', 'standby'],
      brief: 'Now they have a standby database too. One blow is not enough any more. Find the safety device, then hit what it protects from.',
      lesson: 'The circuit breaker was the only thing between a hanging helper service and all your workers. Without it, every page waits for recommendations until no worker is free.',
      reasons: { breaker: 'With the breaker gone, hanging recommendations took all workers and stopped the shop.', bulkhead: 'No bulkhead was there as a second line. Separate worker pools would have kept orders alive.', standby: 'The standby took over in a moment, so a database crash alone was harmless.' },
      placed: ['lb@front', 'stateless@fleet', 'autoscale@fleet', 'cdn@edge', 'breaker@recs', 'standby@db', 'queue@pay', 'queue@mail', 'waf@edge'],
      sealed: ['standby@db', 'lb@front', 'waf@edge'],
    },
    {
      id: 'sab3', title: 'Fortress', points: 5, keys: ['autoscale', 'appcache', 'lb'],
      brief: 'Every pattern you know stands guard here. The security team sealed what they think is important.',
      lesson: 'They guarded the famous parts and forgot elasticity. Without auto-scaling the fleet stays at two servers. Take one away and add load, and the last one drowns.',
      reasons: { autoscale: 'Without auto-scaling no server replaced the crashed one and none was added for the load.', appcache: 'The cache kept the database calm, so the weak point moved to the app fleet.', lb: 'The load balancer did its job, but it can only share out the capacity that exists.' },
      placed: ['lb@front', 'stateless@fleet', 'autoscale@fleet', 'cdn@edge', 'waf@edge', 'appcache@data', 'breaker@recs', 'standby@db', 'replica@db', 'queue@pay', 'queue@mail'],
      sealed: ['breaker@recs', 'standby@db', 'lb@front', 'waf@edge', 'queue@pay'], mix: { static: 5, read: 8, order: 2 },
    },
  ];
  CR.moves = {
    'kill:app1': { label: 'Crash App 1', cost: 1 }, 'kill:db': { label: 'Crash the primary database', cost: 1 }, 'kill:mail': { label: 'Take email down', cost: 1 },
    'kill:pay': { label: 'Take payment down', cost: 1 }, 'hang:recs': { label: 'Make recommendations hang', cost: 1 }, 'hang:pay': { label: 'Make payment hang', cost: 1 },
    'surge:3': { label: 'Send 3x real traffic', cost: 2 }, 'flood:34': { label: 'Rent a botnet', cost: 2 },
  };
  CR.stripCost = 2;
  CR.sabotageSpec = (level, chosen) => {
    const placed = new Set(level.placed.filter(k => !chosen.includes('strip:' + k)));
    const events = [], bots = chosen.some(m => m.startsWith('flood'));
    chosen.filter(m => !m.startsWith('strip')).forEach((m, i) => {
      const [what, arg] = m.split(':'), t = 5 + i * 1.5;
      if (what === 'surge') events.push({ t, do: 'surge', x: +arg, say: 'Traffic triples.', level: 'warn' });
      else if (what === 'flood') events.push(...flood(t, +arg));
      else events.push({ t, do: what, node: arg });
    });
    return CR.shop(placed, { events, bots, mix: level.mix });
  };
  CR.SABOTAGE = 26;
  CR.sabotageShare = s => { const w = s.recent.filter(r => r.t > 9); return w.length ? 100 * w.filter(r => r.ok).length / w.length : 100; };
  CR.outage = 50; // the raid wins when fewer than half of the requests are served
  CR.moveCost = m => m.startsWith('strip') ? CR.stripCost : CR.moves[m].cost;
})();
