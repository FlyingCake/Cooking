"""Check recipes against FORMAT.md.

Usage:
  python tools/check.py                 # check recipes marked `format: current`
  python tools/check.py recipes/x.md    # check specific files
  python tools/check.py --all           # include legacy recipes too (a to-do list for updating them)
Exit code 1 when a checked file has errors.
"""
import sys, os, re, glob, unicodedata
import yaml
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from taxonomy import COUNTRY_REGION, DISH_TAGS

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UNITS = r'cups?|tablespoons?|teaspoons?|cloves?|cans?|pinch(?:es)?|stalks?|sprigs?|slices?|bunch(?:es)?|pieces?|handfuls?'
ABBREV = r'\b(tbsp|tsp|tbs|c\.|oz)\b'
REQUIRED = ['title', 'description', 'region', 'country', 'type']
SECTIONS_REQUIRED = ['Ingredients', 'Instructions']
ORDER = ['Ingredients', 'Instructions', 'Notes', 'Related Recipes', 'Used In', 'Sources', 'Picture', 'Cooking Process']

def check(path):
    errs, warns = [], []
    text = open(path, encoding='utf-8').read()
    try:
        _, fm, body = text.split('---', 2)
        meta = yaml.safe_load(fm) or {}
    except Exception as e:
        return [f'metadata block unreadable: {e}'], []
    # temperatures read 375°F (190°C); the owner's Notes are left as written
    for sec in re.split(r'\n(?=## )', body):
        if sec.startswith('## Notes'): continue
        for m in re.finditer(r'\d{2,3}(?:[–-]\d{2,3})?\s?°\s?F|\b\d{2,3}\s?F\b|\d+\s*degrees|\d{2,3}°C\s*[(/]\s*\d{2,3}°F', sec):
            if 'F' in m.group(0) and not m.group(0).endswith('C') and re.match(r'°?F (\(\d{2,3}(?:–\d{2,3})?°C\))', sec[m.end() - 1:] if sec[m.end() - 1] == 'F' else 'x'):
                continue
            line = sec[sec.rfind('\n', 0, m.start()) + 1:].split('\n')[0]
            warns.append(f'temperature should read like 375°F (190°C): {line.strip()}')
    # spacing and bracket typos: "garlic(2)", "(1)Optional)", "meats,cook", double spaces, unbalanced brackets
    sec = ''
    for line in body.splitlines():
        if line.startswith('## '): sec = line[3:].strip()
        if line.startswith('!') or sec == 'Sources': continue  # source titles are quoted as published
        t = re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', line)  # links -> their text
        t = re.sub(r'^- \[\w+\] ', '- ', t).strip()
        t = re.sub(r'https?://\S+', '', t)
        probs = []
        if re.search(r'[^\W\d_]\(', t): probs.append('no space before "("')
        if re.search(r'\)[^\W\d_]', t): probs.append('no space after ")"')
        if re.search(r'[,;][^\W\d_]', t): probs.append('no space after punctuation')
        if re.search(r'\S {2,}\S', t): probs.append('double space')
        if re.search(r'\d(kg|g|mg|ml|mL|L|lb|lbs|oz)\b', t): probs.append('no space between number and unit (1 kg, 300 g)')
        if t.count('(') != t.count(')'): probs.append('unbalanced brackets')
        links = re.findall(r'\[[^\]]*\]\([^)]*\)', line)
        if len(links) != len(set(links)): probs.append('same link repeated')
        if probs: warns.append(f'{", ".join(probs)}: {line.strip()[:100]}')
    for k in REQUIRED:
        if not meta.get(k):
            errs.append(f'metadata: `{k}` missing')
    c = meta.get('country')
    if c and c not in COUNTRY_REGION:
        errs.append(f'metadata: country `{c}` is not in tools/taxonomy.py (add it under its region)')
    elif c and meta.get('region') != COUNTRY_REGION[c]:
        errs.append(f'metadata: region should be `{COUNTRY_REGION[c]}` for {c}')
    if not isinstance(meta.get('tags') or [], list):
        errs.append('metadata: `tags` must be a list, e.g. [Curry]')
    else:
        for t in meta.get('tags') or []:
            if t not in DISH_TAGS: warns.append(f'metadata: tag `{t}` is not in DISH_TAGS in tools/taxonomy.py')
    infl = meta.get('influences') or []
    if not isinstance(infl, list):
        errs.append('metadata: `influences` must be a list, e.g. [India]')
    else:
        for i in infl:
            if i not in COUNTRY_REGION: errs.append(f'metadata: influence `{i}` is not a country in tools/taxonomy.py')
    for old in ('ethnicity_group', 'ethnicity'):
        if old in meta: errs.append(f'metadata: `{old}` was replaced by region / country / style')
    if meta.get('status', 'active') not in ('active', 'inactive'):
        errs.append('metadata: `status` must be active or inactive')
    if meta.get('header'):
        m = re.fullmatch(r'([\w.-]+)(?: \d+% \d+%)?', str(meta['header']))
        if not m:
            errs.append(f'metadata: `header` should read like bibimbap-1.jpg 50% 45%: "{meta["header"]}"')
        elif not os.path.exists(os.path.join(ROOT, 'recipes', 'images', m.group(1))):
            errs.append(f'metadata: header photo `{m.group(1)}` is not in recipes/images/')
    if not meta.get('methods'):
        warns.append('metadata: `methods` missing (Stovetop, Oven, No-Cook...)')
    if not meta.get('servings') and not meta.get('yield'):
        errs.append('metadata: `servings` (or `yield` for sauces) missing')
    nat = meta.get('native') or ''
    if ',' in nat:
        errs.append(f'native name looks like it still has a romanization: "{nat}"')
    tm = re.fullmatch(r'(.+?) \((.+)\)', str(meta.get('title') or ''))
    if tm and nat and re.fullmatch(r"[\u0000-\u024F\u1E00-\u1EFF’]+", nat):
        flat = lambda t: re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFD', t.lower()).encode('ascii', 'ignore').decode()).strip()
        if flat(tm.group(1)) == flat(nat) or flat(nat).startswith(flat(tm.group(1))):
            warns.append(f'title repeats the Original name: use the English name alone as the title ("{tm.group(2)}") and keep "{nat}" in `native`')
    desc = meta.get('description') or ''
    if desc and any(w[:1].islower() for w in desc.split() if w.isalpha() and w not in ('and', 'with', 'in', 'of', 'a', 'the', 'or', 'on', 'over', 'for', 'to', 'de', 'la', 'à', 'au', 'et')):
        warns.append(f'description is not Title Case: "{desc}"')

    secs = re.findall(r'^## (.+)$', body, re.M)
    for s in SECTIONS_REQUIRED:
        if s not in secs:
            errs.append(f'section `## {s}` missing')
    known = [s for s in secs if s in ORDER]
    if known != sorted(known, key=ORDER.index):
        warns.append(f'sections out of order: {secs}')

    section = None
    noqty = []
    order = {'protein': 0, 'carb': 1, 'produce': 2}
    last = -1
    for n, line in enumerate(body.splitlines(), 1):
        if line.startswith('## '):
            section = line[3:].strip(); last = -1; continue
        if line.startswith('#'):
            last = -1
        if section == 'Ingredients' and line.startswith('- '):
            t_ = re.match(r'^- \[(\w+)\]', line)
            rk = order.get(t_.group(1), 3) if t_ else 3
            if rk < last:
                warns.append(f'ingredient out of colour order (protein, carb, produce, pantry): {line[2:]}')
            last = max(last, rk)
            item = re.sub(r'^- (\[\w+\] )?', '', line)
            tag = re.match(r'^- \[(\w+)\]', line)
            if tag and tag.group(1) not in ('protein', 'carb', 'produce'):
                errs.append(f'ingredient tag `[{tag.group(1)}]` unknown (use protein, carb, produce or none): {item}')
            if re.search(r'\b(' + UNITS + r')\b', item) and re.search(r'\((?:[^()]*\s)?(' + UNITS + r')\)', item):
                warns.append(f'unit should be Capitalized in the ingredient list: {item}')
            if re.search(ABBREV, item, re.I):
                warns.append(f'abbreviated unit, spell it out: {item}')
            if re.search(r'\d\s*(lbs|pounds?|kilograms?|grams?)\b|\d(lb|kg|g)\b|\b0\.\d+\s*kg', item, re.I):
                warns.append(f'weight should read like (3 lb / 1.4 kg), grams under 1 kg: {item}')
            if re.match(r'^[\d½¼¾⅓⅔]', item):
                warns.append(f'quantity should come after the name, in parentheses: {item}')
            name = item.split('(')[0].strip()
            if c == 'Thailand':
                errs.extend(thai_name_errors(item))
            small = [w for w in name.split() if w[:1].islower() and w not in ('and', 'or', 'of', 'with', 'de', 'a', 'la')]
            if small:
                warns.append(f'ingredient name not Capitalized: {item}')
            if not re.search(r'\(', item):
                noqty.append(item)
                if tag and tag.group(1) == 'protein':
                    warns.append(f'protein without a weight: {item}')
        # casual wording in ingredients and steps (Notes are the owner's own words and are not checked)
        if section in ('Ingredients', 'Instructions') and (line.startswith('- ') or re.match(r'^\d+\. ', line)):
            m = CASUAL.search(line)
            if m:
                warns.append(f'casual wording "{m.group(0).strip()}": {line[:80]}')
        if line.startswith('- ') or re.match(r'^\d+\. ', line):
            plain = re.sub(r'https?://\S+|\]\([^)]*\)|\d{4}-\d{2}-\d{2}', '', line)
            m = re.search(r'(?<![\d-])[\d½¼¾⅓⅔⅛.]+-[\d½¼¾⅓⅔⅛]', plain)
            if m:
                warns.append(f'range should use an en dash (2–3), not a hyphen: "{m.group(0)}"')
            m = re.search(r'(?<![\d/.])\b(?:1/[2348]|2/3|3/[48]|[57]/8)\b(?![\d/])', plain)
            if m:
                warns.append(f'typed fraction, use the fraction character (½ ¼ ¾ ⅓): "{m.group(0)}"')
        if section in ('Ingredients', 'Instructions') and (line.startswith('- ') or re.match(r'^\d+\. ', line)):
            warns.extend(measure_warnings(re.sub(r'https?://\S+|\]\([^)]*\)', '', line), section))
        if section == 'Instructions' and re.match(r'^\d+\. ', line):
            step = line.split('. ', 1)[1]
            for m in re.finditer(r'\((?:[\d½¼¾⅓⅔⅛.\-– ]+)\s*(Cups?|Tablespoons?|Teaspoons?|Cloves?)\b', step):
                warns.append(f'unit should be lowercase in instructions: "{m.group(0)}" in step {line.split(".")[0]}')
            if re.search(ABBREV, step, re.I):
                warns.append(f'abbreviated unit in step {line.split(".")[0]}')
    errs.extend(tamarind_errors(body))
    n_ing = len(re.findall(r'^- ', body.split('## Instructions')[0], re.M))
    if n_ing and len(noqty) > 0.3 * n_ing:
        warns.append(f'{len(noqty)} of {n_ing} ingredients have no quantity')
    return errs, warns

