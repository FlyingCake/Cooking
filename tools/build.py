"""Build the static recipe site.

Reads recipes/*.md and writes dist/ (index.html, app.js, style.css, recipes.json, images/).
Usage: python tools/build.py
"""
import os, re, json, glob, shutil
import yaml, csv

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATS = {'protein', 'carb', 'produce'}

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
            grp['items'].append({'k': 'img', 't': m.group(1)}); continue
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
    meta['slug'] = os.path.splitext(os.path.basename(path))[0]
    meta['sections'] = sections
    return meta

def main():
    dist = os.path.join(ROOT, 'dist')
    shutil.rmtree(dist, ignore_errors=True)
    os.makedirs(dist)
    recipes = [parse(p) for p in sorted(glob.glob(os.path.join(ROOT, 'recipes', '*.md')))]
    recipes.sort(key=lambda r: r['title'].lower())
    with open(os.path.join(dist, 'recipes.json'), 'w', encoding='utf-8') as fh:
        fh.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in recipes) + '\n]\n')
    # spreadsheet-style index (replaces the hand-kept Dish Summary)
    cols = ['title', 'native', 'methods', 'meat', 'alternative', 'cut', 'ethnicity_group', 'ethnicity', 'type', 'herbs', 'highlight', 'servings', 'format', 'status']
    with open(os.path.join(dist, 'dish-summary.csv'), 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh); w.writerow(['slug'] + cols)
        for r in sorted(recipes, key=lambda r: (r.get('ethnicity_group') or 'zz', r['title'])):
            w.writerow([r['slug']] + [', '.join(map(str, r[c])) if isinstance(r.get(c), list) else r.get(c, '') for c in cols])
    for f in glob.glob(os.path.join(ROOT, 'site', '*')):
        shutil.copy(f, dist)
    img = os.path.join(ROOT, 'recipes', 'images')
    if os.path.isdir(img):
        shutil.copytree(img, os.path.join(dist, 'images'))
    print(f'Built {len(recipes)} recipes -> dist/')

if __name__ == '__main__':
    main()
