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
  ? `<span class="ph ${cls}"><img src="${e(assets + p.photo.file.replace(/^\//, ''))}" alt="" loading="lazy"></span>`
  : `<span class="ph ${cls}" aria-hidden="true" style="background:${e(p.c.main)}">${e(initials(p.name))}</span>`;

const dot = c => `<i class="dot" style="background:${e(c.main)}"></i>`;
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

function topTen(d, fmt, kind) {
  const rows = list(d, fmt, kind).slice(0, 10), [a, ...rest] = rows;
  if (!a) return '';
  const x = p => p.f[fmt][kind];
  return panel(KIND[kind], `<a class="lead" href="${href('player', a.slug)}">${photo(a, 'lg')}<span><b>${e(a.name)}</b><small>${dot(a.c)}${e(a.c.nick || a.c.name)}</small></span><strong>${x(a).p}</strong></a><ol class="ten" start="2">${rest.map(p => `<li><span class="rk">${x(p).rk}</span>${kind === 'all' ? '' : shift(x(p))}${name(p)}<small>${dot(p.c)}${e(p.c.short)}</small><strong>${x(p).p}</strong></li>`).join('')}</ol>`, `<a class="more" href="${href('rankings')}" data-go="${fmt},${kind}">Full table</a>`);
}
export const tops = (d, fmt) => ['bat', 'bowl', 'all', 'field'].map(k => topTen(d, fmt, k)).join('');

const score = (d, m, t) => m.i.filter(i => i.t === t).map(i => `${i.r}${i.w === 10 ? '' : `/${i.w}`}${i.dec ? 'd' : ''}`).join(' & ');
const when = m => m.to && m.to !== m.d ? `${m.d.slice(5, 7) === m.to.slice(5, 7) ? +m.d.slice(8, 10) : short(m.d)}–${short(m.to)}` : short(m.d);
const nick = (d, t) => d.meta.nick?.[t] || d.meta.teams[t];
const abbr = (d, t) => { const n = d.meta.teams[t]; return d.club[n]?.short || n; };
const verdict = (d, m) => e(m.res.replace(d.meta.teams[m.won ?? m.t[0]], nick(d, m.won ?? m.t[0])));
const result = (d, m, group) => { const tag = m.id ? 'a' : 'div';
  return `<${tag} class="res"${m.id ? ` href="${href('match', m.id)}"` : ''}><small>${group ? e(m.v || FMT[m.f]) : `${when(m)}, ${FMT[m.f]}`}</small>${m.t.map(t => `<span class="${m.won === t ? 'w' : ''}"><em>${dot(d.club[d.meta.teams[t]] || { main: '#5b6470' })}${e(nick(d, t))}</em><b>${score(d, m, t)}</b></span>`).join('')}<small>${verdict(d, m)}</small></${tag}>`; };
// The strip of recent scores at the top of the home page.
const strip = d => `<section class="strip" aria-label="Latest scores" tabindex="0">${d.feed.slice(0, 14).map(m => { const tag = m.id ? 'a' : 'div', by = m.res.replace(/^.* (won by .*)$/, '$1');
  return `<${tag} class="card"${m.id ? ` href="${href('match', m.id)}"` : ''}><small>${FMT[m.f]}, ${when(m)}</small>${m.t.map(t => `<span class="${m.won === t ? 'w' : ''}"><em>${dot(d.club[d.meta.teams[t]] || { main: '#5b6470' })}${e(abbr(d, t))}</em><b>${score(d, m, t)}</b></span>`).join('')}<small>${m.won == null ? e(m.res) : `${e(abbr(d, m.won))} ${e(by)}`}</small></${tag}>`; }).join('')}<a class="card all" href="${href('results')}">All results</a></section>`;
// What the ratings in this format include, and what is still to come.
export const cover = (d, fmt) => { const n = (d.waiting || []).filter(m => m.f === fmt).length;
  return `${FMT[fmt]} ratings include every match to ${day(d.meta.upto[fmt])}.${n ? ` ${n} later match${n > 1 ? 'es are' : ' is'} waiting for ball-by-ball data.` : ''}`; };

