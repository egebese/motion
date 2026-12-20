"""Independent Study 10 replication from the repository root:

uv run --no-project --python 3.13 --with scipy==1.18.1 --with numpy==2.5.5 python -B research/stride-oracle/compare.py

Add --case vertical (or another trial name) for a single replay including its input.
Add --unlimited to remove both root caps and test contactLimit. At blend 0 and
0.73, compare the true minimum tolerance at both speed bounds and the midpoint.
All trials are deterministic, synthetic, forward-axis only. The oracle minimizes in
full frame space. A valid witness proves vertex inclusion; maximizing over the LP
along each outward edge normal checks the reverse inclusion, to numerical precision.
Points and segments use signed axes or signed tangent and normal. The inverse LP
frees only tolerance: its result never counts as a strict admission.
"""

import argparse
from collections import Counter
from hashlib import sha256
import json
from math import floor, hypot, isfinite
from pathlib import Path
import platform
import subprocess
import sys

import numpy
import scipy

from oracle import Oracle
from protocol import ABS_ERROR, LP_ERROR, SEED, probes, trials

HERE = Path(__file__).parent


def digest(value):
    return sha256(json.dumps(value, sort_keys=True, allow_nan=False).encode()).hexdigest()


def normals(points):
    if len(points) < 2:  # signed axes already cover a singleton
        return
    if len(points) == 2:
        (x, y), (a, b) = points
        yield a - x, b - y
        yield x - a, y - b
    edges = list(zip(points, points[1:] + points[:1]))
    sign = 1 if sum(x * b - a * y for (x, y), (a, b) in edges) >= 0 else -1
    for (x, y), (a, b) in edges:
        yield sign * (b - y), sign * (x - a)


class Comparison:
    def __init__(self, unlimited=False):
        self.unlimited = unlimited
        self.counts = Counter()
        self.shapes = Counter()
        self.worst = {}
        self.failures = []

    def fail(self, issue, **detail):
        self.failures.append(dict(case=self.name, issue=issue, **detail))

    def error(self, metric, delta, at):
        if not isfinite(delta):
            raise ValueError(f'nonfinite {metric} at {at}')
        if metric not in self.worst or self.worst[metric]['error'] < delta:
            self.worst[metric] = dict(error=delta, case=self.name, at=at)
        if delta > ABS_ERROR:
            self.fail(metric, error=delta, at=at)

    def replay(self, result, pair, e, kind):
        if result is None:
            self.fail('missing ' + kind, at=pair)
            return
        self.counts[kind] += 1
        clip = self.clip
        n = clip['frames']
        dt = clip['duration'] / n
        root, anchors = result['root'], result['anchors']
        b, v = pair
        lo, hi = clip['speed']
        tag = [kind, b, v]
        if len(root) != n + 1 or len(anchors) != len(clip['contacts']):
            self.fail('witness dimensions', at=tag)
            return
        self.error('domain', max(0, -b, b - 1, lo - v, v - hi), tag)
        self.error('requestedPair', max(abs(result['blend'] - b), abs(result['speed'] - v)), tag)
        self.error('seam_m', max(abs(root[0]), abs(root[-1])), tag)
        if not self.unlimited:
            self.error('offsetExcess_m', max(0, max(map(abs, root)) - clip['offset']), tag)
            self.error('rateExcess_m_s', max(0, max(abs(x - y) / dt for x, y in
                       zip(root, root[1:])) - clip['rate']), tag)
        positions = result.get('positions')
        if kind != 'vertices':
            for t, actual in zip(self.times, positions, strict=True):
                phase = (t / dt) % n
                i = floor(phase)
                r = root[i] + (phase - i) * (root[i + 1] - root[i])
                self.error('position_m', abs(actual - (v * t + r)), [*tag, t])
                self.counts['replayedTimes'] += 1
        for k, plant in enumerate(clip['contacts']):
            for j, x in enumerate(plant['x']):
                f = plant['start'] + j
                local = (1 - b) * x + b * plant.get('to', plant['x'])[j]
                world = local + v * f * dt + root[f % n]
                excess = abs(world - anchors[k]) - e
                if positions is not None:
                    excess = max(excess, abs(local + positions[3 + 2*f] - anchors[k]) - e)
                self.error('inverseContactExcess_m' if kind == 'inverse' else 'contactExcess_m',
                           max(0, excess), [*tag, k, f])
                self.counts['contactSamples'] += 1

    def compare(self, name, request, oracle, extent, schedule, report):
        self.name = name
        self.clip, self.times = request['clip'], request['times']
        directions, sections, queries, _, inverse = schedule
        if 'error' in report:
            self.fail('compiler exception', stack=report['error'])
            return
        vertices = report['vertices']
        points = [(p['blend'], p['speed']) for p in vertices]
        e = self.clip['tolerance']
        self.shapes[['empty', 'point', 'segment', 'polygon'][min(len(vertices), 3)]] += 1
        if bool(vertices) != bool(extent):
            self.fail('emptiness', lpBlend=extent, points=points)
        if (name.startswith('planted-') and not extent) or (name.startswith('conflict-') and extent):
            self.fail('unexpected LP control outcome')
        for p, pair, replay in zip(vertices, points, report['vertexReplay'], strict=True):
            self.replay(p, pair, e, 'vertices')
            self.replay(replay, pair, e, 'vertexQueries')
        if points and extent:
            for i, (x, y) in enumerate([*directions, *normals(points)]):
                length = hypot(x, y)
                if not length:
                    self.fail('duplicate edge', points=points)
                    continue
                x, y = x / length, y / length
                lp = -oracle.solve((-x, -y))
                projected = max(x * b + y * v for b, v in points)
                self.error('support', abs(lp - projected), (x, y))
                self.counts['boundarySupports' if i >= len(directions) else 'fixedSupports'] += 1
        for (blend, expected), actual in zip(sections, report['sections'], strict=True):
            self.counts['emptySlices' if expected is None else 'nonemptySlices'] += 1
            if (actual is None) != (expected is None):
                self.fail('slice feasibility', blend=blend, lp=expected, compiler=actual)
            elif expected is not None:
                for a, b in zip(expected, actual, strict=True):
                    self.error('sliceEndpoint_m_s', abs(a - b), blend)
        for (pair, kind), response in zip(queries.items(), report['queries'], strict=True):
            ans, why = response['answer'], response['explanation']
            self.counts[kind] += 1
            if kind == 'inside':
                self.replay(ans, pair, e, 'acceptedQueries')
                if why is not None:
                    self.fail('explained feasible point', at=pair)
                continue
            if ans is not None or not why or why['reason'] != ('cycle' if kind == 'outside' else 'domain'):
                self.fail('unexpected admission or refusal reason', at=pair, expected=kind)
            elif kind == 'outside':
                cut = why['cut']
                deficit = -(cut['c'] + cut['b'] * pair[0] + cut['v'] * pair[1])
                self.error('deficit_m', abs(deficit - why['deficit']), pair)
                if deficit <= 0:
                    self.fail('nonseparating cut', at=pair)
                if extent:
                    worst = oracle.solve((cut['b'], cut['v'])) + cut['c']
                    self.error('cutViolation_m', max(0, -worst), pair)
                minimum = oracle.solve((0, 0, 1), pair)
                self.error('lowerBoundExcess_m', max(0, why['minTolerance'] - minimum), pair)
        minima = []
        for pair, answer in zip(inverse, report['inverse'], strict=True):
            minimum = oracle.solve((0, 0, 1), pair)
            if self.unlimited:
                minima.append(minimum)
            self.error('minimumTolerance_m', abs(minimum - answer['tolerance']), pair)
            self.replay(answer, pair, minimum, 'inverse')
            cut = answer['witness']
            if cut:
                count = sum((s['from'] != -1) + (s['to'] != -1) for s in cut['steps'])
                bound = -(cut['c'] + cut['b'] * pair[0] + cut['v'] * pair[1]) / count
                self.error('inverseCertificate_m', abs(bound - minimum), pair)
            elif minimum > ABS_ERROR:
                self.fail('missing inverse certificate', at=pair)
        if self.unlimited:
            n = self.clip['frames']
            covered = {(p['start'] + j) % n for p in self.clip['contacts'] for j in range(len(p['x']) - 1)}
            gaps = sorted(set(range(n)) - covered)
            if gaps != sorted(report['gaps']):
                self.fail('uncovered edges', expected=gaps, actual=report['gaps'])
            self.counts['withGap' if gaps else 'fullyCovered'] += 1
            for i, blend in enumerate(GAP_BLENDS):
                values = minima[3*i:3*i + 3]
                variation = max(values) - min(values)
                if gaps:
                    self.error('gapVariation_m', variation, blend)
                elif variation > ABS_ERROR:
                    self.counts['coveredBlendWithSpeedEffect'] += 1


