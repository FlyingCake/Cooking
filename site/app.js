{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Names in other scripts, shown in brackets: "Tamarind Paste (มะขามเปียก)". Some browsers find no word ends in these scripts and
// drop the closing bracket alone on the next line. The brackets and their text move to the next line together (<n-b>); a name longer than
// a whole line still wraps, but each bracket stays with the letters beside it (<n-w>). They are tags of their own so that styles for span do not reach them. Takes HTML and changes its text only, not its tags.
const OTHER_SCRIPT = /[^\u0000-\u024F\u1E00-\u1EFF\u2000-\u2BFF\uFE0F]/;
const LETTER = /&[^;\s]+;|\P{M}\p{M}*/gu;  // one letter with its marks, or one escaped character
const keepBrackets = h => h.replace(/(^|>)([^<]+)/g, (m, tag, text) => tag + text.replace(/\(([^()]+)\)/g, (all, name) => {
  if (!OTHER_SCRIPT.test(name)) return all;
  const nw = t => `<n-w>${t}</n-w>`, L = name.match(LETTER) || [];
  if (L.length <= 8) return `<n-b>${nw(all)}</n-b>`;
  // the word beside each bracket stays with it, or 3 letters of a long one (Thai, Chinese and Japanese have no spaces)
  const near = ls => { const i = ls.findIndex(c => /\s/.test(c)); return i > 0 && i <= 8 ? i : 3; };
  const a = near(L), z = L.length - near([...L].reverse());
  return a >= z ? `<n-b>${nw(all)}</n-b>` : `<n-b>${nw('(' + L.slice(0, a).join(''))}${L.slice(a, z).join('')}${nw(L.slice(z).join('') + ')')}</n-b>`;
}));
// minimal inline markdown: [text](https://url) and **bold**, everything else escaped
const inline = s => keepBrackets(esc(s)
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (m, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`)
  .replace(/\[([^\]]+)\]\(([a-z0-9-]+)\.md\)/g, (m, t, s) => `<a href="#${s}">${t}</a>`)
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>'));
// the original name is shown beside the title only when it adds something (not "Barbacoa (Barbacoa)")
const simple = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();
const nativeShown = r => r.native && simple(r.native) !== simple(r.title) ? r.native : '';
const fullTitle = r => r.title + (nativeShown(r) ? ` (${nativeShown(r)})` : '');
const split = v => (v ? String(v).split(/\s*\/\s*/) : []);

const FACETS = {
  region: r => r.regions || [],
  country: r => r.countries || [],
  style: r => r.style ? [r.style] : [],
  type: r => r.type ? [r.type] : [],
  tags: r => r.tags || [],
  meat: r => r.proteins || [],  // from the red ingredient lines
  veg: r => r.vegetables || [],  // any ingredient line naming the vegetable
  herb: r => r.herbs || [],  // fresh herbs only, dried ones don't count
};
const state = { q: '', sel: {region: [], country: [], style: [], type: [], tags: [], meat: [], veg: [], herb: []}, complete: false, terms: [] };
try { localStorage.removeItem('recipe-filters-v2'); } catch (e) {}  // filters always start fresh on page load
const COLS_KEYS = ['title', 'native', 'meat', 'region', 'country', 'style', 'influences', 'type', 'complete', 'status'];
// "View As Visitor" (admin bar): the page shows what a visitor sees, the admin bar stays (this tab only)
const isAdmin = () => { try { return !!localStorage.getItem('rc-admin-token') && !sessionStorage.getItem('rc-view-visitor'); } catch (e) { return false; } };
if (!state.sort || !COLS_KEYS.includes(state.sort.col)) state.sort = { col: 'title', dir: 1 };
const COLS = [
  ['title', 'Dish', r => r.title + (r.variant ? ` (${r.variant})` : '')],
  ['native', 'Original', r => r.native || ''],
  ['meat', 'Protein', r => ptext(r)],
  ['region', 'Region', r => r.region || ''],
  ['country', 'Country', r => r.country || ''],
  ['style', 'Style', r => r.style || ''],
  ['influences', 'Influences', r => (r.influences || []).join(', ')],
  ['type', 'Type', r => r.type || ''],
  ['complete', 'Complete', r => r.complete ? 'Yes' : 'No', 'admin'],  // admin mode only
  ['status', 'Status', r => r.status === 'inactive' ? 'Inactive' : 'Active', 'admin'],  // admin mode only
];
const cols = () => COLS.filter(c => c[3] !== 'admin' || isAdmin());
// The page is as wide as the table of ALL recipes, so neither the table nor the filters
// change width while filtering. Measured once off-screen.
function measureTable() {
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;visibility:hidden;left:-99999px;top:0';
  box.innerHTML = renderTable(recipes); document.body.appendChild(box);
  const w = box.querySelector('table.dt').scrollWidth; box.remove();
  $('home').style.setProperty('--tw', (w + 2 + 40) + 'px');
}
function renderTable(list = shown) {
  const C = cols(), c = C.find(x => x[0] === state.sort.col) || C[0], d = state.sort.dir;
  const rows = [...list].sort((a, b) => { const x = c[2](a), y = c[2](b); if (!x !== !y) return x ? -1 : 1; return (x.localeCompare(y) || a.title.localeCompare(b.title)) * d; });
  return `<div class="tablewrap"><table class="dt"><thead><tr>${C.map(([k, l]) =>
    `<th data-sort="${k}" aria-sort="${k === c[0] ? (d > 0 ? 'ascending' : 'descending') : 'none'}" tabindex="0">${l}</th>`).join('')}</tr></thead><tbody>${
    rows.map(r => `<tr${r.status === 'inactive' ? ' class="inactive" title="Inactive: hidden from visitors"' : ''}>${C.map(([k, , f], i) => i === 0 ? `<td><a href="#${esc(r.slug)}">${esc(f(r))}</a></td>`
      : k === 'country' && r.country ? `<td>${flag(r.country)}${esc(r.country)}</td>`
      : k === 'meat' && (r.proteins || []).length ? `<td class="prot">${pgroups(r).map(g => g.map(p => `<span>${picon(p)}${esc(p)}</span>`).join(' / ')).join(', ')}</td>`
      : k === 'complete' ? `<td data-complete="${esc(r.slug)}"><span class="cpill ${r.complete ? 'yes' : 'no'}">${r.complete ? 'Complete' : 'Incomplete'}</span></td>`
      : k === 'status' ? `<td data-status="${esc(r.slug)}"><span class="cpill ${r.status === 'inactive' ? 'no' : 'yes'}">${r.status === 'inactive' ? 'Inactive' : 'Active'}</span></td>`
      : `<td>${esc(f(r) || '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}


function resetFilters() { for (const f in state.sel) state.sel[f] = []; state.sort = { col: 'title', dir: 1 }; state.terms = []; state.complete = false; $('q').value = state.q = ''; renderList(); }

// ---- flag swatches for country tags (simplified flag colours as CSS backgrounds) ----
const stripes = (dir, ...c) => `linear-gradient(${dir},${c.map((x, i) => `${x} ${i * 100 / c.length}% ${(i + 1) * 100 / c.length}%`).join(',')})`;
const H = (...c) => stripes('to bottom', ...c), V = (...c) => stripes('to right', ...c);
const dot = (c, bg, at = '50% 50%', r = 30) => `radial-gradient(circle at ${at},${c} ${r}%,transparent ${r + 1}%),${bg}`;
const canton = (c, rest) => `linear-gradient(${c},${c}) 0 0/45% 55% no-repeat,${rest}`;
const FLAGS = {
  'China': dot('#FFDE00', '#DE2910', '25% 30%', 16), 'Taiwan': canton('#000095', '#FE0000'), 'Japan': dot('#BC002D', '#fff'),
  'South Korea': `radial-gradient(circle,#CD2E3A 0 22%,#0047A0 23% 30%,transparent 31%),#fff`, 'North Korea': H('#024FA2', '#ED1C27', '#ED1C27', '#024FA2'),
  'Thailand': H('#A51931', '#F4F5F8', '#2D2A4A', '#2D2A4A', '#F4F5F8', '#A51931'), 'Vietnam': dot('#FFFF00', '#DA251D', '50% 50%', 22),
  'Cambodia': H('#032EA1', '#E00025', '#E00025', '#032EA1'), 'Laos': H('#CE1126', '#002868', '#002868', '#CE1126'), 'Malaysia': H('#CC0001', '#fff', '#CC0001', '#fff'),
  'Singapore': H('#EF3340', '#fff'), 'Indonesia': H('#FF0000', '#fff'), 'Philippines': `linear-gradient(to right,#fff 0 35%,transparent 35%),${H('#0038A8', '#CE1126')}`,
  'Myanmar': H('#FECB00', '#34B233', '#EA2839'), 'India': H('#FF9933', '#fff', '#138808'), 'Pakistan': `linear-gradient(to right,#fff 0 25%,#01411C 25%)`,
  'Bangladesh': dot('#F42A41', '#006A4E', '45% 50%', 28), 'Sri Lanka': V('#FFB700', '#00534E', '#FF5B00', '#8D153A', '#8D153A', '#8D153A'), 'Nepal': '#DC143C',
  'Uzbekistan': H('#0099B5', '#fff', '#1EB53A'), 'Kazakhstan': '#00AFCA', 'Afghanistan': V('#000', '#D32011', '#007A36'),
  'Lebanon': H('#ED1C24', '#fff', '#fff', '#ED1C24'), 'Syria': H('#CE1126', '#fff', '#000'), 'Palestine': `linear-gradient(to right,#CE1126 0 30%,transparent 30%),${H('#000', '#fff', '#009736')}`,
  'Israel': H('#fff', '#0038B8', '#fff', '#fff', '#0038B8', '#fff'), 'Jordan': `linear-gradient(to right,#CE1126 0 30%,transparent 30%),${H('#000', '#fff', '#007A3D')}`,
  'Turkey': dot('#fff', '#E30A17', '40% 50%', 24), 'Iran': H('#239F40', '#fff', '#DA0000'), 'Iraq': H('#CE1126', '#fff', '#000'), 'Saudi Arabia': '#006C35', 'Yemen': H('#CE1126', '#fff', '#000'),
  'Morocco': dot('#006233', '#C1272D', '50% 50%', 20), 'Algeria': V('#006233', '#fff'), 'Tunisia': dot('#fff', '#E70013', '50% 50%', 28), 'Libya': H('#E70013', '#000', '#000', '#239E46'), 'Egypt': H('#CE1126', '#fff', '#000'),
  'Somalia': dot('#fff', '#4189DD', '50% 50%', 18), 'Ethiopia': H('#078930', '#FCDD09', '#DA121A'), 'Eritrea': H('#12AD2B', '#EA0437', '#4189DD'), 'Kenya': H('#000', '#BB0000', '#006600'),
  'Nigeria': V('#008751', '#fff', '#008751'), 'Ghana': H('#CE1126', '#FCD116', '#006B3F'), 'Senegal': V('#00853F', '#FDEF42', '#E31B23'), 'South Africa': H('#E03C31', '#007749', '#001489'),
  'France': V('#0055A4', '#fff', '#EF4135'), 'Italy': V('#009246', '#fff', '#CE2B37'), 'Spain': H('#AA151B', '#F1BF00', '#F1BF00', '#AA151B'), 'Portugal': V('#006600', '#006600', '#FF0000', '#FF0000', '#FF0000'),
  'Greece': canton('#0D5EAF', H('#0D5EAF', '#fff', '#0D5EAF', '#fff', '#0D5EAF', '#fff', '#0D5EAF', '#fff', '#0D5EAF')),
  'United Kingdom': `linear-gradient(#C8102E,#C8102E) 50% 0/18% 100% no-repeat,linear-gradient(#C8102E,#C8102E) 0 50%/100% 26% no-repeat,linear-gradient(#fff,#fff) 50% 0/34% 100% no-repeat,linear-gradient(#fff,#fff) 0 50%/100% 46% no-repeat,#012169`,
  'Ireland': V('#169B62', '#fff', '#FF883E'), 'Germany': H('#000', '#DD0000', '#FFCE00'), 'Austria': H('#ED2939', '#fff', '#ED2939'), 'Switzerland': '#DA291C',
  'Belgium': V('#000', '#FDDA24', '#EF3340'), 'Netherlands': H('#AE1C28', '#fff', '#21468B'), 'Hungary': H('#CE2939', '#fff', '#477050'), 'Czechia': `linear-gradient(to bottom right,#11457E 0 35%,transparent 35%),${H('#fff', '#D7141A')}`,
  'Poland': H('#fff', '#DC143C'), 'Serbia': H('#C6363C', '#0C4076', '#fff'), 'Croatia': H('#FF0000', '#fff', '#171796'), 'Romania': V('#002B7F', '#FCD116', '#CE1126'),
  'Ukraine': H('#0057B7', '#FFD700'), 'Russia': H('#fff', '#0039A6', '#D52B1E'), 'Sweden': '#006AA7', 'Norway': '#BA0C2F', 'Denmark': '#C8102E', 'Finland': '#fff',
  'United States': canton('#3C3B6E', H('#B22234', '#fff', '#B22234', '#fff', '#B22234', '#fff', '#B22234')), 'Canada': V('#D52B1E', '#fff', '#fff', '#D52B1E'),
  'Mexico': V('#006847', '#fff', '#CE1126'), 'Guatemala': V('#4997D0', '#fff', '#4997D0'), 'Peru': V('#D91023', '#fff', '#D91023'), 'Brazil': dot('#002776', '#009C3B', '50% 50%', 22),
  'Argentina': H('#74ACDF', '#fff', '#74ACDF'), 'Colombia': H('#FCD116', '#FCD116', '#003893', '#CE1126'), 'Venezuela': H('#FFCC00', '#00247D', '#CF142B'), 'Chile': canton('#0039A6', H('#fff', '#D52B1E')),
  'Cuba': `linear-gradient(to right,#CF142B 0 35%,transparent 35%),${H('#002A8F', '#fff', '#002A8F', '#fff', '#002A8F')}`,
  'Puerto Rico': `linear-gradient(to right,#0050F0 0 35%,transparent 35%),${H('#ED0000', '#fff', '#ED0000', '#fff', '#ED0000')}`,
  'Dominican Republic': `linear-gradient(#fff,#fff) 50% 0/14% 100% no-repeat,linear-gradient(#fff,#fff) 0 50%/100% 20% no-repeat,${V('#002D62', '#CE1126')}`,
  'Jamaica': `linear-gradient(to bottom right,transparent 45%,#FED100 45% 55%,transparent 55%),linear-gradient(to bottom left,transparent 45%,#FED100 45% 55%,transparent 55%),${V('#000', '#009B3A', '#000')}`,
  'Haiti': H('#00209F', '#D21034'), 'Trinidad and Tobago': `linear-gradient(to bottom right,transparent 40%,#fff 40% 45%,#000 45% 55%,#fff 55% 60%,transparent 60%),#CE1126`,
  'Australia': canton('#012169', '#012169'), 'New Zealand': '#012169',
};
const PROTEIN_ICONS = ['Beef', 'Chicken', 'Pork', 'Egg', 'Shrimp', 'Tofu', 'Lamb', 'Salmon', 'Trout', 'Tuna', 'Duck', 'Goat', 'Veal', 'Lentils', 'Curry', 'Noodles', 'Tagine', 'Pasta', 'Rice Dish', 'Stew', 'Braise', 'Stir-Fry', 'Pie',
  'Skillet', 'Grill', 'Fried', 'Bake', 'Roast', 'Handheld'];
// " / " on an ingredient line means OR: one group per line, options joined with " / ", lines with ", "
const pgroups = r => r.protein_groups || (r.proteins || []).map(p => [p]);
const ptext = r => pgroups(r).map(g => g.join(' / ')).join(', ');
const VEG_ICONS = ['Onion', 'Carrot', 'Bell Pepper', 'Tomato', 'Cucumber', 'Jalapeño', 'Lettuce', 'Celery', 'Mushroom', 'Avocado', 'Bean Sprouts', 'Zucchini', 'Sweet Potatoes'];
const HERB_ICONS = ['Basil', 'Cilantro', 'Culantro', 'Lemongrass', 'Makrut Lime Leaves', 'Mint', 'Parsley', 'Rosemary', 'Sage', 'Thai Basil', 'Thyme'];
const picon = p => [PROTEIN_ICONS, VEG_ICONS, HERB_ICONS].some(l => l.includes(p)) ? `<img class="picon" src="icons/${p.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}.svg" alt="" aria-hidden="true">` : '';
const flag = c => FLAGS[c] ? `<i class="flag" style="background:${FLAGS[c]}" aria-hidden="true"></i>` : '';

let recipes = [], allRecipes = [];
let pages = {};
let entries = [];  // glossary entries: { id, title, names, image (if it has a picture) }
let regionOfCountry = {};
const bySlug = {};

const haystack = r => [r.title, r.native, ...(r.also_known_as || []), r.description, r.region, r.country, r.style, ...(r.influences || []), r.type, ...(r.proteins || []),
  ...(r.sections || []).filter(s => s.name === 'Ingredients').flatMap(s => s.groups.flatMap(g => g.items.map(i => i.t)))]
  .filter(Boolean).join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// protein, tags, vegetables, herbs, type and region narrow down: every selected option must be in the recipe (AND);
// country and style widen: any selected option (OR)
const ALL_OF = new Set(['meat', 'tags', 'veg', 'herb', 'type', 'region']);
function matches(r, skip) {
  for (const f in FACETS) {
    if (f === skip) continue;
    const want = state.sel[f];
    const have = FACETS[f](r);
    if (want.length && !(ALL_OF.has(f) ? want.every(v => have.includes(v)) : have.some(v => want.includes(v)))) return false;
  }
  if (state.complete && !r.complete) return false;
  for (const t of [state.q, ...state.terms]) {
    if (!t) continue;
    const q = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!q.split(/\s+/).every(w => r._h.includes(w))) return false;
  }
  return true;
}

// The Filter button (Show row) decides what happens to filter options with no matching recipe; remembered in this browser.
// off (default): they stay in place, greyed out and disabled, so the layout doesn't move; on: they are removed.
const HIDE_KEY = 'recipe-filter-on';
let hideEmpty = false;
try { localStorage.removeItem('recipe-filter-mode'); hideEmpty = localStorage.getItem(HIDE_KEY) === '1'; } catch (e) {}
function toggleHideEmpty() {
  hideEmpty = !hideEmpty;
  try { localStorage.setItem(HIDE_KEY, hideEmpty ? '1' : '0'); } catch (e) {}
  // the rows above change height: scroll along, so the button stays under the pointer
  const y = $('f-hide').getBoundingClientRect().top;
  renderChips();
  window.scrollBy(0, $('f-hide').getBoundingClientRect().top - y);
}
function renderChips() {
  for (const f in FACETS) {
    const counts = {};
    recipes.filter(r => matches(r, ALL_OF.has(f) ? undefined : f)).forEach(r => FACETS[f](r).forEach(v => counts[v] = (counts[v] || 0) + 1));
    let all = [...new Set(recipes.flatMap(FACETS[f]))].sort((a, b) => a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b));
    // nested: countries only for the chosen regions, styles only for the chosen countries
    if (f === 'country' && state.sel.region.length && hideEmpty)
      all = all.filter(v => state.sel.country.includes(v) || state.sel.region.includes(regionOfCountry[v]));
    if (f === 'style') {
      all = state.sel.country.length ? all.filter(v => state.sel.style.includes(v) || recipes.some(r => r.style === v && state.sel.country.includes(r.country))) : [];
    }
    if (hideEmpty) all = all.filter(v => counts[v] || state.sel[f].includes(v)); // hide options with no matching recipe
    $('f-' + f).closest('.frow').hidden = !all.length; // and the whole row when nothing is left
    $('f-' + f).innerHTML = all.map(v => `<button class="chip" data-f="${esc(f)}" data-v="${esc(v)}" aria-pressed="${state.sel[f].includes(v)}"${!counts[v] && !state.sel[f].includes(v) ? ' disabled' : ''}>${f === 'country' ? flag(v) : ['meat', 'tags', 'veg', 'herb'].includes(f) ? picon(v) : ''}${esc(v)}<span class="n">${counts[v] || 0}</span></button>`).join('');
  }
  $('f-terms').innerHTML = state.terms.map(t => `<button class="chip term" data-term="${esc(t)}" aria-label="Remove ${esc(t)}">${esc(t)}<span class="x" aria-hidden="true">×</span></button>`).join('');
  $('f-terms').closest('.frow').hidden = !state.terms.length;
  // a separator line shows only when a visible row sits between it and the line before, so a hidden row takes its line along
  let open = false;
  for (const el of document.querySelector('.filters').children) {
    if (el.tagName === 'HR') { el.hidden = !open; open = false; } else if (!el.hidden) open = true;
  }
  $('f-complete').setAttribute('aria-pressed', state.complete);
  $('f-hide').setAttribute('aria-pressed', hideEmpty);
  // Clear Filters turns red while there is something to clear
  $('f-clear').classList.toggle('on', !!(state.q || state.terms.length || state.complete || Object.values(state.sel).some(s => s.length)));
}

let shown = [];
function renderList() {
  shown = recipes.filter(r => matches(r));
  $('count').textContent = shown.length === recipes.length
    ? `${recipes.length} recipes from ${new Set(recipes.map(r => r.country)).size} countries`
    : `Showing ${shown.length} of ${recipes.length} recipes.`;
  $('home').classList.add('wide');
  $('list').innerHTML = window.RCAdmin?.editingTable ? RCAdmin.editTable(shown)
    : shown.length ? renderTable() : '<p class="empty">No recipe matches these filters.</p>';
  renderChips(); window.RCAdmin?.afterList();
}

// "recipe →" after an ingredient that is a recipe in the collection; one per option for "Basbaas / Green Chutney"
// Header thumbnails on recipe pages are turned off for now; set to true to bring them back (files and photo fields are kept)
const SHOW_HEADER_PHOTO = false;
const SHOW_SHOPPING_LIST = false;  // "Copy shopping list" button on recipe pages (turned off for now)
const SHOW_METHODS = false;  // cooking method tags (Oven, Stovetop...) on recipe pages (turned off for now; the recipe files and the editor keep them)
const SHOW_SERVINGS = false;  // show servings to visitors: recipe page tag, Analytics card, list export (turned off for now; the recipe files and the editor keep them). Yields such as "About 1 Cup" always show
function rlinks(i) {
  const ls = (i.links || (i.link ? [i.link] : [])).filter(l => bySlug[l]);
  if (ls.length === 1) return ` <a class="rlink" href="#${esc(ls[0])}" title="Open the ${esc(bySlug[ls[0]].title)} recipe">Recipe →</a>`;
  return ls.map(l => ` <a class="rlink" href="#${esc(l)}" title="Open the ${esc(bySlug[l].title)} recipe">${esc(bySlug[l].title.replace(/\s*\(.*\)$/, ''))} →</a>`).join('');
}
// blurred photo behind the header, from `header: <file> <x>% <y>%` (which part of the photo to keep in view); decoration only
function headerPhoto(r) {
  const [, file, pos] = String(r.header || '').match(/^([\w.-]+)(?:\s+(\d+% \d+%))?$/) || [];
  return file ? `<div class="rbg" aria-hidden="true"><img src="images/${esc(file)}" alt="" style="object-position:${pos || '50% 50%'}"></div>` : '';
}
// ---- pictures of specialised ingredients ----
// Worked out from the ingredient list each time a page is shown and never written to the recipe file.
// A product matches when an ingredient is its glossary title, with or without words before it (a brand, but not "Dried"), or is exactly one of its "Also called" names;
// a one-word title must be the whole ingredient ("Sambal Terasi" is not Terasi). Capitals, accents and plurals don't matter,
// and each " / " option counts.
const plainName = t => simple(t).split(' ').map(w => w.replace(/^chill?(ie?|e|y)s?$/, 'chili').replace(/s$/, '')).join(' ');
const ingredientLines = r => (r.sections || []).filter(s => s.name === 'Ingredients').flatMap(s => s.groups.flatMap(g => g.items.filter(i => i.k === 'li').map(i => i.t)));
const picturesFor = r => entriesFor(ingredientLines(r)).filter(e => e.image);
function entriesFor(lines) {
  const names = lines.flatMap(t => t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\([^)]*\)/g, ' ').split(/\s+\/\s+/).map(plainName));
  return entries.filter(p => {
    const [title, ...also] = p.names.map(plainName);
    return names.some(n => n && (n === title || (title.includes(' ') && n.endsWith(' ' + title) && !/^(dried|ground) /.test(n)) || also.includes(n)));
  });
}
function ingredientPictures(r) {
  const ps = picturesFor(r);
  if (!ps.length) return '';
  return `<section class="sec"><h2>Ingredient Picture${ps.length > 1 ? 's' : ''}</h2><div class="products">${ps.map(p =>
    `<a href="#glossary/${esc(p.id)}" title="Open the glossary entry"><img class="product" loading="lazy" src="images/${esc(p.image)}" alt=""><span>${keepBrackets(esc(p.title))}</span></a>`).join('')}</div></section>`;
}
const usedInLinks = rs => `<span>Used in ${rs.length} recipe${rs.length > 1 ? 's' : ''}</span>${rs.sort((a, b) => a.title.localeCompare(b.title))
  .map(x => `<a href="#${esc(x.slug)}">${keepBrackets(esc(fullTitle(x)))}${x.variant ? ` (${esc(x.variant)})` : ''}</a>`).join('')}`;
// "(Optional)" on an ingredient is shown as a small tag after its name and amount; the recipe files keep the plain text
const OPTIONAL = /\(optional\)/i;
// marks always come in the same order: recipe tag, Optional tag, book icon
const ingredientText = i => {
  const name = inline(i.t.replace(OPTIONAL, '').trim());
  const marks = rlinks(i) + (OPTIONAL.test(i.t) ? ' <span class="opt">Optional</span>' : '') + glossaryLinks(i.t);
  return marks ? withMarks(name, marks) : name;
};
// Marks never stand alone on a line: they stay with the last word, and the last bracket moves down with them when there is no room.
// "Chipotle Peppers In Adobo Sauce (Adobo Sauce)(2–3 Tablespoons) [book]" breaks before "(2–3 Tablespoons)".
const NAME_END = /(?:<n-b>.*<\/n-b>|<(a|strong)\b[^>]*>[^<]*<\/\1>|\([^()<>]*\)|[^\s<>]+)$/;
const withMarks = (name, marks) => {
  const at = name.search(NAME_END), end = at < 0 ? name : name.slice(at);
  const cut = /[<>]/.test(end) ? 0 : end.search(/\S+$/);  // where the last word starts; a name in tags is kept whole
  return `${at < 0 ? '' : name.slice(0, at)}<n-b>${end.slice(0, cut)}<n-w><span class="iname">${end.slice(cut)}</span>${marks.replace(/ (?=<(?:a|span) class="(?:rlink|opt|gloss)")/g, '<n-s> </n-s>')}</n-w></n-b>`;
};
// marks an ingredient that has a glossary entry; to change the look, swap this icon (and .gloss in style.css)
const GLOSSARY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5C10 4.9 7 4.2 3 4.5v14c4-.3 7 .4 9 2 2-1.6 5-2.3 9-2v-14c-4-.3-7 .4-9 2zm0 0v14"/></svg>';
const glossaryLinks = t => entriesFor([t]).map(e =>
  ` <a class="gloss" href="#glossary/${esc(e.id)}" aria-label="${esc(e.title)}: open the glossary entry">${GLOSSARY_ICON}</a>`).join('');
// Cooking Process photos: full rows of equal height, uncropped and in step order (left to right, then down).
// Splits them into the rows whose total width/height ratio is closest to ROW_RATIO. On phones they are one column (style.css).
const ROW_RATIO = 2.4;
function photoRows(imgs) {
  const best = [{ cost: 0, rows: [] }];  // best[n]: the best rows for the first n photos
  for (let n = 1; n <= imgs.length; n++) {
    for (let from = 0, b; from < n; from++) {
      const row = imgs.slice(from, n), cost = best[from].cost + (row.reduce((a, i) => a + (i.r || 1), 0) - ROW_RATIO) ** 2;
      if (!(b = best[n]) || cost < b.cost) best[n] = { cost, rows: [...best[from].rows, row] };
    }
  }
  return best[imgs.length].rows;
}
function renderRecipe(r) {
  // tag row: country (with its flag), dish tags (with their icons), then servings or yield and cooking methods
  const amount = r.servings ? `${r.servings} Servings` : r.yield;
  const tags = [r.country && flag(r.country) + esc(r.country), ...(r.tags || []).map(t => picon(t) + esc(t)),
    ...[SHOW_SERVINGS || !/serving/i.test(amount) ? amount : '', ...(SHOW_METHODS && r.methods || [])].filter(Boolean).map(esc)]
    .filter(Boolean).map(t => `<span>${t}</span>`);
  // the country and the dish tags are in the tag row above, so this line leaves them out
  const facts = [[r.style, r.region].filter(Boolean).join(', '),
    r.influences && r.influences.length && `Influences: ${r.influences.join(', ')}`,
    r.type, ptext(r)].filter(Boolean);
  const sec = s => {
    // a section that starts straight with a named group shows no section title of its own
    const noTitle = !!s.groups[0]?.name;
    const btn = s.name === 'Ingredients' && SHOW_SHOPPING_LIST ? '<button class="btn" id="copy-list">Copy shopping list</button>' : '';
    const body = s.groups.map((g, gi) => {
      const head = g.name ? `<h3>${inline(g.name)}${noTitle && gi === 0 ? btn : ''}</h3>` : '';
      const lis = g.items.filter(i => i.k === 'li'), steps = g.items.filter(i => i.k === 'step');
      const ps = g.items.filter(i => i.k === 'p'), imgs = g.items.filter(i => i.k === 'img');
      let h = head;
      if (s.name === 'Ingredients') h += `<ul class="ing">${lis.map(i => `<li class="c-${i.c || 'pantry'}">${ingredientText(i)}</li>`).join('')}</ul>`;
      else if (lis.length) h += `<ul class="plain">${lis.map(i => `<li>${inline(i.t)}</li>`).join('')}</ul>`;
      if (steps.length) h += `<ol class="steps">${steps.map(i => `<li>${inline(i.t)}</li>`).join('')}</ol>`;
      const text = ps.map(p => `<p>${inline(p.t)}</p>`).join('');
      if (s.name !== 'Picture') h += text;
      if (imgs.length && s.name === 'Cooking Process') h += `<div class="tiles">${photoRows(imgs).map(row => `<div>${row.map(i =>
        `<img loading="lazy" src="images/${esc(i.t)}" alt="${esc(r.title)}" style="--r:${+i.r || 1}">`).join('')}</div>`).join('')}</div>`;
      else if (imgs.length) h += `<div class="pics">${imgs.map(i => `<img loading="lazy" src="images/${esc(i.t)}" alt="${esc(r.title)}">`).join('')}</div>`;
      if (s.name === 'Picture') h += text.replaceAll('<p>', '<p class="credit">');  // photo credits go under the photos
      return h;
    }).join('');
    return `<section class="sec">${noTitle ? '' : `<h2>${esc(s.name || 'Recipe')}${btn}</h2>`}${body}</section>`;
  };
  const ing = r.sections.filter(s => s.name === 'Ingredients');
  // skip sections with nothing in them (empty Notes, Sources, Picture...)
  const rest = r.sections.filter(s => s.name !== 'Ingredients' && s.groups.some(g => g.items.length));
  const isProcess = s => s.name === 'Cooking Process';  // always the last section, after the ingredient pictures too
  $('recipe').innerHTML = `<div class="rtop">${headerPhoto(r)}<a class="back" href="#">← All recipes</a>
    <header class="rhead${r.photo && SHOW_HEADER_PHOTO ? ' has-photo' : ''}">
      ${r.photo && SHOW_HEADER_PHOTO ? `<img class="rphoto" src="images/${esc(r.photo)}" alt="${esc(r.title)}">` : ''}
      <h1>${esc(r.title)}${nativeShown(r) ? ` <span class="native">${keepBrackets(`(${esc(nativeShown(r))})`)}</span>` : ''}</h1>
      ${(() => {
        const sib = recipes.filter(x => x.title === r.title && (x.native || '') === (r.native || ''))
          .sort((a, b) => (a.variant ? 1 : 0) - (b.variant ? 1 : 0) || (a.variant || '').localeCompare(b.variant || ''));  // Main (no variant) first
        if (sib.length < 2) return r.variant ? `<p class="variant">Variation: ${esc(r.variant)}</p>` : '';
        return `<nav class="variants" aria-label="Variations"><span>Variations</span>${sib.map(x =>
          `<a href="#${esc(x.slug)}"${x === r ? ' aria-current="page"' : ''}>${esc(x.variant || 'Main')}</a>`).join('')}</nav>`;
      })()}
      ${r.description ? `<p class="desc">${esc(r.description)}</p>` : ''}
      ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}
      <p class="facts">${facts.map(esc).join(' · ')}</p>
      ${r.used_in?.length ? `<p class="usedin">${usedInLinks(r.used_in.map(s => bySlug[s]).filter(Boolean))}</p>` : ''}
    </header></div>
    <div class="cols"><div>${ing.map(sec).join('')}</div><div>${rest.filter(s => !isProcess(s)).map(sec).join('')}${ingredientPictures(r)}${rest.filter(isProcess).map(sec).join('')}</div></div>`;
  document.title = fullTitle(r) + ' · Recipe Collection';
  scrollTo(0, 0); window.RCAdmin?.afterRecipe(r);
}

function route() {
  const slug = decodeURIComponent(location.hash.slice(1));
  if (slug === 'to-try') { location.replace('#to-do'); return; }  // old name of the To Do page
  if (window.RCAdmin?.route(slug)) return;  // admin pages: #admin, #new-recipe, #edit/<slug>
  const [page, entry] = slug.split('/');  // #glossary/<entry> opens the page at that entry
  const r = bySlug[slug], pg = pages[page], an = slug === 'analytics';
  document.body.classList.toggle('in-recipe', !!r);  // phones hide the blue header on recipe pages
  $('home').hidden = !!(r || pg || an); $('recipe').hidden = !r; $('page').hidden = !pg; $('analytics').hidden = !an;
  if (an) { if (recipes.length && window.renderAnalytics) renderAnalytics(); }
  else if (r) renderRecipe(r);
  else if (pg) {
    // page HTML is generated at build time from our own Markdown files, with all text escaped
    $('page').dataset.page = page;  // lets the style sheet style one page only
    $('page').innerHTML = `<a class="back" href="#">← All recipes</a><h1>${esc(pg.title)}</h1>${pg.html}`;
    document.title = pg.title + ' · Recipe Collection'; scrollTo(0, 0); window.RCAdmin?.afterPage?.(slug);
    document.querySelectorAll('#page [data-product]').forEach(el => {
      const p = entries.find(x => x.id === el.dataset.product), rs = p ? recipes.filter(x => entriesFor(ingredientLines(x)).includes(p)) : [];
      if (rs.length) { el.innerHTML = usedInLinks(rs); el.hidden = false; }
    });
    if (entry) document.getElementById(entry)?.scrollIntoView();
  } else { document.title = 'Recipe Collection'; }
}

document.addEventListener('click', e => {
  const term = e.target.closest('[data-term]');
  if (term) { state.terms = state.terms.filter(t => t !== term.dataset.term); renderList(); return; }
  const chip = e.target.closest('[data-f]');
  if (chip) {
    const list = state.sel[chip.dataset.f], v = chip.dataset.v, i = list.indexOf(v);
    if (chip.dataset.f === 'country') state.sel.country = i < 0 ? [v] : [];  // one country at a time
    else i < 0 ? list.push(v) : list.splice(i, 1);
    // keep the nested filters consistent: drop countries outside the chosen regions, styles outside the chosen countries
    const sel = state.sel;
    if (sel.region.length) sel.country = sel.country.filter(c => sel.region.includes(regionOfCountry[c]));
    sel.style = sel.country.length ? sel.style.filter(st => recipes.some(r => r.style === st && sel.country.includes(r.country))) : [];
    renderList(); return;
  }
  const th = e.target.closest('th[data-sort]');
  if (th) { const k = th.dataset.sort; state.sort = { col: k, dir: state.sort.col === k ? -state.sort.dir : 1 }; renderList(); return; }
  if (e.target.id === 'f-complete') { state.complete = !state.complete; renderList(); return; }
  if (e.target.id === 'f-hide') { toggleHideEmpty(); return; }
  if (e.target.id === 'f-clear') { resetFilters(); return; }
  // the "Recipes" title in the top bar always goes back to a fresh list: no filters, no search, top of the page
  if (e.target.closest('.top .brand')) { resetFilters(); window.scrollTo(0, 0); return; }
  const li = e.target.closest('ul.ing li');
  if (li && !e.target.closest('a')) { li.classList.toggle('done'); return; }
  if (e.target.id === 'copy-list') {
    const r = bySlug[decodeURIComponent(location.hash.slice(1))];
    const names = {protein: 'Protein', carb: 'Rice, Bread & Noodles', produce: 'Fresh Produce', pantry: 'Pantry'};
    const by = {};
    r.sections.filter(s => s.name === 'Ingredients').forEach(s => s.groups.forEach(g => g.items.filter(i => i.k === 'li').forEach(i => (by[i.c || 'pantry'] ??= []).push(i.t))));
    const text = fullTitle(r) + '\n' + Object.keys(names).filter(k => by[k]).map(k => `\n${names[k]}\n` + by[k].map(t => `- ${t}`).join('\n')).join('\n');
    navigator.clipboard.writeText(text).then(() => e.target.textContent = 'Copied', () => e.target.textContent = 'Copy failed');
  }
});
$('q').addEventListener('input', e => { state.q = e.target.value.trim(); if (location.hash) location.hash = ''; renderList(); suggest(); });

// ---- search suggestions: recipes, filters (region, country, style, type, protein, method) and ingredients ----
const norm = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
let sugIndex = [], sugItems = [], sugActive = -1;
const FACET_LABEL = { region: 'Region', country: 'Country', style: 'Style', type: 'Type', tags: 'Tag', meat: 'Protein', veg: 'Vegetable', herb: 'Fresh Herb' };
function buildSuggestions() {
  const out = [], seen = new Set();
  const add = (text, kind, act, n = 1, alt = '') => { const key = kind + '|' + text; if (seen.has(key)) return; seen.add(key); out.push({ text, kind, act, n, alt, t: norm(text + ' ' + alt) }); };
  for (const f in FACET_LABEL) {
    const counts = {}; recipes.forEach(r => FACETS[f](r).forEach(v => counts[v] = (counts[v] || 0) + 1));
    for (const v in counts) add(v, FACET_LABEL[f], { facet: f, v }, counts[v]);
  }
  recipes.forEach(r => add(r.title + (r.variant ? ` (${r.variant})` : ''), 'Recipe', { slug: r.slug }, 1, [r.native, ...(r.also_known_as || [])].filter(Boolean).join(' ')));
  const ing = {};
  recipes.forEach(r => (r.sections || []).filter(s => s.name === 'Ingredients').forEach(s => s.groups.forEach(g => g.items.filter(i => i.k === 'li').forEach(i => {
    i.t.replace(/\(.*$/, '').split(/\s+\/\s+/).map(x => x.replace(/[*\[\]]/g, '').trim()).filter(x => x.length > 2 && x.length < 40 && /^[A-Z]/.test(x))
      .forEach(x => ing[x] = (ing[x] || 0) + 1);
  }))));
  for (const x in ing) add(x, 'Ingredient', { q: x }, ing[x]);
  sugIndex = out;
}
const KIND_RANK = { Region: 0, Country: 0, Style: 0, Type: 1, Protein: 1, Vegetable: 1, 'Fresh Herb': 1, Method: 1, Recipe: 2, Ingredient: 3 };
function suggest() {
  const q = norm($('q').value.trim()), box = $('sugg');
  if (q.length < 2 || !sugIndex.length) return closeSugg();
  const scored = [];
  for (const s of sugIndex) {
    const i = s.t.indexOf(q); if (i < 0) continue;
    const score = i === 0 ? 0 : /\s|-|\(/.test(s.t[i - 1]) ? 1 : 2;
    scored.push([score, KIND_RANK[s.kind], -s.n, s]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3].text.localeCompare(b[3].text));
  sugItems = scored.slice(0, 8).map(x => x[3]); sugActive = -1;
  if (!sugItems.length) return closeSugg();
  const hl = t => { const i = norm(t).indexOf(q); return i < 0 ? esc(t) : esc(t.slice(0, i)) + '<b>' + esc(t.slice(i, i + q.length)) + '</b>' + esc(t.slice(i + q.length)); };
  box.innerHTML = sugItems.map((s, i) => `<li role="option" id="sg${i}" data-i="${i}" aria-selected="false"><span>${hl(s.text)}</span><span class="k">${esc(s.kind)}${s.kind === 'Ingredient' ? ` · ${s.n} recipe${s.n > 1 ? 's' : ''}` : s.kind === 'Recipe' ? '' : ` · ${s.n}`}</span></li>`).join('');
  box.hidden = false; $('q').setAttribute('aria-expanded', 'true');
}
function closeSugg() { $('sugg').hidden = true; $('q').setAttribute('aria-expanded', 'false'); $('q').removeAttribute('aria-activedescendant'); sugActive = -1; }
function pickSugg(s) {
  closeSugg();
  // start from a clean slate so the picked item is always shown
  for (const f in state.sel) state.sel[f] = []; state.complete = false; $('q').value = state.q = '';
  if (s.act.slug) { renderList(); location.hash = s.act.slug; return; }
  if (s.act.facet) {
    state.sel[s.act.facet] = [s.act.v];
    if (s.act.facet === 'style') { const r = recipes.find(r => r.style === s.act.v); if (r) state.sel.country = [r.country]; }
  }
  if (s.act.q && !state.terms.includes(s.act.q)) state.terms.push(s.act.q);  // shown as a removable tag in the Search row
  if (location.hash) location.hash = ''; renderList();
}
$('q').addEventListener('keydown', e => {
  if ($('sugg').hidden) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); sugActive = (sugActive + (e.key === 'ArrowDown' ? 1 : -1) + sugItems.length + 1) % (sugItems.length + 1) - 0;
    if (sugActive === sugItems.length) sugActive = -1;
    [...$('sugg').children].forEach((li, i) => li.setAttribute('aria-selected', i === sugActive));
    if (sugActive >= 0) { $('q').setAttribute('aria-activedescendant', 'sg' + sugActive); $('sugg').children[sugActive].scrollIntoView({ block: 'nearest' }); }
  } else if (e.key === 'Enter' && sugActive >= 0) { e.preventDefault(); pickSugg(sugItems[sugActive]); }
  else if (e.key === 'Escape') closeSugg();
});
$('sugg').addEventListener('mousedown', e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); pickSugg(sugItems[+li.dataset.i]); } });
$('q').addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== $('q')) closeSugg(); }, 100));
$('q').addEventListener('focus', suggest);
addEventListener('hashchange', route);