function movers(d) {
  const top = d.movers.filter(m => m.mv > 0 && m.rk <= 50).slice(0, 5), low = d.movers.filter(m => m.mv < 0 && m.pr <= 50).slice(-5).reverse();
  const cols = [['Player', m => player_(d.by[m.id], `<small>${FMT[m.fmt]} ${KIND[m.kind].toLowerCase()}</small>`)], ['Key innings', m => e(m.did.replace(/ v (.*)$/, (s, t) => ` v ${nick(d, d.meta.teams.indexOf(t))}`)), 'l h2'], ['Rank', m => `${m.pr} → ${m.rk}`, 'h2'], ['Rating', m => `<strong>${m.p}</strong>`], ['Change', m => signed(m.mv)]];
  return grid(cols, top, 'mov') + `<h3>Fallers</h3>` + grid(cols, low, 'mov');
}

export const home = (d, fmt = 't20') => `${strip(d)}<div class="wrap"><div class="title"><h1>Sri Lanka domestic player ratings</h1><p>${num(Object.values(d.meta.matches).reduce((a, b) => a + b, 0))} matches and ${num(d.meta.balls)} deliveries since 2020. ${updated(d)}.</p></div>
<div class="bar">${tabs('home', FMT, fmt, 'Format')}<p class="cover" id="cover">${cover(d, fmt)}</p></div><div class="four" id="tops">${tops(d, fmt)}</div>
<div class="main-side">${panel('Biggest movers', `<h3>Risers</h3>${movers(d)}`, `<span>${short(d.meta.since)} to ${short(d.meta.last)}</span>`)}
${panel('Squad ratings', `<ol class="ten sq">${squads(d).slice(0, 14).map(({ c, v }, i) => `<li><span class="rk">${i + 1}</span><a href="${href('club', c.slug)}">${dot(c)}${e(c.nick || c.name)}</a>${form(c)}<strong>${v}</strong></li>`).join('')}</ol>`, `<a class="more" href="${href('clubs')}">All clubs</a>`)}</div></div>`;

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
  if (!rows.length) return '<p class="empty">No ranked players from this club in this format.</p>';
  if (sort) rows = [...rows].sort((a, b) => val(b, sort) - val(a, sort));
  if (s.sort === 'Best') rows = [...rows].sort((a, b) => b.f[s.fmt][s.kind].peak[0] - a.f[s.fmt][s.kind].peak[0]);
  const all = s.kind === 'all', shown = rows.slice(0, s.n || 50), th = (k, t, c = '', title = '') => `<th scope="col" class="${c}"${title ? ` title="${title}"` : ''}${(s.sort || 'Rating') === k ? ' aria-sort="descending"' : ''}><button type="button" data-sort="${k}">${t}</button></th>`;
  const lead = !s.sort && !all ? shown[0] : null, L = lead?.f[s.fmt][s.kind];
  return `${lead ? `<a class="one" href="${href('player', lead.slug)}" style="--c:${e(lead.c.main)}">${photo(lead, 'xl')}<span class="who"><small>No. 1${s.club ? ` at ${e(lead.c.nick || lead.c.name)}` : ''}</small><b>${e(lead.name)}</b><span class="cb">${e(lead.c.name)}</span>${plates(L.h, s.kind)}</span>${spark(L.h, 260, 84)}<span class="big"><strong>${L.p}</strong><small>Career best ${L.peak[0]}, ${mon(L.peak[1])} ${L.peak[1].slice(0, 4)}</small></span></a>` : ''}<div class="scroll"><table class="rank${all ? '' : ' icc'}"><thead>${all ? '' : `<tr class="over"><th colspan="4"></th><th colspan="${cols.length}" class="h2 yr">Last 12 months</th><th colspan="3"></th></tr>`}<tr><th scope="col">Pos</th>${all ? '' : '<th scope="col"><span class="vh">Movement</span></th>'}<th scope="col" class="l">Player</th>${all ? '' : '<th scope="col" class="l fv">Last five</th>'}${cols.map(c => th(c[0], c[0], c[2], c[3])).join('')}${all ? '' : '<th scope="col" class="h1 l tr">Trend</th>'}${th('Rating', 'Rating')}${all ? '' : th('Best', 'Career best', 'h1')}</tr></thead><tbody>${shown.map(p => { const x = p.f[s.fmt][s.kind];
    if (p === lead) return '';
    return `<tr><td class="rk">${s.club ? shown.indexOf(p) + 1 : x.rk}</td>${all ? '' : `<td class="mvc">${s.club ? `<small>No. ${x.rk}</small>` : shift(x)}</td>`}<td class="l">${player_(p, all ? undefined : form5(p.c, five(x.h, s.kind)))}</td>${all ? '' : `<td class="l fv">${plates(x.h, s.kind)}</td>`}${cols.map(c => `<td class="${c[2] || ''}">${c[4] ? c[4](x) : val(p, c)}</td>`).join('')}${all ? '' : `<td class="h1 tr">${spark(x.h)}</td>`}<td class="rt">${x.p}</td>${all ? '' : `<td class="h1 pk"><b>${x.peak[0]}</b> <small>v ${e(abbr(d, x.peak[2]))}, ${mon(x.peak[1])} ${x.peak[1].slice(0, 4)}</small></td>`}</tr>`; }).join('')}</tbody></table></div>${rows.length > shown.length ? `<p class="foot"><button type="button" class="btn" id="more">Show ${Math.min(50, rows.length - shown.length)} more</button></p>` : ''}`;
}

