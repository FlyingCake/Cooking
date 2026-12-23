// Admin mode: edit recipes from the site. Visitors never see any of this.
// Unlocked with a fine-grained GitHub token (Contents: read & write, Actions: read, on this repository only),
// kept only in this browser's localStorage. Saving commits the Markdown file(s) to GitHub; the site then
// rebuilds and redeploys itself (about 1–2 minutes).
{
const { esc, $, isAdmin } = window.RC;  // isAdmin(): unlocked and not viewing as a visitor. Everything that edits checks this; token() alone only decides if the bar shows
const REPO = 'FlyingCake/Cooking', BRANCH = 'main', API = 'https://api.github.com';
const TOKEN_KEY = 'rc-admin-token';
const VIEW_KEY = 'rc-view-visitor';  // sessionStorage: see the site as a visitor; the admin bar stays, with only the way back and Lock
const TYPES = ['Dish', 'Side', 'Salad', 'Sauce', 'Condiment', 'Dressing', 'Broth', 'Base', 'Spice Blend', 'Bread', 'Breakfast', 'Appetizer', 'Dessert', 'Dip'];
const COLOURS = [['protein', 'Protein (red)'], ['carb', 'Carb (orange)'], ['produce', 'Produce (green)'], ['', 'Pantry (purple)']];
const KEY_ORDER = ['title', 'native', 'also_known_as', 'variant', 'description', 'servings', 'yield', 'methods', 'region', 'country', 'style',
  'influences', 'tags', 'type', 'meat', 'alternative', 'cut', 'complete', 'format', 'status'];
const token = () => localStorage.getItem(TOKEN_KEY);

// ---------- GitHub API ----------
async function gh(path, opts = {}) {
  // no-store: GitHub lets browsers cache API answers for 60 s, which made a save right after another one start from an old commit
  const res = await fetch(API + path, { cache: 'no-store', ...opts, headers: { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
  if (!res.ok) { let m = ''; try { m = (await res.json()).message; } catch (e) {} throw new Error(`GitHub ${res.status}${m ? ': ' + m : ''}`); }
  return res.status === 204 ? null : res.json();
}
const b64decode = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
async function readFile(path) {
  const f = await gh(`/repos/${REPO}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${BRANCH}`);
  return b64decode(f.content);
}
const fileExists = path => gh(`/repos/${REPO}/contents/${path}?ref=${BRANCH}`).then(() => true, e => (/404/.test(e.message) ? false : Promise.reject(e)));
// one commit for any number of files (git data API)
async function commitFiles(files, message) {
  for (let attempt = 0; ; attempt++) {
    try {
      const ref = await gh(`/repos/${REPO}/git/ref/heads/${BRANCH}`);
      const head = await gh(`/repos/${REPO}/git/commits/${ref.object.sha}`);
      const tree = await gh(`/repos/${REPO}/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: head.tree.sha,
        tree: files.map(f => ({ path: f.path, mode: '100644', type: 'blob', content: f.content })) }) });
      const commit = await gh(`/repos/${REPO}/git/commits`, { method: 'POST', body: JSON.stringify({ message, tree: tree.sha, parents: [head.sha] }) });
      await gh(`/repos/${REPO}/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
      return commit.sha;
    } catch (e) {
      // someone else saved in between (another tab, a GitHub edit): start again from the newest commit
      if (attempt < 3 && /fast forward/i.test(e.message)) { await new Promise(r => setTimeout(r, 1500)); continue; }
      throw e;
    }
  }
}
// follow the site rebuild for a commit and report it in the admin bar
async function watchDeploy(sha) {
  status('Saved. Publishing to the site…');
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 8000));
    let runs; try { runs = await gh(`/repos/${REPO}/actions/runs?head_sha=${sha}&per_page=5`); } catch (e) { status('Saved. The site updates in about 2 minutes.'); return; }
    const run = runs.workflow_runs?.[0];
    if (!run || run.status !== 'completed') continue;
    if (run.conclusion === 'success') { status('Saved and live on the site. Reload to see the final version.', 'ok'); return; }
    if (run.conclusion === 'cancelled') { status('Saved. A newer save is being published.'); return; }
    status(`Saved, but publishing failed (the format check found an error). <a href="${esc(run.html_url)}" target="_blank" rel="noopener">See details</a>`, 'err', true); return;
  }
  status('Saved. Still publishing; reload in a minute.');
}

// ---------- Markdown <-> model ----------
function splitFile(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error('This file has no metadata block.');
  return { fm: m[1], body: m[2] };
}
function yamlValue(v) {
  const plain = /^[^\s\[\]{}&*!|>'"%@`,?#-]/;  // YAML plain scalar: safe first character, no ": " or " #"
  const q = (s, inList) => (!plain.test(s) || /: |:$| #|\s$/.test(s) || (inList && /[,\[\]{}]/.test(s))
    || /^(true|false|yes|no|on|off|null|~|[-+]?\d[\d.]*)$/i.test(s) ? JSON.stringify(s) : s);
  if (Array.isArray(v)) return '[' + v.map(x => q(String(x), true)).join(', ') + ']';
  if (typeof v === 'boolean') return String(v);
  return q(String(v));
}
// replace / insert / remove one key in the metadata block, keeping every other line as it is
function setMeta(fm, key, value) {
  const lines = fm.split('\n');
  const at = lines.findIndex(l => l.startsWith(key + ':'));
  const empty = value == null || value === '' || (Array.isArray(value) && !value.length);
  if (at >= 0) {
    let end = at + 1; while (end < lines.length && /^(\s|- )/.test(lines[end])) end++;  // block-style list items
    lines.splice(at, end - at, ...(empty ? [] : [`${key}: ${yamlValue(value)}`]));
  } else if (!empty) {
    const before = KEY_ORDER.slice(0, KEY_ORDER.indexOf(key) + 1).reverse();
    let pos = 0;  // no earlier key: goes first
    for (const k of before) { const i = lines.findIndex(l => l.startsWith(k + ':')); if (i >= 0) { pos = i + 1; while (pos < lines.length && /^(\s|- )/.test(lines[pos])) pos++; break; } }
    lines.splice(pos, 0, `${key}: ${yamlValue(value)}`);
  }
  return lines.join('\n');
}
// same structure as tools/build.py parse(): sections > groups > items (li, step, p, img)
function parseBody(body) {
  const sections = []; let sec = null, grp = null;
  for (const raw of body.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    if (line.startsWith('## ')) { sec = { name: line.slice(3).trim(), groups: [] }; sections.push(sec); grp = null; continue; }
    if (!sec) { sec = { name: '', groups: [] }; sections.push(sec); }
    if (line.startsWith('### ')) { grp = { name: line.slice(4).trim(), items: [] }; sec.groups.push(grp); continue; }
    if (!grp) { grp = { name: '', items: [] }; sec.groups.push(grp); }
    let m = line.match(/^!\[[^\]]*\]\(images\/([^)]+)\)/);
    if (m) { grp.items.push({ k: 'img', t: m[1] }); continue; }
    if (line.trim() === '-') continue;  // an empty bullet is not an entry: ignore it
    m = line.match(/^-\s+(?:\[(\w+)\]\s+)?(.*)$/);
    if (m) { const it = { k: 'li', t: m[2].trim() }; if (['protein', 'carb', 'produce'].includes(m[1])) it.c = m[1]; else if (m[1]) it.t = `[${m[1]}] ` + it.t; grp.items.push(it); continue; }
    m = line.match(/^(\d+)\.\s+(.*)$/);
    if (m) { grp.items.push({ k: 'step', t: m[2].trim(), n: +m[1] }); continue; }
    grp.items.push({ k: 'p', t: line.trim() });
  }
  for (const s of sections) if (!s.groups.length) s.groups.push({ name: '', items: [] });  // an empty section (Notes) still gets a "+ Line" button
  return sections;
}
function writeBody(sections) {
  const out = [];
  for (const s of sections) {
    if (s.name) out.push('', `## ${s.name}`);
    const groups = s.groups.map(g => ({ ...g, items: g.items.filter(i => i.t.trim()) }));
    let n = 0;  // steps are numbered through the whole section, across groups
    for (const g of groups) {
      if (g.name) out.push('', `### ${g.name}`);
      if (!g.items.length) continue;
      out.push('');
      for (const i of g.items) {
        const t = i.t.trim().replace(/\n+/g, ' ');
        if (i.k === 'step') { n = s.name !== 'Instructions' && i.n ? i.n : n + 1; out.push(`${n}. ${t}`); }  // numbered lists outside Instructions keep their numbers
        else if (i.k === 'li') out.push(t || !i.c ? `- ${i.c ? `[${i.c}] ` : ''}${t}` : `- [${i.c}] ${t}`);
        else if (i.k === 'img') out.push(`![](images/${t})`);
        else { out.push(t); }
      }
    }
  }
  return out.join('\n').replace(/^\n+/, '\n') + '\n';
}
// The recipe may have changed on GitHub while the editor was open: keep both sides, section by section.
// base = as opened, mine = as edited here, theirs = as it is on GitHub now. Throws when both changed the same section.
function mergeSections(base, mine, theirs) {
  const index = secs => { const m = new Map(), seen = {}; for (const s of secs) { const n = seen[s.name] = (seen[s.name] || 0) + 1; m.set(`${s.name}#${n}`, s); } return m; };
  const B = index(base), M = index(mine), T = index(theirs), text = s => (s ? writeBody([s]).trim() : null);
  const out = [], clash = [];
  const pick = k => {
    const b = text(B.get(k)), m = text(M.get(k)), t = text(T.get(k));
    if (m === t || t === b) return M.get(k);
    if (m === b) return T.get(k);
    clash.push((M.get(k) || T.get(k)).name || 'Recipe');
  };
  for (const k of M.keys()) { const s = pick(k); if (s) out.push([k, s]); }
  let prev = null;  // sections only GitHub has go after the section they follow there
  for (const k of T.keys()) {
    if (!M.has(k)) { const s = pick(k); if (s) out.splice(prev === null ? 0 : out.findIndex(x => x[0] === prev) + 1, 0, [k, s]); }
    if (out.some(x => x[0] === k)) prev = k;
  }
  if (clash.length) throw new Error(`${clash.join(' and ')} also changed on GitHub since you opened this page. Copy your changes, reopen the recipe and add them again.`);
  return out.map(x => x[1]);
}
const list = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
const slugify = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- checks (the same errors tools/check.py stops the site build for) ----------
// `strict` for files in the current format (the only ones the build checks); older files only need a valid title and countries
function problems(meta, sections, strict) {
  const p = [], R = RC.regionOfCountry;
  if (!meta.title) p.push('Title is required.');
  if (meta.country && !R[meta.country]) p.push(`Country "${meta.country}" is not in the list.`);
  for (const c of meta.influences || []) if (!R[c]) p.push(`Influence "${c}" is not a country in the list.`);
  if (!strict) return p;
  for (const k of ['description', 'country', 'type']) if (!meta[k]) p.push(`${k[0].toUpperCase() + k.slice(1)} is required.`);
  if (!meta.servings && !meta.yield) p.push('Servings (or Yield for sauces) is required.');
  if ((meta.native || '').includes(',')) p.push('Original name should not contain a comma.');
  for (const s of ['Ingredients', 'Instructions']) if (!sections.some(x => x.name === s)) p.push(`The ${s} section is required.`);
  return p;
}

// ---------- admin bar, unlock panel ----------
let statusTimer;
function status(html, kind = '', raw = false) {
  const el = $('admin-status'); if (!el) return;
  el.className = 'admin-status ' + kind; el[raw ? 'innerHTML' : 'textContent'] = raw ? html : html;
  clearTimeout(statusTimer); if (kind === 'ok') statusTimer = setTimeout(() => { el.textContent = ''; }, 15000);
}
let barRecipe = null;  // slug of the recipe page being shown, if any
function bar() {
  document.getElementById('admin-bar')?.remove();
  if (!token()) return;
  const b = document.createElement('div'); b.id = 'admin-bar'; b.className = 'admin-bar';
  // on a recipe page the bar also holds Edit Recipe, the last modified date and the inactive notice
  const r = barRecipe && RC.allRecipes.find(x => x.slug === barRecipe);
  const rec = r ? `<button class="btn primary" id="ed-open" data-slug="${esc(r.slug)}">Edit Recipe</button>${r.updated ? `<span class="ed-date">Last Modified ${esc(r.updated)}</span>` : ''}${r.status === 'inactive' ? '<span class="ed-inactive">Inactive: Hidden From Visitors</span>' : ''}` : '';
  const visitor = !!sessionStorage.getItem(VIEW_KEY);
  b.innerHTML = `<strong>Admin</strong>${rec}<button class="btn" data-a="visitor" aria-pressed="${visitor}">${visitor ? 'Back To Admin View' : 'View As Visitor'}</button>${visitor ? '<span class="ed-inactive">Viewing As Visitor</span>' : `<button class="btn" data-a="new">New Recipe</button>
    <button class="btn" data-a="table" aria-pressed="${!!RCAdmin.editingTable}">${RCAdmin.editingTable ? 'Stop Editing Table' : 'Edit Table'}</button>`}
    <button class="btn" data-a="lock">Lock</button><span id="admin-status" class="admin-status" role="status"></span>`;
  document.body.appendChild(b); document.body.classList.toggle('is-admin', !visitor);
}
function unlockPanel() {
  const m = $('recipe');
  m.innerHTML = `<a class="back" href="#">← All recipes</a><div class="ed">
    <h1>Admin access</h1>
    <p>Editing saves your changes straight to the recipe files on GitHub, and the site updates itself about 1–2 minutes later.
      To unlock it in this browser, paste a GitHub access token that can only change this repository.</p>
    <ol class="ed-help">
      <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → New fine-grained token</a>.</li>
      <li>Name it "Recipe site", pick an expiry (90 days is fine), and under Repository access choose <b>Only select repositories → ${esc(REPO)}</b>.</li>
      <li>Under Repository permissions set <b>Contents: Read and write</b> and <b>Actions: Read-only</b>. Leave everything else as is.</li>
      <li>Generate the token, copy it and paste it here.</li>
    </ol>
    <label class="ed-f"><span>Token</span><input id="admin-token" type="password" autocomplete="off" placeholder="github_pat_…"></label>
    <p><button class="btn primary" id="admin-unlock">Unlock</button> <span id="admin-msg" class="ed-msg" role="status"></span></p>
    <p class="ed-note">The token stays in this browser only. "Lock" in the admin bar removes it. Anyone using this browser profile while it's unlocked can edit.</p></div>`;
  $('admin-token').focus();
}
async function unlock() {
  const t = $('admin-token').value.trim(); if (!t) return;
  localStorage.setItem(TOKEN_KEY, t); $('admin-msg').textContent = 'Checking…';
  try {
    const repo = await gh(`/repos/${REPO}`);
    if (repo.permissions && !repo.permissions.push) throw new Error('This token cannot write to the repository.');
    $('admin-msg').textContent = 'Unlocked. Reloading…'; history.replaceState(null, '', location.pathname); location.reload();
  } catch (e) { localStorage.removeItem(TOKEN_KEY); $('admin-msg').textContent = 'That token did not work: ' + e.message; }
}

// ---------- recipe editor ----------
let ed = null;  // { slug, isNew, meta, sections, raw }
function afterRecipe(r) {
  if (!isAdmin()) return;
  const h = document.querySelector('#recipe .rhead h1'); if (!h || document.querySelector('#recipe .ed-complete')) return;
  barRecipe = r.slug; bar();
  // admin-only Complete / Incomplete tag beside the method tags
  const chip = `<span class="ed-complete ${r.complete ? 'yes' : 'no'}" data-slug="${esc(r.slug)}" role="button" tabindex="0" title="Click to change">${r.complete ? 'Complete' : 'Incomplete'}</span>`;
  const tags = document.querySelector('#recipe .rhead .tags');
  if (tags) tags.insertAdjacentHTML('beforeend', chip); else h.insertAdjacentHTML('afterend', `<div class="tags">${chip}</div>`);
}
function paintChip(r) {
  const c = document.querySelector(`#recipe .ed-complete[data-slug="${CSS.escape(r.slug)}"]`); if (!c) return;
  c.className = `ed-complete ${r.complete ? 'yes' : 'no'}`; c.textContent = r.complete ? 'Complete' : 'Incomplete';
}
// click the Complete cell in the table (admin only) to flip Yes/No; each flip is saved as its own commit, one after another
let saving = Promise.resolve();
function toggleComplete(slug) {
  const r = RC.allRecipes.find(x => x.slug === slug); if (!r) return;
  const val = !r.complete; r.complete = val; r._h = RC.haystack(r); RC.renderList(); paintChip(r);
  status(`Saving ${r.title}…`);
  saving = saving.then(async () => {
    const { fm, body } = splitFile(await readFile(`recipes/${slug}.md`));
    const sha = await commitFiles([{ path: `recipes/${slug}.md`, content: `---\n${setMeta(fm, 'complete', val)}\n---\n${body}` }],
      `Mark ${r.title} as ${val ? 'complete' : 'incomplete'} (from the site)`);
    watchDeploy(sha);
  }).catch(e => { r.complete = !val; RC.renderList(); paintChip(r); status(`Not saved (${r.title}): ${e.message}`, 'err'); });
}
// click the Status cell in the table (admin only) to flip Active/Inactive, saved the same way
function toggleStatus(slug) {
  const r = RC.allRecipes.find(x => x.slug === slug); if (!r) return;
  const old = r.status || 'active', val = old === 'inactive' ? 'active' : 'inactive';
  r.status = val; RC.renderList();
  status(`Saving ${r.title}…`);
  saving = saving.then(async () => {
    const { fm, body } = splitFile(await readFile(`recipes/${slug}.md`));
    const sha = await commitFiles([{ path: `recipes/${slug}.md`, content: `---\n${setMeta(fm, 'status', val)}\n---\n${body}` }],
      `Mark ${r.title} as ${val} (from the site)`);
    watchDeploy(sha);
  }).catch(e => { r.status = old; RC.renderList(); status(`Not saved (${r.title}): ${e.message}`, 'err'); });
}
async function openEditor(slug) {
  const m = $('recipe'); m.innerHTML = '<p class="ed-msg">Loading the recipe file…</p>';
  try {
    const raw = await readFile(`recipes/${slug}.md`), { fm, body } = splitFile(raw), r = RC.allRecipes.find(x => x.slug === slug) || {};
    ed = { slug, isNew: false, fm, body, sections: parseBody(body), meta: pickMeta(r), orig: pickMeta(r) };
    renderEditor();
  } catch (e) { m.innerHTML = `<p class="ed-msg err">Could not open the file: ${esc(e.message)}</p>`; }
}
function newRecipe() {
  ed = { slug: '', isNew: true, fm: 'format: current\nstatus: active', meta: { ...pickMeta({}), complete: false },
    sections: [{ name: 'Ingredients', groups: [{ name: '', items: [{ k: 'li', t: '' }] }] }, { name: 'Instructions', groups: [{ name: '', items: [{ k: 'step', t: '' }] }] },
      { name: 'Notes', groups: [{ name: '', items: [{ k: 'li', t: '', keep: true }] }] }, { name: 'Sources', groups: [{ name: '', items: [{ k: 'li', t: '', keep: true }] }] }] };
  renderEditor();
}
const pickMeta = r => ({ title: r.title || '', native: r.native || '', also_known_as: r.also_known_as || [], variant: r.variant || '', description: r.description || '',
  servings: r.servings || '', yield: r.yield || '', methods: r.methods || [], country: r.country || '', style: r.style || '', influences: r.influences || [], tags: r.tags || [],
  type: r.type || '', complete: !!r.complete, status: r.status || 'active' });

function field(label, key, value, opts = {}) {
  const v = Array.isArray(value) ? value.join(', ') : value ?? '';
  if (opts.select) return `<label class="ed-f"><span>${label}</span><select data-m="${key}">${opts.select.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
  return `<label class="ed-f${opts.wide ? ' wide' : ''}"><span>${label}</span><input data-m="${key}" value="${esc(v)}"${opts.list ? ` list="${opts.list}"` : ''}${opts.ph ? ` placeholder="${esc(opts.ph)}"` : ''}></label>`;
}
function renderEditor() {
  const M = ed.meta, countries = Object.keys(RC.regionOfCountry).sort();
  const methodsAll = [...new Set(['Stovetop', 'Oven', 'Pressure Cooker', 'Slow Cooker', 'Tagine', 'Grill', 'Air Fryer', 'No-Cook', ...RC.allRecipes.flatMap(r => r.methods || [])])].sort();
  const kindOf = s => (s.name === 'Instructions' ? 'step' : 'li');
  const item = (si, gi, ii, it, sec) => {
    const p = `${si}.${gi}.${ii}`, ing = sec.name === 'Ingredients';
    const ctrl = `<span class="ed-ctl"><button class="ed-ic" data-a="up" data-p="${p}" title="Move up" aria-label="Move up">↑</button><button class="ed-ic" data-a="down" data-p="${p}" title="Move down" aria-label="Move down">↓</button><button class="ed-ic del" data-a="del" data-p="${p}" title="Remove" aria-label="Remove">×</button></span>`;
    if (it.k === 'img') return `<div class="ed-item"><span class="ed-img">Picture: ${esc(it.t)}</span>${ctrl}</div>`;
    const colour = ing && it.k === 'li' ? `<select class="ed-col c-${it.c || 'pantry'}" data-c="${p}" aria-label="Colour group">${COLOURS.map(([v, l]) => `<option value="${v}"${(it.c || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>` : '';
    const num = it.k === 'step' ? `<span class="ed-num">${sec.groups[gi].items.slice(0, ii + 1).filter(x => x.k === 'step').length}.</span>` : it.k === 'li' && !ing ? '<span class="ed-num">•</span>' : '';
    const input = it.k === 'step' || it.k === 'p' ? `<textarea data-t="${p}" rows="2">${esc(it.t)}</textarea>` : `<input data-t="${p}" value="${esc(it.t)}">`;
    return `<div class="ed-item">${num}${colour}${input}${ctrl}</div>`;
  };
  const secs = ed.sections.map((s, si) => `<section class="ed-sec">
    <div class="ed-sechead"><input class="ed-secname" data-sn="${si}" value="${esc(s.name)}" list="ed-secnames" aria-label="Section name">
      <span class="ed-ctl"><button class="ed-ic" data-a="sup" data-p="${si}" title="Move section up" aria-label="Move section up">↑</button><button class="ed-ic" data-a="sdown" data-p="${si}" title="Move section down" aria-label="Move section down">↓</button><button class="ed-ic del" data-a="sdel" data-p="${si}" aria-label="Remove section">×</button></span></div>
    ${s.groups.map((g, gi) => `<div class="ed-grp">
      <div class="ed-grphead"><input class="ed-grpname" data-gn="${si}.${gi}" value="${esc(g.name)}" placeholder="${gi ? 'Group name' : 'Group name (optional)'}" aria-label="Group name">
        <span class="ed-ctl">${s.groups.length > 1 ? `<button class="ed-ic" data-a="gup" data-p="${si}.${gi}" title="Move group up" aria-label="Move group up">↑</button><button class="ed-ic" data-a="gdown" data-p="${si}.${gi}" title="Move group down" aria-label="Move group down">↓</button>` : ''}<button class="ed-ic del" data-a="gdel" data-p="${si}.${gi}" aria-label="Remove group">×</button></span></div>
      ${g.items.map((it, ii) => item(si, gi, ii, it, s)).join('')}
      <button class="btn small" data-a="add" data-p="${si}.${gi}" data-k="${kindOf(s)}">+ ${s.name === 'Instructions' ? 'Step' : s.name === 'Ingredients' ? 'Ingredient' : 'Line'}</button>
    </div>`).join('')}
    <button class="btn small ghost" data-a="gadd" data-p="${si}">+ Group</button></section>`).join('');
  $('recipe').innerHTML = `<a class="back" href="${ed.isNew ? '#' : '#' + esc(ed.slug)}">← ${ed.isNew ? 'All recipes' : 'Back to the recipe'}</a>
  <div class="ed"><h1>${ed.isNew ? 'New recipe' : 'Edit: ' + esc(M.title)}</h1>
    <datalist id="ed-countries">${countries.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <datalist id="ed-tags">${[...new Set(RC.allRecipes.flatMap(r => r.tags || []))].sort().map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <datalist id="ed-methods">${methodsAll.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <datalist id="ed-secnames">${['Ingredients', 'Instructions', 'Notes', 'Related Recipes', 'Sources', 'Picture'].map(c => `<option value="${c}">`).join('')}</datalist>
    <h2>Details</h2>
    <div class="ed-grid">
      ${field('Title', 'title', M.title)}${field('Original name', 'native', M.native, { ph: 'Native script, optional' })}
      ${field('Description', 'description', M.description, { wide: true })}
      ${field('Also known as', 'also_known_as', M.also_known_as, { ph: 'Comma-separated' })}${field('Variation', 'variant', M.variant, { ph: 'Optional' })}
      ${field('Servings', 'servings', M.servings, { ph: '6–8' })}${field('Yield (sauces)', 'yield', M.yield, { ph: 'About 2 Cups' })}
      ${field('Type', 'type', M.type, { select: ['', ...TYPES] })}${field('Status', 'status', M.status, { select: ['active', 'inactive'] })}
      ${field('Country', 'country', M.country, { list: 'ed-countries' })}
      <label class="ed-f"><span>Region</span><input value="${esc(RC.regionOfCountry[M.country] || '')}" disabled id="ed-region"></label>
      ${field('Style', 'style', M.style, { ph: 'Optional: Sichuan, Cajun…' })}
      <label class="ed-f ed-check"><input type="checkbox" data-m="complete"${M.complete ? ' checked' : ''}><span>Complete</span></label>
    </div>
    <h2>Tags</h2>
    ${tagEditor('Cooking methods', 'methods', M.methods, 'ed-methods')}
    ${tagEditor('Influences (countries)', 'influences', M.influences, 'ed-countries')}
    ${tagEditor('Tags', 'tags', M.tags, 'ed-tags')}
    ${secs}
    <p><button class="btn ghost" data-a="sadd">+ Section</button></p>
    <div class="ed-save"><button class="btn primary" data-a="save">${ed.isNew ? 'Create recipe' : 'Save changes'}</button>
      <a class="btn ghost" href="${ed.isNew ? '#' : '#' + esc(ed.slug)}">Cancel</a><span id="ed-msg" class="ed-msg" role="status"></span></div>
  </div>`;
  document.title = (ed.isNew ? 'New recipe' : 'Edit ' + M.title) + ' · Recipe Collection';
}
function tagEditor(label, key, vals, dl) {
  return `<div class="ed-tags"><span class="ed-tl">${label}</span>${vals.map((v, i) => `<span class="ed-tag">${esc(v)}<button data-a="tdel" data-tk="${key}" data-i="${i}" aria-label="Remove ${esc(v)}">×</button></span>`).join('')}
    <input class="ed-tagin" data-tk="${key}" list="${dl}" placeholder="Add…" aria-label="Add ${label}"><button class="btn small" data-a="tadd" data-tk="${key}">Add</button></div>`;
}
const at = p => p.split('.').map(Number);
function edAction(a, el) {
  const S = ed.sections;
  const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
  if (a === 'add') { const [s, g] = at(el.dataset.p); S[s].groups[g].items.push({ k: el.dataset.k, t: '' }); }
  else if (a === 'del') { const [s, g, i] = at(el.dataset.p); S[s].groups[g].items.splice(i, 1); }
  else if (a === 'up' || a === 'down') { const [s, g, i] = at(el.dataset.p); move(S[s].groups[g].items, i, a === 'up' ? -1 : 1); }
  else if (a === 'gadd') { S[+el.dataset.p].groups.push({ name: '', items: [] }); }
  else if (a === 'gup' || a === 'gdown') {
    const [s, g] = at(el.dataset.p), G = S[s].groups; move(G, g, a === 'gup' ? -1 : 1);
    // only the first group can go without a name: in the file, unnamed lines further down would join the group above them
    G.forEach((x, i) => { if (i && !x.name.trim() && x.items.some(it => it.t.trim())) x.name = S[s].name; });
  }
  else if (a === 'gdel') { const [s, g] = at(el.dataset.p); const grp = S[s].groups[g]; if (grp.items.some(i => i.t.trim()) && !confirmInline(el, 'Remove this group and its lines?')) return; S[s].groups.splice(g, 1); }
  else if (a === 'sadd') { S.push({ name: 'New Section', groups: [{ name: '', items: [{ k: 'li', t: '' }] }] }); }
  else if (a === 'sdel') { const s = +el.dataset.p; if (S[s].groups.some(g => g.items.some(i => i.t.trim())) && !confirmInline(el, 'Remove this whole section?')) return; S.splice(s, 1); }
  else if (a === 'sup' || a === 'sdown') { move(S, +el.dataset.p, a === 'sup' ? -1 : 1); }
  else if (a === 'tdel') { ed.meta[el.dataset.tk].splice(+el.dataset.i, 1); }
  else if (a === 'tadd') { const inp = document.querySelector(`.ed-tagin[data-tk="${el.dataset.tk}"]`); const v = inp.value.trim(); if (v && !ed.meta[el.dataset.tk].includes(v)) ed.meta[el.dataset.tk].push(v); }
  else if (a === 'save') return saveRecipe();
  const y = scrollY; renderEditor(); scrollTo(0, y);
}
// remove buttons for groups/sections with content need a second click (no browser dialogs)
function confirmInline(el, text) {
  if (el.dataset.armed) return true;
  el.dataset.armed = '1'; el.textContent = 'Remove?'; el.title = text; el.classList.add('armed');
  setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.textContent = '×'; el.classList.remove('armed'); } }, 4000);
  return false;
}
async function saveRecipe() {
  const M = ed.meta, msg = t => { $('ed-msg').textContent = t; };
  M.title = M.title.trim();
  const p = problems(M, ed.sections, ed.isNew || /^format: current/m.test(ed.fm));
  const slug = ed.isNew ? slugify(M.title) : ed.slug;
  if (ed.isNew && M.title && !slug) p.push('The title needs at least one letter or number.');
  if (p.length) { $('ed-msg').innerHTML = '<span class="err">' + p.map(esc).join(' ') + '</span>'; return; }
  const btn = document.querySelector('[data-a="save"]'); btn.disabled = true; msg('Saving…');
  try {
    if (ed.isNew && (RC.allRecipes.some(r => r.slug === slug) || await fileExists(`recipes/${slug}.md`))) throw new Error(`a recipe file named ${slug}.md already exists`);
    const now = ed.isNew ? null : splitFile(await readFile(`recipes/${slug}.md`));  // re-read so nothing changed since opening is lost
    let fm = ed.isNew ? ed.fm : now.fm;
    const sections = now && now.body !== ed.body ? mergeSections(parseBody(ed.body), ed.sections, parseBody(now.body)) : ed.sections;
    const vals = { ...M, region: RC.regionOfCountry[M.country], also_known_as: list(M.also_known_as), complete: !!M.complete };
    const O = ed.orig ? { ...ed.orig, region: RC.regionOfCountry[ed.orig.country], also_known_as: list(ed.orig.also_known_as), complete: !!ed.orig.complete } : {};
    for (const k of KEY_ORDER) if (k in vals && JSON.stringify(vals[k]) !== JSON.stringify(O[k])) fm = setMeta(fm, k, k === 'status' && vals[k] === 'active' && !/^status:/m.test(fm) ? '' : vals[k]);
    const content = `---\n${fm}\n---\n${writeBody(sections)}`;
    const sha = await commitFiles([{ path: `recipes/${slug}.md`, content }], `${ed.isNew ? 'Add' : 'Edit'} ${M.title} (from the site)`);
    // show the change right away; the rebuilt site replaces it in 1–2 minutes
    let r = RC.allRecipes.find(x => x.slug === slug);
    const upd = { ...M, also_known_as: list(M.also_known_as), region: RC.regionOfCountry[M.country], countries: [M.country, ...M.influences],
      regions: [...new Set([M.country, ...M.influences].map(c => RC.regionOfCountry[c]))], sections: JSON.parse(JSON.stringify(sections)), slug };
    if (r) Object.assign(r, upd); else { r = { proteins: [], ...upd }; RC.allRecipes.push(r); RC.recipes.push(r); }
    r._h = RC.haystack(r); RC.bySlug[slug] = r;
    ed = null; location.hash = '#' + slug;
    watchDeploy(sha);
  } catch (e) { btn.disabled = false; $('ed-msg').innerHTML = `<span class="err">Not saved: ${esc(e.message)}</span>`; }
}

