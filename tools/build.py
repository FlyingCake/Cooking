"""Build the static recipe site.

Reads recipes/*.md and writes dist/ (index.html, app.js, style.css, recipes.json, images/).
Usage: python tools/build.py
"""
import os, re, json, glob, shutil
import yaml, csv, html
import sys, subprocess, unicodedata
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from taxonomy import COUNTRY_REGION

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATS = {'protein', 'carb', 'produce'}

def jpeg_ratio(name):
    """Width / height of a picture in recipes/images/ (read from the JPEG header), or None when it can't be read."""
    try: data = open(os.path.join(ROOT, 'recipes', 'images', name), 'rb').read()
    except OSError: return None
    i = 2
    while data[:2] == b'\xff\xd8' and i + 9 < len(data) and data[i] == 0xFF:
        if 0xC0 <= data[i + 1] <= 0xCF and data[i + 1] not in (0xC4, 0xC8, 0xCC):  # the frame header holds the size
            h, w = int.from_bytes(data[i + 5:i + 7], 'big'), int.from_bytes(data[i + 7:i + 9], 'big')
            return round(w / h, 3) if w and h else None
        i += 2 + int.from_bytes(data[i + 2:i + 4], 'big')
    return None

def parse(path):
    text = open(path, encoding='utf-8').read()
    _, fm, body = text.split('---', 2)
    meta = yaml.safe_load(fm) or {}
    sections, sec, grp = [], None, None
    for raw in body.splitlines():
        line = raw.rstrip()
        if not line.strip() or line.strip() == '-':
            continue
        if line.startswith('## '):
            sec = {'name': line[3:].strip(), 'groups': []}; sections.append(sec); grp = None; continue
        if sec is None:
            sec = {'name': '', 'groups': []}; sections.append(sec)
        if line.startswith('### '):
            grp = {'name': line[4:].strip(), 'items': []}; sec['groups'].append(grp); continue
        if grp is None:
            grp = {'name': '', 'items': []}; sec['groups'].append(grp)
        m = re.match(r'^!\[[^\]]*\]\(images/([^)]+)\)', line)
        if m:
            item = {'k': 'img', 't': m.group(1)}
            if sec['name'] == 'Cooking Process' and (ratio := jpeg_ratio(m.group(1))): item['r'] = ratio  # used to tile the photos
            grp['items'].append(item); continue
        m = re.match(r'^-\s+(?:\[(\w+)\]\s+)?(.*)$', line)
        if m:
            item = {'k': 'li', 't': m.group(2).strip()}
            if m.group(1) in CATS: item['c'] = m.group(1)
            grp['items'].append(item); continue
        m = re.match(r'^\d+\.\s+(.*)$', line)
        if m:
            grp['items'].append({'k': 'step', 't': m.group(1).strip()}); continue
        grp['items'].append({'k': 'p', 't': line.strip()})
    meta.pop('google_doc', None)  # private link, not published
    # every country and region the dish belongs to, influences included (used by the site filters)
    cs = [c for c in [meta.get('country'), *(meta.get('influences') or [])] if c]
    meta['countries'] = list(dict.fromkeys(cs))
    meta['regions'] = list(dict.fromkeys(r for r in [meta.get('region'), *(COUNTRY_REGION.get(c) for c in cs)] if r))
    meta['sections'] = sections
    meta['proteins'] = proteins_of(meta)
    meta['protein_groups'] = protein_groups(meta)
    meta['vegetables'] = vegetables_of(meta)
    meta['herbs'] = herbs_of(meta)
    meta['slug'] = os.path.splitext(os.path.basename(path))[0]
    meta['sections'] = sections
    return meta

def md_inline(t):
    t = html.escape(t)
    t = re.sub(r'\[([^\]]+)\]\((https?://[^)\s]+)\)', r'<a href="\2" target="_blank" rel="noopener">\1</a>', t)
    t = re.sub(r'\[([^\]]+)\]\(([a-z0-9-]+)\.md\)', r'<a href="#\2">\1</a>', t)
    return re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', t)

