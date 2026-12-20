"""Pace oracle, independent of the runtime's representation. Run from repository root:

uv run --no-project --python 3.13 --with scipy==1.18.1 --with numpy==2.5.5 python -B research/stride-oracle/pace.py

Append --case rate-trap for a counterexample to post-hoc retiming. At nominal
speed 1 the unique correction at the midpoint is +0.25 m. At game speed 2 the
full-cycle plant forces 2x playback and a 1 m/s correction against a 0.625 m/s
cap. The true top speed is 1.25, not 2. No pose or tolerance is changed.
"""

import argparse
import json
from random import Random
import sys

from compare import Comparison, measurement, run_probe
from oracle import Oracle
from pace_lp import PaceLP
from protocol import ABS_ERROR, SEED, clip, plant, replay_frames, trials


def cases():
    for i, (name, data) in enumerate(trials()):
        playback = [(.5, 2.), (.65, .95), (1.05, 1.6), (.78, 1.3)][i % 4]
        yield name, data, playback
    trap = clip(plant(0, [0, -.75, -1]), n=2, speed=(0, 3), b=.25, u=.625)
    yield 'rate-trap', trap, (.5, 2.)
    yield 'singleton', dict(trap, speed=(1.25, 2)), (.5, 2.)
    yield 'reverse-trap', clip(plant(0, [0, .75, 1]), n=2, speed=(-3, 0), b=.25, u=.625), (.5, 2.)
    yield 'pace-only', clip(plant(1, [0, -.5, -1]), n=2, speed=(1.4, 1.8), b=0, u=0), (.5, 2.)
    yield 'zero-only', clip(plant(1, [0, 0, 0]), n=2), (.5, 2.)


def schedule(name, data, playback):
    rng = Random(f'{SEED}:pace:{name}')
    # Give tiny feasible sets a fair test: sample a body from the independent
    # nominal blend projection when available, not from compiler output.
    nominal = Oracle(data)
    blends = nominal.interval()
    blend = rng.uniform(*blends) if blends else rng.random()
    lp = PaceLP(data, blend, playback)
    extent = lp.speeds()
    lo, hi = data['speed']
    speeds = [lo - .1, lo, hi, hi + .1, rng.uniform(lo, hi), rng.uniform(lo, hi)]
    if lo <= 0 <= hi:
        speeds.append(0.)
    if extent:
        speeds += [*extent, rng.uniform(*extent), rng.uniform(*extent),
                   extent[0] - 1e-5, extent[1] + 1e-5]
    if name in ('rate-trap', 'reverse-trap'):
        sign = -1 if name == 'reverse-trap' else 1
        speeds += [sign * s for s in (1, 1.25, 2)]
    slices = {v: lp.range(v) for v in speeds}
    request = dict(clip=data, blend=blend, playback=playback, speeds=list(slices),
                   frames=replay_frames(data['frames']))
    return request, extent, slices, lp.solves + nominal.solves


class PaceComparison(Comparison):
    def endpoints(self, metric, actual, expected, at):
        if (actual is None) != (expected is None):
            self.fail(metric + ' feasibility', at=at, lp=expected, compiler=actual)
        elif expected is not None:
            for x, y in zip(actual, expected, strict=True):
                self.error(metric, abs(x - y), at)

    def compare_pace(self, name, request, extent, slices, report):
        self.name = name
        if 'error' in report:
            self.fail('compiler exception', stack=report['error'])
            return
        self.endpoints('speedEndpoint_m_s', report['speeds'], extent, request['blend'])
        self.shapes['empty' if not extent else 'point' if extent[1] - extent[0] <= ABS_ERROR
                    else 'interval'] += 1
        for (v, expected), observed in zip(slices.items(), report['probes'], strict=True):
            self.endpoints('playbackEndpoint', observed['limits'], expected, v)
            result = observed['answer']
            self.counts['feasibleSpeeds' if expected else 'infeasibleSpeeds'] += 1
            if (result is None) != (expected is None):
                self.fail('pace admission', at=v, expected=expected)
            if expected is None or result is None:
                continue
            if abs(expected[1] - expected[0]) <= ABS_ERROR:
                self.counts['uniquePlayback'] += 1
            q = min(expected[1], max(1., expected[0]))
            self.counts['slower' if q < 1 - ABS_ERROR else 'faster' if q > 1 + ABS_ERROR
                        else 'nominal'] += 1
            self.error('chosenPlayback', abs(result['playback'] - q), v)
            duration = request['clip']['duration'] / result['playback']
            self.error('duration_s', abs(result['duration'] - duration), v)
            self.clip = dict(request['clip'], duration=duration)
            self.times = [f * result['duration'] / self.clip['frames'] for f in request['frames']]
            self.replay(result, (request['blend'], v), self.clip['tolerance'], 'pacedQueries')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--case', choices=[name for name, *_ in cases()])
    case = parser.parse_args().case
    inputs = {name: (data, playback) for name, data, playback in cases() if not case or case == name}
    plans = [schedule(name, *args) for name, args in inputs.items()]
    requests = [p[0] for p in plans]
    reply = run_probe('pace-probe.mjs', requests)
    stats = PaceComparison()
    for name, plan, report in zip(inputs, plans, reply['reports'], strict=True):
        stats.compare_pace(name, *plan[:3], report)
    summary = measurement('pace-oracle-v1', inputs, requests, reply['node'],
                          sum(p[3] for p in plans), stats)
    if case:
        summary.update(input=requests[0], lpSpeeds=plans[0][1], lpRanges=list(plans[0][2].items()))
    print(json.dumps(summary, indent=2, allow_nan=False))
    return int(bool(stats.failures))


if __name__ == '__main__':
    sys.exit(main())