// ---- glossary card: hovering a book icon, or reaching it with the keyboard, shows the entry ----
// Its content is taken from the glossary page. Touch has no hover: a tap opens the page, as a click does.
const gcard = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'gloss-card', className: 'gcard', hidden: true }));
gcard.setAttribute('role', 'tooltip');
let gIcon = null, gTimer;
function showGloss(icon) {
  clearTimeout(gTimer);
  if (icon === gIcon) return;
  const tpl = document.createElement('template'); tpl.innerHTML = pages.glossary?.html || '';
  const h = tpl.content.getElementById(icon.getAttribute('href').split('/')[1]);
  if (!h) return;
  hideGloss();
  let img = '', body = '';
  for (let n = h.nextElementSibling; n && !/^H[1-3]$/.test(n.tagName); n = n.nextElementSibling) {
    if (n.matches('img')) img = `<img src="${esc(n.getAttribute('src'))}" alt="">`;
    else if (!n.matches('[data-product]')) body += n.outerHTML;
  }
  gcard.innerHTML = `<div class="ghead">${img}<strong>${h.innerHTML}</strong></div>${body}`;
  gcard.hidden = false; gcard.scrollTop = 0; gIcon = icon; icon.setAttribute('aria-describedby', gcard.id);
  placeGloss();
}
// under the icon, else above it, else beside it, whichever shows the whole entry; always inside the window
function placeGloss() {
  gcard.style.maxHeight = gcard.style.width = '';
  const r = gIcon.getBoundingClientRect(), gap = -1, edge = 10, W = document.documentElement.clientWidth, H = innerHeight;  // the negative gap makes the card overlap the tag's outline, so the pointer can cross over
  const below = H - r.bottom - gap - edge, above = r.top - gap - edge, beside = W - r.right - gap - edge;
  let w = gcard.offsetWidth, h = gcard.offsetHeight;
  const side = h > below && h > above && beside >= Math.min(w, 400);
  if (side && beside < w) { gcard.style.width = beside + 'px'; w = gcard.offsetWidth; h = gcard.offsetHeight; }  // narrower beside the icon rather than cut off
  let left = r.left - 24, top, max;
  if (side) {
    max = H - 2 * edge; left = r.right + gap; top = Math.max(edge, Math.min(r.top - h / 2, H - edge - h));
  } else {
    const down = h <= below || below >= above;
    max = Math.max(down ? below : above, 80); top = down ? r.bottom + gap : r.top - gap - Math.min(h, max);
  }
  gcard.style.maxHeight = max + 'px'; gcard.style.top = top + 'px';
  gcard.style.left = Math.max(edge, Math.min(left, W - w - edge)) + 'px';
}
function hideGloss() {
  clearTimeout(gTimer); gIcon?.removeAttribute('aria-describedby'); gIcon = null;
  gcard.hidden = true; gcard.style.maxHeight = '';
}
document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse') return;
  const icon = e.target.closest?.('.gloss');
  if (icon) { clearTimeout(gTimer); gTimer = setTimeout(() => { if (icon.isConnected) showGloss(icon); }, 120); }
  else if (gcard.contains(e.target)) clearTimeout(gTimer);
  else hideGloss();  // closes at once
});
document.documentElement.addEventListener('pointerleave', hideGloss);
document.addEventListener('focusin', e => { if (e.target.matches('.gloss:focus-visible')) showGloss(e.target); });
document.addEventListener('focusout', e => { if (e.target === gIcon) hideGloss(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') hideGloss(); });
document.addEventListener('scroll', e => {  // tabbing to an icon can scroll the page: the card follows it
  if (!gIcon || gcard.contains(e.target)) return;
  if (gIcon.matches(':focus-visible')) placeGloss(); else hideGloss();
}, true);
addEventListener('resize', hideGloss);
addEventListener('hashchange', hideGloss);
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('th[data-sort]')) e.target.click(); });
addEventListener('claude:export', e => e.detail.setRows('#list', shown.map(r => ({
  Dish: fullTitle(r), Description: r.description || '', Cuisine: [r.style, r.country].filter(Boolean).join(', '), Type: r.type || '', Protein: ptext(r), ...(SHOW_SERVINGS && { Servings: r.servings || '' }) }))));

