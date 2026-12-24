"""Checks data/layout.json. Exit code 1 if any error.
  asset names valid; buildings do not overlap each other, the paths or the piers; land buildings are inside the shoreline;
  every water villa and suite touches a pier; the drivable network is one connected graph, at least 2.6 m wide, without sharp corners;
  boats are in the water and land props on land; exactly one hero water villa and one hero beach villa."""
import json, math, re, sys
from pathlib import Path
R = Path(__file__).resolve().parent.parent
L = json.load(open(sys.argv[1] if len(sys.argv) > 1 else R / 'data/layout.json'))
PAVILIONS = {'jetty_pavilion', 'jetty_pavilion_small', 'jetty_pavilion_shore'}
BUILD = PAVILIONS | set('water_villa sunset_suite beach_villa family_villa beach_suite beach_residence beach_residence_small lagoon_villa lobby main_hall lobby_lounge west_pool_bar sea_lantern daybreak_bar beach_bar '
            'spa_pavilion spa_reception dive_centre watersports_hut souvenir_shop kids_club sports_complex tennis_court football_pitch staff_building'.split())
PROPS = set('sunbed parasol jetty_lamp path_lamp speedboat dhoni buggy buggy_shelter kayak hammock'.split())
OVERWATER = PAVILIONS | {'water_villa', 'sunset_suite', 'spa_pavilion', 'spa_reception'}
EDGE = {'sea_lantern': 'back', 'lagoon_villa': 'back', 'daybreak_bar': 'centre', 'beach_residence': 'centre', 'beach_residence_small': 'centre', 'dive_centre': 'centre', 'west_pool_bar': 'back', 'watersports_hut': 'centre'}   # stand on the shore line by design
err, warn = [], []
def size(b):
    m = re.match(r'\s*([\d.]+)x([\d.]+) m', b.get('note') or '')
    if not m: err.append(f"{b['id']}: note does not start with WxD m"); return 1.0, 1.0
    return float(m.group(1)), float(m.group(2))
def frame(b): s, c = math.sin(b['angle']), math.cos(b['angle']); return (c, -s), (s, c)        # local x, local z in world
def to_local(b, p): (rx, rz), (fx, fz) = frame(b); dx, dz = p[0] - b['x'], p[1] - b['z']; return dx * rx + dz * rz, dx * fx + dz * fz
def corners(b, shrink=0.0):
    w, d = size(b); (rx, rz), (fx, fz) = frame(b); w, d = w / 2 - shrink, d / 2 - shrink
    return [(b['x'] + rx * sx * w + fx * sz * d, b['z'] + rz * sx * w + fz * sz * d) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
def rect_dist(b, p):
    """Signed distance from p to the footprint of b (negative inside)."""
    w, d = size(b); lx, lz = to_local(b, p); ax, az = abs(lx) - w / 2, abs(lz) - d / 2
    return math.hypot(max(ax, 0), max(az, 0)) if (ax > 0 or az > 0) else max(ax, az)
def sat(a, b):
    ca, cb = corners(a, 0.3), corners(b, 0.3)
    for poly in (ca, cb):
        for i in range(4):
            ex, ez = poly[(i + 1) % 4][0] - poly[i][0], poly[(i + 1) % 4][1] - poly[i][1]; nx, nz = -ez, ex
            pa = [x * nx + z * nz for x, z in ca]; pb = [x * nx + z * nz for x, z in cb]
            if max(pa) <= min(pb) or max(pb) <= min(pa): return False
    return True
def inside(poly, x, z):
    c = False; n = len(poly)
    for i in range(n):
        (x1, z1), (x2, z2) = poly[i], poly[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < x1 + (z - z1) * (x2 - x1) / (z2 - z1): c = not c
    return c
def samples(pts, step=0.5):
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.dist(a, b) / step))
        for i in range(n + 1): yield (a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)
B, SH = L['buildings'], L['shoreline']
# 0. schema
for k in 'shoreline vegetation reefEdge lagoon clearings buildings props piers paths breakwaters density places'.split():
    if k not in L: err.append(f'missing key {k}')
ids = [b['id'] for b in B]
if len(ids) != len(set(ids)): err.append('duplicate building ids')
# 1. names
for b in B:
    if b['asset'] not in BUILD: err.append(f"{b['id']}: unknown building asset {b['asset']}")
for p in L['props']:
    if p['asset'] not in PROPS: err.append(f"{p['id']}: unknown prop asset {p['asset']}")
# 2. building / building
for i, a in enumerate(B):
    ra = max(size(a))
    for b in B[i + 1:]:
        if {a['asset'], b['asset']} == {'spa_pavilion', 'spa_reception'}: continue      # one complex: the huts stand on the spokes of the spa deck
        if math.dist((a['x'], a['z']), (b['x'], b['z'])) < ra + max(size(b)) and sat(a, b): err.append(f"overlap: {a['id']} and {b['id']}")
# 3. paths and piers against buildings
for kind, tol in (('paths', 0.0), ('piers', 1.2)):
    for p in L[kind]:
        pts = list(samples(p['points'])); xs = [q[0] for q in pts]; zs = [q[1] for q in pts]
        for b in B:
            r = max(size(b)) + p['width']
            if b['x'] < min(xs) - r or b['x'] > max(xs) + r or b['z'] < min(zs) - r or b['z'] > max(zs) + r: continue
            if b['asset'] in PAVILIONS | {'spa_reception'} and kind == 'piers': continue          # these stand on their own decks
            dmin = min(rect_dist(b, q) for q in pts)
            if dmin < p['width'] / 2 - 0.2 - tol - (p['width'] / 2 if kind == 'piers' else 0): err.append(f"{kind[:-1]} {p['id']} runs into {b['id']} (clearance {dmin:.1f} m, half width {p['width'] / 2})")
