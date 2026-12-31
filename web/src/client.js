import * as V from './views.js';

const main = document.querySelector('main'), $ = s => document.querySelector(s);
const base = document.documentElement.dataset.base;           // set on the built site, empty in the one-page preview
const root = base || '', DIR = { player: 'players', club: 'clubs', match: 'results' };
if (base) V.setLink((k, s) => k === 'home' ? base : `${base}${DIR[k] || k}/${s ? s + '/' : ''}`);

V.setAssets(root);
const get = (f, v, opt) => fetch(`${root}data/${f}.json${v ? `?v=${encodeURIComponent(v)}` : ''}`, opt).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
const store = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };

let d, S = { fmt: 't20', kind: 'bat', club: '', n: 50, ...store.get('rankings') }, P = null, C = null, H = 't20', R = { fmt: '', club: '', n: 36 }, T = { fmt: 't20', yr: '12' }, B = { over: 17, w: 4, hit: '6' };
if (!V.FMT[S.fmt] || !V.KIND[S.kind]) S = { fmt: 't20', kind: 'bat', club: '', n: 50 };

const where = () => {
  if (!base) { const h = location.hash.slice(1) || 'home', m = h.match(/^(player|club|match)-(.+)$/); return m ? [m[1], m[2]] : [h]; }
  const [k, s] = location.pathname.slice(new URL(base, location).pathname.length).split('/').filter(Boolean);
  const one = s && Object.keys(DIR).find(x => DIR[x] === k);
  return one ? [one, s] : [k || 'home'];
};
// Filters live in the address, so a view can be linked to or shared.
const asked = () => Object.fromEntries(new URLSearchParams(location.search));
const tell = o => { if (!base) return; const q = new URLSearchParams(Object.entries(o).filter(x => x[1])); history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '')); };
const clubOf = s => d.clubs.find(c => c.slug === s)?.name || '';
const slugOf = n => d.clubs.find(c => c.name === n)?.slug || '';
const width = () => Math.max(300, ($('#chart')?.clientWidth || 780) - 24);

function draw(first, keep) {
  const [k, s] = where();
  const p = k === 'player' && d.slug[s], c = k === 'club' && d.clubs.find(x => x.slug === s), m = k === 'match' && d.matches.find(x => x.id === s);
  let on = k, html, title = '';
  if (p) { const b = keep && P && p.f[P.fmt]?.[P.kind] ? P : V.best(p); P = { p, fmt: b.fmt, kind: b.kind }; html = V.player(d, p, P); on = 'rankings'; title = p.name; }
  else if (c) { html = V.club(d, c); on = 'clubs'; title = c.name; }
  else if (m) { html = V.match(d, m); on = 'results'; title = m.t.map(t => d.meta.teams[t]).join(' v '); }
  else if (k === 'rankings') { if (!keep) { const q = asked(); S.n = 50; S.sort = ''; if (V.FMT[q.format] && V.KIND[q.type]) S = { ...S, fmt: q.format, kind: q.type, club: clubOf(q.club) }; } html = V.rankings(d, S); title = 'Player rankings'; }
  else if (k === 'results') { if (!keep) { const q = asked(); R = { fmt: V.FMT[q.format] ? q.format : '', club: clubOf(q.club), n: 36 }; } html = V.results(d, R); title = 'Results'; }
  else if (k === 'stats') { if (!keep) { const q = asked(), f = V.FMT[q.format] ? q.format : 't20'; T = { fmt: f, yr: ['all', ...V.seasons(d, f)].includes(q.season) ? q.season : '12' }; } html = V.stats(d, T); title = 'Stats'; }
  else if (k === 'clubs') { html = V.clubs(d); title = 'Clubs'; }
  else if (k === 'how') { html = V.how(d); title = 'How ratings work'; }
  else if (k === 'privacy') { html = V.privacy(); title = 'Privacy'; }
  else if (k === 'compare') {
    const q = asked(), kept = q.a ? [q.a, q.b, q.format] : store.get('compare') || [], bats = V.list(d, 't20', 'bat'), a = d.slug[kept[0]] || bats[0], b = d.slug[kept[1]] || bats.find(x => x !== a);
    C = { a, b, fmt: kept[2] && V.FMT[kept[2]] ? kept[2] : 't20' }; html = V.compare(d, a, b, C.fmt); title = 'Compare players';
  } else { on = 'home'; html = V.home(d, H); }
  main.innerHTML = html;
  document.querySelectorAll('.top nav a, .dock a').forEach(a => a.dataset.k === on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!base) document.title = title ? `${title} | Cric Elo LK` : 'Cric Elo LK';
  if (p && !keep) store.set('seen', [p.slug, ...(store.get('seen') || []).filter(x => x !== p.slug)].slice(0, 5));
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
const ranks = () => { $('#ranks').innerHTML = V.table(d, S); $('#cover').textContent = V.cover(d, S.fmt); store.set('rankings', { fmt: S.fmt, kind: S.kind, club: S.club }); tell({ format: S.fmt, type: S.kind, club: slugOf(S.club) }); };
const pair = () => { store.set('compare', [C.a.slug, C.b.slug, C.fmt]); tell({ a: C.a.slug, b: C.b.slug, format: C.fmt }); };
const found = () => { $('#results').innerHTML = V.resultList(d, R); tell({ format: R.fmt, club: slugOf(R.club) }); };
const stat = () => { $('#stats').innerHTML = V.statList(d, T); tell({ format: T.fmt, season: T.yr === '12' ? '' : T.yr }); };
// Changing a filter from far down a list starts the new list at its top.
const upTo = el => { const y = el.getBoundingClientRect().top + scrollY - ($('.stick')?.offsetHeight || 0) - ($('.top').offsetHeight || 0); if (scrollY > y) scrollTo(0, y); };
const say = t => { const n = $('#note'); n.textContent = t; n.hidden = false; clearTimeout(say.t); say.t = setTimeout(() => { n.hidden = true; }, 3500); };
async function send() {
  if (C && $('#duel')) pair();
  const url = location.href, title = document.title;
  try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title, url }); else { await navigator.clipboard.writeText(url); say('Link copied'); } } catch (err) { if (err.name !== 'AbortError') say('Copy the address from the browser bar to share this page'); }
}

