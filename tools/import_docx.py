"""One-time importer: Google Docs exports (.docx) + Dish Summary (.xlsx) -> recipes/*.md

Usage: python tools/import_docx.py <folder-with-docx-and-xlsx> <repo-root>
"""
import sys, os, re, json, glob, unicodedata
import docx, openpyxl, yaml
from docx.text.hyperlink import Hyperlink
from docx.oxml.ns import qn

SRC, ROOT = sys.argv[1], sys.argv[2]
COLOR = {'980000': 'protein', '990000': 'protein', 'B45F06': 'carb', '38761D': 'produce',
         '8D912D': 'produce', '741B47': None, '543273': None}

# Manual mapping decisions (Dish Summary row name -> docx file) where names differ or duplicates exist
OVERRIDES = {
    'Pork Adobo': 'Pork Adobo.docx',
    'Chicken Adobo': 'Chicken Adobo.docx',
    'Barbacoa Burrito Bowl': 'Barbacoa Burrito Bowl.docx',
    'Burrito': None,  # Burrito.docx is an exact copy of Barbacoa Burrito Bowl
}

def norm(s):
    s = unicodedata.normalize('NFKD', s or '').lower()
    s = re.sub(r'\(\d\)$', '', s.strip())
    return re.sub(r'[^a-z0-9]', '', s)

