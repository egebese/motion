"""Regenerate GroundCompare in a separate directory or verify the shipped assets."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
PROJECT = 'GroundCompare.uproject'
EDITOR = '/Users/Shared/Epic Games/UE_5.9/Engine/Binaries/Mac/UnrealEditor-Cmd'


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, help='Create this NEW project folder. Omit to verify a temporary copy.')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='gc-', dir=os.environ.get('TMPDIR', HERE)) as work:
        path = Path(work).resolve()
        target = args.out.resolve() if args.out else path / 'check'
        target.mkdir(parents=True)
        (target / 'DerivedDataCache').mkdir()
        (target / 'Saved').mkdir()
        shutil.copyfile(HERE / PROJECT, target / PROJECT)
        shutil.copytree(HERE / 'Config', target / 'Config')
        if args.out:
            (target / 'Content').mkdir()
        else:
            shutil.copytree(HERE / 'Content', target / 'Content')
        report = path / 'result.json'
        for stage in (['author', 'reload'] if args.out else ['reload']):
            env = dict(os.environ, COMPARE_STAGE=stage, TMPDIR=str(path)+os.sep, MG_REPORT=str(report))
            env.pop('MG_STAGE', None)
            subprocess.run([os.environ.get('UE_EDITOR', EDITOR), str(target / PROJECT),
                            '-run=pythonscript', '-script='+str(HERE / 'compare.py'),
                            '-unattended', '-nullrhi', '-nosound', '-nop4', '-nosplash', '-NoTrace',
                            '-NoLiveCoding', '-NoShaderCompile', '-corelimit=2', '-corelimitphysical=2',
                            '-DDC=MotionTransfer', '-UserDir='+str(target / 'Saved/User')],
                           cwd=target, env=env, check=True)
        print(json.dumps(json.loads(report.read_text()), indent=2))
        if args.out:
            shutil.copyfile(report, target / 'result.json')


if __name__ == '__main__':
    run()