export const rankings = (d, s = { fmt: 't20', kind: 'bat', club: '', n: 50 }) => `<div class="wrap"><div class="title"><h1>Player rankings</h1><p id="cover">${cover(d, s.fmt)}</p></div>
<div class="bar">${tabs('fmt', FMT, s.fmt, 'Format')}${tabs('kind', KIND, s.kind, 'Discipline')}${pick('club-pick', 'Club', [['', 'All clubs'], ...active(d).map(c => [c.name, c.name])], s.club)}</div><section class="panel" id="ranks">${table(d, s)}</section><p class="note">Ranked after ${d.meta.need.play} innings (${d.meta.need.field} in the field) and an appearance in the last 12 months, or 15 for first-class. ${updated(d)}.</p></div>`;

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
  const draw = lines.map(l => `<path class="ln" stroke="${e(l.color)}" d="M${l.h.map((x, i) => `${X(l, i).toFixed(1)} ${Y(x[1]).toFixed(1)}`).join('L')}"/>${l.h.map((x, i) => `<circle class="pt" fill="${e(l.color)}" cx="${X(l, i).toFixed(1)}" cy="${Y(x[1]).toFixed(1)}" r="2.5" data-t="${e(`${lines.length > 1 ? l.name + ', ' : ''}${day(x[0])}|${x[3]} v ${teams[x[2]]}|${x[1]}`)}"/>`).join('')}`).join('');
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

