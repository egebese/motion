"""Study 10 synthetic holdout, v1. No input depends on compiler output."""

from math import cos, sin, tau
from random import Random

SEED = 0xD5A9031
ABS_ERROR = 2e-7
LP_ERROR = 1e-9


def plant(start, x, to=None):
    p = dict(start=start, x=x)
    if to is not None:
        p['to'] = to
    return p


def clip(*contacts, n=4, t=1, speed=(-3, 3), e=0, b=1, u=2):
    return dict(frames=n, duration=t, speed=speed, tolerance=e, offset=b, rate=u,
                contacts=[dict(p, name=f'p{i}') for i, p in enumerate(contacts)])


def controls():
    flat = [0] * 5
    ramp = [-i / 4 for i in range(5)]
    yield 'no-plants', clip()
    yield 'whole-box', clip(plant(1, [1, 1]), e=2)
    yield 'horizontal', clip(plant(1, [0, .5, 1]), n=2)
    yield 'sloping', clip(plant(3, flat, ramp), b=0)
    yield 'vertical', clip(plant(1, [0, 0]), plant(1, [0, -.375], [0, .625]))
    yield 'point', clip(plant(2, flat, ramp), plant(2, ramp, flat))
    yield 'corner', clip(plant(0, flat, ramp), speed=(-1, 0))
    yield 'empty-box', clip(plant(0, ramp), speed=(-2, -.5))
    yield 'empty-overlap', clip(plant(3, [0, 0]), plant(3, [0, .1]), e=.01)
    yield 'thin-strip', clip(plant(2, flat, ramp), e=2e-6, u=0)
    yield 'reverse', clip(plant(3, [0, .3, .7]), speed=(-3, -.01), e=.02)
    yield 'seam', clip(plant(3, [.25, .02, -.3]), plant(0, [0, -.28, -.5]),
                       plant(2, [.52, .26]), e=.015, b=.04, u=.16)
    yield 'disjoint', clip(plant(5, [.4, .2, 0]), plant(1, [0, -.18, -.4]),
                           n=6, e=.005, b=.02, u=.09)
    yield 'locked-root', clip(plant(1, [1, .6, .2], [1, .3, -.4]), b=0, e=.03)


def random_clip(rng, family, i):
    # For planted trials choose the *latent* feasible motion first. Both endpoint
    # rigs are then generated from it, usually leaving neither endpoint feasible.
    n = rng.randint(3, 14)
    t = rng.uniform(.45, 1.85)
    dt = t / n
    lo = rng.uniform(-2.2, .5)
    hi = lo + rng.uniform(.8, 4)
    speed = rng.uniform(lo, hi)
    blend = rng.uniform(.05, .95)
    e = 0 if i % 7 == 0 else rng.uniform(.001, .042)
    b = 0 if i % 11 == 0 else rng.uniform(.008, .22)
    u = 0 if i % 13 == 0 else rng.uniform(.07, 1.4)
    root = [0] + [rng.uniform(-1, 1) for _ in range(n - 1)]
    scale = .94 * min(b / max(map(abs, root)),
                      u * dt / max(abs(v - root[j - 1]) for j, v in enumerate(root)))
    contacts = []
    for k in range(rng.randint(1, 5)):
        start = n - 1 if k == 0 else rng.randrange(n)
        size = n + 1 if i % 5 == 0 and k == 0 else rng.randint(2, n + 1)
        anchor = rng.uniform(-.7, .7)
        slope = rng.uniform(-.75, .75)
        x, to = [], []
        for j in range(size):
            f = start + j
            local = anchor - speed * f * dt - root[f % n] * scale + rng.uniform(-.87, .87) * e
            if family == 'free':
                local = rng.uniform(-.6, .6)
            delta = slope * j * dt + rng.uniform(-.08, .08)
            x.append(local - blend * delta)
            to.append(local + (1 - blend) * delta)
        contacts.append(plant(start, x, to))
    if family == 'conflict':
        # Two simultaneous trajectories differ by >4e in their first increment:
        # impossible for *any* shared correction, independently of its limits.
        first = contacts[0]
        bump = 4 * e + 1e-5
        contacts.append(plant(first['start'], [first['x'][0], first['x'][1] + bump],
                              [first['to'][0], first['to'][1] + bump]))
    return clip(*contacts, n=n, t=t, speed=(lo, hi), e=e, b=b, u=u)


def trials():
    yield from controls()
    rng = Random(SEED)
    for family, count in [('planted', 48), ('free', 12), ('conflict', 12)]:
        for i in range(count):
            yield f'{family}-{i:02d}', random_clip(rng, family, i)


def replay_frames(n):
    return [-3*n-.625, -n, -.125, *(i / 2 for i in range(4*n + 1)), 17*n+.25]


def probes(name, clip, extent, section):
    # Draw independently per trial so a single-case replay has identical probes.
    rng = Random(f'{SEED}:{name}')
    directions = [(1, 0), (-1, 0), (0, 1), (0, -1)]
    for _ in range(6):
        a = rng.random() * tau
        directions.append((cos(a), sin(a)))
    blends = [0., 1., rng.random(), rng.random()]
    if extent:
        blends += [*extent, rng.uniform(*extent), rng.uniform(*extent)]
    sections, queries = [], {}
    lo, hi = clip['speed']
    for blend in dict.fromkeys(blends):
        limits = section(blend)
        sections.append((blend, limits))
        if limits:
            for speed in [*limits, rng.uniform(*limits)]:
                queries[blend, speed] = 'inside'
            if limits[0] - lo > 2e-5:
                queries[blend, limits[0] - 1e-5] = 'outside'
            if hi - limits[1] > 2e-5:
                queries[blend, limits[1] + 1e-5] = 'outside'
        else:
            queries[blend, rng.uniform(lo, hi)] = 'outside'
    for pair in [(-.1, lo), (1.1, hi), (.5, lo - .1), (.5, hi + .1)]:
        queries[pair] = 'domain'
    n = clip['frames']
    times = [f * clip['duration'] / n for f in replay_frames(n)]
    inverse = [(rng.random(), rng.uniform(lo, hi))]
    for kind in ('inside', 'outside'):
        point = next((p for p, label in queries.items() if label == kind), None)
        if point:
            inverse.append(point)
    return directions, sections, queries, times, inverse
