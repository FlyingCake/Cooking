// Analytics page (#analytics): stats and charts about the whole collection.
// Uses globals from app.js: recipes, esc, flag, picon, $. Map shapes come from world.json (tools/make_world.py).
{
const { esc, flag, picon, $ } = window.RC;
let world = null;
const fmt = n => n.toLocaleString('en-CA');
const pct = (a, b) => b ? Math.round(a * 100 / b) + '%' : '—';
const countBy = (list, key) => { const m = {}; list.forEach(r => [].concat(key(r) || []).forEach(v => m[v] = (m[v] || 0) + 1)); return m; };
const ranked = m => Object.entries(m).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
// " / " outside brackets means OR: "Fresno Chilies (2) / Bird's Eye Chillies (2)" is one line, two possible ingredients
const topSplit = t => { const out = []; let d = 0, cur = ''; for (let i = 0; i < t.length; i++) { const c = t[i]; d += (c === '(') - (c === ')'); if (!d && t.startsWith(' / ', i)) { out.push(cur); cur = ''; i += 2; continue; } cur += c; } return [...out, cur]; };
const ingNames = t => topSplit(t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '')).map(p => p.split('(')[0].trim()).filter(Boolean);
const ingredientsOf = r => (r.sections || []).filter(s => s.name === 'Ingredients')
  .flatMap(s => s.groups.filter(g => !/optional|garnish|topping|serve/i.test(g.name || '')).flatMap(g => g.items.filter(i => i.k === 'li')));
// sequential blue, light → dark (100 → 650 of the reference ramp)
const SEQ = ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0f4a96'];
const seq = (v, max) => v ? SEQ[Math.min(SEQ.length - 1, Math.floor((v / max) * (SEQ.length - 1) + 0.5))] : 'var(--a-empty)';
const inkOn = hex => { if (!hex.startsWith('#')) return 'var(--ink)'; const n = parseInt(hex.slice(1), 16), l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l > 0.6 ? '#14202e' : '#fff'; };

