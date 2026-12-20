"""Direct full-space LP; no elimination of roots, anchors or contact constraints."""

import numpy as np
from scipy.optimize import linprog

from protocol import LP_ERROR


class Oracle:
    def __init__(self, clip, unlimited=False):
        n = clip['frames']
        dt = clip['duration'] / n
        b = clip['offset']
        root = (None, None) if unlimited else (-b, b)
        # [blend, speed, tolerance, r0,...,rN, a0,...,aK-1]
        self.bounds = [(0, 1), tuple(clip['speed']), (clip['tolerance'],) * 2,
                       (0, 0), *[root] * (n - 1), (0, 0),
                       *[(None, None)] * len(clip['contacts'])]
        self.cost = np.zeros(len(self.bounds))
        rows, rhs = [], []
        if not unlimited:
            for f in range(n):
                rate = np.zeros_like(self.cost)
                rate[3 + f:5 + f] = [-1, 1]
                rows.extend([rate, -rate])
                rhs.extend([clip['rate'] * dt] * 2)
        for k, plant in enumerate(clip['contacts']):
            for j, x in enumerate(plant['x']):
                f = plant['start'] + j
                for sign in (-1, 1):
                    row = np.zeros_like(self.cost)
                    row[0] = sign * (plant.get('to', plant['x'])[j] - x)
                    row[1] = sign * f * dt
                    row[2] = -1
                    row[3 + f % n] = sign
                    row[4 + n + k] = -sign
                    rows.append(row)
                    rhs.append(-sign * x)
        self.a = np.array(rows) if rows else None
        self.b = np.array(rhs) if rows else None
        self.solves = 0

    def solve(self, objective, fixed=()):
        bounds = self.bounds.copy()
        for i, v in enumerate(fixed):
            bounds[i] = (v, v)
        if len(objective) == 3:
            bounds[2] = (0, None)  # minimize required contact tolerance
        self.cost[:3] = 0
        self.cost[:len(objective)] = objective
        self.solves += 1
        result = linprog(self.cost, self.a, self.b, bounds=bounds, method='highs-ds',
                         options={'primal_feasibility_tolerance': LP_ERROR,
                                  'dual_feasibility_tolerance': LP_ERROR})
        if result.status == 2:
            return None
        if not result.success:
            raise ArithmeticError(result.message)
        return float(result.fun)

    def interval(self, blend=None):
        fixed = () if blend is None else (blend,)
        direction = (1, 0) if blend is None else (0, 1)
        lo = self.solve(direction, fixed)
        if lo is None:
            return None
        hi = -self.solve(tuple(-v for v in direction), fixed)
        if blend is None:
            # Keep machine-roundoff at a box face out of fixed-blend requests.
            return max(0., lo), min(1., hi)
        return max(self.bounds[1][0], lo), min(self.bounds[1][1], hi)