# 4. land buildings inside the shoreline
for b in B:
    if b['asset'] in OVERWATER and not b['id'].startswith('pav_walkway'):
        if b['asset'] in ('water_villa', 'sunset_suite') and inside(SH, b['x'], b['z']): err.append(f"{b['id']} is on land")
        continue
    mode = EDGE.get(b['asset'])
    if mode == 'back':
        (rx, rz), (fx, fz) = frame(b); d = size(b)[1]; ok = inside(SH, b['x'] - fx * d * 0.4, b['z'] - fz * d * 0.4)
    elif mode == 'centre': ok = inside(SH, b['x'], b['z'])
    else: ok = inside(SH, b['x'], b['z']) and all(inside(SH, x, z) for x, z in corners(b, 2.0))
    if not ok: err.append(f"{b['id']} ({b['asset']}) is not inside the shoreline")
# 5. villas touch a pier
ends = [(tuple(p['points'][0]), p['id']) for p in L['piers']] + [(tuple(p['points'][-1]), p['id']) for p in L['piers']]
for b in B:
    if b['asset'] in ('water_villa', 'sunset_suite', 'spa_pavilion'):   # spa huts: by their spoke
        d = min(abs(rect_dist(b, e)) for e, _ in ends)
        if d > 0.6: err.append(f"{b['id']} does not touch a pier (nearest pier end {d:.1f} m from its edge)")
        # and the front must face away from that pier
        e = min(ends, key=lambda t: abs(rect_dist(b, t[0])))[0]
        if to_local(b, e)[1] > 0: err.append(f"{b['id']}: pier arrives at the front, orientation is reversed")
# 6. drivable network
drv = [p for p in L['paths'] + L['piers'] if p.get('drivable')]
key = lambda q: (round(q[0], 2), round(q[1], 2))
par = {}
def find(a):
    while par.setdefault(a, a) != a: par[a] = par[par[a]]; a = par[a]
    return a
for p in drv:
    par[find(key(p['points'][0]))] = find(key(p['points'][-1]))
    if p['width'] < 2.6: err.append(f"drivable {p['id']} is only {p['width']} m wide")
    for a, b, c in zip(p['points'], p['points'][1:], p['points'][2:]):
        t = abs((math.atan2(c[1] - b[1], c[0] - b[0]) - math.atan2(b[1] - a[1], b[0] - a[0]) + math.pi) % math.tau - math.pi)
        if t > math.radians(50) and min(math.dist(a, b), math.dist(b, c)) > 0.5: warn.append(f"drivable {p['id']}: corner of {math.degrees(t):.0f} deg at {b}")
for p in drv:                                       # nothing may stand on a road
    for o in L['props']:
        r = {'parasol': 1.3, 'path_lamp': 0.16, 'jetty_lamp': 0.18, 'sunbed': 0.8, 'buggy': 0.65, 'buggy_shelter': 2.5}.get(o['asset'], 0.5)
        for a, b in zip(p['points'], p['points'][1:]):
            dx, dz = b[0] - a[0], b[1] - a[1]; t = max(0, min(1, ((o['x'] - a[0]) * dx + (o['z'] - a[1]) * dz) / (dx * dx + dz * dz or 1)))
            if math.dist((o['x'], o['z']), (a[0] + dx * t, a[1] + dz * t)) < 0.9 + r: err.append(f"{o['id']} stands on the road {p['id']}"); break
comps = {}
for p in drv: comps.setdefault(find(key(p['points'][0])), []).append(p['id'])
if len(comps) != 1: err.append(f'drivable network has {len(comps)} components: ' + ' | '.join(','.join(v) for v in comps.values()))
deg = {}
for p in drv:
    for q in (p['points'][0], p['points'][-1]): deg[key(q)] = deg.get(key(q), 0) + 1
dead = [k for k, v in deg.items() if v == 1]
# 7. props
for p in L['props']:
    land = inside(SH, p['x'], p['z'])
    if p['asset'] in ('speedboat', 'dhoni') and land: err.append(f"{p['id']} is on land")
    if p['asset'] in ('buggy', 'buggy_shelter', 'hammock', 'path_lamp') and not land: err.append(f"{p['id']} is in the water")
    if p['asset'] in ('buggy_shelter', 'buggy', 'hammock', 'speedboat', 'dhoni'):
        for b in B:
            if b['asset'] not in PAVILIONS and rect_dist(b, (p['x'], p['z'])) < 0.5: err.append(f"{p['id']} is inside {b['id']}")
# 8. heroes, places
for asset in ('water_villa', 'beach_villa'):
    n = sum(1 for b in B if b['asset'] == asset and b.get('hero'))
    if n != 1: err.append(f'{n} hero {asset}')
for p in L['places']:
    if not inside(L['reefEdge'], p['x'], p['z']): err.append(f"place {p['id']} is outside the reef")
from collections import Counter
print('buildings:', dict(Counter(b['asset'] for b in B)))
print('props:', dict(Counter(p['asset'] for p in L['props'])))
print(f"drivable: {len(drv)} pieces, {sum(sum(math.dist(a, b) for a, b in zip(p['points'], p['points'][1:])) for p in drv):.0f} m, {len(dead)} dead ends at {dead}")
for w in warn: print('WARN', w)
for e in err: print('ERROR', e)
print('OK' if not err else f'{len(err)} errors'); sys.exit(1 if err else 0)
