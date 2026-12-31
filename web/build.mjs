// node web/build.mjs            -> dist/     full static site, one real page per player
// node web/build.mjs --preview  -> preview/  one page, for sharing a look
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as V from './src/views.js';

const root = path.resolve(import.meta.dirname, '..'), read = f => JSON.parse(fs.readFileSync(path.join(root, 'data/site', f + '.json')));
const preview = process.argv.includes('--preview'), out = path.join(root, preview ? 'preview' : 'dist');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'site.config.json')));
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'data'), { recursive: true });
for (const f of ['site', 'players', 'duels', 'matches']) fs.copyFileSync(path.join(root, 'data/site', f + '.json'), path.join(out, 'data', f + '.json'));
// Browsers keep files for ten minutes, so each version of the code gets its own address and the
// data says which version it belongs to. A page left open can then tell that it is out of date.
const src = Object.fromEntries(['app.css', 'views.js', 'client.js'].map(f => [f, fs.readFileSync(path.join(root, 'web/src', f), 'utf8')]));
const app = createHash('sha1').update(Object.values(src).join()).digest('hex').slice(0, 8);
src['client.js'] = src['client.js'].replace("'./views.js'", `'./views.js?v=${app}'`);
for (const [f, text] of Object.entries(src)) fs.writeFileSync(path.join(out, f), text);
fs.cpSync(path.join(root, 'web/src/fonts'), path.join(out, 'fonts'), { recursive: true });
fs.writeFileSync(path.join(out, 'icon.svg'), V.ICON);
fs.cpSync(path.join(root, 'web/src/icons'), path.join(out, 'icons'), { recursive: true });
fs.writeFileSync(path.join(out, 'data/site.json'), JSON.stringify({ ...read('site'), app }));
if (fs.existsSync(path.join(root, 'photos'))) fs.cpSync(path.join(root, 'photos'), path.join(out, 'photos'), { recursive: true });

const d = V.prepare(read('site'), read('players'), read('duels'), read('matches'));
// GitHub Pages passes its own address in; anywhere else site.config.json is used.
const base = preview ? '' : process.env.BASE_PATH !== undefined ? `${process.env.BASE_PATH}/` : cfg.base, origin = process.env.ORIGIN || cfg.origin;
V.setAssets(base);
fs.writeFileSync(path.join(out, 'app.webmanifest'), JSON.stringify({ name: 'Cric Elo LK', short_name: 'Cric Elo', description: 'Sri Lanka domestic cricket ratings', start_url: base || './', scope: base || './', display: 'standalone', background_color: '#0a2550', theme_color: '#0a2550', icons: [192, 512].map(n => ({ src: `${base}icons/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })) }));
if (!preview) V.setLink((k, s) => k === 'home' ? base : `${base}${{ player: 'players', club: 'clubs', match: 'results' }[k] || k}/${s ? s + '/' : ''}`);

const page = (title, about, on, body, url = '') => `<!DOCTYPE html>
<html lang="en"${preview ? '' : ` data-base="${base}" data-app="${app}"`}>
<head>
<meta charset="utf-8">
<title>${V.e(title)}</title>
${preview ? `<meta name="description" content="${V.e(about)}">` : `<meta name="description" content="${V.e(about)}">
<meta property="og:title" content="${V.e(title)}"><meta property="og:description" content="${V.e(about)}"><meta property="og:site_name" content="Cric Elo LK"><meta property="og:type" content="website"><meta property="og:url" content="${origin}${base}${url}"><meta property="og:image" content="${origin}${base}icons/share.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${origin}${base}${url}"><link rel="manifest" href="${base}app.webmanifest"><link rel="apple-touch-icon" href="${base}icons/icon-180.png">${d.meta.sample ? '<meta name="robots" content="noindex">' : ''}`}
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a2550">
<link rel="icon" href="${base}icon.svg" type="image/svg+xml">
<link rel="preload" href="${base}fonts/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${base}app.css?v=${app}">
</head>
<body>
${V.top(on, d.meta.sample)}
<main id="main">${body}</main>
<div id="foot">${V.foot(d, cfg.social)}</div>
${V.dock(on)}
<p id="note" role="status" hidden></p>
<script type="module" src="${base}client.js?v=${app}"></script>
</body>
</html>
`;
const put = (url, ...a) => { const f = path.join(out, url, 'index.html'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, page(...a, url)); };

const about = 'Ball-by-ball player ratings for Sri Lankan domestic cricket. T20, List A and first-class. Updated automatically as match data is released.', T = t => `${t} | Cric Elo LK`;
put('', 'Cric Elo LK: Sri Lanka domestic player ratings', about, 'home', V.home(d));
let n = 1;
if (!preview) {
  const urls = [''], add = (url, ...a) => { put(url, ...a); urls.push(url); }, bats = V.list(d, 't20', 'bat');
  add('rankings/', T('Player rankings'), about, 'rankings', V.rankings(d));
  add('results/', T('Results'), about, 'results', V.results(d));
  add('stats/', T('Stats'), 'Most runs, most wickets, best averages and strike rates in Sri Lankan domestic cricket, by season.', 'stats', V.stats(d));
  add('clubs/', T('Clubs'), about, 'clubs', V.clubs(d));
  add('compare/', T('Compare players'), about, 'compare', V.compare(d, bats[0], bats[1]));
  add('how/', T('How ratings work'), about, 'how', V.how(d));
  add('privacy/', T('Privacy'), 'What this site keeps, and what it does not.', '', V.privacy());
  for (const c of d.clubs) add(`clubs/${c.slug}/`, T(c.name), `${c.name}: squad ratings and results.`, 'clubs', V.club(d, c));
  for (const m of d.matches) { const t = m.t.map(i => d.meta.teams[i]).join(' v '); add(`results/${m.id}/`, T(`${t}, ${V.day(m.d)}`), `${t}. ${m.res}. Scorecard and rating changes.`, 'results', V.match(d, m)); }
  for (const p of d.players) { const b = V.best(p); if (b) add(`players/${p.slug}/`, T(p.name), `${p.name}, ${p.club}. ${V.FMT[b.fmt]} ${V.KIND[b.kind].toLowerCase()} rating ${b.x.p}${b.x.rk ? `, ranked ${b.x.rk}` : ''}.`, 'rankings', V.player(d, p)); }
  if (!d.meta.sample) fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${origin}${base}${u}</loc><lastmod>${d.meta.last}</lastmod></url>`).join('')}</urlset>\n`);
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  fs.writeFileSync(path.join(out, '404.html'), page('Page not found | Cric Elo LK', about, '', `<section class="hero"><div class="wrap"><div class="ht"><h1>Page not found</h1><p>The player or match may have moved. Go to the <a href="${V.href('rankings')}">rankings</a> to find it.</p></div></div></section>`).replace(/<script type="module".*<\/script>\n/, ''));
  n = urls.length;
}
console.log(`${n} page(s) in ${path.relative(root, out)}/`);
