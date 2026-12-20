"""Extract the CC BY 4.0 WBDS v6 marker/force subset. See README.md for credit."""

import argparse
import json
from math import isfinite
from pathlib import Path
from statistics import median
import sys
from tempfile import TemporaryFile
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'stride-data'))
from extract import DIRECTORY, SIZE, columns, fetch, speeds


START = 5 * 150
FRAMES = 5 * 150
MARKERS = [f'{side}.{name}{axis}' for side in 'LR'
           for name in ('GTR', 'Knee', 'Ankle', 'MT1') for axis in 'XYZ']
ORIGIN = (2000, 0, 1200)


class InvalidTrial(ValueError):
    pass


def observations(markers):
    # Frame-major deltas in 0.01 mm; no input from the force stream.
    previous = [0] * len(MARKERS)
    delta = []
    for f, row in enumerate(markers, START):
        for i, value in enumerate(row[1:]):
            if not isfinite(value) or value == 0:
                raise InvalidTrial(f'invalid {MARKERS[i]} at marker frame {f}')
            position = round((value - ORIGIN[i % 3]) * 100)
            delta.append(position - previous[i])
            previous[i] = position
    return delta


def loads(markers, force, side):
    # Half-open runs, including fragments at crop edges and short pulses.
    i = 1 + side * 3
    intervals = []
    start = None
    distances = [[], []]
    has_signal = False
    for f, row in enumerate(force):
        fy, y, z = row[i:i + 3]
        if not isfinite(fy):
            raise InvalidTrial(f'invalid Fy{side + 1} at force frame {2 * START + f}')
        has_signal |= fy != 0
        if fy >= 40:
            if start is None:
                start = f
            if y != 0 or not isfinite(z):
                raise InvalidTrial(f'invalid COP on belt {side + 1} at force frame {2 * START + f}')
            if f % 2 == 0:
                for foot in (0, 1):
                    mt1_z = markers[f // 2][12 + foot * 12]
                    distances[foot].append(abs(z - mt1_z))
        elif start is not None:
            intervals.append([start, f])
            start = None
    if start is not None:
        intervals.append([start, len(force)])
    # Sanity check only: never assign belts or choose runs by marker fit.
    if distances[side] and median(distances[side]) >= median(distances[1 - side]):
        raise ValueError(f'Unexpected belt assignment on belt {side + 1}')
    # A dead channel is not 1,500 independent negative observations.
    return intervals if has_signal else None


def capture(archive, prefix, speed):
    markers = columns(archive, prefix + 'mkr.txt', ['Time', *MARKERS])
    force = columns(archive, prefix + 'grf.txt', [
        'Time', 'Fy1', 'COPy1', 'COPz1', 'Fy2', 'COPy2', 'COPz2',
    ])
    if len(force) != 2 * len(markers) or any(row[0] != f + 1 for f, row in enumerate(force)):
        raise ValueError(f'Unexpected force clock: {prefix}')
    if len(markers) < START + FRAMES or any(not abs(row[0] - f / 150) <= 0.00051
                                           for f, row in enumerate(markers)):
        raise ValueError(f'Unexpected marker clock: {prefix}')
    markers = markers[START:START + FRAMES]
    force = force[2 * START:2 * (START + FRAMES)]
    return {'speed': speed, 'delta': observations(markers),
            'loads': [loads(markers, force, side) for side in (0, 1)]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    cohorts = parser.add_mutually_exclusive_group()
    cohorts.add_argument('--holdout', action='store_true', help='codes 35–42 instead of 17–22')
    cohorts.add_argument('--replication', action='store_true', help='remaining codes 23–34, unchanged protocol')
    cohorts.add_argument('--final', action='store_true', help='RC3 test codes 43–51, unchanged protocol')
    cohorts.add_argument('--fast', action='store_true', help='separate T07 stress trial for codes 01–42')
    cohorts.add_argument('--transfer', action='store_true', help='RC4 T06 speed transfer, codes 01–42')
    cohorts.add_argument('--pivot', action='store_true', help='RC5 T04 turn transfer, codes 01–42')
    args = parser.parse_args()
    codes = (range(1, 43) if args.fast or args.transfer or args.pivot else range(43, 52) if args.final
             else range(23, 35) if args.replication else range(35, 43) if args.holdout else range(17, 23))
    conditions = (4,) if args.pivot else (6,) if args.transfer else (7,) if args.fast else (2, 5, 8)
    metadata = speeds()
    clips = {}
    with TemporaryFile() as partial:
        fetch(partial, DIRECTORY, SIZE)
        with ZipFile(partial) as archive:
            for code in codes:
                for condition in conditions:
                    name = f'WBDS{code:02}walkT{condition:02}'
                    prefix = '51subjs/' + name
                    try:
                        # Some conditions are absent from both source indices.
                        # A partial pair or disagreement must still fail loudly.
                        if all(name + suffix not in metadata and prefix + suffix not in archive.NameToInfo
                               for suffix in ('grf.txt', 'mkr.txt')):
                            raise InvalidTrial('trial absent from WBDSinfo.csv and WBDSascii.zip')
                        first = archive.getinfo(prefix + 'grf.txt')
                        last = archive.getinfo(prefix + 'mkr.txt')
                        fetch(partial, first.header_offset, last.header_offset + last.compress_size + 256)
                        speed = float(metadata[name + 'mkr.txt'])
                        if not speed > 0 or speed != float(metadata[name + 'grf.txt']):
                            raise ValueError(f'Invalid speed: {name}')
                        clips[name] = capture(archive, prefix, speed)
                    except InvalidTrial as error:
                        clips[name] = {'excluded': str(error)}
                        print(f'Excluded {name}: {error}', file=sys.stderr)
    json.dump(clips, sys.stdout, separators=(',', ':'), allow_nan=False)
    print()


if __name__ == '__main__':
    main()
