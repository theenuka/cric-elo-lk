import * as V from './views.js';

const main = document.querySelector('main'), $ = s => document.querySelector(s);
const base = document.documentElement.dataset.base;           // set on the built site, empty in the one-page preview
const root = base || '', DIR = { player: 'players', club: 'clubs', match: 'results' };
if (base) V.setLink((k, s) => k === 'home' ? base : `${base}${DIR[k] || k}/${s ? s + '/' : ''}`);

V.setAssets(root);
const get = (f, v, opt) => fetch(`${root}data/${f}.json${v ? `?v=${encodeURIComponent(v)}` : ''}`, opt).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
const store = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };

let d, S = { fmt: 't20', kind: 'bat', club: '', n: 50, ...store.get('rankings') }, P = null, C = null, H = 't20', R = { fmt: '', n: 36 }, B = { over: 17, w: 4, hit: '6' };
if (!V.FMT[S.fmt] || !V.KIND[S.kind]) S = { fmt: 't20', kind: 'bat', club: '', n: 50 };

const where = () => {
  if (!base) { const h = location.hash.slice(1) || 'home', m = h.match(/^(player|club|match)-(.+)$/); return m ? [m[1], m[2]] : [h]; }
  const [k, s] = location.pathname.slice(new URL(base, location).pathname.length).split('/').filter(Boolean);
  const one = s && Object.keys(DIR).find(x => DIR[x] === k);
  return one ? [one, s] : [k || 'home'];
};
const width = () => Math.max(300, ($('#chart')?.clientWidth || 780) - 24);

function draw(first, keep) {
  const [k, s] = where();
  const p = k === 'player' && d.slug[s], c = k === 'club' && d.clubs.find(x => x.slug === s), m = k === 'match' && d.matches.find(x => x.id === s);
  let on = k, html, title = '';
  if (p) { const b = keep && P && p.f[P.fmt]?.[P.kind] ? P : V.best(p); P = { p, fmt: b.fmt, kind: b.kind }; html = V.player(d, p, P); on = 'rankings'; title = p.name; }
  else if (c) { html = V.club(d, c); on = 'clubs'; title = c.name; }
  else if (m) { html = V.match(d, m); on = 'results'; title = m.t.map(t => d.meta.teams[t]).join(' v '); }
  else if (k === 'rankings') { if (!keep) { S.n = 50; S.sort = ''; } html = V.rankings(d, S); title = 'Player rankings'; }
  else if (k === 'results') { if (!keep) R = { fmt: '', n: 36 }; html = V.results(d, R); title = 'Results'; }
  else if (k === 'clubs') { html = V.clubs(d); title = 'Clubs'; }
  else if (k === 'how') { html = V.how(d); title = 'Methodology'; }
  else if (k === 'compare') {
    const kept = store.get('compare') || [], bats = V.list(d, 't20', 'bat'), a = d.slug[kept[0]] || bats[0], b = d.slug[kept[1]] || bats.find(x => x !== a);
    C = { a, b, fmt: kept[2] && V.FMT[kept[2]] ? kept[2] : 't20' }; html = V.compare(d, a, b, C.fmt); title = 'Compare players';
  } else { on = 'home'; html = V.home(d, H); }
  main.innerHTML = html;
  document.querySelectorAll('.top nav a').forEach(a => a.dataset.k === on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!base) document.title = title ? `${title} | Cric Elo LK` : 'Cric Elo LK';
  if (!first) scrollTo(0, 0);
  size(); ago();
}
function size() {
  const c = $('#chart');
  if (!c) return;
  const w = width();
  if ($('#pbody')) c.innerHTML = V.chart([{ h: P.p.f[P.fmt][P.kind].h, color: '#0b4aa2', name: P.p.name }], d.meta.teams, w);
  else if ($('#duel')) $('#duel').innerHTML = V.duel(d, C.a, C.b, C.fmt, w);
}
const press = (g, b) => g.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
const ranks = () => { $('#ranks').innerHTML = V.table(d, S); $('#cover').textContent = V.cover(d, S.fmt); store.set('rankings', { fmt: S.fmt, kind: S.kind, club: S.club }); };
const pair = () => store.set('compare', [C.a.slug, C.b.slug, C.fmt]);

