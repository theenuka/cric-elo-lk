// Every page as a plain function: data in, HTML text out.
// The build uses these to write static pages; the browser uses them for tabs, sorting and compare.

export const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let link = (kind, slug) => '#' + (slug ? `${kind}-${slug}` : kind);
export const setLink = f => { link = f; };
let assets = '';
export const setAssets = b => { assets = b; };
export const href = (k, s) => link(k, s);

export const FMT = { t20: 'T20', od: 'List A', fc: 'First-class' };
export const KIND = { bat: 'Batting', bowl: 'Bowling', all: 'All-rounders', field: 'Fielding' };
const ROLES = { bat: 'Batter', bowl: 'Bowler', all: 'All-rounder', none: 'Yet to bat or bowl' };
const role = p => p.role === 'none' ? ROLES.none : p.wk ? 'Wicketkeeper-batter' : ROLES[p.role];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mon = d => MONTHS.at(+d.slice(5, 7) - 1);
export const day = d => `${+d.slice(8, 10)} ${mon(d)} ${d.slice(0, 4)}`;
const short = d => `${+d.slice(8, 10)} ${mon(d)}`;
const dy = d => `<span class="nw">${+d.slice(8, 10)} ${mon(d)} ${d.slice(2, 4)}</span>`;
// Full name where there is room, initial and surname where there is not.
const nm = p => { const w = p.name.split(/\s+/), s = p.name.length < 13 || /^[A-Z]{1,6}$/.test(w[0]) ? p.name : /^(al|ul|ur)$/i.test(w[1]) ? w[0] : `${w[0][0]}. ${w.slice(1).join(' ')}`; return `<span class="fn">${e(p.name)}</span><span class="sn">${e(s)}</span>`; };
const num = n => Number(n).toLocaleString('en-US');
const fix = (a, b, k = 1, dp = 2) => b ? (a / b * k).toFixed(dp) : '–';
const ov = b => b % 6 ? `${Math.floor(b / 6)}.${b % 6}` : `${b / 6}`;

// Colombo time in the page as built; the browser turns it into "3 hours ago".
export const updated = d => `<time id="built" datetime="${e(d.meta.built)}">Updated ${new Date(d.meta.built).toLocaleString('en-GB', { timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>`;

export function prepare(site, players, duels, matches) {
  const by = Object.fromEntries(players.map(p => [p.id, p]));
  const slug = Object.fromEntries(players.map(p => [p.slug, p]));
  const club = Object.fromEntries([...(site.league || []), ...site.clubs].map(c => [c.name, c]));
  // Played but not rated yet, newest first, in with the matches we have every ball of.
  const feed = [...(site.waiting || []), ...matches].sort((a, b) => (b.to || b.d).localeCompare(a.to || a.d));
  for (const p of players) p.c = club[p.club] || { name: p.club || 'Unattached', slug: '', short: '', main: '#5b6470' };
  return { ...site, club, by, slug, players, duels, matches, feed };
}

// Clubs that have played in the last 12 months.
const active = d => d.clubs.filter(c => c.w + c.l + c.d);

export const list = (d, fmt, kind, clubName = '') => d.players.filter(p => p.f[fmt]?.[kind]?.rk && (!clubName || p.club === clubName)).sort((a, b) => a.f[fmt][kind].rk - b.f[fmt][kind].rk);

// The format and discipline a player is best known for.
export function best(p) {
  let top = null;
  for (const [fmt, f] of Object.entries(p.f)) for (const kind of ['bat', 'bowl']) {
    const x = f[kind];
    if (x && (!top || (!!x.rk > !!top.x.rk) || (!!x.rk === !!top.x.rk && x.p > top.x.p))) top = { fmt, kind, x };
  }
  // In the side but never batted or bowled: only fielding is known.
  if (!top) for (const [fmt, f] of Object.entries(p.f)) if (f.field && (!top || f.field.p > top.x.p)) top = { fmt, kind: 'field', x: f.field };
  return top;
}

/* ---------- shared pieces ---------- */

const initials = n => { const w = n.replace(/\b(de|al|ur|ul)\b/gi, '').split(/\s+/).filter(Boolean); return (w[0][0] + (w.length > 1 ? w.at(-1)[0] : '')).toUpperCase(); };
export const photo = (p, cls = '') => p.photo
  ? `<span class="ph pic ${cls}"><img src="${e(assets + p.photo.file.replace(/^\//, ''))}" alt="" loading="lazy"></span>`
  : `<span class="ph ${cls}" aria-hidden="true" style="--c:${e(p.c.main)}">${e(initials(p.name))}</span>`;

const dot = c => `<i class="dot" style="--c:${e(c.main)}"></i>`;
// A rating as number plates, the way a ground's scoreboard shows it.
export const nums = (n, cls = '') => `<span class="nums ${cls}" role="img" aria-label="${n}">${[...String(n)].map(c => `<i>${c}</i>`).join('')}</span>`;
// The band every page opens with.
const head = (title, sub = '', extra = '', cls = '') => `<section class="hero ${cls}"><div class="wrap"><div class="ht"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${extra}</div></section>`;
const share = '<button type="button" class="btn" data-share>Share</button>';
const form5 = (c, h) => `<small>${dot(c)}<span class="fn">${e(c.nick || c.name)}</span><span class="sn">${e(c.short || c.name)}<i>${h}</i></span></small>`;
const clubTag = c => `<small>${dot(c)}<span class="fn">${e(c.name)}</span><span class="sn">${e(c.short || c.name)}</span></small>`;
export const player_ = (p, sub) => `<a class="pl" href="${href('player', p.slug)}">${photo(p)}<span><b>${nm(p)}</b>${sub ?? clubTag(p.c)}</span></a>`;
const name = p => `<a href="${href('player', p.slug)}">${nm(p)}</a>`;

export const shift = x => {
  if (!x.pr) return '<span class="sh" title="New entry">New</span>';
  const k = x.pr - x.rk;
  return k ? `<span class="sh ${k > 0 ? 'up' : 'dn'}" aria-label="${k > 0 ? 'Up' : 'Down'} ${Math.abs(k)}"><svg viewBox="0 0 8 6" aria-hidden="true"><path d="${k > 0 ? 'M4 0l4 6H0Z' : 'M4 6 0 0h8Z'}"/></svg>${Math.abs(k)}</span>` : '<span class="sh" aria-label="No change">–</span>';
};
const signed = k => `<span class="${k > 0 ? 'up' : k < 0 ? 'dn' : 'eq'}">${k > 0 ? '+' : k < 0 ? '−' : ''}${Math.abs(k)}</span>`;

export const tabs = (key, items, on, label) => `<div class="tabs" role="group" aria-label="${label}">${Object.entries(items).map(([k, v]) => `<button type="button" data-${key}="${k}" aria-pressed="${k === on}">${v}</button>`).join('')}</div>`;
const pick = (id, label, opts, on) => `<label class="sel" for="${id}">${label}<select id="${id}">${opts.map(([v, t]) => `<option value="${e(v)}"${v === on ? ' selected' : ''}>${e(t)}</option>`).join('')}</select></label>`;