THAI_CHILI = re.compile(r"(?:(?:Fresh|Red|Green|Thai|Hot|Small|Bird['’]?s?|Eye) )*Chill?(?:i|is|ie|ies|e|es|y)(?: (?:Peppers?|Slices?))?", re.I)


def thai_name_errors(item):
    """Thai recipes use the glossary names for fresh chilies and oyster sauce."""
    out = []
    for name in re.sub(r'\([^)]*\)', ' ', re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', item)).split(' / '):
        name = ' '.join(name.split())
        if THAI_CHILI.fullmatch(name) and not re.fullmatch(r'Thai (Red|Green) Chil(i|ies)', name):
            out.append(f'Thai recipes use "Thai Red Chilies" or "Thai Green Chilies": {item}')
        if name.lower() == 'oyster sauce':
            out.append(f'Thai recipes use "Thai Oyster Sauce": {item}')
    return out


def tamarind_errors(body):
    """Tamarind is listed as the weight of block, and prepared in its own group with that same weight."""
    ings, _, steps = body.partition('## Instructions')
    lines = [re.sub(r'^- (\[\w+\] )?', '', l) for l in ings.splitlines() if re.match(r'^- (\[\w+\] )?[^(]*\btamarind\b', l, re.I)]
    out = []
    for item in lines:
        m = re.fullmatch(r'Tamarind Paste \((\d+ g) / [\d½¼¾⅓⅔]+ (?:Teaspoons?|Tablespoons?)\)(\(Optional\))?', item.strip())
        if not m:
            out.append(f'tamarind should read like "Tamarind Paste (57 g / 4 Tablespoons)" or "Tamarind Paste (15 g / 1 Tablespoon)(Optional)": {item}')
            continue
        prep = re.search(r'^### Tamarind Preparation.*?(?=^##|\Z)', steps, re.M | re.S)
        if not prep:
            out.append('tamarind is listed but the instructions have no `### Tamarind Preparation` group')
        elif f'({m.group(1)})' not in prep.group(0):
            out.append(f'`### Tamarind Preparation` should use the listed weight ({m.group(1)})')
    return out


FR = '½¼¾⅓⅔⅛⅜⅝⅞'
AMT = rf'(?:\d+[{FR}]?|[{FR}])'
KITCHEN = r'Cups?|Tablespoons?|Teaspoons?|Cloves?|Cans?|Sprigs?|Slices?|Stalks?|Packets?|Heads?|Pieces?|Bunch(?:es)?|Cubes?|Chunks?'


def measure_warnings(line, section):
    """Measurement format: fraction characters, Capitalized/lowercase full units, singular/plural, metric spelling."""
    w = []
    m = re.search(r'(?<![\d.])\d*\.\d+(?!\d)(?!\.)(?!\s*(?:–\s*[\d.]+\s*)?(?:lb|oz|kg|g|ml|L|cl|°[FC]|%)(?![A-Za-z]))', line)
    if m:
        w.append(f'decimal "{m.group(0)}" for a kitchen measure or count, use a fraction character (1½, ¼): {line[:80]}')
    m = re.search(rf'\d [{FR}]', line)
    if m:
        w.append(f'no space inside a mixed fraction, write 1½: "{m.group(0)}"')
    m = re.search(r'[\d.]+\s*(mL|ML|Ml|KG|Kg|CL|Liters?|Litres?|Pounds?|Ounces?|lbs|Grams?|Kilograms?)\b', line)
    if m:
        w.append(f'metric/imperial unit spelling, use ml, kg, cl, L, lb, oz, g: "{m.group(0)}"')
    m = re.search(rf'{AMT}\s*\w*\s*(?:-|to)\s*{AMT}\s*(g|kg|ml)\b|\b(\d+) (g|ml|Cups?|Tablespoons?|Teaspoons?) ?[–-] ?\d+ \2\b|{AMT} \w+ to {AMT} \w+', line)
    if m:
        w.append(f'range should be written once, like 300–500 g or ¼–½ Cup: "{m.group(0)}"')
    for m in re.finditer(rf'(?<![\d.])({AMT}(?:–{AMT})?) (?:Small |Medium |Large |small |medium |large )?({KITCHEN})\b', line, re.I):
        amt, unit = m.group(1), m.group(2)
        last = amt.split('–')[-1]
        many = not (last == '1' or re.fullmatch(f'[{FR}]', last))
        plural = re.search(r'(s|es)$', unit) and unit.lower() not in ('pieces',) or unit.lower() == 'pieces'
        if unit.lower() in ('bunch',):
            plural = False
        if bool(many) != bool(plural):
            w.append(f'unit should be {"plural" if many else "singular"}: "{m.group(0)}"')
        if section == 'Ingredients' and unit[0].islower() and re.search(re.escape(m.group(0)) + r'[^()]*\)', line):
            w.append(f'unit should be Capitalized in the ingredient list: "{m.group(0)}"')
    return w


CASUAL = re.compile(r"\bish\b|-ish\b|\ba (tiny |little )?bit\b|\bquite a bit\b|\ba lot\b|\bstuff\b|\bkinda\b|\bsorta\b|\bgonna\b|\bwanna\b|\betc\.\.|\?|!", re.I)

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    files = args or sorted(glob.glob(os.path.join(ROOT, 'recipes', '*.md')))
    bad = 0
    for f in files:
        meta = yaml.safe_load(open(f, encoding='utf-8').read().split('---', 2)[1]) or {}
        if not args and '--all' not in sys.argv and meta.get('format') != 'current':
            continue
        errs, warns = check(f)
        if errs or warns:
            print(f'\n{os.path.relpath(f, ROOT)}')
            for e in errs: print(f'  ERROR  {e}')
            for w in warns: print(f'  warn   {w}')
        bad += bool(errs)
    print(f'\n{bad} file(s) with errors.' if bad else '\nAll checked files pass.')
    sys.exit(1 if bad else 0)

if __name__ == '__main__':
    main()