function table(head, rows) {
  return `<details class="a-table"><summary>Show table</summary><table class="dt"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(String(c))}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
}
function card(title, sub, body, wide) {
  return `<section class="a-card${wide ? ' wide' : ''}"><h2>${esc(title)}</h2>${sub ? `<p class="a-sub">${esc(sub)}</p>` : ''}${body}</section>`;
}
// ranked horizontal bars, one hue; label (+ optional icon) | bar | value at the tip
function bars(entries, { icon = () => '', unit = 'recipe', total, max: cap } = {}) {
  const max = Math.max(...entries.map(e => e[1]), 1);
  const list = cap ? entries.slice(0, cap) : entries;
  return `<div class="a-bars">${list.map(([k, v]) => {
    const tip = `${k}: ${fmt(v)} ${unit}${v === 1 ? '' : 's'}${total ? ` (${pct(v, total)})` : ''}`;
    return `<div class="a-row" data-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}"><span class="a-lab">${icon(k)}${esc(k)}</span>
      <span class="a-track"><span class="a-bar" style="width:${(v / max) * 100}%"></span><span class="a-val">${fmt(v)}</span></span></div>`;
  }).join('')}</div>` + table(['Name', 'Recipes'], entries);
}
// vertical columns for ordered bins
function columns(entries, unit = 'recipe') {
  const max = Math.max(...entries.map(e => e[1]), 1);
  return `<div class="a-cols">${entries.map(([k, v]) => {
    const tip = `${k}: ${fmt(v)} ${unit}${v === 1 ? '' : 's'}`;
    return `<div class="a-col" data-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}"><span class="a-cval">${v ? fmt(v) : ''}</span>
      <span class="a-cbar" style="height:${(v / max) * 100}%"></span><span class="a-clab">${esc(k)}</span></div>`;
  }).join('')}</div>` + table(['Bin', 'Recipes'], entries);
}
function stat(label, value, note) {
  return `<div class="a-stat"><span class="a-slab">${esc(label)}</span><span class="a-sval">${esc(value)}</span>${note ? `<span class="a-snote">${esc(note)}</span>` : ''}</div>`;
}

window.renderAnalytics = function () {
  const R = RC.recipes.filter(r => r.status !== 'inactive'), N = R.length;
  const dishes = new Set(R.map(r => r.title)).size;
  const byRegion = countBy(R, r => r.region), byCountry = countBy(R, r => r.country);
  const ingLists = R.map(r => ingredientsOf(r));
  // count each ingredient once per recipe; "Onion" and "Onions" are the same ingredient (shown under the more common spelling)
  const keyOf = n => n.toLowerCase().replace(/(oes|s)$/, m => m === 'oes' ? 'o' : ''), byKey = {}, spell = {};
  ingLists.forEach(l => new Set(l.flatMap(i => ingNames(i.t))).forEach(n => { const k = keyOf(n); byKey[k] = (byKey[k] || 0) + 1; (spell[k] ??= {})[n] = (spell[k][n] || 0) + 1; }));
  const ingCount = {}; for (const k in byKey) ingCount[ranked(spell[k])[0][0]] = byKey[k];
  const avgIng = ingLists.reduce((a, l) => a + l.length, 0) / N;
  const hl = R.filter(r => r.complete).length;
  const admin = !!localStorage.getItem('rc-admin-token') && !sessionStorage.getItem('rc-view-visitor');  // Complete is for the owner only
  const withInfl = R.filter(r => (r.influences || []).length).length;

  // ---- KPI row
  let h = `<a class="back" href="#">← All recipes</a><h1>Analytics</h1>
  <div class="a-kpis">${stat('Recipes', fmt(N), `${fmt(dishes)} distinct dishes`)}${stat('Countries', fmt(Object.keys(byCountry).length), `${Object.keys(byRegion).length} regions`)}
    ${admin ? stat('Complete', fmt(hl), `${pct(hl, N)} of recipes`) : ''}${stat('Distinct ingredients', fmt(Object.keys(ingCount).length), `${avgIng.toFixed(1)} per recipe on average`)}
    ${stat('Fusion recipes', fmt(withInfl), 'with influences from another country')}${stat('Proteins', fmt(new Set(R.flatMap(r => r.proteins || [])).size), `${R.filter(r => (r.protein_groups || []).length > 1).length} recipes use more than one`)}</div>
  <div class="a-grid">`;

  // ---- map by region
  if (world) {
    const max = Math.max(...Object.values(byRegion));
    const paths = Object.entries(world.regions).map(([reg, d]) => {
      const v = byRegion[reg] || 0, tip = `${reg}: ${fmt(v)} recipe${v === 1 ? '' : 's'} (${pct(v, N)})`;
      return `<path d="${d}" fill="${seq(v, max)}" data-tip="${esc(tip)}" tabindex="0" aria-label="${esc(tip)}"></path>`;
    }).join('');
    const steps = SEQ.map((c, i) => `<span style="background:${c}"></span>`).join('');
    h += card('Recipes by region', 'Darker means more recipes. Hover a region for its count.',
      `<svg class="a-map" viewBox="0 ${world.y || 0} ${world.w} ${world.h}" role="img" aria-label="World map of recipe counts by region">${paths}</svg>
       <div class="a-scale"><span>0</span><span class="a-ramp">${steps}</span><span>${max}</span></div>`, true);
  }
  h += card('Regions', '', bars(ranked(byRegion), { total: N }));

  // ---- proteins
  const prot = countBy(R, r => r.proteins || []), noProt = R.filter(r => !(r.proteins || []).length).length;
  h += card('Proteins', `A recipe counts once for each protein it uses or offers as a choice. ${noProt} recipes have no protein.`, bars(ranked(prot), { icon: picon, total: N }));

  h += card('Countries', '', bars(ranked(byCountry), { icon: flag, total: N }), true);
  // ---- protein × region heatmap
  const regs = ranked(byRegion).map(e => e[0]), prots = ranked(prot).map(e => e[0]);
  const cell = {}; let cmax = 1;
  R.forEach(r => (r.proteins || []).forEach(p => { const k = r.region + '|' + p; cell[k] = (cell[k] || 0) + 1; cmax = Math.max(cmax, cell[k]); }));
  h += card('Proteins by region', 'Number of recipes using each protein, per region.',
    `<div class="a-heatwrap"><table class="a-heat"><thead><tr><th></th>${prots.map(p => `<th><span title="${esc(p)}">${picon(p)}</span><span class="sr">${esc(p)}</span></th>`).join('')}</tr></thead><tbody>
    ${regs.map(rg => `<tr><th>${esc(rg)}</th>${prots.map(p => { const v = cell[rg + '|' + p] || 0, bg = seq(v, cmax);
      return `<td style="background:${bg};color:${inkOn(bg)}" data-tip="${esc(`${rg} · ${p}: ${v}`)}">${v || ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`, true);

  // ---- dish types, styles, methods
  h += card('Dish types', '', bars(ranked(countBy(R, r => r.type)), { total: N }));
  const styles = ranked(countBy(R, r => r.style ? `${r.style} (${r.country})` : null));
  h += card('Regional styles', 'Recipes tagged with a regional style within their country.', bars(styles));

  // ---- ingredients
  h += card('Most used ingredients', 'Number of recipes that list each ingredient (optional and garnish groups left out).',
    bars(ranked(ingCount), { max: 20 }).replace(/<details[\s\S]*<\/details>$/, '') + table(['Ingredient', 'Recipes'], ranked(ingCount).slice(0, 100)));
  const bins = [[0, 4], [5, 9], [10, 14], [15, 19], [20, 24], [25, 29], [30, 999]];
  h += card('Ingredients per recipe', 'Number of ingredient lines per recipe.',
    columns(bins.map(([a, b]) => [b > 100 ? `${a}+` : `${a}–${b}`, ingLists.filter(l => l.length >= a && l.length <= b).length])));

  // ---- ingredient mix: one whole split into 4 parts → tall segmented bar
  const mix = { protein: 0, carb: 0, produce: 0, pantry: 0 }; ingLists.flat().forEach(i => mix[i.c || 'pantry']++);
  const mixTotal = Object.values(mix).reduce((a, b) => a + b, 0);
  const MIXN = { protein: 'Protein', carb: 'Rice, Bread & Noodles', produce: 'Fresh Produce', pantry: 'Pantry' };
  h += card('Ingredient mix', 'Share of all ingredient lines by colour group.',
    `<div class="a-seg" role="img" aria-label="${esc(Object.keys(mix).map(k => `${MIXN[k]} ${pct(mix[k], mixTotal)}`).join(', '))}">${Object.keys(mix).map(k =>
      `<span class="s-${k}" style="flex:${mix[k]}" data-tip="${esc(`${MIXN[k]}: ${fmt(mix[k])} lines (${pct(mix[k], mixTotal)})`)}">${mix[k] / mixTotal > .07 ? pct(mix[k], mixTotal) : ''}</span>`).join('')}</div>
     <div class="a-legend">${Object.keys(mix).map(k => `<span><i class="s-${k}"></i>${esc(MIXN[k])}${mix[k] / mixTotal > .07 ? '' : ` ${pct(mix[k], mixTotal)}`}</span>`).join('')}</div>`
    + table(['Group', 'Lines', 'Share'], Object.keys(mix).map(k => [MIXN[k], mix[k], pct(mix[k], mixTotal)])));

  // ---- servings (SHOW_SERVINGS in app.js)
  const serv = {}; R.forEach(r => { if (r.servings) serv[r.servings] = (serv[r.servings] || 0) + 1; });
  const servE = Object.entries(serv).sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]) || a[0].localeCompare(b[0]));
  if (RC.SHOW_SERVINGS) h += card('Servings', `${R.filter(r => !r.servings).length} recipes give a yield instead (sauces, spice blends).`, columns(servE));

  // ---- influences
  const infl = countBy(R, r => r.influences || []);
  h += card('Cross-cultural influences', 'Countries whose cuisine influences recipes from elsewhere.', bars(ranked(infl), { icon: flag }));

  // ---- complete recipes by country
  if (admin) h += card('Complete recipes by country', '', bars(ranked(countBy(R.filter(r => r.complete), r => r.country)), { icon: flag, total: hl }));

  $('analytics').innerHTML = h + '</div><div id="a-tip" class="a-tip" hidden></div>';
  document.title = 'Analytics · Recipe Collection'; scrollTo(0, 0);
};

// one shared tooltip for every [data-tip] mark on the page (hover and keyboard focus)
function tipAt(el, x, y) {
  const t = $('a-tip'); if (!t) return;
  if (!el) { t.hidden = true; return; }
  t.textContent = el.dataset.tip; t.hidden = false;
  const r = t.getBoundingClientRect();
  t.style.left = Math.min(innerWidth - r.width - 8, x + 14) + 'px'; t.style.top = Math.max(8, y - r.height - 10) + 'px';
}
document.addEventListener('mousemove', e => { if (!$('analytics').hidden) tipAt(e.target.closest?.('#analytics [data-tip]'), e.clientX, e.clientY); });
document.addEventListener('focusin', e => { const el = e.target.closest?.('#analytics [data-tip]'); if (el) { const b = el.getBoundingClientRect(); tipAt(el, b.left + b.width / 2, b.top); } else tipAt(null); });
fetch('world.json').then(r => r.json()).then(w => { world = w; if (!$('analytics').hidden && RC.recipes.length) renderAnalytics(); }).catch(() => {});
}
