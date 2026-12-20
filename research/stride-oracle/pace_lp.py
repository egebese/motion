"""Two independent continuous-time parameterizations of the raw pace constraints."""

import numpy as np
from scipy.optimize import linprog

from protocol import LP_ERROR


class PaceLP:
    def __init__(self, clip, blend, playback):
        n = clip['frames']
        self.dt = clip['duration'] / n
        self.step = self.dt * clip['rate']
        self.e = clip['tolerance']
        self.travel = clip['offset']
        self.speed = tuple(clip['speed'])
        self.playback = playback
        self.solves = 0
        self.samples = []
        # [objective variable, r0,...,rN, a0,...,aK-1, optional playback]
        self.path = [(0, 0), *[(None, None)] * (n - 1), (0, 0),
                     *[(None, None)] * len(clip['contacts'])]
        for k, plant in enumerate(clip['contacts']):
            for j, x in enumerate(plant['x']):
                f = plant['start'] + j
                p = (1 - blend) * x + blend * plant.get('to', plant['x'])[j]
                self.samples.append((1 + f % n, n + 2 + k, f * self.dt, p))
        self.n = n

    def extremes(self, rows, rhs, bounds):
        cost = np.zeros(len(bounds))
        values = []
        for sign in (1, -1):
            cost[0] = sign
            self.solves += 1
            res = linprog(cost, rows, rhs, bounds=bounds, method='highs-ds',
                          options={'primal_feasibility_tolerance': LP_ERROR,
                                   'dual_feasibility_tolerance': LP_ERROR})
            if res.status == 2 and not values:
                return None
            if not res.success:
                raise ArithmeticError(res.message)
            lo, hi = bounds[0]
            values.append(float(min(hi, max(lo, res.x[0]))))
        return tuple(values)

    def speeds(self):
        # Multiply all constraints by q > 0. Unknowns now include actual game
        # speed v, q, scaled roots q*r and scaled anchors q*a. The per-step
        # rate constraint becomes |q*r[i+1] - q*r[i]| <= U*T/N.
        bounds = [self.speed, *self.path, self.playback]
        rows, rhs = [], []
        for i in range(1, self.n + 1):
            row = np.zeros(len(bounds))
            row[i:i+2] = [-1, 1]
            rows.extend([row, -row])
            rhs.extend([self.step] * 2)
            for sign in (-1, 1):
                row = np.zeros(len(bounds))
                row[i], row[-1] = sign, -self.travel
                rows.append(row)
                rhs.append(0.)
        for i, a, t, p in self.samples:
            for sign in (-1, 1):
                row = np.zeros(len(bounds))
                row[i], row[a] = sign, -sign
                row[0], row[-1] = sign * t, sign * p - self.e
                rows.append(row)
                rhs.append(0.)
        return self.extremes(rows, rhs, bounds)

    def range(self, v):
        # Solve again, without scaled variables: d = 1/q, r and a in metres.
        if not self.speed[0] <= v <= self.speed[1]:
            return None
        low, high = self.playback
        bounds = [(1 / high, 1 / low), *self.path]
        rows, rhs = [], []
        for i in range(1, self.n + 1):
            if i > 1:
                bounds[i] = (-self.travel, self.travel)
            for sign in (-1, 1):
                row = np.zeros(len(bounds))
                row[0] = -self.step
                row[i:i+2] = [-sign, sign]
                rows.append(row)
                rhs.append(0.)
        for i, a, t, p in self.samples:
            for sign in (-1, 1):
                row = np.zeros(len(bounds))
                row[0], row[i], row[a] = sign * v * t, sign, -sign
                rows.append(row)
                rhs.append(self.e - sign * p)
        duration_ratio = self.extremes(rows, rhs, bounds)
        if duration_ratio is None:
            return None
        return 1 / duration_ratio[1], 1 / duration_ratio[0]