def slugify(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    s = s.replace('&', 'and').replace("'", '')
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

def is_latin(s):
    return all(ord(c) < 0x250 or c in '’‘–—' or 0x1E00 <= ord(c) <= 0x1EFF for c in s)

def split_name(s):
    """'Rogan Josh (रोगन जोश, Rogan Još)' -> ('Rogan Josh', 'रोगन जोश')  (romanization dropped)"""
    m = re.match(r'^(.*?)\s*\(([^()]*)\)\s*$', s.strip())
    if not m:
        return s.strip(), None
    base, inner = m.group(1).strip(), m.group(2)
    parts = [p.strip() for p in inner.split(',') if p.strip()]
    native = parts[0] if parts else None
    if native and len(parts) == 1 and is_latin(native):
        # single latin part: pronunciation guide ("mee gor-eng") or real native name ("Picadillo A La Cubana")?
        if native == native.lower() or native.lower() == base.lower():
            native = None
    if native and native.lower() == base.lower():
        native = None
    if ' / ' in base:  # "Thai Fried Rice / Khao Pad"
        base = base.split(' / ')[-1].strip()
    return base, native

# ---------- docx parsing ----------
def para_text(p):
    out = []
    for item in p.iter_inner_content():
        if isinstance(item, Hyperlink):
            t = item.text.strip()
            url = item.url
            out.append(f'[{t}]({url})' if url and t else t)
        else:
            out.append(item.text)
    return ''.join(out).strip()

def save_image(blob, path, max_side=1400):
    from PIL import Image
    import io
    im = Image.open(io.BytesIO(blob))
    im = im.convert('RGB')
    im.thumbnail((max_side, max_side))
    im.save(path, 'JPEG', quality=82)

def para_images(p, doc, slug, imgdir, counter):
    names = []
    for blip in p._p.iter(qn('a:blip')):
        rid = blip.get(qn('r:embed'))
        if not rid or rid not in doc.part.related_parts:
            continue
        part = doc.part.related_parts[rid]
        ext = '.jpg'
        counter[0] += 1
        name = f'{slug}-{counter[0]}{ext}'
        save_image(part.blob, os.path.join(imgdir, name))
        names.append(name)
    return names

def size(p):
    for r in p.runs:
        if r.text.strip() and r.font.size:
            return r.font.size.pt
    return None

def color(p):
    for r in p.runs:
        if r.text.strip() and r.font.color and r.font.color.type and r.font.color.rgb:
            return str(r.font.color.rgb)
    return None

def numbered(p):
    return p._p.pPr is not None and p._p.pPr.numPr is not None

def is_heading(p, t):
    runs = [r for r in p.runs if r.text.strip()]
    return (not numbered(p)) and runs and all(r.bold for r in runs) and len(t) < 80

def parse_versions(path, slug, imgdir):
    """Split a doc into versions (a new 16pt title starts a new version)."""
    doc = docx.Document(path)
    versions, cur = [], None
    counter = [0]
    for p in doc.paragraphs:
        t = para_text(p)
        imgs = para_images(p, doc, slug, imgdir, counter)
        if not t and not imgs:
            continue
        if t and size(p) == 16 and t.lower() in ('pictures', 'picture'):
            if cur is not None:
                cur['blocks'].append(('h', 'Pictures', None))
            continue
        if t and cur is not None and size(p) == 16 and not cur['blocks'] and cur['description'] is None:
            # second title line before any content (e.g. "Pressure Cooker" or a native-name line)
            if t in METHODS:
                cur['extra_methods'].append(t)
            continue
        if t and (size(p) == 16 or (cur is None)) and not t.startswith('('):
            cur = {'title': t, 'description': None, 'tags': None, 'blocks': [], 'extra_methods': []}
            versions.append(cur)
            continue
        if cur is None:
            continue
        if t and not cur['blocks'] and cur['description'] is None and not is_heading(p, t) and not t.startswith('('):
            cur['description'] = t
            continue
        if t and not cur['blocks'] and t.startswith('(') and cur['tags'] is None:
            cur['tags'] = re.findall(r'\(([^()]*)\)', t)
            continue
        if t:
            if is_heading(p, t):
                cur['blocks'].append(('h', t.rstrip(':'), None))
            elif numbered(p):
                cur['blocks'].append(('li', t, color(p)))
            else:
                cur['blocks'].append(('p', t, color(p)))
        for im in imgs:
            cur['blocks'].append(('img', im, None))
    return versions

def tidy_ing(t):
    t = re.sub(r'\s+', ' ', t).strip()
    return t

def to_markdown(v):
    """Turn parsed blocks into the body markdown. Returns (body, stats)."""
    lines, section, stats = [], 'ingredients', {'ing': 0, 'steps': 0, 'qty': 0}
    started_ing = False
    pending_heading = None
    for kind, t, col in v['blocks']:
        if kind == 'h':
            low = t.lower()
            if low in ('ingredients', 'ingredient'):
                section = 'ingredients'; lines += ['## Ingredients', '']; started_ing = True; continue
            if low.startswith('instruction') or low.startswith('cooking instructions'):
                sub = re.sub(r'^(cooking )?instructions?\s*', '', t, flags=re.I).strip(' ()')
                if section != 'instructions':
                    lines += ['## Instructions', '']
                section = 'instructions'
                if sub:
                    lines += [f'### {sub}', '']
                continue
            if low in ('notes', 'note'):
                section = 'notes'; lines += ['## Notes', '']; continue
            if low in ('sources', 'source'):
                section = 'sources'; lines += ['## Sources', '']; continue
            if low in ('pictures', 'picture'):
                section = 'pictures'; lines += ['## Pictures', '']; continue
            if low in ('recipes', 'recipe', 'additional recipes', 'used in'):
                section = 'related'; lines += [f'## {"Related Recipes" if low != "used in" else "Used In"}', '']; continue
            if section == 'ingredients':
                if not started_ing:
                    lines += ['## Ingredients', '']; started_ing = True
                lines += [f'### {t}', '']
            else:
                lines += [f'### {t}', '']
            continue
        if kind == 'img':
            lines += [f'![](images/{t})', '']
            continue
        if section == 'ingredients':
            if not started_ing:
                lines += ['## Ingredients', '']; started_ing = True
            cat = COLOR.get(col) if col else None
            tag = f'[{cat}] ' if cat else ''
            lines.append(f'- {tag}{tidy_ing(t)}')
            stats['ing'] += 1
            if re.search(r'\(\s*[\d½¼¾⅓⅔⅛/.\-–]+\s*(cup|tablespoon|teaspoon|pound|lb|gram|kg|g\b|ounce|oz|clove|can|ml|liter)', t, re.I):
                stats['qty'] += 1
        elif section == 'instructions':
            if kind == 'li':
                stats['steps'] += 1
                lines.append(f'{stats["steps"]}. {t}')
            else:
                lines += ['', t, '']
        else:
            if t.strip().upper() == 'X' or re.fullmatch(r'\[X\]\([^)]*\)', t.strip()):
                continue
            lines.append(f'- {t}' if kind == 'li' else t)
        # blank line after each section's last item is handled when a heading arrives
    # tidy blank lines: ensure blank line before headings
    out = []
    for ln in lines:
        if ln.startswith('#') and out and out[-1] != '':
            out.append('')
        out.append(ln)
    body = re.sub(r'\n{3,}', '\n\n', '\n'.join(out)).strip() + '\n'
    # drop empty sections (heading followed directly by another heading or EOF)
    body = re.sub(r'^## (Notes|Sources|Related Recipes)\n\n(?=##|\Z)', '', body, flags=re.M)
    return body.strip() + '\n', stats

METHODS = {'Pressure Cooker', 'Slow Cooker', 'Stovetop', 'Oven', 'Grill', 'Air Fryer', 'Tagine', 'Instant Pot'}
SERV = re.compile(r'(\d+(?:\s*[-–]\s*\d+)?)\s*Servings?', re.I)

def main():
    wb = openpyxl.load_workbook(glob.glob(os.path.join(SRC, 'Dish*Summary*.xlsx'))[0])
    ws = wb['Main']
    hdr = [c.value for c in ws[1]][:12]
    rows = []
    for r in ws.iter_rows(min_row=2):
        v = [c.value for c in r[:12]]
        if not v[0]:
            break  # main table ends at first empty row
        d = dict(zip(hdr, v)); d['gdoc'] = r[0].hyperlink.target if r[0].hyperlink else None
        rows.append(d)

    files = {}
    for f in glob.glob(os.path.join(SRC, '*.docx')):
        title = next((p.text.strip() for p in docx.Document(f).paragraphs if p.text.strip()), '')
        files[os.path.basename(f)] = title

    rdir = os.path.join(ROOT, 'recipes'); idir = os.path.join(rdir, 'images')
    vdir = os.path.join(ROOT, 'review', 'other-versions')
    for d in (rdir, idir, vdir): os.makedirs(d, exist_ok=True)
    report = {'missing': [], 'other_versions': [], 'legacy': [], 'unlisted_files': [], 'duplicates': []}
    used = set()

    for d in rows:
        dish, orig = d['Dish'].strip(), (d['Original'] or '-').strip()
        if dish in OVERRIDES:
            fn = OVERRIDES[dish]
        else:
            keys = {norm(dish)} | ({norm(orig)} if orig != '-' else set())
            c = [f for f, t in files.items() if norm(os.path.splitext(f)[0]) in keys or norm(t) in keys]
            if not c:
                c = [f for f, t in files.items() if norm(t).startswith(norm(dish)) or norm(os.path.splitext(f)[0]).startswith(norm(dish))]
            fn = c[0] if c else None
        if not fn:
            report['missing'].append(dish); continue
        used.add(fn)
        slug = slugify(dish)
        versions = parse_versions(os.path.join(SRC, fn), slug, idir)
        if not versions:
            report['missing'].append(dish); continue
        v = versions[0]

        if orig != '-':
            title, native = split_name(orig)
        else:
            title, native = dish, None
        aka = [dish] if norm(title) != norm(dish) and not norm(dish).startswith(norm(title)) else []
        variant = None
        m = re.search(r'\(([^()]*)\)\s*$', dish)
        if orig != '-' and m and norm(title) != norm(dish):
            variant = m.group(1); aka = []

        tags = v['tags'] or []
        servings, methods = None, []
        yield_ = None
        for t in tags:
            s = SERV.search(t)
            if s and servings is None and not re.search(r'cup', t, re.I):
                servings = re.sub(r'\s', '', s.group(1)).replace('–', '-')
            elif re.search(r'makes|serves|single|cup', t, re.I):
                yield_ = 'Single Serving' if t.strip().lower() == 'single' else re.sub(r'^Serves\s+', 'Makes ', t.strip())
            elif t.strip():
                for m_ in re.split(r'\s*\+\s*', t.strip()):
                    m_ = re.sub(r'^Possibly\s+(.*)$', r'\1 (Optional)', m_)
                    if m_ not in methods:
                        methods.append(m_)
        methods += [m_ for m_ in v['extra_methods'] if m_ not in methods]
        cm = (d['Cooking Method'] or '-').strip()
        if cm not in ('-', 'N/A') and cm not in methods:
            methods.append(cm)

        def lst(x):
            x = (x or '').strip()
            return [] if x in ('', '-', 'N/A') else [s.strip() for s in re.split(r'\s*[,/]\s*', x) if s.strip()]
        def val(x):
            x = (x or '').strip() if isinstance(x, str) else x
            return None if x in ('', '-', 'N/A', None) else x

        body, st = to_markdown(v)
        legacy = not (servings or yield_) or st['ing'] == 0
        fm = {
            'title': title,
            'native': native,
            'variant': variant,
            'also_known_as': aka or None,
            'description': v['description'],
            'servings': servings,
            'yield': yield_,
            'methods': methods or None,
            'ethnicity_group': val(d['Ethnicity Group']),
            'ethnicity': val(d['Ethnicity']),
            'type': val(d['Type']),
            'meat': val(d['Meat']),
            'alternative': val(d['Alternative']),
            'cut': val(d['Cut']),
            'herbs': lst(d['Herbs']) or None,
            'highlight': (d['Highlight'] or '').strip() == 'Yes',
            'format': 'legacy' if legacy else 'current',
            'comment': val(d['Comment']),
            'google_doc': d['gdoc'],
        }
        fm = {k: v_ for k, v_ in fm.items() if v_ not in (None, [], '')}
        if 'highlight' not in fm: fm['highlight'] = False
        y = yaml.safe_dump(fm, allow_unicode=True, sort_keys=False, width=200)
        with open(os.path.join(rdir, f'{slug}.md'), 'w') as fh:
            fh.write(f'---\n{y}---\n\n{body}')
        if legacy:
            report['legacy'].append(slug)
        for i, ov in enumerate(versions[1:], start=2):
            ob, _ = to_markdown(ov)
            with open(os.path.join(vdir, f'{slug}--v{i}.md'), 'w') as fh:
                fh.write(f'---\ntitle: {json.dumps(ov["title"], ensure_ascii=False)}\nmain_recipe: {slug}\n---\n\n{ob}')
            report['other_versions'].append(f'{slug}--v{i} ({ov["title"]})')
    report['unlisted_files'] = sorted(f for f in files if f not in used)
    with open(os.path.join(ROOT, 'review', 'import-report.json'), 'w') as fh:
        json.dump(report, fh, ensure_ascii=False, indent=1)
    print({k: len(v) for k, v in report.items()})

if __name__ == '__main__':
    main()
