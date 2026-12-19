"""Build site/world.json: a world map with one SVG path per cooking region (Equal Earth projection).

Run once (the output is committed). Inputs come from two npm packages:
    npm pack world-atlas@2 world-countries   (then untar them)
    python tools/make_world.py <world-atlas>/countries-110m.json <world-countries>/countries.json
Countries listed in tools/taxonomy.py use that region; every other country falls back on its UN subregion.
"""
import json, math, sys, os, re
sys.path.insert(0, os.path.dirname(__file__))
from taxonomy import COUNTRY_REGION

SUB = {
    'Eastern Asia': 'East Asian', 'South-Eastern Asia': 'Southeast Asian', 'Southern Asia': 'South Asian',
    'Central Asia': 'Central Asian', 'Western Asia': 'Middle Eastern', 'Northern Africa': 'North African',
    'Eastern Africa': 'Sub-Saharan African', 'Middle Africa': 'Sub-Saharan African', 'Southern Africa': 'Sub-Saharan African',
    'Western Africa': 'Sub-Saharan African', 'North America': 'North American', 'Central America': 'Latin American',
    'South America': 'Latin American', 'Caribbean': 'Caribbean', 'Australia and New Zealand': 'Oceanian',
    'Melanesia': 'Oceanian', 'Micronesia': 'Oceanian', 'Polynesia': 'Oceanian',
    **{s: 'European' for s in ('Northern Europe', 'Western Europe', 'Eastern Europe', 'Southern Europe', 'Central Europe', 'Southeast Europe')},
}
NO_CODE = {'Kosovo': 'European', 'N. Cyprus': 'Middle Eastern', 'Somaliland': 'Sub-Saharan African'}

A1, A2, A3, A4, M = 1.340264, -0.081106, 0.000893, 0.003796, math.sqrt(3) / 2
def equal_earth(lon, lat):
    l, p = math.radians(lon), math.radians(lat)
    t = math.asin(M * math.sin(p)); t2 = t * t; t6 = t2 * t2 * t2
    x = l * math.cos(t) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)))
    y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))
    return x, y

def main(topo_path, countries_path, out):
    topo = json.load(open(topo_path)); info = json.load(open(countries_path))
    by_code = {c['ccn3']: c for c in info if c.get('ccn3')}
    sx, sy = topo['transform']['scale']; tx, ty = topo['transform']['translate']
    arcs = []
    for arc in topo['arcs']:
        x = y = 0; pts = []
        for dx, dy in arc: x += dx; y += dy; pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    def ring(idx):
        pts = []
        for i in idx:
            a = arcs[i] if i >= 0 else arcs[~i][::-1]
            pts.extend(a if not pts else a[1:])
        return pts
    S = 150  # scale: Equal Earth spans about ±2.71 x ±1.32 → about 813 x 396
    W, H = 2.7106 * S * 2, 1.3173 * S * 2
    regions = {}
    for g in topo['objects']['countries']['geometries']:
        name = g['properties']['name']; code = g.get('id')
        if code in ('010', '260'): continue  # Antarctica, French Southern Lands
        c = by_code.get(code)
        common = c['name']['common'] if c else name
        region = COUNTRY_REGION.get(common) or COUNTRY_REGION.get(name) or (SUB.get(c['subregion']) if c else None) or NO_CODE.get(name)
        if not region: print('no region for', name, code); continue
        polys = g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']]
        d = []
        for poly in polys:
            for r in poly:
                raw = ring(r)
                if any(abs(a[0] - b[0]) > 180 for a, b in zip(raw, raw[1:])):  # crosses the antimeridian: keep it in one piece
                    raw = [(lon + 360 if lon < 0 else lon, lat) for lon, lat in raw]
                pts = [equal_earth(min(lon, 190), lat) for lon, lat in raw]
                pts = [(round(W / 2 + x * S, 1), round(H / 2 - y * S, 1)) for x, y in pts]
                simp = [pts[0]] + [p for a, p in zip(pts, pts[1:]) if p != a]
                if len(simp) < 3: continue
                d.append('M' + 'L'.join(f'{x:g},{y:g}' for x, y in simp) + 'Z')
        regions.setdefault(region, []).append(''.join(d))
    ys = [float(v) for d in regions.values() for seg in d for v in re.findall(r'[ML,]([\d.]+)(?=[LZ])', seg)]
    top, bottom = math.floor(min(ys)) - 2, math.ceil(max(ys)) + 2
    json.dump({'w': round(W), 'y': top, 'h': bottom - top, 'regions': {r: ''.join(v) for r, v in regions.items()}}, open(out, 'w'), separators=(',', ':'))
    print('wrote', out, {r: len(v) for r, v in regions.items()})

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(__file__), '..', 'site', 'world.json'))