GAP_BLENDS = (0., .73)


def run_probe(script, requests):
    return json.loads(subprocess.check_output(['node', HERE / script],
                      input=json.dumps(requests, allow_nan=False), text=True))


def measurement(protocol, cases, requests, node, solves, stats):
    return dict(protocol=protocol, seed=SEED, trials=len(cases),
                inputSHA256=digest(cases), probeSHA256=digest(requests),
                platform=platform.system() + '-' + platform.machine(),
                node=node, python=platform.python_version(),
                scipy=scipy.__version__, numpy=numpy.__version__, method='highs-ds',
                lpTolerance=LP_ERROR, absoluteThreshold=ABS_ERROR, solves=solves,
                shapes=stats.shapes, counts=stats.counts,
                worst=stats.worst, failures=stats.failures)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--case', choices=[name for name, _ in trials()])
    parser.add_argument('--unlimited', action='store_true')
    args = parser.parse_args()
    case = args.case
    cases = {name: clip for name, clip in trials() if not case or name == case}
    expected, requests = [], []
    for name, clip in cases.items():
        oracle = Oracle(clip, unlimited=args.unlimited)
        extent = oracle.interval()
        schedule = probes(name, clip, extent, oracle.interval)
        expected.append((oracle, extent, schedule))
        _, sections, queries, times, inverse = schedule
        if args.unlimited:
            lo, hi = clip['speed']
            inverse[:0] = [(b, v) for b in GAP_BLENDS for v in (lo, (lo + hi) / 2, hi)]
        requests.append(dict(clip=clip, times=times, points=list(queries),
                             blends=[b for b, _ in sections], inverse=inverse))
        if args.unlimited:
            requests[-1]['unlimited'] = True
    reply = run_probe('probe.mjs', requests)
    stats = Comparison(unlimited=args.unlimited)
    for name, request, reference, report in zip(cases, requests, expected, reply['reports'], strict=True):
        stats.compare(name, request, *reference, report)
    protocol = 'limit-oracle-v1' if args.unlimited else 'stride-oracle-v1'
    summary = measurement(protocol, cases, requests, reply['node'],
                          sum(o.solves for o, _, _ in expected), stats)
    if case:
        summary['input'] = cases[case]
    print(json.dumps(summary, indent=2, allow_nan=False))
    return int(bool(stats.failures))


if __name__ == '__main__':
    sys.exit(main())