const COMPS = [['Domestic', [['lpl', 'Lanka Premier League'], ['club', 'Club T20'], ['od', 'List A'], ['fc', 'First-class']]], ['International', [['test', 'Tests'], ['odi', 'ODIs'], ['t20i', 'T20Is']]]];
export function record(p, kind) {
  const has = COMPS.map(([g, cs]) => [g, cs.filter(([k]) => p.rec?.[k])]).filter(x => x[1].length);
  if (!has.length) return '';
  const cols = kind === 'bowl' ? [['Mat', r => r[0]], ['Inns', r => r[2][0]], ['Overs', r => ov(r[2][1])], ['Runs', r => num(r[2][2])], ['Wkts', r => `<b>${r[2][3]}</b>`], ['Best', r => r[2][4] || '–'], ['Avg', r => fix(r[2][2], r[2][3])], ['Econ', r => fix(r[2][2], r[2][1], 6)], ['SR', r => fix(r[2][1], r[2][3], 1, 1)], ['5w', r => r[2][5]]]
    : kind === 'field' ? [['Mat', r => r[0]], ['Catches', r => r[3][0]], ['Stumpings', r => r[3][1]], ['Run-outs', r => r[3][2]]]
      : [['Mat', r => r[0]], ['Inns', r => r[1][0]], ['NO', r => r[1][1]], ['Runs', r => `<b>${num(r[1][2])}</b>`], ['HS', r => r[1][3] || '–'], ['Avg', r => fix(r[1][2], r[1][0] - r[1][1])], ['SR', r => fix(r[1][2], r[1][4], 100, 1)], ['100', r => r[1][5]], ['50', r => r[1][6]], ['4s', r => r[1][7]], ['6s', r => r[1][8]]];
  return panel('Career record', `<div class="scroll"><table class="rec"><thead><tr><th scope="col" class="l">Competition</th>${cols.map(c => `<th scope="col">${c[0]}</th>`).join('')}</tr></thead>${has.map(([g, cs]) => `<tbody><tr class="grp"><th scope="colgroup" colspan="${cols.length + 1}" class="l">${g}</th></tr>${cs.map(([k, n]) => `<tr><td class="l">${n}</td>${cols.map(c => `<td>${c[1](p.rec[k])}</td>`).join('')}</tr>`).join('')}</tbody>`).join('')}</table></div><p class="foot cover">Counted from ball-by-ball data: Lanka Premier League since 2020, club cricket since 2024, and internationals. Older club seasons are not available. International totals can be a little below the official ones, because some matches have no public ball-by-ball data.</p>`);
}

export function playerBody(d, p, fmt, kind, w) {
  const x = p.f[fmt][kind], bat = kind === 'bat', field = kind === 'field', cols = (bat ? batCols : field ? fieldCols : bowlCols)(['Year', r => r[0] === 'Career' ? '<b>Total</b>' : r[0], 'l']);
  const met = d.duels.filter(r => r[0] === fmt && r[bat ? 1 : 2] === p.id).map(r => ({ o: d.by[r[bat ? 2 : 1]], b: r[3], r: r[4], w: r[5] })).filter(r => r.o).sort((a, b) => b.b - a.b).slice(0, 8);
  const form = x.h.map((r, i) => [r, i ? r[1] - x.h[i - 1][1] : null]).slice(-10).reverse();
  return `${facts(x, kind)}${panel('Rating history', `<div id="chart">${chart([{ h: x.h, color: '#0b4aa2', name: p.name }], d.meta.teams, w)}</div>`, `<span>Last ${x.h.length} innings</span>`)}
${record(p, kind)}
${panel(`${KIND[kind]} by year`, grid(cols, [...x.yr, ['Career', x.st]], 'last'))}
<div class="${field ? '' : 'halves'}">${panel('Recent innings', grid([['Date', r => dy(r[0][0]), 'l'], ['Opposition', r => `<span class="fn">${e(nick(d, r[0][2]))}</span><span class="sn">${e(abbr(d, r[0][2]))}</span>`, 'l'], [bat ? 'Score' : field ? 'Dismissals' : 'Figures', r => e(r[0][3]), 'nw'], ['Rating', r => r[0][1]], ['+/−', r => r[1] == null ? '–' : signed(r[1])]], form))}
${field ? '' : `<div>${panel(fmt === 'fc' ? 'By innings' : 'By phase', grid(bat ? [['', r => r[0], 'l'], ['Runs', r => r[1][0]], ['Balls', r => r[1][1]], ['Outs', r => r[1][2]], ['Avg', r => fix(r[1][0], r[1][2])], ['SR', r => fix(r[1][0], r[1][1], 100, 1)]] : [['', r => r[0], 'l'], ['Overs', r => ov(r[1][1])], ['Runs', r => r[1][0]], ['Wkts', r => r[1][2]], ['Econ', r => fix(r[1][0], r[1][1], 6)], ['SR', r => fix(r[1][1], r[1][2], 1, 1)]], x.ph.map((v, i) => [PHASE[fmt][i], v])))}
${met.length ? panel(bat ? 'Against bowlers' : 'Against batters', grid([[bat ? 'Bowler' : 'Batter', r => name(r.o), 'l'], ['Balls', r => r.b], ['Runs', r => r.r], ['Outs', r => r.w], ['SR', r => fix(r.r, r.b, 100, 1)]], met), '<span>Min. 12 balls</span>') : ''}</div>`}</div>`;
}