// cols: [label, cell, class, title]
const grid = (cols, rows, cls = '') => `<div class="scroll"><table class="${cls}"><thead><tr>${cols.map(c => `<th scope="col" class="${c[2] || ''}"${c[3] ? ` title="${c[3]}"` : ''}>${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${cols.map(c => `<td class="${c[2] || ''}">${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const panel = (title, body, extra = '', cls = '') => `<section class="panel ${cls}"><header><h2>${title}</h2>${extra}</header>${body}</section>`;

/* ---------- home ---------- */

const NOUN = { bat: 'batter', bowl: 'bowler', all: 'all-rounder', field: 'fielder' };
export const ones = (d, fmt) => Object.keys(KIND).map(k => { const p = list(d, fmt, k)[0];
  return p ? `<a href="${href('player', p.slug)}"><small>No. 1 ${NOUN[k]}</small>${nums(p.f[fmt][k].p)}<b>${e(p.name)}</b><span>${dot(p.c)}${e(p.c.nick || p.c.name)}</span></a>` : ''; }).join('');
function topTen(d, fmt, kind) {
  const rows = list(d, fmt, kind).slice(0, 10), x = p => p.f[fmt][kind];
  if (!rows.length) return '';
  return panel(KIND[kind], `<ol class="ten">${rows.map(p => `<li${x(p).rk === 1 ? ' class="n1"' : ''}><span class="rk">${x(p).rk}</span>${kind === 'all' ? '' : shift(x(p))}${name(p)}<small>${dot(p.c)}${e(p.c.short)}</small><strong>${x(p).p}</strong></li>`).join('')}</ol>`, `<a class="more" href="${href('rankings')}?format=${fmt}&amp;type=${kind}">Full table</a>`);
}
const leadRow = (d, fmt) => { const s = { fmt, yr: '12' }; return `<section class="season"><header><h2>${FMT[fmt]} leaders, last 12 months</h2><a class="more" href="${href('stats')}?format=${fmt}">All stats</a></header><div class="lead4">${['runs', 'wkts', 'sixes', 'econ'].map(k => { const [r] = leadersOf(d, s, k); if (!r) return ''; return `<a href="${href('player', r.p.slug)}"><small>${LEAD[k].t}</small><strong>${r.show}</strong><b>${e(r.p.name)}</b><span>${dot(r.p.c)}${e(r.p.c.nick || r.p.c.name)}</span></a>`; }).join('')}</div></section>`; };
export const tops = (d, fmt) => `<div class="four">${['bat', 'bowl', 'all', 'field'].map(k => topTen(d, fmt, k)).join('')}</div>${leadRow(d, fmt)}`;

const score = (d, m, t) => m.i.filter(i => i.t === t).map(i => `${i.r}${i.w === 10 ? '' : `/${i.w}`}${i.dec ? 'd' : ''}`).join(' & ');
const when = m => m.to && m.to !== m.d ? `${m.d.slice(5, 7) === m.to.slice(5, 7) ? +m.d.slice(8, 10) : short(m.d)}–${short(m.to)}` : short(m.d);
const nick = (d, t) => d.meta.nick?.[t] || d.meta.teams[t];
const abbr = (d, t) => { const n = d.meta.teams[t]; return d.club[n]?.short || n; };
const verdict = (d, m) => e(m.res.replace(d.meta.teams[m.won ?? m.t[0]], nick(d, m.won ?? m.t[0])));
const result = (d, m, group) => { const tag = m.id ? 'a' : 'div';
  return `<${tag} class="res"${m.id ? ` href="${href('match', m.id)}"` : ''}><small>${group ? e(m.v || FMT[m.f]) : `${when(m)}, ${FMT[m.f]}`}</small>${m.t.map(t => `<span class="${m.won === t ? 'w' : ''}"><em>${dot(d.club[d.meta.teams[t]] || { main: '#5b6470' })}${e(nick(d, t))}</em><b>${score(d, m, t)}</b></span>`).join('')}<small>${verdict(d, m)}</small></${tag}>`; };
// The strip of recent scores at the top of the home page.
const strip = d => `<section class="strip" aria-label="Latest scores" tabindex="0">${d.feed.slice(0, 14).map(m => { const tag = m.id ? 'a' : 'div', by = m.res.replace(/^.* (won by .*)$/, '$1').replace('an innings and', 'inns &');
  return `<${tag} class="card"${m.id ? ` href="${href('match', m.id)}"` : ''}><small>${FMT[m.f]}, ${when(m)}</small>${m.t.map(t => `<span class="${m.won === t ? 'w' : ''}"><em>${dot(d.club[d.meta.teams[t]] || { main: '#5b6470' })}${e(abbr(d, t))}</em><b>${score(d, m, t)}</b></span>`).join('')}<small>${m.won == null ? e(m.res) : `${e(abbr(d, m.won))} ${e(by)}`}</small></${tag}>`; }).join('')}<a class="card all" href="${href('results')}">All results</a></section>`;
// What the ratings in this format include, and what is still to come.
export const cover = (d, fmt) => { const n = (d.waiting || []).filter(m => m.f === fmt).length;
  return `${FMT[fmt]} ratings include every match to ${day(d.meta.upto[fmt])}.${n ? ` ${n} later match${n > 1 ? 'es are' : ' is'} waiting for ball-by-ball data.` : ''}`; };

const moved = (d, up) => (up ? d.movers.filter(m => m.mv > 0 && m.rk <= 50).slice(0, 5) : d.movers.filter(m => m.mv < 0 && m.pr <= 50).slice(-5).reverse())
  .map(m => `<li>${player_(d.by[m.id], `<small>${FMT[m.fmt]} ${KIND[m.kind].toLowerCase()}, ${e(m.did.replace(/ v (.*)$/, (s, t) => ` v ${abbr(d, d.meta.teams.indexOf(t))}`))}</small>`)}<span class="chg"><b>${signed(m.mv)}</b><small>No. ${m.pr} to ${m.rk}</small></span></li>`).join('');

export const home = (d, fmt = 't20') => `${strip(d)}<section class="hero home"><div class="wrap"><div class="ht"><h1>Sri Lanka domestic player ratings</h1><p>${num(Object.values(d.meta.matches).reduce((a, b) => a + b, 0))} matches, ${num(d.meta.balls)} deliveries. ${updated(d)}.</p></div>${tabs('home', FMT, fmt, 'Format')}<div class="ones" id="ones">${ones(d, fmt)}</div></div></section>
<div class="wrap"><p class="cover" id="cover">${cover(d, fmt)}</p><div id="tops">${tops(d, fmt)}</div>
<div class="three">${panel('Risers', `<ol class="mv">${moved(d, true)}</ol>`, `<span>${short(d.meta.since)} to ${short(d.meta.last)}</span>`)}${panel('Fallers', `<ol class="mv">${moved(d)}</ol>`, `<span>${short(d.meta.since)} to ${short(d.meta.last)}</span>`)}
${panel('Strongest squads', `<ol class="ten sq">${squads(d).slice(0, 8).map(({ c, v }, i) => `<li><span class="rk">${i + 1}</span><a href="${href('club', c.slug)}">${dot(c)}${e(c.nick || c.name)}</a>${form(c)}<strong>${v}</strong></li>`).join('')}</ol>`, `<a class="more" href="${href('clubs')}">All clubs</a>`)}</div></div>`;

/* ---------- rankings ---------- */

// The last five as score plates: a fifty or three wickets stands out, a duck is marked.
const plates = (h, kind) => `<span class="plates">${h.slice(-5).reverse().map(x => { const t = kind === 'field' ? String((x[3].match(/\d+/g) || []).reduce((s, n) => s + +n, 0)) : x[3].replace(/ \(.*/, ''), n = parseInt(t);
  return `<i class="${kind === 'bat' ? n >= 50 ? 'hi' : t === '0' ? 'lo' : '' : kind === 'bowl' ? n >= 3 ? 'hi' : n ? '' : 'lo' : n >= 2 ? 'hi' : n ? '' : 'lo'}" title="${e(x[3])}, ${day(x[0])}">${e(t)}</i>`; }).join('')}</span>`;
const spark = (h, w = 96, H = 28) => { const v = h.slice(-20).map(x => x[1]); if (v.length < 2) return ''; const lo = Math.min(...v), hi = Math.max(...v, lo + 40), X = i => 2 + i / (v.length - 1) * (w - 6), Y = n => H - 4 - (n - lo) / (hi - lo) * (H - 8);
  return `<svg class="spark" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" aria-hidden="true"><path d="M${v.map((n, i) => `${X(i).toFixed(1)} ${Y(n).toFixed(1)}`).join('L')}"/><circle cx="${X(v.length - 1).toFixed(1)}" cy="${Y(v.at(-1)).toFixed(1)}" r="2.6"/></svg>`; };
const five = (h, kind) => h.slice(-5).reverse().map(x => kind === 'field' ? (x[3].match(/\d+/g) || []).reduce((s, n) => s + +n, 0) : x[3].replace(/ \(.*/, '')).join(', ');
const Y = x => x.y1 || {};
export const COLS = {
  bat: [['Inns', x => Y(x).inn || 0, 'h2 yr', 'Innings, last 12 months'], ['Runs', x => Y(x).runs || 0, 'h2 yr', 'Runs, last 12 months', x => num(Y(x).runs || 0)], ['Avg', x => Y(x).inn ? Y(x).runs / Math.max(Y(x).outs, 1) : 0, 'h2 yr', 'Batting average, last 12 months', x => fix(Y(x).runs, Y(x).outs)], ['SR', x => Y(x).balls ? Y(x).runs / Y(x).balls : 0, 'h2 yr', 'Strike rate, last 12 months', x => fix(Y(x).runs, Y(x).balls, 100, 1)]],
  bowl: [['Inns', x => Y(x).inn || 0, 'h2 yr', 'Innings, last 12 months'], ['Wkts', x => Y(x).wkts || 0, 'h2 yr', 'Wickets, last 12 months'], ['Avg', x => Y(x).wkts ? -Y(x).runs / Y(x).wkts : -999, 'h2 yr', 'Bowling average, last 12 months', x => fix(Y(x).runs, Y(x).wkts)], ['Econ', x => Y(x).balls ? -Y(x).runs / Y(x).balls : -99, 'h2 yr', 'Economy rate, last 12 months', x => fix(Y(x).runs, Y(x).balls, 6)]],
  all: [['Batting', (x, f) => f.bat.p], ['Bowling', (x, f) => f.bowl.p]],
  field: [['Ct', x => Y(x).ct || 0, 'h2 yr', 'Catches, last 12 months'], ['St', x => Y(x).st || 0, 'h2 yr', 'Stumpings, last 12 months'], ['RO', x => Y(x).ro || 0, 'h2 yr', 'Run-outs, last 12 months']],
};

export function table(d, s) {
  const val = (p, c) => c[1](p.f[s.fmt][s.kind], p.f[s.fmt]), cols = COLS[s.kind], sort = cols.find(c => c[0] === s.sort);
  let rows = list(d, s.fmt, s.kind, s.club);
  if (!rows.length) return `<div class="wrap"><p class="empty">No ranked players${s.club ? ' from this club' : ''} in this format.</p></div>`;
  if (sort) rows = [...rows].sort((a, b) => val(b, sort) - val(a, sort));
  if (s.sort === 'Best') rows = [...rows].sort((a, b) => b.f[s.fmt][s.kind].peak[0] - a.f[s.fmt][s.kind].peak[0]);
  const all = s.kind === 'all', shown = rows.slice(0, s.n || 50), th = (k, t, c = '', title = '') => `<th scope="col" class="${c}"${title ? ` title="${title}"` : ''}${(s.sort || 'Rating') === k ? ' aria-sort="descending"' : ''}><button type="button" data-sort="${k}">${t}</button></th>`;
  const lead = !s.sort && !all ? shown[0] : null, L = lead?.f[s.fmt][s.kind];
  return `${lead ? `<div class="hero lead1"><div class="wrap"><a class="one" href="${href('player', lead.slug)}">${photo(lead, 'xl')}<span class="who"><small>No. 1${s.club ? ` at ${e(lead.c.nick || lead.c.name)}` : ` ${FMT[s.fmt]} ${NOUN[s.kind]}`}</small><b>${e(lead.name)}</b><span class="cb">${dot(lead.c)}${e(lead.c.name)}</span>${plates(L.h, s.kind)}</span>${spark(L.h, 260, 84)}<span class="big">${nums(L.p, 'xl')}<small>Career best ${L.peak[0]}, ${mon(L.peak[1])} ${L.peak[1].slice(0, 4)}</small></span></a></div></div>` : ''}<div class="wrap"><div class="scroll"><table class="rank${all ? '' : ' icc'}"><thead>${all ? '' : `<tr class="over"><th colspan="4"></th><th colspan="${cols.length}" class="h2 yr">Last 12 months</th><th colspan="3"></th></tr>`}<tr><th scope="col">Pos</th>${all ? '' : '<th scope="col"><span class="vh">Movement</span></th>'}<th scope="col" class="l">Player</th>${all ? '' : '<th scope="col" class="l fv">Last five</th>'}${cols.map(c => th(c[0], c[0], c[2], c[3])).join('')}${all ? '' : '<th scope="col" class="h1 l tr">Trend</th>'}${th('Rating', 'Rating')}${all ? '' : th('Best', 'Career best', 'h1')}</tr></thead><tbody>${shown.map(p => { const x = p.f[s.fmt][s.kind];
    if (p === lead) return '';
    return `<tr><td class="rk">${s.club ? shown.indexOf(p) + 1 : x.rk}</td>${all ? '' : `<td class="mvc">${s.club ? `<small>No. ${x.rk}</small>` : shift(x)}</td>`}<td class="l">${player_(p, all ? undefined : form5(p.c, five(x.h, s.kind)))}</td>${all ? '' : `<td class="l fv">${plates(x.h, s.kind)}</td>`}${cols.map(c => `<td class="${c[2] || ''}">${c[4] ? c[4](x) : val(p, c)}</td>`).join('')}${all ? '' : `<td class="h1 tr">${spark(x.h)}</td>`}<td class="rt">${x.p}</td>${all ? '' : `<td class="h1 pk"><b>${x.peak[0]}</b> <small>v ${e(abbr(d, x.peak[2]))}, ${mon(x.peak[1])} ${x.peak[1].slice(0, 4)}</small></td>`}</tr>`; }).join('')}</tbody></table></div>${rows.length > shown.length ? `<p class="foot"><button type="button" class="btn" id="more">Show ${Math.min(50, rows.length - shown.length)} more</button></p>` : ''}</div>`;
}

export const rankings = (d, s = { fmt: 't20', kind: 'bat', club: '', n: 50 }) => `${head('Player rankings', `<span id="cover">${cover(d, s.fmt)}</span>`, '', 'flat')}
<div class="stick"><div class="wrap bar">${tabs('fmt', FMT, s.fmt, 'Format')}${tabs('kind', KIND, s.kind, 'Discipline')}${pick('club-pick', 'Club', [['', 'All clubs'], ...active(d).map(c => [c.name, c.name])], s.club)}</div></div><div id="ranks">${table(d, s)}</div><div class="wrap"><p class="note">Ranked after ${d.meta.need.play} innings (${d.meta.need.field} in the field) and an appearance in the last 12 months, or 15 for first-class. ${updated(d)}. <a href="${href('how')}">How ratings work</a></p></div>`;

/* ---------- player ---------- */

// lines: [{ h, color, name }], h = [date, rating, opposition, figures]
export function chart(lines, teams, w = 760) {
  lines = lines.filter(l => l.h.length > 1);
  if (!lines.length) return '<p class="empty">The chart appears after two innings.</p>';
  const H = w < 520 ? 240 : 300, L = 40, R = 16, T = 14, B = 30, all = lines.flatMap(l => l.h), t = x => Date.parse(x[0]);
  const v = all.map(x => x[1]), step = Math.max(...v) - Math.min(...v) > 380 ? 200 : 100, lo = Math.max(0, Math.floor((Math.min(...v) - 10) / step) * step), hi = Math.min(1000, Math.ceil((Math.max(...v) + 10) / step) * step);
  const n = Math.max(...lines.map(l => l.h.length)), X = (l, i) => L + (n - l.h.length + i) / (n - 1) * (w - L - R), Y = y => T + (hi - y) / (hi - lo) * (H - T - B);
  const rows = []; for (let y = lo; y <= hi; y += step) rows.push(`<path class="g" d="M${L} ${Y(y)}H${w - R}"/><text x="${L - 10}" y="${Y(y) + 4}" text-anchor="end">${y}</text>`);
  const main = lines.find(l => l.h.length === n), k = Math.max(1, Math.ceil(n / (w < 520 ? 4 : 7)));
  let last = '', at = -99;
  const ticks = main.h.map((x, i) => { const m = `${mon(x[0])} ${x[0].slice(0, 4)}`;
    if (lines.length < 2) { if (m === last || X(main, i) - at < 96 || X(main, i) > w - R - 40) return ''; last = m; at = X(main, i); return `<text x="${at}" y="${H - 8}" text-anchor="${i ? 'middle' : 'start'}">${m}</text>`; }
    return (n - 1 - i) % k ? '' : `<text x="${X(main, i)}" y="${H - 8}" text-anchor="${i === n - 1 ? 'end' : i ? 'middle' : 'start'}">${i === n - 1 ? 'Latest' : `−${n - 1 - i}`}</text>`; }).join('');
  const draw = lines.map(l => `${lines.length < 2 ? `<path class="ar" d="M${l.h.map((x, i) => `${X(l, i).toFixed(1)} ${Y(x[1]).toFixed(1)}`).join('L')}V${H - B}H${X(l, 0).toFixed(1)}Z"/>` : ''}<path class="ln" stroke="${e(l.color)}" d="M${l.h.map((x, i) => `${X(l, i).toFixed(1)} ${Y(x[1]).toFixed(1)}`).join('L')}"/>${l.h.map((x, i) => `<circle class="pt" fill="${e(l.color)}" cx="${X(l, i).toFixed(1)}" cy="${Y(x[1]).toFixed(1)}" r="${i === l.h.length - 1 ? 5 : 2.5}" data-t="${e(`${lines.length > 1 ? l.name + ', ' : ''}${day(x[0])}|${x[3]} v ${teams[x[2]]}|${x[1]}`)}"/>`).join('')}`).join('');
  return `<svg class="chart" viewBox="0 0 ${w} ${H}" role="img" aria-label="${e(lines.map(l => `${l.name}: rating from ${l.h[0][1]} to ${l.h.at(-1)[1]}`).join('; '))}">${rows.join('')}${ticks}<path class="cross" d=""/>${draw}</svg><div class="tip" hidden></div>`;
}

const PHASE = { t20: ['Powerplay (1–6)', 'Middle (7–15)', 'Death (16–20)'], od: ['Overs 1–10', 'Overs 11–40', 'Overs 41–50'], fc: ['1st innings', '2nd innings', '3rd innings', '4th innings'] };
const batCols = first => [first, ['Inns', r => r[1].inn], ['NO', r => r[1].inn - r[1].outs, '', 'Not outs'], ['Runs', r => num(r[1].runs)], ['HS', r => r[1].hs], ['Avg', r => fix(r[1].runs, r[1].outs)], ['SR', r => fix(r[1].runs, r[1].balls, 100, 1)], ['50', r => r[1].f50], ['100', r => r[1].f100], ['4s', r => r[1].f4], ['6s', r => r[1].f6]];
const bowlCols = first => [first, ['Inns', r => r[1].inn], ['Overs', r => ov(r[1].balls)], ['Runs', r => num(r[1].runs)], ['Wkts', r => r[1].wkts], ['Best', r => r[1].best], ['Avg', r => fix(r[1].runs, r[1].wkts)], ['Econ', r => fix(r[1].runs, r[1].balls, 6)], ['SR', r => fix(r[1].balls, r[1].wkts, 1, 1)], ['3w', r => r[1].w3]];

const fieldCols = first => [first, ['Inns', r => r[1].inn], ['Catches', r => r[1].ct], ['Stumpings', r => r[1].st], ['Run-outs', r => r[1].ro], ['Total', r => r[1].ct + r[1].st + r[1].ro], ['Per innings', r => fix(r[1].ct + r[1].st + r[1].ro, r[1].inn)]];

// The numbers people look for first: whole career, with the last 12 months underneath.
function facts(x, kind) {
  const s = x.st, y = x.y1, rows = kind === 'bat' ? [['Innings', t => t.inn], ['Runs', t => num(t.runs)], ['Average', t => fix(t.runs, t.outs), `${s.inn - s.outs} not outs`], ['Strike rate', t => fix(t.runs, t.balls, 100, 1)], ['Highest', t => t.hs], ['100s / 50s', t => `${t.f100} / ${t.f50}`]]
    : kind === 'bowl' ? [['Innings', t => t.inn], ['Wickets', t => t.wkts], ['Average', t => fix(t.runs, t.wkts)], ['Economy', t => fix(t.runs, t.balls, 6)], ['Strike rate', t => fix(t.balls, t.wkts, 1, 1)], ['Best', t => t.best]]
      : [['Innings', t => t.inn], ['Catches', t => t.ct], ['Stumpings', t => t.st], ['Run-outs', t => t.ro], ['Per innings', t => fix(t.ct + t.st + t.ro, t.inn)]];
  return `<dl class="facts">${rows.map(([k, f, note]) => `<div><dt>${k}</dt><dd>${f(s)}${note ? ` <i>${note}</i>` : ''}</dd><small>${y ? `<span class="fn">Last </span>12 mo: ${f(y)}` : 'None in 12 mo'}</small></div>`).join('')}</dl>`;
}

const COMPS = [['lpl', '<span class="fn">Lanka Premier League</span><span class="sn">LPL</span>'], ['club', 'Club T20'], ['od', 'List A'], ['fc', 'First-class']];
const sheet = (rows, cols, first) => `<div class="scroll"><table class="rec pin"><thead><tr><th scope="col" class="l">${first}</th>${cols.map(c => `<th scope="col">${c[0]}</th>`).join('')}</tr></thead><tbody>${rows.map(([r, n]) => `<tr><td class="l">${n}</td>${cols.map(c => `<td>${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const BATS = [['Mat', r => r[0]], ['Inns', r => r[1][0]], ['NO', r => r[1][1]], ['Runs', r => `<b>${num(r[1][2])}</b>`], ['HS', r => r[1][3] || '–'], ['Avg', r => fix(r[1][2], r[1][0] - r[1][1])], ['SR', r => fix(r[1][2], r[1][4], 100, 1)], ['100', r => r[1][5]], ['50', r => r[1][6]], ['4s', r => r[1][7]], ['6s', r => r[1][8]]];
const BOWLS = [['Mat', r => r[0]], ['Inns', r => r[2][0]], ['Overs', r => ov(r[2][1])], ['Runs', r => num(r[2][2])], ['Wkts', r => `<b>${r[2][3]}</b>`], ['Best', r => r[2][4] || '–'], ['Avg', r => fix(r[2][2], r[2][3])], ['Econ', r => fix(r[2][2], r[2][1], 6)], ['SR', r => fix(r[2][1], r[2][3], 1, 1)], ['5w', r => r[2][5]]];
export function record(p, kind) {
  const rows = COMPS.filter(([k]) => p.rec?.[k]).map(([k, n]) => [p.rec[k], n]);
  if (!rows.length) return '';
  return panel('Domestic record', `${sheet(rows, kind === 'bowl' ? BOWLS : kind === 'field' ? [['Mat', r => r[0]], ['Catches', r => r[3][0]], ['Stumpings', r => r[3][1]], ['Run-outs', r => r[3][2]]] : BATS, 'Competition')}<p class="cover src">Counted from ball-by-ball data: Lanka Premier League since 2020 and club cricket since 2024. Older club seasons are not available.</p>`);
}
// One format of a whole career. Official totals where they are at least as complete as our own count,
// with the strike rate and economy from the matches we have ball by ball.
function whole(p, k) {
  const r = p.rec?.[k], o = p.tot?.[k];
  if (!r && !o) return null;
  const sr = r && r[1][4] ? r[1][2] / r[1][4] * 100 : null, econ = r && r[2][1] ? r[2][2] / r[2][1] * 6 : null;
  if (o && (!r || o[0] >= r[0])) return { m: o[0], runs: o[1], avg: o[2], h: o[3], f: o[4], hs: o[5], sr, balls: o[6], w: o[7], bavg: o[8], five: o[9], best: o[10], ct: o[11], st: o[12], econ: o[7] && o[8] && o[6] ? o[8] * o[7] / o[6] * 6 : econ, o: 1 };
  const outs = r[1][0] - r[1][1];
  return { m: r[0], runs: r[1][2], avg: outs ? r[1][2] / outs : null, h: r[1][5], f: r[1][6], hs: r[1][3], sr, balls: r[2][1], w: r[2][3], bavg: r[2][3] ? r[2][2] / r[2][3] : null, five: r[2][5], best: r[2][3] ? r[2][4] : null, ct: r[3][0], st: r[3][1], econ };
}
const CAPS = [['test', 'Tests', 'Test'], ['odi', 'ODIs', 'ODI'], ['t20i', 'T20Is', 'T20I']], ALL = [['fc', 'First-class'], ['la', 'List A'], ['t20', 'T20']];
const caps = p => CAPS.map(([k, many, one]) => [whole(p, k), many, one]).filter(x => x[0]);
const or = (v, f = num) => v == null || v === '' ? '–' : f(v), d2 = v => v.toFixed(2), d1 = v => v.toFixed(1);
const FULL = [['Mat', r => num(r.m)], ['Runs', r => `<b>${or(r.runs)}</b>`], ['HS', r => or(r.hs, e)], ['Avg', r => or(r.avg, d2)], ['SR', r => or(r.sr, d1)], ['100', r => or(r.h)], ['50', r => or(r.f)], ['Ct', r => or(r.ct)], ['St', r => or(r.st)]];
const FULLB = [['Mat', r => num(r.m)], ['Balls', r => or(r.balls)], ['Wkts', r => `<b>${or(r.w)}</b>`], ['Best', r => or(r.best, e)], ['Avg', r => or(r.bavg, d2)], ['Econ', r => or(r.econ, d2)], ['5w', r => or(r.five)]];
const both = (rows, bat = FULL) => { const b = rows.filter(([r]) => r.balls); return `<h3 class="sub">Batting and fielding</h3>${sheet(rows, bat, 'Format')}${b.length ? `<h3 class="sub">Bowling</h3>${sheet(b, FULLB, 'Format')}` : ''}`; };
const wiki = p => `<a href="https://en.wikipedia.org/wiki/${encodeURIComponent(p.tot.page.replace(/ /g, '_'))}">Wikipedia</a>${p.tot.date ? `, ${e(p.tot.date)}` : ''}`;
export function international(p) {
  const c = caps(p);
  if (!c.length) return '';
  const n = (v, one, many) => v == null ? '' : `<span><strong>${num(v)}</strong>${v === 1 ? one : many}</span>`;
  return `<section class="panel intl" id="international"><header><h2>International career</h2><span>Sri Lanka</span></header><div class="caps">${c.map(([r, many]) => `<div><h3>${many}</h3>${n(r.m, 'match', 'matches')}${n(r.runs, 'run', 'runs')}${r.w ? n(r.w, 'wicket', 'wickets') : ''}${n(r.ct == null ? null : r.ct + (r.st || 0), p.wk ? 'dismissal' : 'catch', p.wk ? 'dismissals' : 'catches')}</div>`).join('')}</div>
${both(c.map(([r, many]) => [r, many]))}<p class="cover src">${c.some(x => x[0].o) ? `Totals from ${wiki(p)}${c.every(x => x[0].o) ? '' : ', or our own count of the matches where that is more complete'}. Strike rate${c.some(x => x[0].w === 0 && x[0].balls) ? ' and economy' : ''} from the matches with ball-by-ball data.` : 'Counted from ball-by-ball data. Totals can be a little below the official ones, because some matches have none.'} International cricket does not count towards these ratings.</p></section>`;
}
// First-class, List A and T20 for every team, the years before this site's data included.
export function career(p) {
  const rows = ALL.filter(([k]) => p.tot?.[k]).map(([k, n]) => [whole({ tot: p.tot }, k), n]), names = rows.map(r => r[1]);
  if (!rows.length) return '';
  return panel(`Full ${names.join(', ').replace(/, ([^,]*)$/, ' and $1').replace('First', 'first')} career`, `${both(rows, FULL.filter(c => c[0] !== 'SR'))}<p class="cover src">Every team and every season, internationals included. From ${wiki(p)}.</p>`);
}
const MEASURE = {
  bat: [['Average', s => s.outs ? s.runs / s.outs : null, v => v.toFixed(2)], ['Strike rate', s => s.balls ? s.runs / s.balls * 100 : null, v => v.toFixed(1)], ['Balls hit for four or six', s => s.balls ? (s.f4 + s.f6) / s.balls * 100 : null, v => `${v.toFixed(1)}%`], ['Innings of 50 or more', s => s.inn ? (s.f50 + s.f100) / s.inn * 100 : null, v => `${v.toFixed(0)}%`]],
  bowl: [['Average', s => s.wkts ? s.runs / s.wkts : null, v => v.toFixed(2), 1], ['Economy', s => s.balls ? s.runs / s.balls * 6 : null, v => v.toFixed(2), 1], ['Balls per wicket', s => s.wkts ? s.balls / s.wkts : null, v => v.toFixed(1), 1], ['Wickets per innings', s => s.inn ? s.wkts / s.inn : null, v => v.toFixed(2)]],
};
export function standing(d, p, fmt, kind) {
  const all = MEASURE[kind] && list(d, fmt, kind);
  if (!all || all.length < 10) return '';
  const rows = MEASURE[kind].map(([label, of, show, low]) => {
    const v = of(p.f[fmt][kind].st), rest = all.filter(q => q !== p).map(q => of(q.f[fmt][kind].st)).filter(x => x != null);
    if (v == null) return '';
    const pc = Math.round(rest.filter(x => low ? x > v : x < v).length / rest.length * 100);
    return `<li><span>${label}</span><b>${show(v)}</b><i style="--v:${pc}%"></i><small>Better than ${pc}%</small></li>`; });
  return panel('Against the field', `<ul class="stand">${rows.join('')}</ul><p class="cover src">Career ${FMT[fmt] === 'First-class' ? 'first-class' : FMT[fmt]} figures against the ${all.length} ranked ${NOUN[kind]}s.</p>`);
}

export function playerBody(d, p, fmt, kind, w) {
  const x = p.f[fmt][kind], bat = kind === 'bat', field = kind === 'field', cols = (bat ? batCols : field ? fieldCols : bowlCols)(['Year', r => r[0] === 'Career' ? '<b>Total</b>' : r[0], 'l']);
  const met = d.duels.filter(r => r[0] === fmt && r[bat ? 1 : 2] === p.id).map(r => ({ o: d.by[r[bat ? 2 : 1]], b: r[3], r: r[4], w: r[5] })).filter(r => r.o).sort((a, b) => b.b - a.b).slice(0, 8);
  const form = x.h.map((r, i) => [r, i ? r[1] - x.h[i - 1][1] : null]).slice(-10).reverse();
  const stand = standing(d, p, fmt, kind);
  return `${facts(x, kind)}<div class="${stand ? 'chart-side' : ''}">${panel('Rating history', `<div id="chart">${chart([{ h: x.h, color: '#0b4aa2', name: p.name }], d.meta.teams, w)}</div>`, `<span>${x.h.length > 1 ? `Last ${x.h.length} innings` : ''}</span>`)}${stand}</div>
${international(p)}${career(p)}
${record(p, kind)}
${panel(`${KIND[kind]} by year`, grid(cols, [...x.yr, ['Career', x.st]], 'last pin'))}
<div class="${field ? '' : 'halves'}">${panel('Recent innings', grid([['Date', r => dy(r[0][0]), 'l'], ['Opposition', r => `<span class="fn">${e(nick(d, r[0][2]))}</span><span class="sn">${e(abbr(d, r[0][2]))}</span>`, 'l'], [bat ? 'Score' : field ? 'Dismissals' : 'Figures', r => e(r[0][3]), 'nw'], ['Rating', r => r[0][1]], ['+/−', r => r[1] == null ? '–' : signed(r[1])]], form))}
${field ? '' : `<div>${panel(fmt === 'fc' ? 'By innings' : 'By phase', grid(bat ? [['', r => r[0], 'l'], ['Runs', r => r[1][0]], ['Balls', r => r[1][1]], ['Outs', r => r[1][2]], ['Avg', r => fix(r[1][0], r[1][2])], ['SR', r => fix(r[1][0], r[1][1], 100, 1)]] : [['', r => r[0], 'l'], ['Overs', r => ov(r[1][1])], ['Runs', r => r[1][0]], ['Wkts', r => r[1][2]], ['Econ', r => fix(r[1][0], r[1][1], 6)], ['SR', r => fix(r[1][1], r[1][2], 1, 1)]], x.ph.map((v, i) => [PHASE[fmt][i], v])))}
${met.length ? panel(bat ? 'Against bowlers' : 'Against batters', grid([[bat ? 'Bowler' : 'Batter', r => name(r.o), 'l'], ['Balls', r => r.b], ['Runs', r => r.r], ['Outs', r => r.w], ['SR', r => fix(r.r, r.b, 100, 1)]], met), '<span>Min. 12 balls</span>') : ''}</div>`}</div>`;
}

export function player(d, p, s) {
  const t = s || best(p), fmts = Object.keys(FMT).filter(k => p.f[k]), x = p.f[t.fmt][t.kind], kinds = ['bat', 'bowl', 'field'].filter(k => fmts.some(f => p.f[f][k]));
  const rank = v => v.rk ? `No. ${v.rk}` : 'Unranked';
  const cell = (f, k) => { const v = p.f[f][k]; return v ? `<td><button type="button" data-fmt="${f}" data-kind="${k}" aria-pressed="${f === t.fmt && k === t.kind}"><b>${v.p}</b><small>${rank(v)}</small></button></td>` : '<td><span>–</span></td>'; };
  const all = fmts.some(f => p.f[f].all);
  return `<section class="hero prof"><div class="wrap"><div class="pid">${photo(p, 'xl')}<div><h1>${e(p.name)}</h1><p>${role(p)}<br>${p.c.slug ? `<a href="${href('club', p.c.slug)}">${dot(p.c)}${e(p.c.name)}</a>` : e(p.c.name)}</p>${caps(p).length ? `<p class="lk"><a href="#international">Sri Lanka: ${caps(p).map(([r, many, one]) => `<span class="nw">${r.m} ${r.m === 1 ? one : many}</span>`).join(', ')}</a></p>` : ''}${p.photo ? `<p class="credit">Photo: ${e(p.photo.credit)} (${e(p.photo.licence)})</p>` : ''}</div></div>
<div class="now"><small>${FMT[t.fmt]} ${KIND[t.kind].toLowerCase()}</small>${nums(x.p, 'xl')}<p><b>${rank(x)}</b><br>Best ${x.peak[0]}, ${mon(x.peak[1])} ${x.peak[1].slice(0, 4)}</p></div>
<div class="acts"><a class="btn" href="${href('compare')}?a=${e(p.slug)}" data-with="${e(p.slug)}">Compare</a>${share}</div>
<div class="mx" role="group" aria-label="Choose format and discipline"><table><thead><tr><td></td>${kinds.map(k => `<th scope="col">${KIND[k]}</th>`).join('')}${all ? '<th scope="col">All-round</th>' : ''}</tr></thead><tbody>${fmts.map(f => `<tr><th scope="row">${FMT[f]}</th>${kinds.map(k => cell(f, k)).join('')}${all ? `<td><span>${p.f[f].all ? `<b>${p.f[f].all.p}</b><small>${rank(p.f[f].all)}</small>` : '–'}</span></td>` : ''}</tr>`).join('')}</tbody></table></div></div></section>
<div class="wrap" id="pbody">${playerBody(d, p, t.fmt, t.kind)}</div>`;
}

/* ---------- compare ---------- */

export function duel(d, a, b, fmt, w) {
  const A = a.f[fmt] || {}, B = b.f[fmt] || {}, div = (x, y) => y ? x / y : null;
  const row = (label, x, y, show = v => v, low) => { const win = x == null || y == null || x === y ? 0 : (x > y) !== !!low ? 1 : 2; return `<tr><td class="${win === 1 ? 'win' : ''}">${x == null ? '–' : show(x)}</td><th scope="row">${label}</th><td class="${win === 2 ? 'win' : ''}">${y == null ? '–' : show(y)}</td></tr>`; };
  const block = (title, rows) => panel(title, `<table class="cmp"><thead><tr><th scope="col">${e(a.name)}</th><td></td><th scope="col">${e(b.name)}</th></tr></thead><tbody>${rows.join('')}</tbody></table>`);
  const u = A.field?.st, v = B.field?.st, p = A.bat?.st, q = B.bat?.st, r = A.bowl?.st, s = B.bowl?.st, d1 = v => v.toFixed(1), d2 = v => v.toFixed(2);
  const kind = best(a).kind === best(b).kind ? best(a).kind : 'bat', met = d.duels.filter(m => m[0] === fmt && ((m[1] === a.id && m[2] === b.id) || (m[1] === b.id && m[2] === a.id)));
  return `${panel(`${KIND[kind]} rating`, `<p class="key"><span><i style="background:#0b4aa2"></i>${e(a.name)}</span><span><i style="background:#d9480f"></i>${e(b.name)}</span></p><div id="chart">${chart([{ h: A[kind]?.h || [], color: '#0b4aa2', name: a.name }, { h: B[kind]?.h || [], color: '#d9480f', name: b.name }], d.meta.teams, w)}</div>`, '<span>By innings, most recent on the right</span>')}
<div class="halves">${p || q ? block('Batting', [row('Rating', A.bat?.p, B.bat?.p), row('Rank', A.bat?.rk, B.bat?.rk, v => v, true), row('Innings', p?.inn, q?.inn), row('Runs', p?.runs, q?.runs, num), row('Average', p && div(p.runs, p.outs), q && div(q.runs, q.outs), d2), row('Strike rate', p && div(p.runs * 100, p.balls), q && div(q.runs * 100, q.balls), d1), row('Fifties', p?.f50, q?.f50), row('Hundreds', p?.f100, q?.f100)]) : ''}
${r || s ? block('Bowling', [row('Rating', A.bowl?.p, B.bowl?.p), row('Rank', A.bowl?.rk, B.bowl?.rk, v => v, true), row('Innings', r?.inn, s?.inn), row('Wickets', r?.wkts, s?.wkts), row('Average', r && div(r.runs, r.wkts), s && div(s.runs, s.wkts), d2, true), row('Economy', r && div(r.runs * 6, r.balls), s && div(s.runs * 6, s.balls), d2, true), row('Balls per wicket', r && div(r.balls, r.wkts), s && div(s.balls, s.wkts), d1, true)]) : ''}
${u || v ? block('Fielding', [row('Rating', A.field?.p, B.field?.p), row('Catches', u?.ct, v?.ct), row('Stumpings', u?.st, v?.st), row('Run-outs', u?.ro, v?.ro)]) : ''}${A.all || B.all ? block('All-round', [row('Rating', A.all?.p, B.all?.p), row('Rank', A.all?.rk, B.all?.rk, v => v, true)]) : ''}</div>
${panel('Head to head', met.length ? grid([['Batter', m => name(d.by[m[1]]), 'l'], ['Bowler', m => name(d.by[m[2]]), 'l'], ['Balls', m => m[3]], ['Runs', m => m[4]], ['Outs', m => m[5]], ['SR', m => fix(m[4], m[3], 100, 1)]], met) : `<p class="empty">They have met for fewer than 12 balls in ${FMT[fmt].toLowerCase().replace('t20', 'T20')} cricket.</p>`)}`;
}

export function compare(d, a, b, fmt = 't20', w) {
  const box = (p, id, label) => `<div class="side">${photo(p, 'lg')}<div><label for="${id}">${label}</label><input id="${id}" list="names" value="${e(p.name)}" autocomplete="off" spellcheck="false"><small>${dot(p.c)}${e(p.c.name)}</small></div></div>`;
  return `${head('Compare players', 'Type a name in either box to change the player.', `<div class="sides">${box(a, 'pa', 'Player 1')}${box(b, 'pb', 'Player 2')}</div><datalist id="names">${d.players.map(p => `<option value="${e(p.name)}">`).join('')}</datalist><div class="bar">${tabs('fmt', FMT, fmt, 'Format')}${share}</div>`)}<div class="wrap" id="duel">${duel(d, a, b, fmt, w)}</div>`;
}

/* ---------- results ---------- */

export function resultList(d, s = { fmt: '', n: 36 }) {
  const t = s.club ? d.meta.teams.indexOf(s.club) : -1, all = d.feed.filter(m => (!s.fmt || m.f === s.fmt) && (!s.club || m.t.includes(t))), by = new Map();
  if (!all.length) return '<p class="empty">No matches for this club in this format.</p>';
  for (const m of all.slice(0, s.n)) { const k = `${when(m)} ${(m.to || m.d).slice(0, 4)}|${m.f}|${m.id ? '' : 1}`; by.set(k, [...(by.get(k) || []), m]); }
  return `${[...by].map(([k, ms]) => { const [w, f, late] = k.split('|');
    return `<section class="round"><h2>${w}<small>${FMT[f]}</small>${late ? '<small class="late">Scores only, ratings to follow</small>' : ''}</h2><div class="games">${ms.map(m => result(d, m, true)).join('')}</div></section>`; }).join('')}${all.length > s.n ? '<p><button type="button" class="btn" id="older">Show older results</button></p>' : ''}`;
}
export const results = (d, s = { fmt: '', club: '', n: 36 }) => `${head('Results', `Open a match for its scorecard and rating changes.${(d.waiting || []).length ? ' Newer matches show the score only until their ball-by-ball data is released.' : ''}`, '', 'flat')}<div class="stick"><div class="wrap bar">${tabs('res', { '': 'All', ...FMT }, s.fmt, 'Format')}${pick('res-club', 'Club', [['', 'All clubs'], ...active(d).map(c => [c.name, c.name])], s.club || '')}</div></div><div class="wrap" id="results">${resultList(d, s)}</div>`;

// The three innings or spells that moved a rating most in this match.
const heroes = (d, m) => m.i.flatMap(i => [...i.bat.map(r => ({ id: r[0], did: `${r[1]}${r[5] ? '' : '*'} (${r[2]})`, k: r[7] })), ...i.bowl.map(r => ({ id: r[0], did: `${r[3]}/${r[2]}`, k: r[5] }))]).filter(x => d.by[x.id] && x.k > 0).sort((a, b) => b.k - a.k).slice(0, 3);

export function match(d, m) {
  const who = r => d.by[r[0]] ? name(d.by[r[0]]) : e(m.n?.[r[0]] || r[0]), T = i => e(d.meta.teams[i]), nth = {};
  const top3 = heroes(d, m);
  return `<section class="hero mt"><div class="wrap"><p class="crumb"><a href="${href('results')}">Results</a></p><h1 class="vh">${T(m.t[0])} v ${T(m.t[1])}</h1><p>${FMT[m.f]}, ${e(m.v)}, ${day(m.d)}</p><div class="sc">${m.t.map(t => `<p class="${m.won === t ? 'w' : ''}"><span>${dot(d.club[d.meta.teams[t]] || { main: '#5b6470' })}<span class="fn">${T(t)}</span><span class="sn">${e(nick(d, t))}</span></span><b>${score(d, m, t)}</b></p>`).join('')}</div><div class="bar"><p class="rs">${e(m.res)}</p>${share}</div></div></section>
<div class="wrap">${top3.length ? panel('Best performances', `<ol class="mv best">${top3.map(x => `<li>${player_(d.by[x.id], `<small>${e(x.did)}</small>`)}<span class="chg"><b>${signed(x.k)}</b><small>rating</small></span></li>`).join('')}</ol>`) : ''}
${m.i.map(i => { nth[i.t] = (nth[i.t] || 0) + 1; return `<h2 class="inn">${T(i.t)}${m.f === 'fc' ? `, ${nth[i.t] === 1 ? '1st' : '2nd'} innings` : ''} <span>${i.r}${i.w === 10 ? ' all out' : `/${i.w}${i.dec ? ' declared' : ''}`} (${ov(i.b)} ov)</span></h2><div class="halves">${panel('Batting', grid([['Batter', who, 'l'], ['R', r => `<b>${r[1]}${r[5] ? '' : '*'}</b>`], ['B', r => r[2]], ['4s', r => r[3], 'h2'], ['6s', r => r[4], 'h2'], ['SR', r => fix(r[1], r[2], 100, 1), 'h2'], ['Rating', r => r[6]], ['+/−', r => signed(r[7])]], i.bat))}${panel('Bowling', grid([['Bowler', who, 'l'], ['O', r => ov(r[1])], ['R', r => r[2]], ['W', r => `<b>${r[3]}</b>`], ['Econ', r => fix(r[2], r[1], 6), 'h2'], ['Rating', r => r[4]], ['+/−', r => signed(r[5])]], i.bowl))}</div>`; }).join('')}</div>`;
}

/* ---------- stats ---------- */

// Fewest innings, balls or wickets to be listed for an average or a rate: [one season, all seasons].
const FLOOR = { inn: [4, 10], balls: [60, 200], wkts: [5, 12], bowled: [90, 240] };
export const LEAD = {
  runs: { t: 'Most runs', k: 'bat', of: s => s.runs, show: s => num(s.runs), sub: s => `${s.inn} inns` },
  hs: { t: 'Highest score', k: 'bat', of: s => parseInt(s.hs) + (/\*/.test(s.hs) ? .5 : 0), show: s => s.hs, sub: s => `${num(s.runs)} runs` },
  avg: { t: 'Batting average', k: 'bat', ok: (s, i) => s.inn >= FLOOR.inn[i] && s.outs, of: s => s.runs / s.outs, show: s => fix(s.runs, s.outs), sub: s => `${s.inn} inns` },
  sr: { t: 'Batting strike rate', k: 'bat', ok: (s, i) => s.balls >= FLOOR.balls[i], of: s => s.runs / s.balls, show: s => fix(s.runs, s.balls, 100, 1), sub: s => `${num(s.balls)} balls` },
  sixes: { t: 'Most sixes', k: 'bat', of: s => s.f6, show: s => s.f6, sub: s => `${s.inn} inns` },
  fifty: { t: 'Fifties and hundreds', k: 'bat', of: s => s.f50 + s.f100 + s.f100 / 1000, show: s => s.f50 + s.f100, sub: s => s.f100 ? `${s.f100} hundred${s.f100 === 1 ? '' : 's'}` : `${s.inn} inns` },
  wkts: { t: 'Most wickets', k: 'bowl', of: s => s.wkts, show: s => s.wkts, sub: s => `${s.inn} inns` },
  best: { t: 'Best figures', k: 'bowl', of: s => { const [w, r] = String(s.best || '0/0').split('/'); return +w ? +w * 1000 - +r : 0; }, show: s => s.best, sub: s => `${s.wkts} wkt${s.wkts === 1 ? '' : 's'}` },
  bavg: { t: 'Bowling average', k: 'bowl', low: 1, ok: (s, i) => s.wkts >= FLOOR.wkts[i], of: s => s.runs / s.wkts, show: s => fix(s.runs, s.wkts), sub: s => `${s.wkts} wkts` },
  econ: { t: 'Best economy', k: 'bowl', low: 1, ok: (s, i) => s.balls >= FLOOR.bowled[i], of: s => s.runs / s.balls, show: s => fix(s.runs, s.balls, 6), sub: s => `${ov(s.balls)} ov` },
  bsr: { t: 'Balls per wicket', k: 'bowl', low: 1, ok: (s, i) => s.wkts >= FLOOR.wkts[i], of: s => s.balls / s.wkts, show: s => fix(s.balls, s.wkts, 1, 1), sub: s => `${s.wkts} wkts` },
  w3: { t: 'Three wickets or more', k: 'bowl', of: s => s.w3 + (s.w5 || 0) / 1000, show: s => s.w3, sub: s => s.w5 ? `${s.w5} five-for${s.w5 === 1 ? '' : 's'}` : `${s.inn} inns` },
  ct: { t: 'Most catches', k: 'field', of: s => s.ct, show: s => s.ct, sub: s => `${s.inn} inns` },
  st: { t: 'Most stumpings', k: 'field', of: s => s.st, show: s => s.st, sub: s => `${s.ct} catches` },
  ro: { t: 'Most run-outs', k: 'field', of: s => s.ro, show: s => s.ro, sub: s => `${s.inn} inns` },
};
const span = (x, yr) => !x ? null : yr === '12' ? x.y1 : yr === 'all' ? x.st : x.yr.find(r => r[0] === yr)?.[1];
export function leadersOf(d, s, key, n = 5) {
  const L = LEAD[key], i = s.yr === 'all' ? 1 : 0;
  return d.players.map(p => ({ p, s: span(p.f[s.fmt]?.[L.k], s.yr) })).filter(r => r.s && (!L.ok || L.ok(r.s, i))).map(r => ({ ...r, v: L.of(r.s) })).filter(r => r.v > 0)
    .sort((a, b) => L.low ? a.v - b.v : b.v - a.v).slice(0, n).map(r => ({ ...r, show: L.show(r.s), sub: L.sub(r.s) }));
}
export const seasons = (d, fmt) => [...new Set(d.players.flatMap(p => Object.values(p.f[fmt] || {}).flatMap(x => (x.yr || []).map(r => r[0]))))].sort().reverse();
export function statList(d, s) {
  const i = s.yr === 'all' ? 1 : 0, block = (title, keys) => { const b = keys.map(k => [k, leadersOf(d, s, k)]).filter(x => x[1].length); return b.length ? `<h2 class="part">${title}</h2><div class="boards">${b.map(([k, rows]) => `<section><h3>${LEAD[k].t}</h3><ol>${rows.map(r => `<li>${name(r.p)}<small>${dot(r.p.c)}${e(r.p.c.short)}, ${r.sub}</small><strong>${r.show}</strong></li>`).join('')}</ol></section>`).join('')}</div>` : ''; };
  return `${block('Batting', ['runs', 'avg', 'sr', 'hs', 'fifty', 'sixes'])}${block('Bowling', ['wkts', 'bavg', 'econ', 'best', 'w3', 'bsr'])}${block('Fielding', ['ct', 'st', 'ro'])}<p class="note">Averages need ${FLOOR.inn[i]} innings or ${FLOOR.wkts[i]} wickets, strike rate ${FLOOR.balls[i]} balls and economy ${FLOOR.bowled[i] / 6} overs. Lanka Premier League since 2020, club cricket since 2024. Overseas players are not listed.</p>`;
}
export const stats = (d, s = { fmt: 't20', yr: '12' }) => `${head('Stats', 'Leaders with bat, ball and in the field across Sri Lankan domestic cricket.', '', 'flat')}<div class="stick"><div class="wrap bar">${tabs('sfmt', FMT, s.fmt, 'Format')}${pick('season', 'Period', [['12', 'Last 12 months'], ...seasons(d, s.fmt).map(y => [y, y]), ['all', 'All seasons']], s.yr)}</div></div><div class="wrap" id="stats">${statList(d, s)}</div>`;

/* ---------- clubs ---------- */

const squad = (d, c) => d.players.filter(p => p.club === c.name).map(p => ({ p, b: best(p) })).filter(x => x.b).sort((a, b) => (!!b.b.x.rk - !!a.b.x.rk) || b.b.x.p - a.b.x.p);
const power = (d, c, fmt) => { const v = d.players.filter(p => p.club === c.name).map(p => Math.max(0, ...['bat', 'bowl'].map(k => p.f[fmt]?.[k]?.rk ? p.f[fmt][k].p : 0))).sort((x, y) => y - x).slice(0, 11); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : 0; };
const form = c => `<span class="form">${c.last.map(r => `<i class="${r}">${r}</i>`).join('')}</span>`;

const squads = d => active(d).map(c => ({ c, v: power(d, c, 't20') })).sort((a, b) => b.v - a.v);

export function clubs(d) {
  const rows = squads(d).map(r => ({ ...r, a: list(d, 't20', 'bat', r.c.name)[0], b: list(d, 't20', 'bowl', r.c.name)[0] }));
  return `${head('Clubs', 'Squad rating is the average T20 rating of a club\'s best eleven. The record covers all formats over the last 12 months.')}<div class="wrap"><section class="panel first">${grid([['Club', r => `<a class="cl" href="${href('club', r.c.slug)}">${dot(r.c)}<span class="fn">${e(r.c.name)}</span><span class="sn">${e(r.c.nick || r.c.name)}</span></a>`, 'l'], ['W', r => r.c.w, 'h2'], ['L', r => r.c.l, 'h2'], ['D', r => r.c.d, 'h2'], ['Last five', r => form(r.c), 'h2'], ['Top batter', r => r.a ? `${name(r.a)} ${r.a.f.t20.bat.p}` : '–', 'l h1'], ['Top bowler', r => r.b ? `${name(r.b)} ${r.b.f.t20.bowl.p}` : '–', 'l h1'], ['Squad rating', r => `<strong>${r.v}</strong>`]], rows)}</section></div>`;
}

export function club(d, c) {
  const x = (p, f, k) => p.f[f]?.[k]?.rk ? `<b>${p.f[f][k].p}</b>` : '–', rows = squad(d, c), ranked = ({ p }) => Object.values(p.f).some(f => f.bat?.rk || f.bowl?.rk), rated = rows.filter(ranked), rest = rows.filter(r => !ranked(r)), t = d.meta.teams.indexOf(c.name), ms = d.feed.filter(m => m.t.includes(t)).slice(0, 6);
  const pw = power(d, c, 't20'), pos = squads(d).findIndex(r => r.c === c) + 1;
  return `<section class="hero club" style="--c:${e(c.main)}"><div class="wrap"><div><p class="crumb"><a href="${href('clubs')}">Clubs</a></p><h1>${e(c.name)}</h1><p class="wld">${c.w + c.l + c.d ? `<span><b>${c.w}</b> won</span><span><b>${c.l}</b> lost</span><span><b>${c.d}</b> drawn</span>${form(c)}` : 'No matches in the last 12 months.'}</p></div>${pw ? `<div class="now"><small>T20 squad rating</small>${nums(pw, 'xl')}<p>${pos ? `<b>No. ${pos}</b> of ${squads(d).length} clubs` : ''}</p></div>` : ''}</div></section><div class="wrap"><div class="main-side">${panel('Squad', `${rated.length ? `<div class="scroll"><table class="pin"><thead><tr><th class="l" scope="col">Player</th>${Object.keys(FMT).map(f => `<th scope="col">${FMT[f]} bat</th><th scope="col">${FMT[f]} bowl</th>`).join('')}</tr></thead><tbody>${rated.map(({ p }) => `<tr><td class="l">${player_(p, `<small>${role(p)}</small>`)}</td>${Object.keys(FMT).map(f => ['bat', 'bowl'].map(k => `<td>${x(p, f, k)}</td>`).join('')).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="empty">No player from this club is ranked at the moment.</p>'}${rest.length ? `<h3 class="also">Also in the squad</h3><ul class="names">${rest.map(({ p }) => `<li><a href="${href('player', p.slug)}">${e(p.name)}</a></li>`).join('')}</ul>` : ''}`)}${ms.length ? panel('Latest results', ms.map(m => result(d, m)).join(''), '', 'results') : ''}</div></div>`;
}

/* ---------- methodology ---------- */

export function ballValue(d, s) {
  const k = d.meta.ball, ph = s.over < 6 ? 0 : s.over < 15 ? 1 : 2, price = k.price[s.w][s.over];
  const [r, w] = k.bat[ph], [br, bw] = k.bowl[ph], out = s.hit === 'W', runs = out ? 0 : +s.hit;
  return { bat: runs - r - price * (out - w), bowl: br - runs + price * (out - bw), price, r };
}
export function ballOut(d, s) {
  const v = ballValue(d, s), f = x => `<span class="${x >= 0 ? 'up' : 'dn'}">${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(2)}</span>`;
  return `<table><tbody><tr><th scope="row" class="l">Expected runs from this ball</th><td>${v.r.toFixed(2)}</td></tr><tr><th scope="row" class="l">Cost of a wicket now, in runs</th><td>${v.price.toFixed(2)}</td></tr><tr><th scope="row" class="l">Batter</th><td><b>${f(v.bat)}</b></td></tr><tr><th scope="row" class="l">Bowler</th><td><b>${f(v.bowl)}</b></td></tr></tbody></table>`;
}

export function how(d) {
  const s = { over: 17, w: 4, hit: '6' }, opt = (n, plus = 0) => Array.from({ length: n }, (_, i) => [String(i), String(i + plus)]);
  const rules = [['Scale', '0 to 1000', '0 to 1000'], ['Source', 'Match scorecard', 'Every delivery'], ['Recent form', 'Weighted average of all innings, recent ones counting most', 'The same. An innings loses half its weight in a year, and the whole career keeps a share'], ['Opposition', 'Strength of the attack or batting faced', 'Rating of the individual bowler or batter, ball by ball'], ['Conditions', 'Run-scoring level in the match', 'Run-scoring level in the match and at the ground'], ['Winning', 'Bonus for strong performances in a win', 'Up to 25%, growing with the player\'s part in the win'], ['Strike rate and pressure', 'Scoring rate in limited-overs cricket', 'Runs against the average for that phase, and how far each ball moved the chance of winning'], ['New players', 'Reduced until enough innings are played', 'Reduced until 20 innings'], ['Missed matches', '2% per T20I, 0.5% per ODI, 1% per Test', 'No deduction, because players leave domestic cricket for national duty'], ['Fielding', 'Not rated', 'Catches, stumpings and run-outs, weighted by the value of the wicket. Wicketkeepers are measured against wicketkeepers']];
  return `${head('How ratings work')}<div class="wrap doc">
<section><h2>What the number means</h2><p>Ratings run from 0 to 1000. A rating of 500 marks an established performer, 750 the best few in the country, and 900 is rare. Zero is the level of a tail-ender with the bat or an occasional sixth bowler. Batting, bowling and fielding are rated separately in T20, List A and first-class cricket.</p></section>
<section><h2>Who is rated</h2><p>Players in Sri Lankan domestic cricket. Overseas players in the Lanka Premier League are not ranked, but runs scored and wickets taken against them count in full.</p></section>
<section><h2>How it is calculated</h2><ol><li><b>Delivery.</b> Runs are compared with the average for that phase of the innings, so scoring quickly is rewarded and slow scoring is not. A wicket is priced by how many runs the batting side can still expect with and without it, so an early wicket costs more than a late one.</li><li><b>Match impact.</b> In T20 and List A, part of the value is how far the ball moved the chance of winning. A six in a tight finish is worth more than one after the game is decided.</li><li><b>Adjustment.</b> The scoring level of the ground and the match is removed, and the strength of the opponent on that delivery is added.</li><li><b>Innings.</b> The deliveries are added up. Good work in a win earns a bonus of up to 25%, depending on how much of the win was the player\'s doing. Extreme innings are capped so that one day cannot rewrite a career.</li><li><b>Rating.</b> Every innings counts. Recent ones count most: an innings loses half its weight in a year. The career as a whole keeps a share, so a player who has been away keeps his standing.</li></ol></section>
${d.meta.ball ? `<section><h2>Value of a delivery</h2><p>T20, before match impact, ground and opponent.</p><div class="calc"><div>${pick('ov', 'Over', opt(20, 1), String(s.over))}${pick('wk', 'Wickets down', opt(10), String(s.w))}${pick('hit', 'Outcome', [['0', 'Dot ball'], ['1', '1 run'], ['2', '2 runs'], ['3', '3 runs'], ['4', 'Four'], ['6', 'Six'], ['W', 'Wicket']], s.hit)}</div><div id="ball" aria-live="polite">${ballOut(d, s)}</div></div></section>` : ''}
<section><h2>Compared with the ICC rankings</h2>${grid([['', r => `<b>${r[0]}</b>`, 'l'], ['ICC', r => r[1], 'l'], ['Cric Elo LK', r => r[2], 'l']], rules, 'text')}<p class="src">ICC rules from <a href="https://www.icc-cricket.com/news/mrf-tyres-icc-player-rankings">ICC player rankings</a>.</p></section>
<section><h2>What is included</h2><p>Lanka Premier League since 2020, and the Major Clubs T20, Major Clubs Limited Over and Major League tournaments since 2024. Matches without ball-by-ball data are not counted, so some players have more cricket behind them than their ratings show. Official international and first-class totals on player pages come from Wikipedia, are checked against our own count before they are used, and play no part in the ratings. Fielding ratings use dismissals only: dropped catches and runs saved are not in the data. Captaincy is not rated.</p></section>
<section><h2>Updates</h2><p>The site looks for new match data every three hours and recalculates when there is any. Ratings move once Cricsheet has released a match\'s ball-by-ball data. Until then only the score is listed.</p></section>
<section><h2>Player photos</h2><p>Photos are used with the permission of the player and the photographer, who is credited on the page. To have a photo removed, contact us and it will be taken down within 48 hours.</p></section></div>`;
}

const MARKS = ['M15.6 49L15.6 49.1L15.8 49.1L16.6 48.9L18 48.3L20.2 47.4L20.3 47.5L23.8 51L23.9 51.1L23.8 51.3L21.5 52.3L18.1 53.7L18 53.8L18.3 54.2L19.1 55.2L19.9 56.2L21.3 57.5L22.9 58.6L24.5 59.6L26.2 60.3L28.1 60.9L30.1 61.3L32.1 61.5L34 61.5L35.2 61.3L36.4 61.1L38.1 60.7L39.2 60.3L40.8 59.6L41.8 59L43.3 58L44.2 57.2L45.5 56L46.3 55L47.4 53.5L48.1 52.4L49 50.7L49.5 49.4L50 48.1L50.4 46.8L50.8 44.9L51 42.6L51.1 40.7L50.8 38.3L50.4 35.9L49.8 33.4L48.9 30.9L47.8 28.3L47.7 28.2L47.5 28.3L46 30.4L45.9 30.5L41.2 28.8L41.2 28.6L44.1 24.4L44.8 23.3L44.8 23.2L42.9 20.7L38.5 15.9L36.8 13.8L35.8 12.3L34.3 9.6L33.4 8.1L32.5 6.8L31.6 5.6L30.4 4.4L29.4 3.6L28.4 3L27.3 2.6L26.1 2.5L25.3 2.5L24.6 2.6L24 2.8L23.4 3L22.8 3.3L22.3 3.7L21.3 4.6L20.5 5.7L19.9 7.1L19.4 8.6L19.1 10.1L18.9 11.9L18.5 19.1L18.3 20.7L18.1 22.4L17.6 24.6L15.7 30.7L15.1 33.1L14.5 35.6L14.2 37.7L14.1 40.5L14.2 42.2L14.3 43.5L14.7 46.1L15.1 47.5ZM36.8 34.2L39.4 30.9L39.5 30.9L44.2 32.5L44.3 32.7L44.3 32.8L43 34.5L41.5 36.4L41.3 36.4L36.8 34.4L36.8 34.3ZM32.2 39L34.8 36.4L34.9 36.3L39.4 38.4L39.5 38.5L39.5 38.6L38.2 40.1L36.7 41.6L36.5 41.7L32.3 39.2L32.2 39.1ZM27.6 43L30.1 40.9L30.2 40.9L34.5 43.4L34.6 43.6L34.5 43.7L33.2 44.9L31.7 46.1L31.5 46.2L27.6 43.2L27.6 43.1ZM22.8 46.1L25.2 44.7L25.3 44.6L29.3 47.6L29.4 47.8L29.3 47.9L27.9 48.9L26.4 49.8L26.2 49.8L22.8 46.4L22.7 46.3Z', 'M15.4 48.4L15.5 48.5L15.6 48.5L17.1 48L19.3 47.2L21.6 46.1L21.8 46.1L26.2 50.3L26.3 50.5L26.2 50.6L25 51.3L22.6 52.5L20.9 53.2L18.5 54.1L18.4 54.2L18.4 54.3L18.7 54.7L19.9 56.2L20.9 57.1L21.8 57.9L23.4 58.9L25.1 59.8L26.2 60.3L27.5 60.7L29.4 61.2L31.4 61.5L33.4 61.5L34.6 61.4L36.4 61.1L37.6 60.9L39.2 60.3L40.3 59.8L41.8 59L42.8 58.3L44.2 57.2L45.5 56L46.3 55L47.4 53.5L48.1 52.4L49 50.7L49.5 49.4L50 48.1L50.4 46.8L50.8 44.9L51 42.6L51.1 40.7L50.8 38.3L50.5 36.4L49.9 33.9L49.1 31.4L48.1 29L48 28.9L47.8 28.9L45.5 32.2L45.3 32.5L45.2 32.6L39.5 30.1L39.5 29.9L42.4 25.9L44.5 22.8L44.5 22.7L42.9 20.7L38.5 15.9L36.8 13.8L35.8 12.3L34.3 9.6L33.4 8.1L32.5 6.8L31.6 5.6L30.6 4.6L29.6 3.8L28.6 3.1L27.5 2.7L26.7 2.5L26.1 2.5L24.8 2.6L24.2 2.7L23.6 2.9L23 3.2L22.4 3.6L21.5 4.4L20.7 5.5L20 6.8L19.5 8.3L19.2 9.7L18.9 11.6L18.8 13.5L18.5 19.1L18.3 20.7L18.1 22.4L17.6 24.6L15.7 30.7L15.1 33.1L14.5 35.6L14.2 37.7L14.1 40.5L14.2 42.9L14.6 45.4L14.9 46.8ZM32.3 38.1L34.8 35.5L37.1 32.8L37.2 32.7L42.9 35.2L43 35.3L43 35.5L42.8 35.7L40.7 38.2L38.6 40.5L37.5 41.6L37.4 41.5L32.3 38.3L32.3 38.2ZM24.9 44.4L24.8 44.3L24.9 44.2L26.9 42.8L29.6 40.6L29.7 40.6L34.9 43.8L35 44L34.9 44.1L34.3 44.7L32.1 46.6L30.6 47.7L29.3 48.6L29.1 48.6Z'];
export const mark = (size = 34, color = '#f4b41a') => `<svg viewBox="12 1 42 62" width="${Math.round(size * 42 / 62)}" height="${size}" aria-hidden="true"><path fill="${color}" d="${MARKS[size < 40 ? 1 : 0]}"/></svg>`;
export const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0a2550"/><path transform="translate(5.6 6) scale(.81)" fill="#f4b41a" d="${MARKS[1]}"/></svg>`;

export const privacy = () => `${head('Privacy')}<div class="wrap doc">
<section><h2>What this site keeps</h2><p>Cric Elo LK has no accounts, no forms, no advertising and no tracking. It does not collect personal information from visitors.</p></section>
<section><h2>In your browser</h2><p>The site remembers your last filters, the last two players you compared and the last five players you opened, so they are there when you come back. This stays in your browser. Clearing your browser data removes it.</p></section>
<section><h2>Hosting</h2><p>The pages are served by GitHub Pages, which may log visitors\' IP addresses for security. See the <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub privacy statement</a>.</p></section>
<section><h2>Player information</h2><p>Names, clubs and match figures come from published match data. To correct something, open an issue on <a href="https://github.com/theenuka/cric-elo-lk/issues">GitHub</a>.</p></section></div>`;

export const NAV = [['home', 'Home'], ['rankings', 'Rankings'], ['results', 'Results'], ['stats', 'Stats'], ['clubs', 'Clubs'], ['compare', 'Compare'], ['how', 'How it works']];
const LINE = { home: 'M4 11.2 12 4.5l8 6.7V20h-5.4v-5.6H9.4V20H4Z', rankings: 'M4 20v-7h5v7M9.5 20V5h5v15M15 20v-10h5v10M3 20h18', results: 'M3.5 5.5h17v13h-17ZM12 5.5v13M6.5 10h2.7M6.5 14h2.7M14.8 10h2.7M14.8 14h2.7', stats: 'M4 5v15h16M8 15.5l4-4.5 3 2.5 5-6.5', clubs: 'M12 3.8 19.5 6v6c0 4.2-3 6.9-7.5 8.7C7.5 18.9 4.5 16.2 4.5 12V6Z' };
const cur = (k, on) => k === on ? ' aria-current="page"' : '';
export const top = (on, sample) => `<a class="skip" href="#main">Skip to content</a><header class="top"><div class="wrap"><a class="mark" href="${href('home')}">${mark(36)}<span>Cric Elo LK</span></a><nav aria-label="Main">${NAV.map(([k, v]) => `<a href="${href(k)}" data-k="${k}"${cur(k, on)}>${v}</a>`).join('')}</nav><div class="find"><label class="vh" for="q">Search players and clubs</label><input id="q" type="search" placeholder="Search players" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="hits"><ul id="hits" hidden></ul></div><button type="button" id="seek" aria-label="Search" aria-expanded="false"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13Zm4.8-1.7 5.2 5.2"/><path d="M5.5 5.5l13 13M18.5 5.5l-13 13"/></svg></button></div></header>${sample ? '<p class="demo">Demo data. Players and clubs are fictional.</p>' : ''}`;
// Within thumb's reach on a phone.
export const dock = on => `<nav class="dock" aria-label="Sections">${Object.entries(LINE).map(([k, p]) => `<a href="${href(k)}" data-k="${k}"${cur(k, on)}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="${p}"/></svg>${NAV.find(n => n[0] === k)[1]}</a>`).join('')}</nav>`;
export const foot = (d, social = {}) => `<footer><div class="wrap"><a class="mark" href="${href('home')}">${mark(44)}<span>Cric Elo LK</span></a><nav aria-label="Footer">${NAV.slice(1).map(([k, v]) => `<a href="${href(k)}">${v}</a>`).join('')}${Object.entries(social).filter(x => x[1]).map(([k, u]) => `<a href="${e(u)}" rel="me">${k[0].toUpperCase()}${k.slice(1)}</a>`).join('')}</nav><p><a href="${href('privacy')}">Privacy</a>. ${d.meta.sample ? 'Demo data. All players, clubs and results shown are fictional. ' : ''}Career totals from <a href="https://en.wikipedia.org/wiki/Wikipedia:Reusing_Wikipedia_content">Wikipedia</a> under CC BY-SA 4.0. Match data from <a href="https://cricsheet.org">Cricsheet</a> under <a href="https://opendatacommons.org/licenses/by/1-0/">ODC-BY 1.0</a>. Not affiliated with Sri Lanka Cricket or the ICC.</p></div></footer>`;