// shared with analytics.js
window.RC = { SHOW_SERVINGS, get recipes() { return recipes; }, get allRecipes() { return allRecipes; }, get regionOfCountry() { return regionOfCountry; },
  bySlug, esc, flag, picon, $, isAdmin, renderList: () => renderList(), route: () => route(), haystack: r => haystack(r) };
fetch('regions.json', { cache: 'no-cache' }).then(res => res.json()).then(m => { regionOfCountry = m; if (recipes.length) renderList(); }).catch(() => {});
fetch('pages.json', { cache: 'no-cache' }).then(res => res.json()).then(p => { for (const k in p) p[k].html = keepBrackets(p[k].html); pages = p; route(); }).catch(() => {});
// a missing glossary.json only means no book icons or ingredient pictures: the recipes still load
const loadEntries = fetch('glossary.json', { cache: 'no-cache' }).then(res => res.json()).then(p => { entries = p; }).catch(() => {});
fetch('recipes.json', { cache: 'no-cache' }).then(res => res.json()).then(async data => {
  await loadEntries;
  allRecipes = data;
  // inactive recipes are hidden; admin mode shows them (greyed) so they can be edited and reactivated
  recipes = data.filter(r => r.status !== 'inactive' || isAdmin());
  recipes.forEach(r => { r._h = haystack(r); bySlug[r.slug] = r; });
  buildSuggestions();
  renderList(); route();
  measureTable(); document.fonts?.ready.then(measureTable); // again once the web font is in
}).catch(() => { $('count').textContent = 'Could not load the recipes.'; });
}
