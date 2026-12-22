// Pages, router and header.
(() => {
  const h = CR.h, P = CR.progress, main = document.getElementById('main');
  let leave = [];
  CR.onLeave = fn => leave.push(fn);

  const SHORT = { lb: 'Load balancer', cdn: 'CDN', waf: 'WAF', stateless: 'Session store', autoscale: 'Auto-scaling', breaker: 'Breaker', bulkhead: 'Bulkhead', queue: 'Queue', appcache: 'App cache', replica: 'Replica', standby: 'Standby' };
  CR.shortName = id => SHORT[id];
  CR.caseName = pid => `file ${CR.patterns.findIndex(p => p.id === pid) + 1}`;
  const find = (list, id) => list.find(l => l.id === id);
  const KINDS = [
    { name: 'Survive Black Friday', list: () => CR.friday.map(l => l.id), text: 'Waves of customers, crashes and attacks. Spend a small budget on patterns, put them in the right place, and see if the shop stays open.' },
    { name: 'Outage Detective', list: () => CR.campaign.flatMap(m => m.games).filter(g => g.startsWith('det:')), text: 'Something is broken and the clock runs. Read logs, pin the evidence, and repair the system before the contract is lost.' },
    { name: 'Pipeline Puzzle', list: () => CR.puzzles.map(l => l.id), text: 'Wire queues, topics and undo steps on a board, so every message arrives and nobody pays twice.' },
    { name: 'Saboteur', list: () => CR.sabotage.map(l => l.id), text: 'Change sides. Take a well-built system down with a few moves. It only works if you know what holds it together.' },
  ];
  const level = id => find(CR.friday, id) || find(CR.puzzles, id) || find(CR.sabotage, id);
  CR.gameName = id => id.startsWith('det:') ? `Detective, ${CR.caseName(id.slice(4))}` : level(id).title;
  const kindOf = id => KINDS[id.startsWith('det:') ? 1 : find(CR.friday, id) ? 0 : find(CR.puzzles, id) ? 2 : 3].name;

  const gameButton = g => P.gameOpen(g)
    ? h('a.gamelink', { href: '#/play/' + g }, h('span', h('b', CR.gameName(g)), h('small', kindOf(g))), CR.stars(P.stars(g)))
    : h('span.gamelink.locked', h('span', h('b', CR.gameName(g)), h('small', kindOf(g))), h('small', 'locked'));

  // ---- pages ----
  let chosen = null;
  const campaign = () => {
    const now = P.current(), i = chosen ?? now, m = CR.campaign[i], due = P.due(), open = P.missionOpen(i);
    main.append(h('div.campaign',
      h('header.hero', h('h1', 'Keep the system running'), h('p.lead', 'Twelve sectors, 34 patterns from the Solutions Architect’s Handbook. In each sector you break rules in the lab, then prove in a game that you remember them.')),
      due.length > 0 && h('section.recall', h('div', h('h2', due.length === 1 ? 'One pattern is fading' : `${due.length} patterns are fading`), h('p', due.slice(0, 4).map(d => CR.pattern[d].name).join(', ') + (due.length > 4 ? ' and more.' : '.'))), h('button.btn.primary', { type: 'button', onclick: recall }, 'Start a recall shift')),
      h('div.map',
        h('ol.stations', CR.campaign.map((x, j) => {
          const st = P.missionDone(j) ? 'done' : P.missionOpen(j) ? 'open' : 'shut';
          return h('li.' + st + (j === i ? '.sel' : ''), h('button', { type: 'button', 'aria-pressed': String(j === i), onclick: () => { chosen = j; CR.route(); } }, h('span.bulb'), h('b', `${j + 1}. ${x.title}`), h('small', st === 'done' ? 'secured' : st === 'shut' ? 'no power yet' : `${x.patterns.filter(P.studied).length} of ${x.patterns.length} studied`)));
        })),
        h('section.panel.mission', h('p.kicker', `Sector ${i + 1}`), h('h2', m.title), h('p.lead', m.note),
          h('h3', 'Study in the lab'), m.patterns.map(p => open ? h('a.studylink', { href: '#/lab/' + p }, h('i.pip' + (P.studied(p) ? '.on' : '')), h('span', h('b', CR.pattern[p].name), h('small', P.studied(p) ? 'studied' : CR.pattern[p].purpose))) : h('span.studylink.locked', h('i.pip'), h('span', h('b', CR.pattern[p].name)))),
          h('h3', 'Then prove it'), m.games.map(gameButton),
          !open && h('p.hint', `Secure sector ${i} first.`), open && !m.patterns.every(P.studied) && h('p.hint', 'The games open when you have studied every pattern of this sector.')))));
  };

  // Picks a game that exercises a fading pattern: a level you already won, or a detective case.
  const recall = () => {
    const pid = P.due()[0];
    if (!pid) return;
    const won = [...CR.friday, ...CR.sabotage, ...CR.puzzles].filter(l => l.keys.includes(pid) && P.stars(l.id));
    const options = ['det:' + pid, 'det:' + pid, ...won.map(l => l.id)];
    location.hash = '#/play/' + options[Math.floor(Math.random() * options.length)];
  };

  const games = () => main.append(h('div.page', h('h1', 'Games'), h('p.lead', 'Levels open along the campaign. You can replay everything you have reached.'), h('div.cabinets', KINDS.map((k, j) => h('section.panel', h('h2', k.name), h('p', k.text), k.list().map(gameButton),
    j === 1 && (() => { const seen = CR.patterns.filter(p => P.studied(p.id)); return seen.length > 0 && h('button.btn', { type: 'button', onclick: () => { location.hash = '#/play/det:' + seen[Math.floor(Math.random() * seen.length)].id; } }, 'Random case from what you studied'); })())))));

  const mastery = () => {
    const word = ['not seen', 'seen', 'recalled', 'steady', 'strong', 'mastered'];
    main.append(h('div.page', h('h1', 'Mastery'), h('p.lead', 'Each lamp row shows how well you remember a pattern. It rises when you recall the pattern after a pause and falls when you miss it. Fading patterns come back in recall shifts.'),
      h('div.tablewrap', h('table', h('thead', h('tr', ['Pattern', 'Mastery', 'Next recall', 'Chapter'].map(t => h('th', { scope: 'col' }, t)))), h('tbody', CR.patterns.map(p => {
        const m = P.get(p.id), days = Math.ceil((m.due - Date.now()) / 864e5);
        return h('tr', h('th', { scope: 'row' }, P.patternOpen(p.id) ? h('a', { href: '#/lab/' + p.id }, p.name) : p.name), h('td', h('span.lamps', [1, 2, 3, 4, 5].map(k => h('i.pip' + (m.lv >= k ? '.on' : '')))), ' ' + word[m.lv]), h('td', m.due === Infinity ? '–' : days <= 0 ? 'now' : days === 1 ? 'tomorrow' : `in ${days} days`), h('td', String(p.ch)));
      }))))));
  };

  const locked = text => main.append(h('div.page', h('h1', 'No power here yet'), h('p.lead', text), h('a.btn.primary', { href: '#/' }, 'Back to the campaign')));
  const play = id => {
    const pid = id.startsWith('det:') && id.slice(4);
    if (pid ? !CR.pattern[pid] : !level(id)) return locked('This game does not exist.');
    if (!P.gameOpen(id) && !(pid && P.studied(pid))) return locked('Study the patterns of this sector in the lab first.');
    if (pid) return CR.playDetective(main, pid);
    (find(CR.friday, id) ? CR.playFriday : find(CR.puzzles, id) ? CR.playPuzzle : CR.playSaboteur)(main, level(id));
  };

  CR.route = () => {
    leave.splice(0).forEach(fn => fn());
    main.replaceChildren();
    const [, page = '', arg] = location.hash.split('/');
    if (page === 'lab') { const id = arg && CR.pattern[arg] ? arg : CR.campaign[P.current()].patterns.find(p => !P.studied(p)) || CR.campaign[P.current()].patterns[0]; if (P.patternOpen(id)) CR.lab(main, id); else locked('Secure the earlier sectors first.'); } else if (page === 'play') play(decodeURIComponent(arg || ''));
    else if (page === 'games') games();
    else if (page === 'mastery') mastery();
    else campaign();
    CR.refresh();
  };
  CR.refresh = () => {
    const page = location.hash.split('/')[1] || '';
    document.querySelectorAll('.top nav a').forEach(a => { const on = a.dataset.page === (page === 'play' ? 'games' : page); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const due = P.due().length;
    document.getElementById('due').textContent = due ? `${due} fading` : '';
  };
  CR.toast = (text, link) => {
    const t = h('div.toast', { role: 'status' }, h('span', text), link && h('a', { href: link[1], onclick: () => t.remove() }, link[0]));
    document.querySelectorAll('.toast').forEach(x => x.remove());
    document.body.append(t);
    CR.onLeave(() => t.remove());
  };
  window.addEventListener('hashchange', () => { chosen = null; CR.route(); window.scrollTo(0, 0); });
  CR.route();
})();