export function player(d, p, s) {
  const t = s || best(p), kinds = Object.fromEntries(['bat', 'bowl', 'field'].filter(k => p.f[t.fmt][k]).map(k => [k, KIND[k]])), fmts = Object.fromEntries(Object.entries(FMT).filter(([k]) => p.f[k]));
  const cell = x => x ? `<strong>${x.p}</strong> <small class="nw">${x.rk ? `No. ${x.rk}` : 'Unranked'}</small>` : '–';
  const high = f => { const h = ['bat', 'bowl'].map(k => p.f[f][k]).filter(Boolean).sort((a, b) => b.p - a.p)[0]; if (!h) return '–'; return `${h.peak[0]} <small class="nw">${mon(h.peak[1])} ${h.peak[1].slice(0, 4)}</small>`; };
  return `<div class="phead"><div class="wrap">${photo(p, 'xl')}<div class="pid"><h1>${e(p.name)}</h1><p>${role(p)}, <a href="${href('club', p.c.slug)}">${e(p.c.name)}</a></p>${p.photo ? `<p class="credit">Photo: ${e(p.photo.credit)} (${e(p.photo.licence)})</p>` : ''}<a class="btn" href="${href('compare')}" data-with="${e(p.slug)}">Compare</a></div>
${grid([['Format', f => FMT[f], 'l'], ['Batting', f => cell(p.f[f].bat)], ['Bowling', f => cell(p.f[f].bowl)], ['All-round', f => cell(p.f[f].all), 'h2'], ['Fielding', f => cell(p.f[f].field)], ['Career high', high, 'h1']], Object.keys(fmts), 'sum')}</div></div>
<div class="wrap"><div class="bar">${tabs('fmt', fmts, t.fmt, 'Format')}${tabs('kind', kinds, t.kind, 'Discipline')}</div><div id="pbody">${playerBody(d, p, t.fmt, t.kind)}</div></div>`;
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
${panel('Head to head', met.length ? grid([['Batter', m => name(d.by[m[1]]), 'l'], ['Bowler', m => name(d.by[m[2]]), 'l'], ['Balls', m => m[3]], ['Runs', m => m[4]], ['Outs', m => m[5]], ['SR', m => fix(m[4], m[3], 100, 1)]], met) : `<p class="empty">Fewer than 12 balls between them in ${FMT[fmt].toLowerCase().replace('t20', 'T20')} cricket.</p>`)}`;
}

export function compare(d, a, b, fmt = 't20', w) {
  const box = (p, id, label) => `<div class="side">${photo(p, 'lg')}<div><label for="${id}">${label}</label><input id="${id}" list="names" value="${e(p.name)}" autocomplete="off" spellcheck="false"><small>${dot(p.c)}${e(p.c.name)}</small></div></div>`;
  return `<div class="wrap"><div class="title"><h1>Compare players</h1></div><div class="sides">${box(a, 'pa', 'Player 1')}${box(b, 'pb', 'Player 2')}</div><datalist id="names">${d.players.map(p => `<option value="${e(p.name)}">`).join('')}</datalist><div class="bar">${tabs('fmt', FMT, fmt, 'Format')}</div><div id="duel">${duel(d, a, b, fmt, w)}</div></div>`;
}

/* ---------- results ---------- */

export function resultList(d, s = { fmt: '', n: 36 }) {
  const all = d.feed.filter(m => !s.fmt || m.f === s.fmt), by = new Map();
  for (const m of all.slice(0, s.n)) { const k = `${when(m)} ${(m.to || m.d).slice(0, 4)}|${m.f}|${m.id ? '' : 1}`; by.set(k, [...(by.get(k) || []), m]); }
  return `${[...by].map(([k, ms]) => { const [w, f, late] = k.split('|');
    return `<section class="round"><h2>${w}<small>${FMT[f]}</small>${late ? '<small class="late">Scores only, ratings to follow</small>' : ''}</h2><div class="games">${ms.map(m => result(d, m, true)).join('')}</div></section>`; }).join('')}${all.length > s.n ? '<p><button type="button" class="btn" id="older">Show older results</button></p>' : ''}`;
}
export const results = (d, s = { fmt: '', n: 36 }) => `<div class="wrap"><div class="title"><h1>Results</h1><p>Open a match for its scorecard and rating changes.${(d.waiting || []).length ? ' Newer matches show the score only until their ball-by-ball data is released.' : ''}</p></div><div class="bar">${tabs('res', { '': 'All', ...FMT }, s.fmt, 'Format')}</div><div id="results">${resultList(d, s)}</div></div>`;

export function match(d, m) {
  const who = r => d.by[r[0]] ? name(d.by[r[0]]) : e(m.n?.[r[0]] || r[0]), T = i => e(d.meta.teams[i]), nth = {};
  return `<div class="wrap"><div class="title"><p><a href="${href('results')}">Results</a></p><h1>${T(m.t[0])} v ${T(m.t[1])}</h1><p>${FMT[m.f]}, ${e(m.v)}, ${day(m.d)}</p></div>
<section class="panel mt">${m.t.map(t => `<p class="${m.won === t ? 'w' : ''}"><span>${T(t)}</span><b>${score(d, m, t)}</b></p>`).join('')}<p class="rs">${e(m.res)}</p></section>
${m.i.map(i => { nth[i.t] = (nth[i.t] || 0) + 1; return `<h2 class="inn">${T(i.t)}${m.f === 'fc' ? `, ${nth[i.t] === 1 ? '1st' : '2nd'} innings` : ''} <span>${i.r}${i.w === 10 ? ' all out' : `/${i.w}${i.dec ? ' declared' : ''}`} (${ov(i.b)} ov)</span></h2><div class="halves">${panel('Batting', grid([['Batter', who, 'l'], ['R', r => `<b>${r[1]}${r[5] ? '' : '*'}</b>`], ['B', r => r[2]], ['4s', r => r[3], 'h2'], ['6s', r => r[4], 'h2'], ['SR', r => fix(r[1], r[2], 100, 1), 'h2'], ['Rating', r => r[6]], ['+/−', r => signed(r[7])]], i.bat))}${panel('Bowling', grid([['Bowler', who, 'l'], ['O', r => ov(r[1])], ['R', r => r[2]], ['W', r => `<b>${r[3]}</b>`], ['Econ', r => fix(r[2], r[1], 6), 'h2'], ['Rating', r => r[4]], ['+/−', r => signed(r[5])]], i.bowl))}</div>`; }).join('')}</div>`;
}

/* ---------- clubs ---------- */

const squad = (d, c) => d.players.filter(p => p.club === c.name).map(p => ({ p, b: best(p) })).filter(x => x.b).sort((a, b) => (!!b.b.x.rk - !!a.b.x.rk) || b.b.x.p - a.b.x.p);
const power = (d, c, fmt) => { const v = d.players.filter(p => p.club === c.name).map(p => Math.max(0, ...['bat', 'bowl'].map(k => p.f[fmt]?.[k]?.rk ? p.f[fmt][k].p : 0))).sort((x, y) => y - x).slice(0, 11); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : 0; };
const form = c => `<span class="form">${c.last.map(r => `<i class="${r}">${r}</i>`).join('')}</span>`;

const squads = d => active(d).map(c => ({ c, v: power(d, c, 't20') })).sort((a, b) => b.v - a.v);

export function clubs(d) {
  const rows = squads(d).map(r => ({ ...r, a: list(d, 't20', 'bat', r.c.name)[0], b: list(d, 't20', 'bowl', r.c.name)[0] }));
  return `<div class="wrap"><div class="title"><h1>Clubs</h1><p>Squad rating is the average T20 rating of a club's best eleven. Record covers all formats over the last 12 months.</p></div><section class="panel">${grid([['Club', r => `<a class="cl" href="${href('club', r.c.slug)}">${dot(r.c)}${e(r.c.name)}</a>`, 'l'], ['W', r => r.c.w, 'h2'], ['L', r => r.c.l, 'h2'], ['D', r => r.c.d, 'h2'], ['Last five', r => form(r.c), 'h2'], ['Top batter', r => r.a ? `${name(r.a)} ${r.a.f.t20.bat.p}` : '–', 'l h1'], ['Top bowler', r => r.b ? `${name(r.b)} ${r.b.f.t20.bowl.p}` : '–', 'l h1'], ['Squad rating', r => `<strong>${r.v}</strong>`]], rows)}</section></div>`;
}

