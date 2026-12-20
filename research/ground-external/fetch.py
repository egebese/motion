"""Fetch missing originals on explicit request; otherwise verify the external cache offline."""

import argparse
import csv
import hashlib
import json
import os
import sys
import tempfile
import urllib.request
import zipfile
from contextlib import ExitStack
from pathlib import Path

import acquisition as acq

HERE = Path(__file__).resolve().parent


def cache_path():
    root = Path(os.environ.get('GROUND_EXTERNAL_CACHE', ''))
    if not root.is_absolute():
        raise ValueError('Set GROUND_EXTERNAL_CACHE to an absolute directory outside the checkout')
    root = root.resolve()
    if root.is_relative_to(HERE.parents[1]):
        raise ValueError('The cache must be outside the checkout')
    return root


def destination(root, row):
    path = root / row['path']
    if not path.resolve().is_relative_to(root) or path.is_symlink():
        raise ValueError(f'Unsafe cache path: {path}')
    return path


def verify(stream, row, output=None):
    h = hashlib.sha256()
    n = 0
    while block := stream.read(1024 * 1024):
        n += len(block)
        if n > row['bytes']:
            raise ValueError(f"Oversize input: {row['path']}")
        h.update(block)
        if output is not None:
            output.write(block)
    if n != row['bytes'] or h.hexdigest() != row['sha256']:
        raise ValueError(f"Length or SHA-256 mismatch: {row['path']}")


def acquire(root, row, download, archive=None):
    path = destination(root, row)
    if path.exists() or not download:
        with path.open('rb') as stream:
            verify(stream, row)
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    if archive is None:
        print(f"Fetching {row['url']}", file=sys.stderr)
        stream = urllib.request.urlopen(row['url'], timeout=120)
    else:
        stream = archive.open(row['member'])
    with stream, tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            verify(stream, row, out)
            out.close()
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)
    return path


def audit(root, archive, manifest, development, sources):
    """Cross-check the manifest's metadata with the publisher files, not generated poses."""
    models = []
    numbers = (1,) if development else range(2, 66)
    for number, row in zip(numbers, manifest['models'], strict=True):
        prefix = sources['polygonal-mind']['baseUrl'] + f'/100Avatars_{number:03}/100Avatars_{number:03}_'
        if not row['url'].startswith(prefix) or not row['url'].endswith('.vrm'):
            raise ValueError(f'Unexpected avatar source: {row["url"]}')
        models.append(acq.model(destination(root, row).read_bytes(), row['url'], number))
    raw = archive.read('100STYLE/Frame_Cuts.csv')
    if acq.digest(raw) != sources['100style']['frameCutsSha256']:
        raise ValueError('Unexpected frame cuts')
    if acq.digest(archive.read('100STYLE/Dataset_List.csv')) != sources['100style']['datasetListSha256']:
        raise ValueError('Unexpected style annotations')
    clips = []
    for cut in sorted(csv.DictReader(raw.decode().splitlines()), key=lambda r: r['STYLE_NAME']):
        style = cut['STYLE_NAME']
        if (style == 'Neutral') != development:
            continue
        for movement in acq.MOVEMENTS:
            member = f'100STYLE/{style}/{style}_{movement}.bvh'
            clips.append(acq.clip(archive.read(member), cut, movement))
    if acq.inventory(manifest['sourcesSha256'], models, clips) != manifest:
        raise ValueError('Publisher metadata or identity check failed')


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--download', action='store_true', help='fetch only missing inputs')
    parser.add_argument('--development', action='store_true', help='verify the separate development split only')
    parser.add_argument('--audit', action='store_true', help='also rederive metadata from the original ZIP and GLBs')
    args = parser.parse_args()
    root = cache_path()
    sources_data = (HERE / 'sources.json').read_bytes()
    sources = json.loads(sources_data)
    name = 'inputs-development.json' if args.development else 'inputs.json'
    manifest = json.loads((HERE / name).read_bytes())
    models, clips = manifest['models'], manifest['clips']
    if acq.inventory(acq.digest(sources_data), models, clips) != manifest:
        raise ValueError('Manifest version or source list mismatch')
    if (len(models), len(clips)) != ((1, 7) if args.development else (64, 693)):
        raise ValueError('Unexpected split size')
    with ExitStack() as stack:
        archive = None
        if args.audit or (args.download and any(not destination(root, row).exists() for row in clips)):
            path = acquire(root, sources['100style']['archive'], args.download)
            archive = stack.enter_context(zipfile.ZipFile(path))
        for row in models:
            acquire(root, row, args.download)
        for row in clips:
            acquire(root, row, args.download, archive)
        if args.audit:
            audit(root, archive, manifest, args.development, sources)
    gaits = sum(row['category'] == 'gait' for row in clips)
    print(f'{name}: verified models={len(models)}, gaits={gaits}, controls={len(clips) - gaits}')


if __name__ == '__main__':
    try:
        run()
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        sys.exit(f'Acquisition failed: {exc}')
