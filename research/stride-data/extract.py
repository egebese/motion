"""Rebuild the CC BY 4.0 WBDS subset (attribution and protocol in README.md)."""

import argparse
import csv
import hashlib
import io
import json
from math import isfinite
from statistics import median
import sys
import tempfile
from urllib.request import Request, urlopen
from zipfile import ZipFile


# Figshare 5722711.v6, WBDSascii.zip. Read only the ZIP index and selected
# member spans; ZipFile checks each decompressed member's CRC-32.
ARCHIVE = 'https://ndownloader.figshare.com/files/68194516'
SIZE = 686716664
DIRECTORY = 686211853


def fetch(partial, start, stop):
    span = f'{start}-{stop - 1}'
    request = Request(ARCHIVE, headers={'Range': f'bytes={span}'})
    with urlopen(request, timeout=30) as response:
        if response.status != 206 or response.headers['Content-Range'] != f'bytes {span}/{SIZE}':
            raise ValueError(f'Expected a byte range {span}, not a full download')
        data = response.read(stop - start)
        if len(data) != stop - start:
            raise ValueError(f'Truncated byte range {span}')
        partial.seek(start)
        partial.write(data)


def speeds():
    with urlopen('https://ndownloader.figshare.com/files/68504641', timeout=30) as response:
        data = response.read()
    if hashlib.md5(data).hexdigest() != '35bc5abde86db7cd56532e2605adb138':
        raise ValueError('WBDSinfo.csv checksum mismatch')
    rows = csv.DictReader(io.StringIO(data.decode('utf-8-sig')))
    return {r['FileName']: r['GaitSpeed(m/s)'] for r in rows if 'walkT' in r['FileName']}


def columns(archive, member, names):
    with archive.open(member) as stream:
        rows = csv.reader(io.TextIOWrapper(stream), delimiter='\t')
        header = next(rows)
        indices = [header.index(name) for name in names]
        return [[float(row[i] or 'nan') for i in indices] for row in rows]


def runs(force, index):
    # Half-open force run [a,b) maps to inclusive marker bounds [ceil(a/2),floor((b-1)/2)].
    a = 0
    for b, row in enumerate(force):
        if row[index] < 40:
            if a > 0 and b - a >= 60:
                yield (a + 1) // 2, (b - 1) // 2
            a = b + 1


class MissingFoot(ValueError):
    pass


def contact(side, run, origin, markers, force, roll):
    a, b = run
    i = 1 if side == 'L' else 3
    # Check the belt-to-foot correspondence on Z, never on forward X.
    z = median(force[2 * f][i + 1] for f in range(a, b + 1))
    near = median(markers[f][i + 1] for f in range(a, b + 1))
    far = median(markers[f][5 - i] for f in range(a, b + 1))
    if abs(z - near) >= abs(z - far):
        raise MissingFoot(f'belt assignment: {side} at marker {a}')
    x, secondary = [], []
    for f in range(a, b + 1):
        row = markers[f]
        point = row[i]
        if not (isfinite(point) and point > 0):
            raise MissingFoot(f'{side}.MT1X at marker {f}')
        x.append(round((point - 2000) * 100))  # 0.01 mm units
        if roll:
            heel = row[5 if side == 'L' else 6]
            if not (isfinite(heel) and heel > 0):
                raise MissingFoot(f'{side}.HeelX at marker {f}')
            secondary.append(round((heel - 2000) * 100))
            continue
        pelvis = 0
        for j in range(5, 9):
            p = row[j]
            if not (isfinite(p) and p > 0):
                # Isolated gaps only, in the synthetic reach channel only.
                u, v = markers[f - 1][j], markers[f + 1][j]
                if not (isfinite(u) and u > 0 and isfinite(v) and v > 0):
                    raise ValueError(f'Extended pelvis marker gap at {f}')
                p = (u + v) / 2
            pelvis += p / 4
        secondary.append(round((point - pelvis) * 100))
    return {'start': a - origin, 'x': x, 'heel' if roll else 'reach': secondary}


def extract(archive, prefix, speed, roll):
    force = columns(archive, prefix + 'grf.txt', ['Time', 'Fy1', 'COPz1', 'Fy2', 'COPz2'])
    extra = ['L.HeelX', 'R.HeelX'] if roll else ['L.ASISX', 'R.ASISX', 'L.PSISX', 'R.PSISX']
    markers = columns(archive, prefix + 'mkr.txt', [
        'Time', 'L.MT1X', 'L.MT1Z', 'R.MT1X', 'R.MT1Z', *extra,
    ])
    if len(force) != 2 * len(markers) or any(row[0] != f + 1 for f, row in enumerate(force)):
        raise ValueError('Unexpected force clock')
    if any(abs(row[0] - f / 150) > 0.00051 for f, row in enumerate(markers)):
        raise ValueError('Unexpected marker clock')
    left = [run for run in runs(force, 1) if run[0] >= 750]
    right = list(runs(force, 3))
    if len(left) < 4:
        raise MissingFoot(f'left strike count: {len(left)} after 5 s')
    for k in range(3):
        origin, end = left[k][0], left[k + 1][0]
        between = [run for run in right if origin < run[0] < end]
        if len(between) != 1:
            raise MissingFoot(f'right strike count: {len(between)} between markers {origin} and {end}')
        other = between[0]
        yield {
            'speed': speed, 'origin': origin, 'frames': end - origin,
            'L': contact('L', left[k], origin, markers, force, roll),
            'R': contact('R', other, origin, markers, force, roll),
        }


def trials(first_code):
    roll = first_code != 1
    speed = speeds()
    # Sparse file, removed even on failure. No archive member is unpacked to disk.
    with tempfile.TemporaryFile() as partial:
        fetch(partial, DIRECTORY, SIZE)
        with ZipFile(partial) as archive:
            for code in range(first_code, first_code + 4):
                for condition in (2, 5, 8):
                    trial = f'WBDS{code:02}walkT{condition:02}'
                    prefix = '51subjs/' + trial
                    first = archive.getinfo(prefix + 'grf.txt')
                    last = archive.getinfo(prefix + 'mkr.txt')
                    fetch(partial, first.header_offset, last.header_offset + last.compress_size + 256)
                    nominal = float(speed[trial + 'mkr.txt'])
                    if nominal != float(speed[trial + 'grf.txt']):
                        raise ValueError(f'Speed mismatch for {trial}')
                    # Keep or exclude all three strides together, never a partial trial.
                    try:
                        clips = list(extract(archive, prefix, nominal, roll))
                    except MissingFoot as error:
                        if not roll:
                            raise
                        print(f'Excluded {trial}: invalid {error}', file=sys.stderr)
                        continue
                    yield from clips


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    cohort = parser.add_mutually_exclusive_group()
    cohort.add_argument('--roll', dest='first', action='store_const', const=5, help='heel and MT1, codes 05–08')
    cohort.add_argument('--replica', dest='first', action='store_const', const=9, help='heel and MT1, codes 09–12')
    cohort.add_argument('--tempo', dest='first', action='store_const', const=13, help='heel and MT1, codes 13–16')
    args = parser.parse_args()
    json.dump(list(trials(args.first or 1)), sys.stdout, separators=(',', ':'), allow_nan=False)
    print()