export function club(d, c) {
  const x = (p, f, k) => p.f[f]?.[k]?.rk ? p.f[f][k].p : '–', rows = squad(d, c), t = d.meta.teams.indexOf(c.name), ms = d.feed.filter(m => m.t.includes(t)).slice(0, 6);
  return `<div class="wrap"><div class="title"><p><a href="${href('clubs')}">Clubs</a></p><h1>${dot(c)}${e(c.name)}</h1><p>Won ${c.w}, lost ${c.l}, drawn ${c.d} in the last 12 months.</p></div><div class="main-side">${panel('Squad', `<div class="scroll"><table><thead><tr><th class="l" scope="col">Player</th>${Object.keys(FMT).map(f => `<th scope="col" class="${f === 't20' ? '' : 'h2'}">${FMT[f]} bat</th><th scope="col" class="${f === 't20' ? '' : 'h2'}">${FMT[f]} bowl</th>`).join('')}</tr></thead><tbody>${rows.map(({ p }) => `<tr><td class="l">${player_(p, `<small>${role(p)}</small>`)}</td>${Object.keys(FMT).map(f => ['bat', 'bowl'].map(k => `<td class="${f === 't20' ? '' : 'h2'}">${x(p, f, k)}</td>`).join('')).join('')}</tr>`).join('')}</tbody></table></div>`)}${ms.length ? panel('Latest results', ms.map(m => result(d, m)).join(''), '', 'results') : ''}</div></div>`;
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
  return `<div class="wrap doc"><div class="title"><h1>Methodology</h1></div>
<section><h2>What the number means</h2><p>Ratings run from 0 to 1000. A rating of 500 marks an established performer, 750 the best few in the country, and 900 is rare. Zero is the level of a tail-ender with the bat or an occasional sixth bowler. Batting, bowling and fielding are rated separately in T20, List A and first-class cricket.</p></section>
<section><h2>Who is rated</h2><p>Players in Sri Lankan domestic cricket. Overseas players in the Lanka Premier League are not ranked, but runs scored and wickets taken against them count in full.</p></section>
<section><h2>How it is calculated</h2><ol><li><b>Delivery.</b> Runs are compared with the average for that phase of the innings, so scoring quickly is rewarded and slow scoring is not. A wicket is priced by how many runs the batting side can still expect with and without it, so an early wicket costs more than a late one.</li><li><b>Match impact.</b> In T20 and List A, part of the value is how far the ball moved the chance of winning. A six in a tight finish is worth more than one after the game is decided.</li><li><b>Adjustment.</b> The scoring level of the ground and the match is removed, and the strength of the opponent on that delivery is added.</li><li><b>Innings.</b> The deliveries are added up. Good work in a win earns a bonus of up to 25%, depending on how much of the win was the player\'s doing. Extreme innings are capped so that one day cannot rewrite a career.</li><li><b>Rating.</b> Every innings counts. Recent ones count most: an innings loses half its weight in a year. The career as a whole keeps a share, so a player who has been away keeps his standing.</li></ol></section>
${d.meta.ball ? `<section><h2>Value of a delivery</h2><p>T20, before match impact, ground and opponent.</p><div class="calc"><div>${pick('ov', 'Over', opt(20, 1), String(s.over))}${pick('wk', 'Wickets down', opt(10), String(s.w))}${pick('hit', 'Outcome', [['0', 'Dot ball'], ['1', '1 run'], ['2', '2 runs'], ['3', '3 runs'], ['4', 'Four'], ['6', 'Six'], ['W', 'Wicket']], s.hit)}</div><div id="ball" aria-live="polite">${ballOut(d, s)}</div></div></section>` : ''}
<section><h2>Compared with the ICC rankings</h2>${grid([['', r => `<b>${r[0]}</b>`, 'l'], ['ICC', r => r[1], 'l'], ['Cric Elo LK', r => r[2], 'l']], rules, 'text')}<p class="src">ICC rules from <a href="https://www.icc-cricket.com/news/mrf-tyres-icc-player-rankings">ICC player rankings</a>.</p></section>
<section><h2>What is included</h2><p>Lanka Premier League since 2020, and the Major Clubs T20, Major Clubs Limited Over and Major League tournaments since 2024. Matches without ball-by-ball data are not counted, so some players have more cricket behind them than their page shows. Fielding ratings use dismissals only: dropped catches and runs saved are not in the data. Captaincy is not rated.</p></section>
<section><h2>Updates</h2><p>The site looks for new match data every three hours and recalculates when there is any. Ratings move once Cricsheet has released a match\'s ball-by-ball data. Until then only the score is listed.</p></section>
<section><h2>Player photos</h2><p>Photos are used with the permission of the player and the photographer, who is credited on the page. To have a photo removed, contact us and it will be taken down within 48 hours.</p></section></div>`;
}