main.addEventListener('click', ev => {
  if (!d) return;                                              // data still on its way; plain links keep working
  const w = ev.target.closest('[data-with]'), go = ev.target.closest('[data-go]');
  if (w) { const kind = P.kind === 'field' ? 'bat' : P.kind; store.set('compare', [w.dataset.with, (V.list(d, P.fmt, kind).find(x => x !== P.p) || d.players.find(x => x !== P.p)).slug, P.fmt]); }
  if (go) { const [fmt, kind] = go.dataset.go.split(','); S = { ...S, fmt, kind, club: '' }; store.set('rankings', S); }
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.id === 'more') { S.n += 50; return ranks(); }
  if (b.id === 'older') { R.n += 36; $('#results').innerHTML = V.resultList(d, R); return; }
  if (b.dataset.sort) { S.sort = b.dataset.sort === 'Rating' ? '' : b.dataset.sort; ranks(); return main.querySelector(`[data-sort="${b.dataset.sort}"]`)?.focus(); }
  const g = b.closest('.tabs'), { fmt, kind, home } = b.dataset;
  if (!g) return;
  if ('res' in b.dataset) { R = { fmt: b.dataset.res, n: 36 }; press(g, b); $('#results').innerHTML = V.resultList(d, R); }
  else if (home) { H = home; press(g, b); $('#tops').innerHTML = V.tops(d, H); $('#cover').textContent = V.cover(d, H); }
  else if ($('#ranks')) { S = { ...S, ...(fmt && { fmt }), ...(kind && { kind }), n: 50, sort: '' }; press(g, b); ranks(); }
  else if ($('#pbody')) {
    const f = fmt || P.fmt, k = kind || P.kind, y = scrollY;
    P.fmt = f; P.kind = P.p.f[f][k] ? k : Object.keys(P.p.f[f]).find(x => x !== 'all');
    main.innerHTML = V.player(d, P.p, P); size(); scrollTo(0, y);
    main.querySelector(`[data-${fmt ? 'fmt' : 'kind'}="${fmt || kind}"]`)?.focus({ preventScroll: true });
  } else if ($('#duel')) { C.fmt = fmt; pair(); press(g, b); $('#duel').innerHTML = V.duel(d, C.a, C.b, fmt, width()); }
});
main.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'club-pick') { S.club = t.value; S.n = 50; ranks(); }
  if (['ov', 'wk', 'hit'].includes(t.id)) { B = { over: +$('#ov').value, w: +$('#wk').value, hit: $('#hit').value }; $('#ball').innerHTML = V.ballOut(d, B); }
});
main.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id !== 'pa' && t.id !== 'pb') return;
  const p = d.players.find(x => x.name.toLowerCase() === t.value.trim().toLowerCase());
  if (p) { C[t.id === 'pa' ? 'a' : 'b'] = p; pair(); main.innerHTML = V.compare(d, C.a, C.b, C.fmt); size(); }
});
main.addEventListener('focusin', ev => { if (/^p[ab]$/.test(ev.target.id)) ev.target.select(); });

// Chart readout: nearest innings to the pointer.
const read = ev => {
  const svg = ev.target.closest?.('.chart'), tip = $('.tip');
  if (!svg || !tip) { if (tip) tip.hidden = true; $('.cross')?.setAttribute('d', ''); return; }
  const r = svg.getBoundingClientRect(), k = svg.viewBox.baseVal.width / r.width, x = (ev.clientX - r.left) * k, y = (ev.clientY - r.top) * k;
  let near, best = 1e9;
  svg.querySelectorAll('.pt').forEach(c => { const q = Math.abs(c.cx.baseVal.value - x) * 3 + Math.abs(c.cy.baseVal.value - y); if (q < best) { best = q; near = c; } });
  const cx = near.cx.baseVal.value, cy = near.cy.baseVal.value, [when, what, val] = near.dataset.t.split('|');
  svg.querySelector('.cross').setAttribute('d', `M${cx} 14V${svg.viewBox.baseVal.height - 30}`);
  tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: val }), what, document.createElement('br'), when);
  tip.hidden = false;
  const left = cx / k + 12 + 14, box = $('#chart').clientWidth;
  tip.style.left = `${left + tip.offsetWidth > box - 6 ? cx / k + 12 - 14 - tip.offsetWidth : left}px`; tip.style.top = `${Math.max(6, cy / k - 10)}px`;
};
main.addEventListener('pointermove', read);
main.addEventListener('pointerdown', read);