main.addEventListener('click', ev => {
  if (!d) return;                                              // data still on its way; plain links keep working
  const w = ev.target.closest('[data-with]'), go = !base && ev.target.closest('a.more');
  if (w) { const kind = P.kind === 'field' ? 'bat' : P.kind; store.set('compare', [w.dataset.with, (V.list(d, P.fmt, kind).find(x => x !== P.p) || d.players.find(x => x !== P.p)).slug, P.fmt]); }
  if (go) { const m = go.getAttribute('href').match(/format=(\w+)&type=(\w+)/); if (m) S = { ...S, fmt: m[1], kind: m[2], club: '' }; }
  const b = ev.target.closest('button');
  if (!b) return;
  if ('share' in b.dataset) return send();
  if (b.id === 'more') { S.n += 50; return ranks(); }
  if (b.id === 'older') { R.n += 36; $('#results').innerHTML = V.resultList(d, R); return; }
  if (b.dataset.sort) { S.sort = b.dataset.sort === 'Rating' ? '' : b.dataset.sort; ranks(); return main.querySelector(`[data-sort="${b.dataset.sort}"]`)?.focus(); }
  const g = b.closest('.tabs, .mx'), { fmt, kind, home, sfmt } = b.dataset;
  if (!g) return;
  if ('res' in b.dataset) { R = { ...R, fmt: b.dataset.res, n: 36 }; press(g, b); found(); upTo($('#results')); }
  else if (sfmt) { T.fmt = sfmt; if (!['12', 'all', ...V.seasons(d, sfmt)].includes(T.yr)) T.yr = '12'; main.innerHTML = V.stats(d, T); stat(); main.querySelector(`[data-sfmt="${sfmt}"]`).focus({ preventScroll: true }); upTo($('#stats')); }
  else if (home) { H = home; press(g, b); $('#ones').innerHTML = V.ones(d, H); $('#ones').classList.add('turn'); $('#tops').innerHTML = V.tops(d, H); $('#cover').textContent = V.cover(d, H); }
  else if ($('#ranks')) { S = { ...S, ...(fmt && { fmt }), ...(kind && { kind }), n: 50, sort: '' }; press(g, b); ranks(); $('#ranks').classList.add('turn'); upTo($('#ranks')); }
  else if ($('#pbody')) {
    const y = scrollY;
    P.fmt = fmt; P.kind = kind;
    main.innerHTML = V.player(d, P.p, P); size(); scrollTo(0, y);
    main.querySelector('.now').classList.add('turn');
    main.querySelector('.mx [aria-pressed=true]')?.focus({ preventScroll: true });
  } else if ($('#duel')) { C.fmt = fmt; pair(); press(g, b); $('#duel').innerHTML = V.duel(d, C.a, C.b, fmt, width()); }
});
main.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'club-pick') { S.club = t.value; S.n = 50; ranks(); upTo($('#ranks')); }
  if (t.id === 'res-club') { R = { ...R, club: t.value, n: 36 }; found(); upTo($('#results')); }
  if (t.id === 'season') { T.yr = t.value; stat(); upTo($('#stats')); }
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
const row = p => { const b = V.best(p); return `<li>${V.player_(p)}<strong>${b ? b.x.p : ''}</strong></li>`; };
const look = () => {
  if (!d) return;
  const t = q.value.trim().toLowerCase();
  let html;
  if (t.length < 2) {                                          // nothing typed yet: offer somewhere to go
    const seen = (store.get('seen') || []).map(s => d.slug[s]).filter(Boolean);
    html = `<li class="cap">${seen.length ? 'Recently viewed' : 'Top rated in T20'}</li>${(seen.length ? seen : V.list(d, 't20', 'bat').slice(0, 5)).map(row).join('')}`;
  } else {
    const cs = d.clubs.filter(c => `${c.name} ${c.short}`.toLowerCase().includes(t)).slice(0, 3);
    const start = p => p.name.toLowerCase().split(/\s+/).some(w => w.startsWith(t)) ? 1 : 0;
    const r = d.players.filter(p => `${p.name} ${p.alt || ''}`.toLowerCase().includes(t)).sort((a, b) => start(b) - start(a) || (V.best(b)?.x.p || 0) - (V.best(a)?.x.p || 0)).slice(0, 7);
    html = cs.map(c => `<li><a class="pl" href="${V.href('club', c.slug)}"><i class="dot" style="--c:${V.e(c.main)}"></i><span><b>${V.e(c.name)}</b></span></a></li>`).join('') + r.map(row).join('') || '<li class="cap">No players or clubs match.</li>';
  }
  hits.innerHTML = html; hits.hidden = false; q.setAttribute('aria-expanded', 'true'); on = -1;
};
q.addEventListener('input', look);
q.addEventListener('focus', look);
const bar = $('.top'), seek = $('#seek');
const open = v => { bar.classList.toggle('seeking', v); seek.setAttribute('aria-expanded', v); seek.setAttribute('aria-label', v ? 'Close search' : 'Search'); if (v) q.focus(); else { q.value = ''; close(); } };
seek.addEventListener('click', () => open(!bar.classList.contains('seeking')));
document.addEventListener('keydown', ev => { if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { ev.preventDefault(); open(true); } });
q.addEventListener('keydown', ev => {
  const li = [...hits.children].filter(x => x.querySelector('a'));
  if (ev.key === 'Escape') { open(false); q.blur(); }
  if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && li.length) { ev.preventDefault(); on = (on + (ev.key === 'ArrowDown' ? 1 : -1) + li.length) % li.length; li.forEach((x, i) => x.classList.toggle('on', i === on)); }
  if (ev.key === 'Enter' && !hits.hidden) li[Math.max(on, 0)]?.querySelector('a')?.click();
});
hits.addEventListener('click', ev => { if (ev.target.closest('a')) open(false); });
document.addEventListener('click', ev => { if (!ev.target.closest('.find, #seek')) close(); });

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
        say('Ratings updated');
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
}).catch(err => { console.error('Ratings data did not load', err); if (!base) main.innerHTML = '<section class="hero"><div class="wrap"><div class="ht"><h1>Ratings could not be loaded</h1><p>Check your connection and reload the page.</p></div></div></section>'; });