// ---------- table editing ----------
const tableEdits = {};  // slug -> { key: value }
function editTable(rows) {
  const countries = Object.keys(RC.regionOfCountry).sort();
  const v = (r, k) => (tableEdits[r.slug] && k in tableEdits[r.slug] ? tableEdits[r.slug][k] : r[k]);
  const inp = (r, k, w) => `<input data-te="${esc(r.slug)}" data-k="${k}" value="${esc(Array.isArray(v(r, k)) ? v(r, k).join(', ') : v(r, k) || '')}" style="width:${w}ch"${k === 'country' ? ' list="te-countries"' : ''}>`;
  const sel = (r, k, opts) => `<select data-te="${esc(r.slug)}" data-k="${k}">${opts.map(o => `<option${(v(r, k) || '') === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  const n = Object.keys(tableEdits).length;
  return `<div class="te-bar"><button class="btn primary" data-a="te-save"${n ? '' : ' disabled'}>Save ${n || ''} change${n === 1 ? '' : 's'}</button>
    <button class="btn ghost" data-a="te-cancel">Discard changes</button><span class="te-note">Protein comes from the red ingredient lines and Region from the country, so edit those in the recipe.</span></div>
    <datalist id="te-countries">${countries.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="tablewrap"><table class="dt te"><thead><tr><th>Dish</th><th>Variation</th><th>Original</th><th>Protein</th><th>Region</th><th>Country</th><th>Style</th><th>Influences</th><th>Type</th><th>Picture</th><th>Complete</th><th>Status</th></tr></thead><tbody>
    ${rows.map(r => `<tr class="${tableEdits[r.slug] ? 'dirty' : ''}${r.status === 'inactive' ? ' inactive' : ''}"><td>${inp(r, 'title', 28)}</td><td>${inp(r, 'variant', 10)}</td><td>${inp(r, 'native', 14)}</td>
      <td class="ro">${esc(RC.ptext(r) || '—')}</td><td class="ro">${esc(RC.regionOfCountry[v(r, 'country')] || '—')}</td>
      <td>${inp(r, 'country', 14)}</td><td>${inp(r, 'style', 10)}</td><td>${inp(r, 'influences', 16)}</td><td>${sel(r, 'type', TYPES)}</td>
      <td class="ro">${RC.hasPicture(r) ? 'Yes' : 'No'}</td>
      <td><input type="checkbox" data-te="${esc(r.slug)}" data-k="complete"${v(r, 'complete') ? ' checked' : ''} aria-label="Complete"></td>
      <td>${sel(r, 'status', ['active', 'inactive'])}</td></tr>`).join('')}</tbody></table></div>`;
}
function tableInput(el) {
  const slug = el.dataset.te, k = el.dataset.k, r = RC.allRecipes.find(x => x.slug === slug);
  let val = el.type === 'checkbox' ? el.checked : el.value;
  if (k === 'influences') val = list(val);
  const orig = k === 'status' ? (r.status || 'active') : k === 'complete' ? !!r.complete : r[k] ?? (k === 'influences' ? [] : '');
  const same = JSON.stringify(orig) === JSON.stringify(val);
  if (same) { if (tableEdits[slug]) { delete tableEdits[slug][k]; if (!Object.keys(tableEdits[slug]).length) delete tableEdits[slug]; } }
  else (tableEdits[slug] ??= {})[k] = val;
  el.closest('tr').classList.toggle('dirty', !!tableEdits[slug]);
  const n = Object.keys(tableEdits).length, b = document.querySelector('[data-a="te-save"]');
  if (b) { b.disabled = !n; b.textContent = `Save ${n || ''} change${n === 1 ? '' : 's'}`; }
  if (k === 'country') { const reg = el.closest('tr').children[4]; reg.textContent = RC.regionOfCountry[val] || '—'; }
}
async function saveTable() {
  const slugs = Object.keys(tableEdits); if (!slugs.length) return;
  const errs = [];
  for (const s of slugs) {
    const r = RC.allRecipes.find(x => x.slug === s), M = { ...pickMeta(r), ...tableEdits[s] };
    for (const p of problems(M, r.sections, r.format === 'current')) errs.push(`${M.title || s}: ${p}`);
  }
  if (errs.length) { status(errs.join(' '), 'err'); return; }
  status(`Saving ${slugs.length} recipe${slugs.length > 1 ? 's' : ''}…`);
  try {
    const files = [];
    for (const s of slugs) {
      const { fm, body } = splitFile(await readFile(`recipes/${s}.md`)); let f = fm; const e = tableEdits[s];
      for (const k of Object.keys(e)) f = setMeta(f, k, k === 'status' && e[k] === 'active' ? 'active' : e[k]);
      if ('country' in e) f = setMeta(f, 'region', RC.regionOfCountry[e.country]);
      files.push({ path: `recipes/${s}.md`, content: `---\n${f}\n---\n${body}` });
    }
    const sha = await commitFiles(files, `Edit ${files.length} recipe${files.length > 1 ? 's' : ''} from the table (from the site)`);
    for (const s of slugs) { const r = RC.allRecipes.find(x => x.slug === s); Object.assign(r, tableEdits[s]); if (tableEdits[s].country) r.region = RC.regionOfCountry[r.country]; r._h = RC.haystack(r); delete tableEdits[s]; }
    RC.renderList(); watchDeploy(sha);
  } catch (e) { status('Not saved: ' + e.message, 'err'); }
}

// ---------- To Do page: add, edit and remove entries in place ----------
const TODO = 'to-do.md';
let todo = null;  // { head: [lines before the list], items: [raw Markdown text], tail: [lines after] }
function todoSplit(text) {
  const lines = text.replace(/\n+$/, '').split('\n'), first = lines.findIndex(l => l.startsWith('- '));
  if (first < 0) return { head: lines, items: [], tail: [] };
  let last = first; while (last + 1 < lines.length && lines[last + 1].startsWith('- ')) last++;
  return { head: lines.slice(0, first), items: lines.slice(first, last + 1).map(l => l.slice(2)), tail: lines.slice(last + 1) };
}
const todoText = t => [...t.head, ...t.items.map(i => '- ' + i), ...t.tail].join('\n') + '\n';
function todoRender() {
  const ul = document.querySelector('#page ul.plain, #page .todo-ed');
  const html = `<div class="todo-ed">${todo.items.map((it, i) => `<div class="todo-row"><input class="todo-in" data-i="${i}" value="${esc(it)}" aria-label="To Do entry ${i + 1}">
    <button class="ed-ic del" data-todo-del="${i}" title="Remove" aria-label="Remove">×</button></div>`).join('')}
    <div class="todo-row add"><input class="todo-in" id="todo-new" placeholder="Add a dish…" aria-label="New entry"><button class="btn" data-todo-add>Add</button></div>
    <p class="ed-note">Click an entry to change it; Enter or clicking away saves. Each change is saved to GitHub right away.</p></div>`;
  if (ul) ul.outerHTML = html; else $('page').insertAdjacentHTML('beforeend', html);
}
async function todoOpen() {
  try { todo = todoSplit(await readFile(TODO)); todoRender(); }
  catch (e) { status('Could not load the To Do list: ' + e.message, 'err'); }
}
function todoSave(change, label) {
  const before = todo.items.slice(); change(todo.items); todoRender(); status('Saving…');
  saving = saving.then(async () => {
    const fresh = todoSplit(await readFile(TODO));  // start from GitHub's copy, then apply the same change to it
    change(fresh.items === undefined ? [] : fresh.items);
    const sha = await commitFiles([{ path: TODO, content: todoText(fresh) }], `To Do: ${label} (from the site)`);
    todo = fresh; todoRender(); watchDeploy(sha);
  }).catch(e => { todo.items = before; todoRender(); status('Not saved: ' + e.message, 'err'); });
}
function todoEdit(el) {
  const i = +el.dataset.i, old = todo.items[i], val = el.value.trim();
  if (val === old) return;
  if (!val) { el.value = old; return; }
  todoSave(items => { const j = items.indexOf(old); if (j >= 0) items[j] = val; else items.push(val); }, `“${old}” → “${val}”`);
}
function todoAdd() {
  const el = $('todo-new'), val = el.value.trim(); if (!val) return;
  todoSave(items => items.push(val), `add “${val}”`);
}
function todoDel(i) {
  const old = todo.items[i];
  todoSave(items => { const j = items.indexOf(old); if (j >= 0) items.splice(j, 1); }, `remove “${old}”`);
}

// ---------- wiring ----------
// pages owned by the admin: #admin (unlock), #new-recipe, #edit/<slug>. Called by app.js route().
function adminRoute(slug) {
  if (barRecipe && slug !== barRecipe) { barRecipe = null; bar(); }  // left the recipe page: its buttons leave the bar
  if (slug !== 'admin' && slug !== 'new-recipe' && !slug.startsWith('edit/')) return false;
  $('home').hidden = $('page').hidden = $('analytics').hidden = true; $('recipe').hidden = false; scrollTo(0, 0);
  if (!token()) unlockPanel();
  else if (!isAdmin()) { $('recipe').innerHTML = '<a class="back" href="#">← All recipes</a><div class="ed"><h1>Admin access</h1><p>You are viewing the site as a visitor. Use "Back To Admin View" in the admin bar to edit.</p></div>'; }
  else if (slug === 'admin') { $('recipe').innerHTML = '<a class="back" href="#">← All recipes</a><div class="ed"><h1>Admin access</h1><p>Admin mode is on in this browser. Use "Lock" in the admin bar to turn it off.</p></div>'; }
  else if (slug === 'new-recipe') newRecipe();
  else openEditor(slug.slice(5));
  return true;
}
window.RCAdmin = { editingTable: false, editTable, afterRecipe, route: adminRoute, afterList() { bar(); },
  afterPage(slug) { if (slug === 'to-do' && isAdmin()) todoOpen(); } };
document.addEventListener('click', e => {
  if (e.target.id === 'admin-open') { e.preventDefault(); location.hash = '#admin'; return; }
  if (e.target.id === 'admin-unlock') { unlock(); return; }
  if (e.target.id === 'ed-open') { location.hash = '#edit/' + e.target.dataset.slug; return; }
  const cc = e.target.closest('td[data-complete]'); if (cc && isAdmin()) { toggleComplete(cc.dataset.complete); return; }
  const cs = e.target.closest('td[data-status]'); if (cs && isAdmin()) { toggleStatus(cs.dataset.status); return; }
  if (e.target.closest('[data-todo-add]')) { todoAdd(); return; }
  const td = e.target.closest('[data-todo-del]'); if (td) { todoDel(+td.dataset.todoDel); return; }
  const cp = e.target.closest('.ed-complete'); if (cp && isAdmin()) { toggleComplete(cp.dataset.slug); return; }
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'lock') { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(VIEW_KEY); location.reload(); }
  if (a === 'visitor') { if (sessionStorage.getItem(VIEW_KEY)) sessionStorage.removeItem(VIEW_KEY); else sessionStorage.setItem(VIEW_KEY, '1'); location.reload(); }
  else if (a === 'new') location.hash = '#new-recipe';
  else if (a === 'table') { RCAdmin.editingTable = !RCAdmin.editingTable; location.hash = ''; RC.route(); RC.renderList(); }
  else if (a === 'te-save') saveTable();
  else if (a === 'te-cancel') { for (const k in tableEdits) delete tableEdits[k]; RC.renderList(); }
  else if (ed && b.closest('.ed')) { e.preventDefault(); edAction(a, b); }
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'admin-token' && e.key === 'Enter') unlock();
  if (e.target.id === 'todo-new' && e.key === 'Enter') { e.preventDefault(); todoAdd(); }
  else if (e.target.classList?.contains('todo-in') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  if (e.target.classList?.contains('ed-complete') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleComplete(e.target.dataset.slug); }
  if (e.target.classList?.contains('ed-tagin') && e.key === 'Enter') { e.preventDefault(); edAction('tadd', e.target); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.te) return tableInput(t);
  if (!ed || !t.closest('.ed')) return;
  if (t.dataset.m) { ed.meta[t.dataset.m] = t.type === 'checkbox' ? t.checked : t.value; if (t.dataset.m === 'country') $('ed-region').value = RC.regionOfCountry[t.value] || ''; }
  else if (t.dataset.t) { const [s, g, i] = at(t.dataset.t); ed.sections[s].groups[g].items[i].t = t.value; }
  else if (t.dataset.c) { const [s, g, i] = at(t.dataset.c); const it = ed.sections[s].groups[g].items[i]; if (t.value) it.c = t.value; else delete it.c; t.className = `ed-col c-${t.value || 'pantry'}`; }
  else if (t.dataset.sn != null) { ed.sections[+t.dataset.sn].name = t.value; }
  else if (t.dataset.gn) { const [s, g] = at(t.dataset.gn); ed.sections[s].groups[g].name = t.value; }
});
document.addEventListener('focusout', e => { if (e.target.classList?.contains('todo-in') && e.target.dataset.i != null && todo) todoEdit(e.target); });
document.addEventListener('change', e => { if (e.target.dataset.te && e.target.tagName === 'SELECT') tableInput(e.target); });
addEventListener('hashchange', () => { if (ed && !/^#(new-recipe|edit\/)/.test(location.hash)) ed = null; });
if (token()) setTimeout(bar, 0);
}