const q = $('#q'), hits = $('#hits');
let on = -1;
const close = () => { hits.hidden = true; q.setAttribute('aria-expanded', 'false'); on = -1; };
q.addEventListener('input', () => {
  const t = q.value.trim().toLowerCase();
  if (!d || t.length < 2) return close();
  const r = d.players.filter(p => `${p.name} ${p.alt || ''}`.toLowerCase().includes(t) || p.club.toLowerCase().includes(t)).sort((a, b) => (V.best(b)?.x.p || 0) - (V.best(a)?.x.p || 0)).slice(0, 7);
  hits.innerHTML = r.length ? r.map(p => `<li>${V.player_(p)}</li>`).join('') : '<li><p>No players or clubs match.</p></li>';
  hits.hidden = false; q.setAttribute('aria-expanded', 'true'); on = -1;
});
q.addEventListener('keydown', ev => {
  const li = [...hits.children];
  if (ev.key === 'Escape') close();
  if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && li.length) { ev.preventDefault(); on = (on + (ev.key === 'ArrowDown' ? 1 : -1) + li.length) % li.length; li.forEach((x, i) => x.classList.toggle('on', i === on)); }
  if (ev.key === 'Enter' && !hits.hidden) li[Math.max(on, 0)]?.querySelector('a')?.click();
});
hits.addEventListener('click', () => { q.value = ''; close(); });
document.addEventListener('click', ev => { if (!ev.target.closest('.find')) close(); });

// Keep an open page current: look for new numbers every five minutes and when the tab comes back.
function ago() {
  const t = $('#built');
  if (!t) return;
  const m = Math.max(0, Math.round((Date.now() - Date.parse(t.dateTime)) / 60000)), say = (n, w) => `Updated ${n} ${w}${n === 1 ? '' : 's'} ago`;
  t.title = new Date(t.dateTime).toLocaleString();
  t.textContent = m < 2 ? 'Updated just now' : m < 60 ? say(m, 'minute') : m < 2880 ? say(Math.round(m / 60), 'hour') : say(Math.round(m / 1440), 'day');
}
// The newest summary, then the big files that go with it. Their address changes with every update,
// so the browser never pairs new numbers with old ones.
const newest = () => get('site', '', { cache: 'no-cache' });
const rest = s => Promise.all(['players', 'duels', 'matches'].map(f => get(f, s.meta.built))).then(a => V.prepare(s, ...a));
// The site itself has changed since this page was loaded: fetch the page again, once.
const stale = s => {
  const app = document.documentElement.dataset.app;
  let tried; try { tried = sessionStorage.getItem('app'); sessionStorage.setItem('app', s.app); } catch { return false; }
  if (!app || !s.app || s.app === app || tried === s.app) return false;
  fetch(location.href, { cache: 'reload' }).then(() => location.reload());
  return true;
};
let busy = false, looked = Date.now();
async function refresh() {
  if (!d || busy || document.hidden) return;
  busy = true; looked = Date.now();
  try {
    const s = await newest();
    const typing = document.activeElement?.matches('input,select') && document.activeElement.value;
    if (!typing && !stale(s) && s.meta.built !== d.meta.built) {
      const fresh = await rest(s), y = scrollY;
      // The files are published one after another; wait for the next look if they do not belong together.
      if (fresh.matches[0]?.d === s.meta.last) {
        d = fresh; draw(true, true); scrollTo(0, y);
        const n = $('#note'); n.textContent = 'Ratings updated'; n.hidden = false; setTimeout(() => { n.hidden = true; }, 6000);
      }
    }
  } catch { /* offline: try again next time */ }
  busy = false; ago();
}
setInterval(refresh, 5 * 60000);
setInterval(ago, 60000);
document.addEventListener('visibilitychange', () => { if (Date.now() - looked > 60000) refresh(); });

let lastW = innerWidth;
addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; size(); } });

newest().then(s => stale(s) ? new Promise(() => {}) : rest(s)).then(a => {
  d = a;
  if (!base) addEventListener('hashchange', () => draw());
  draw(true);
}).catch(err => { console.error('Ratings data did not load', err); if (!base) main.innerHTML = '<div class="wrap"><div class="title"><h1>Ratings could not be loaded</h1><p>Check your connection and reload the page.</p></div></div>'; });