export const foot = d => `<footer><div class="wrap"><p><b>Cric Elo LK</b></p>${d.meta.sample ? '<p>Demo data. All players, clubs and results shown are fictional.</p>' : ''}<p>Match data from <a href="https://cricsheet.org">Cricsheet</a> under <a href="https://opendatacommons.org/licenses/by/1-0/">ODC-BY 1.0</a>. Not affiliated with Sri Lanka Cricket or the ICC.</p></div></footer>`;

export const NAV = [['home', 'Home'], ['rankings', 'Rankings'], ['results', 'Results'], ['clubs', 'Clubs'], ['compare', 'Compare'], ['how', 'Methodology']];
export const MARK = '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><rect width="28" height="28" rx="5" fill="#f2b632"/><path d="M6 21v-6h4v6zM12 21V10h4v11zM18 21V6h4v15z" fill="#0a2c5e"/></svg>';
export const top = (on, sample) => `<header class="top"><div class="wrap"><a class="mark" href="${href('home')}">${MARK}Cric Elo LK</a><nav aria-label="Main">${NAV.map(([k, v]) => `<a href="${href(k)}" data-k="${k}"${k === on ? ' aria-current="page"' : ''}>${v}</a>`).join('')}</nav><div class="find"><label class="vh" for="q">Search players</label><input id="q" type="search" placeholder="Search players" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="hits"><ul id="hits" hidden></ul></div></div></header>${sample ? '<p class="demo">Demo data. Players and clubs are fictional.</p>' : ''}`;