IMG_LINE = re.compile(r'^!\[[^\]]*\]\((?:recipes/)?images/([^)]+)\)')

FACT_LINE = re.compile(r'^- ([A-Z][A-Za-z ]{1,18}): (.+)$')

def anchor(name):
    """Heading text -> id, used by links like #glossary/chipotle-peppers-in-adobo-sauce."""
    t = unicodedata.normalize('NFD', re.sub(r'\s*\([^)]*\)', '', name)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', t).strip('-')

def glossary_entries(path):
    """Every glossary entry (###). The site marks ingredients that have one, and shows the entry's picture, if any,
    on every recipe listing it (see entriesFor in app.js). `names`: the entry's title, then its other names:
    the brackets in the title ("Terasi (Trassi)") and everything on its "Also called" line."""
    out, cur = [], None
    for line in open(path, encoding='utf-8').read().splitlines():
        if line.startswith('#'):
            cur = None
            if line.startswith('### '):
                title = line[4:].strip()
                cur = {'id': anchor(title), 'title': title, 'names': [re.sub(r'\s*\([^)]*\)', '', title), *re.findall(r'\(([^)]*)\)', title)]}
                out.append(cur)
        elif cur is None: continue
        elif (m := IMG_LINE.match(line)) and 'image' not in cur:
            if not os.path.exists(os.path.join(ROOT, 'recipes', 'images', m.group(1))):
                sys.exit(f'glossary.md: picture {m.group(1)} of "{cur["title"]}" is not in recipes/images/')
            cur['image'] = m.group(1)
        elif line.startswith('- Also called:'):
            cur['names'] += [n.strip() for n in line.split(':', 1)[1].split(',') if n.strip()]
    return out

def md_page(path):
    """Small Markdown -> HTML for the extra pages (glossary, to-do, notes)."""
    out, title, inlist, heading = [], None, None, ''  # inlist: the list tag that is open, if any
    used_in = ''  # placeholder waiting for its place: under the entry's picture, or under its title when it has none
    for line in open(path, encoding='utf-8').read().splitlines():
        if used_in and line.strip() and not IMG_LINE.match(line): out.append(used_in); used_in = ''
        if line.startswith('- '):
            fact = FACT_LINE.match(line) if os.path.basename(path) == 'glossary.md' else None
            kind = 'dl' if fact else 'ul'
            if inlist and inlist != kind: out.append(f'</{inlist}>'); inlist = None
            if not inlist: out.append('<dl class="gfacts">' if fact else '<ul class="plain">'); inlist = kind
            # "- Origin: Thailand" in the glossary: the label and its text are separate, so the page can set them in two columns
            out.append(f'<div><dt>{html.escape(fact.group(1))}</dt><dd>{md_inline(fact.group(2))}</dd></div>' if fact else f'<li>{md_inline(line[2:])}</li>'); continue
        if inlist: out.append(f'</{inlist}>'); inlist = None
        m = re.match(r'^(#{1,3}) (.*)$', line)
        if m:
            if len(m.group(1)) == 1 and title is None: title = m.group(2); continue
            heading = m.group(2)
            eid = f' id="{anchor(heading)}"' if len(m.group(1)) == 3 else ''  # entries only: a section can have the same name as its entry
            out.append(f'<h{len(m.group(1))}{eid}>{md_inline(heading)}</h{len(m.group(1))}>')
            # app.js fills in the recipes that use the product
            if len(m.group(1)) == 3 and os.path.basename(path) == 'glossary.md': used_in = f'<p class="usedin" data-product="{anchor(heading)}" hidden></p>'
            continue
        m = IMG_LINE.match(line)
        if m:
            out.append(f'<img class="product" src="images/{html.escape(m.group(1))}" alt="{html.escape(heading)}">'); continue
        if line.strip(): out.append(f'<p>{md_inline(line)}</p>')
    if inlist: out.append(f'</{inlist}>')
    return {'title': title or os.path.basename(path), 'html': '\n'.join(out)}

# The Kitchen Notes pages are turned off for now (their files are kept). Set to True to bring them back,
# and put their link back in site/index.html (<nav class="nav">).
SHOW_GLOSSARY = True
SHOW_KITCHEN_NOTES = False

BASE_TYPES = {'Broth', 'Base', 'Sauce', 'Condiment', 'Dressing', 'Spice Blend', 'Dip', 'Bread', 'Side'}


# Protein tags come from the recipe itself: every red ([protein]) ingredient line, every " / " alternative on it.
PROTEIN_WORDS = [
    ('Tofu', r'tofu'), ('Shrimp', r'shrimp'), ('Salmon', r'salmon'), ('Trout', r'trout'), ('Tuna', r'tuna'),
    ('Duck', r'duck'), ('Veal', r'veal'), ('Goat', r'goat'), ('Lamb', r'lamb|merguez'), ('Chicken', r'chicken'),
    ('Beef', r'beef|brisket|chuck|short rib|bottom blade|steak|barbacoa'),
    ('Pork', r'pork|bacon|ham\b|pancetta|prosciutto|lard|chorizo|andouille|kielbasa|kobasica|bratwurst|pepperoni|chashu|sausage'),
    ('Egg', r'\beggs?\b'), ('Lentils', r'lentil|\bdal\b'),
]
def top_split(t):
    """Split 'A (x / y) / B' on the slashes outside parentheses."""
    out, depth, cur = [], 0, ''
    i = 0
    while i < len(t):
        c = t[i]
        depth += (c == '(') - (c == ')')
        if depth == 0 and t.startswith(' / ', i):
            out.append(cur); cur = ''; i += 3; continue
        cur += c; i += 1
    return out + [cur]
def protein_groups(r):
    """One list per red ingredient line: the proteins it can be. " / " means OR, separate lines mean AND."""
    groups = []
    for s in r['sections']:
        if s['name'] != 'Ingredients': continue
        for g in s['groups']:
            for i in g['items']:
                if i['k'] != 'li' or i.get('c') != 'protein': continue
                t = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', i['t'])
                line = []
                for part in top_split(t):
                    name = part.split('(')[0].strip()
                    if name.lower() == 'protein':  # "Protein (Chicken / Shrimp)"
                        m = re.search(r'\(([^)]*)\)', part); names = m.group(1).split('/') if m else []
                    else:
                        names = [name]
                        # a linked dish like "Bulgogi (Korean BBQ Beef)": the protein is named in the brackets
                        if not any(re.search(pat, name.lower()) for _, pat in PROTEIN_WORDS):
                            names += re.findall(r'\(([^)]*)\)', part)
                    for n in names:
                        for tag, pat in PROTEIN_WORDS:
                            if re.search(pat, n.lower()):
                                if tag not in line: line.append(tag)
                                break
                if line and line not in groups: groups.append(line)
    # a line whose options are all covered by another line adds nothing ("Chicken" + "Chicken Bones / Chicken Fat")
    return groups

# Vegetables filter: any ingredient line (any colour) whose text names the vegetable, plural included.
# "Onion" never counts green onions or spring onions.
VEG_WORDS = [
    ('Onion', r'(?<!green )(?<!spring )\bonions?\b'),
    ('Carrot', r'\bcarrots?\b'),
    ('Bell Pepper', r'\bbell peppers?\b'),
    ('Tomato', r'\btomato(e?s)?\b'),
    ('Cucumber', r'\bcucumbers?\b'),
    ('Jalapeño', r'\bjalape[ñn]os?\b'),
    ('Lettuce', r'\blettuces?\b'),
    ('Celery', r'\bcelery\b'),
    ('Mushroom', r'\bmushrooms?\b'),
    ('Avocado', r'\bavocados?\b'),
    ('Bean Sprouts', r'\bbean ?sprouts?\b'),
    ('Zucchini', r'\bzucchinis?\b'),
    ('Sweet Potatoes', r'\bsweet potato(e?s)?\b'),
]
def vegetables_of(r):
    found = []
    for s in r['sections']:
        if s['name'] != 'Ingredients': continue
        for g in s['groups']:
            for i in g['items']:
                if i['k'] != 'li': continue
                t = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', i['t']).lower()
                for tag, pat in VEG_WORDS:
                    if tag not in found and re.search(pat, t): found.append(tag)
    return [tag for tag, _ in VEG_WORDS if tag in found]

# Herbs filter: fresh herbs only. The plain name means fresh (see FORMAT.md), so an option named "Dried X",
# "Ground X" and so on doesn't count. Only the name before the brackets is read, and each " / " option counts.
HERB_WORDS = [
    ('Basil', r'(?<!thai )(?<!holy )\bbasil\b'),
    ('Cilantro', r'\bcilantro\b'),
    ('Culantro', r'\bculantro\b'),
    ('Lemongrass', r'\blemongrass\b'),
    ('Makrut Lime Leaves', r'\bmakrut lime lea(f|ves)\b'),
    ('Mint', r'\bmint\b'),
    ('Parsley', r'\bparsley\b'),
    ('Rosemary', r'\brosemary\b'),
    ('Sage', r'\bsage\b'),
    ('Thai Basil', r'\bthai basil\b'),
    ('Thyme', r'\bthyme\b'),
]
NOT_FRESH_HERB = r'\b(dried|ground|powder|seeds?|roots?|paste|sauce|with)\b'
def herbs_of(r):
    found = set()
    for s in r['sections']:
        if s['name'] != 'Ingredients': continue
        for g in s['groups']:
            for i in g['items']:
                if i['k'] != 'li': continue
                for part in top_split(re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', i['t'])):
                    name = part.split('(')[0].lower()
                    if re.search(NOT_FRESH_HERB, name): continue
                    found.update(tag for tag, pat in HERB_WORDS if re.search(pat, name))
    return [tag for tag, _ in HERB_WORDS if tag in found]

def proteins_of(r):
    """Every protein the recipe can use (for the filter): all options of all lines."""
    found = []
    for line in protein_groups(r):
        for tag in line:
            if tag not in found: found.append(tag)
    return found

# (recipe, base recipe) pairs that must not be auto-linked: the line means the raw product, not the recipe
# e.g. store-bought ssamjang cooked into a stew is not the Ssamjang dipping sauce
NO_LINK = {
    ('kimchi-jjigae', 'ssamjang'), ('korean-beef-bowl', 'ssamjang'), ('sundubu-jjigae', 'ssamjang'),
}

def link_bases(recipes):
    """Find which recipes use a base recipe (Dashi, Chicken Stock, Kimchi...) as an ingredient.
    Adds `link` to matching ingredient lines and `used_in` (list of slugs) to the base recipe."""
    bases = []
    by_slug = {r['slug']: r for r in recipes}
    for b in recipes:
        if b.get('type') in BASE_TYPES:
            keys = {b['title'].lower()} | {a.lower() for a in b.get('also_known_as') or []}
            keys.add(re.sub(r'\s*\([^)]*\)$', '', b['title']).lower())  # "Prik Nam Pla (Chili Fish Sauce)" also matches "Prik Nam Pla"
            if b.get('native'): keys.add(b['native'].lower())
            # "Plain Couscous" is the basic product, not the recipe: never auto-linked
            bases.append((b, [re.compile(r'(?<![\w])(?<!plain )' + re.escape(k) + r's?(?![\w])(?!\s+(powder|cube|bouillon|concentrate|paste|juice))') for k in keys]))
    for r in recipes:
        for s in r['sections']:
            for g in s['groups']:
                for i in g['items']:
                    if i['k'] != 'li':
                        continue
                    explicit = re.findall(r'\]\(([a-z0-9-]+)\.md\)', i['t'])
                    if s['name'] == 'Ingredients' and explicit and explicit[0] in by_slug:
                        # an ingredient written as a [link](slug.md) shows as plain text with the same "recipe →" link as auto-matched ones
                        i['link'] = explicit[0]
                    if s['name'] == 'Ingredients':
                        name = re.sub(r'\([^)]*\)', ' ', i['t']).lower()
                        # each " / " option can be its own recipe: "Basbaas / Green Chutney" links to both
                        for opt in top_split(re.sub(r'\([^)]*\)', ' ', re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', i['t']))):
                            opt, first = opt.lower(), True
                            for b, pats in bases:
                                if b is not r and (r['slug'], b['slug']) not in NO_LINK and any(p.search(opt) for p in pats):
                                    i.setdefault('link', b['slug'])
                                    if first and b['slug'] not in i.setdefault('links', []): i['links'].append(b['slug'])
                                    first = False  # one link per option; every matching base still lists it under "Used in"
                                    if r['slug'] not in b.setdefault('used_in', []): b['used_in'].append(r['slug'])
                        if len(i.get('links', [])) < 2: i.pop('links', None)
                    for m in re.finditer(r'\]\(([a-z0-9-]+)\.md\)', i['t']):
                        b = by_slug.get(m.group(1))
                        # a link to a base recipe anywhere counts as "used in"; a link to any other recipe only from the ingredients
                        if b and b.get('type') not in BASE_TYPES and s['name'] != 'Ingredients': b = None
                        if b and b is not r and r['slug'] not in b.setdefault('used_in', []): b['used_in'].append(r['slug'])
                    if s['name'] == 'Ingredients' and i.get('link'):
                        i['t'] = re.sub(r'\[([^\]]+)\]\([a-z0-9-]+\.md\)', r'\1', i['t'])

def recipe_body(text):
    """The recipe itself: everything after the frontmatter (ingredients, instructions, notes and their headings)."""
    parts = text.split('\n---', 1) if text.startswith('---') else ['', text]
    # blank lines and empty bullets are not content
    return '\n'.join(l.rstrip() for l in parts[-1].splitlines() if l.strip() not in ('', '-'))

def last_modified():
    """Date (YYYY-MM-DD) each recipe's body last changed, from git history.

    Only edits to the recipe itself count (ingredients, instructions, notes, headings inside the recipe).
    Frontmatter edits (title, photo, tags, country...) and renames do not. Never changed after it was added: its creation date.
    """
    def git(*a, inp=None):
        return subprocess.run(['git', *a], cwd=ROOT, capture_output=True, check=True, input=inp).stdout
    try:
        log = git('log', '--reverse', '-M', '--format=@%H %cs', '--name-status', '--', 'recipes/*.md').decode()
    except Exception:
        return {}
    changes = []  # (sha, date, status, old_path, new_path)
    sha = day = None
    for line in log.splitlines():
        if line.startswith('@'): sha, day = line[1:].split(); continue
        if not line.strip(): continue
        f = line.split('\t')
        st = f[0][0]
        if st == 'R': changes.append((sha, day, 'R', f[1], f[2]))
        else: changes.append((sha, day, st, f[1], f[1]))
    wanted = [(c[0], c[4]) for c in changes if c[2] != 'D']
    req = ''.join(f'{s}:{p}\n' for s, p in wanted).encode()
    out = git('cat-file', '--batch', inp=req)
    bodies, pos = {}, 0
    for s, p in wanted:
        nl = out.index(b'\n', pos); head = out[pos:nl].split()
        if len(head) < 3: pos = nl + 1; continue
        size = int(head[2]); blob = out[nl + 1:nl + 1 + size]; pos = nl + 1 + size + 1
        bodies[(s, p)] = hash(recipe_body(blob.decode('utf-8', 'replace')))
    state = {}  # path -> [body_hash, date]
    for s, d, st, old, new in changes:
        if st == 'D': state.pop(old, None); continue
        b = bodies.get((s, new))
        prev = state.pop(old, None) if st == 'R' else state.get(new)
        if prev is None: state[new] = [b, d]
        else: state[new] = [b, d] if b != prev[0] else prev
    return {os.path.basename(p)[:-3]: v[1] for p, v in state.items()}

def main():
    dist = os.path.join(ROOT, 'dist')
    shutil.rmtree(dist, ignore_errors=True)
    os.makedirs(dist)
    recipes = [parse(p) for p in sorted(glob.glob(os.path.join(ROOT, 'recipes', '*.md')))]
    recipes.sort(key=lambda r: r['title'].lower())
    dates = last_modified()
    for r in recipes: r['updated'] = dates.get(r['slug'], '')  # stored for the admin view, not shown to visitors
    everything = recipes
    recipes = [r for r in recipes if r.get('status', 'active') != 'inactive']  # inactive recipes are not on the site
    link_bases(everything)  # inactive recipes get their links too (admins still open them)
    active = {r['slug'] for r in recipes}
    for r in everything:  # visitors only see "Used in" entries for active recipes
        if r.get('used_in'): r['used_in'] = [s for s in r['used_in'] if s in active] or None
        if r.get('used_in') is None: r.pop('used_in', None)
    # inactive recipes are included (marked `status: inactive`) so the admin editor can list and reactivate them; visitors never see them
    out = sorted(recipes + [r for r in everything if r.get('status') == 'inactive'], key=lambda r: r['title'].lower())
    with open(os.path.join(dist, 'recipes.json'), 'w', encoding='utf-8') as fh:
        fh.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in out) + '\n]\n')
    pages = {}
    for name in ('glossary', 'to-do'):
        if name == 'glossary' and not SHOW_GLOSSARY: continue
        f = os.path.join(ROOT, f'{name}.md')
        if os.path.exists(f): pages[name] = md_page(f)
    notes = sorted(glob.glob(os.path.join(ROOT, 'notes', '*.md'))) if SHOW_KITCHEN_NOTES else []
    for f in notes:
        pages['note-' + os.path.splitext(os.path.basename(f))[0]] = md_page(f)
    if SHOW_KITCHEN_NOTES: pages['kitchen-notes'] = {'title': 'Kitchen Notes', 'html': '<p>Notes that are not recipes: equipment, techniques, experiments.</p><ul class="plain">' +
        ''.join(f'<li><a href="#{k}">{html.escape(v["title"])}</a></li>' for k, v in pages.items() if k.startswith('note-')) + '</ul>'}
    with open(os.path.join(dist, 'regions.json'), 'w', encoding='utf-8') as fh:
        json.dump(COUNTRY_REGION, fh, ensure_ascii=False)
    with open(os.path.join(dist, 'pages.json'), 'w', encoding='utf-8') as fh:
        json.dump(pages, fh, ensure_ascii=False)
    with open(os.path.join(dist, 'glossary.json'), 'w', encoding='utf-8') as fh:
        json.dump(glossary_entries(os.path.join(ROOT, 'glossary.md')), fh, ensure_ascii=False)
    # spreadsheet-style index (replaces the hand-kept Dish Summary)
    cols = ['title', 'native', 'methods', 'proteins', 'meat', 'alternative', 'cut', 'region', 'country', 'style', 'influences', 'tags', 'type', 'complete', 'status']
    with open(os.path.join(dist, 'dish-summary.csv'), 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh); w.writerow(['slug'] + cols)
        for r in sorted(everything, key=lambda r: (r.get('region') or 'zz', r.get('country') or '', r['title'])):
            r = {**r, 'status': r.get('status', 'active')}
            w.writerow([r['slug']] + [(', '.join(map(str, r[c])) if isinstance(r.get(c), list) else str(r.get(c) if r.get(c) is not None else '')) or '—' for c in cols])
    for f in glob.glob(os.path.join(ROOT, 'site', '*')):
        if os.path.isdir(f): shutil.copytree(f, os.path.join(dist, os.path.basename(f)))
        else: shutil.copy(f, dist)
    # cache-busting: browsers must fetch the new app.js / style.css after every deploy
    import hashlib
    idx = os.path.join(dist, 'index.html'); h = open(idx, encoding='utf-8').read()
    for name in ('app.js', 'analytics.js', 'admin.js', 'style.css'):
        v = hashlib.sha1(open(os.path.join(dist, name), 'rb').read()).hexdigest()[:10]
        h = h.replace(f'"{name}"', f'"{name}?v={v}"')
    open(idx, 'w', encoding='utf-8').write(h)
    img = os.path.join(ROOT, 'recipes', 'images')
    if os.path.isdir(img):
        shutil.copytree(img, os.path.join(dist, 'images'))
    print(f'Built {len(recipes)} recipes -> dist/')

if __name__ == '__main__':
    main()
