// node social/cards.mjs <folder>  -> one page per picture and caption.txt, from the numbers on the site.
import fs from 'node:fs';
import path from 'node:path';
import * as V from '../web/src/views.js';

const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(process.argv[2] || 'social-out');
const read = f => JSON.parse(fs.readFileSync(path.join(root, 'data/site', f + '.json')));
const site = (process.env.SITE || JSON.parse(fs.readFileSync(path.join(root, 'site.config.json'))).origin).replace(/\/$/, ''), shown = site.replace(/^https?:\/\//, '');
const d = V.prepare(read('site'), read('players'), read('duels'), read('matches')), now = new Date(process.env.TODAY || Date.now());

// The format with matches in the last eight days, otherwise a different one each week.
const formats = Object.keys(V.FMT).filter(f => V.list(d, f, 'bat').length > 4 && V.list(d, f, 'bowl').length > 4);
const fresh = formats.filter(f => now - Date.parse(d.meta.upto[f]) < 8 * 864e5).sort((a, b) => d.meta.upto[b].localeCompare(d.meta.upto[a]));
const week = Math.floor(now / (7 * 864e5)), fmt = fresh[0] || formats[week % formats.length];
if (!fmt) throw new Error('Not enough ranked players to draw a table');
const kinds = ['bat', 'bowl', 'all'].filter(k => V.list(d, fmt, k).length > 4), WHO = { bat: 'batters', bowl: 'bowlers', all: 'all-rounders' };

const css = `@font-face{font-family:Archivo;src:url(file://${path.join(root, 'web/src/fonts/archivo.woff2')});font-weight:100 900;font-stretch:62% 125%}
*{box-sizing:border-box;margin:0}i{font-style:normal}body{width:1080px;height:1350px;padding:64px 72px 0;background:#0a2550;color:#fff;font-family:Archivo;font-variant-numeric:lining-nums tabular-nums;position:relative;overflow:hidden}
header{display:flex;align-items:center;gap:18px;font-size:50px;font-weight:820;font-stretch:78%}header span{margin-left:auto;font-size:27px;font-weight:500;font-stretch:100%;color:#b9c9e4}
h1{margin-top:44px;font-size:118px;line-height:.92;font-weight:820;font-stretch:76%;letter-spacing:-.012em}
.one{display:grid;grid-template-columns:1fr auto;align-items:end;margin-top:46px;padding:34px 0 40px;border-top:2px solid #2a4a7f}.one small{font-size:29px;color:#b9c9e4}.one b{display:block;margin-top:8px;font-size:74px;line-height:.98;font-weight:800;font-stretch:78%}.one p{margin-top:14px;font-size:30px;color:#b9c9e4}
.nums{display:flex;gap:8px}.nums i{display:grid;place-items:center;width:112px;height:176px;border-radius:9px;background:#fff;color:#0a2550;font-size:154px;line-height:1;font-weight:800;font-stretch:76%}
li{display:grid;grid-template-columns:60px 1fr auto 130px;gap:14px;align-items:center;height:120px;border-top:2px solid #1c3b70;list-style:none;font-size:44px;font-weight:700;font-stretch:88%}li i{color:#b9c9e4;font-weight:750}li small{font-size:29px;font-weight:500;color:#b9c9e4;font-stretch:100%}li strong{text-align:right;font-size:60px;line-height:1;font-weight:800;font-stretch:78%}ol{padding:0}
footer{position:absolute;inset:auto 0 0;display:flex;justify-content:space-between;align-items:center;height:112px;padding:0 72px;background:#f4b41a;color:#0a2550;font-size:35px;font-weight:750}footer span{font-size:26px;font-weight:560}`;
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const five = k => V.list(d, fmt, k).slice(0, 5), pts = (p, k) => p.f[fmt][k].p, short = p => p.c.short || p.club;
kinds.forEach((k, n) => { const [a, ...rest] = five(k);
  fs.writeFileSync(path.join(out, `${n + 1}.html`), `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><style>${css}</style><body><header>${V.mark(74)}Cric Elo LK<span>${V.day(now.toISOString().slice(0, 10))}</span></header>
<h1>Top ${V.FMT[fmt] === 'First-class' ? 'first-class' : V.FMT[fmt]}<br>${WHO[k]}</h1><div class="one"><div><small>No. 1 in Sri Lanka</small><b>${V.e(a.name)}</b><p>${V.e(a.c.nick || a.club)}</p></div>${V.nums(pts(a, k))}</div>
<ol>${rest.map((p, i) => `<li><i>${i + 2}</i><span>${V.e(p.name)}</span><small>${V.e(short(p))}</small><strong>${pts(p, k)}</strong></li>`).join('')}</ol><footer>${V.e(shown)}<span>Matches to ${V.day(d.meta.upto[fmt])}</span></footer></body></html>`); });
const F = V.FMT[fmt];
fs.writeFileSync(path.join(out, 'caption.txt'), `${F} rankings in Sri Lankan domestic cricket, ${V.day(now.toISOString().slice(0, 10))}.

${kinds.map(k => `Top ${WHO[k]}\n${five(k).map((p, i) => `${i + 1}. ${p.name} (${short(p)}) ${pts(p, k)}`).join('\n')}`).join('\n\n')}

Every ball counts, and recent form counts most. Matches to ${V.day(d.meta.upto[fmt])}.
Full tables and player pages: ${site}/rankings/

#SriLankaCricket #DomesticCricket #${F.replace(/\W/g, '')} #CricEloLK
`);
fs.writeFileSync(path.join(out, 'week.txt'), String(week));
console.log(`${kinds.length} pictures, ${F}`);
