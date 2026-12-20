"""Install the source plugin with explicitly trusted native binaries. Never loads code."""

import argparse
import hashlib
from pathlib import Path
import shutil
import tempfile


HERE = Path(__file__).resolve().parent
LIBRARIES = {
    'Mac': 'libmotion_ground.dylib',
    'Win64': 'motion_ground.dll',
    'Linux': 'libmotion_ground.so',
}


def matches_target(path, target):
    # Reject common build mixups before UBT or the editor sees the file.
    with path.open('rb') as stream:
        header = stream.read(64)
        if target == 'Mac':  # thin little-endian Mach-O, ARM64, MH_DYLIB
            return (header[:8] == b'\xcf\xfa\xed\xfe\x0c\x00\x00\x01'
                    and header[12:16] == b'\x06\x00\x00\x00')
        if target == 'Linux':  # ELF64, little endian, ET_DYN, EM_X86_64
            return header[:6] == b'\x7fELF\x02\x01' and header[16:20] == b'\x03\x00\x3e\x00'
        if len(header) != 64 or header[:2] != b'MZ':
            return False
        stream.seek(int.from_bytes(header[60:64], 'little'))
        pe = stream.read(24)
        return len(pe) == 24 and pe[:6] == b'PE\x00\x00\x64\x86' and pe[23] & 0x20  # AMD64 DLL


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plugins', type=Path, help='destination project Plugins directory')
    for target, name in LIBRARIES.items():
        parser.add_argument('--' + target.lower(), dest=target, nargs=2, metavar=('FILE', 'SHA256'),
                            help=f'{name} and its trusted SHA-256 digest')
    args = parser.parse_args()
    if not any(getattr(args, target) for target in LIBRARIES):
        parser.error('supply at least one of --mac, --win64 or --linux')
    dest = args.plugins.resolve() / 'MotionGround'
    if dest.exists() or dest.is_symlink():
        parser.error(f'refusing to overwrite {dest}')
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        plugin = Path(tmp) / 'MotionGround'
        source = HERE / 'MotionGround'
        shutil.copytree(source / 'Source' / 'MotionGround', plugin / 'Source' / 'MotionGround')
        shutil.copyfile(source / 'MotionGround.uplugin', plugin / 'MotionGround.uplugin')
        notices = plugin / 'Resources'
        notices.mkdir()
        root = HERE.parents[2]
        shutil.copyfile(root / 'LICENSE', notices / 'LICENSE')
        shutil.copyfile(root / 'ground' / 'THIRD_PARTY.md', notices / 'THIRD_PARTY.md')
        for target, name in LIBRARIES.items():
            spec = getattr(args, target)
            if not spec:
                continue
            path, expected = spec
            native = plugin / 'Source' / 'ThirdParty' / target / name
            native.parent.mkdir(parents=True)
            shutil.copy(path, native)
            with native.open('rb') as stream:
                digest = hashlib.file_digest(stream, 'sha256').hexdigest()
            if digest != expected.lower():
                parser.error(f'SHA-256 mismatch for {path}')
            if not matches_target(native, target):
                parser.error(f'wrong native library format or architecture for {target}: {path}')
            native.with_name(name + '.sha256').write_text(digest + '\n', encoding='ascii')
        plugin.rename(dest)
    print(dest / 'MotionGround.uplugin')


if __name__ == '__main__':
    main()
