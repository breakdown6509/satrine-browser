#!/usr/bin/env python3
"""Rebuild the clean mock-run zip: dist/Satrine-Browser-<version>.zip (version from package.json).

The zip holds only two top-level files:
  Install Satrine.exe  - a copy of dist/Install Satrine.exe
  README.txt           - docs/MOCK_RUN_README.txt with Windows (CRLF) line endings

Usage:
  python scripts/make-clean-zip.py

Run it after "npm run dist" made a new installer. It needs only the Python standard library.
Both entries get the same fixed timestamp, so the same installer and README make the same zip
bytes on this computer with the same Python version (the SHA-256 is printed after each run).
"""
import hashlib
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXE = ROOT / 'dist' / 'Install Satrine.exe'
README_SRC = ROOT / 'docs' / 'MOCK_RUN_README.txt'
VERSION = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
OUT = ROOT / 'dist' / f'Satrine-Browser-{VERSION}.zip'
ENTRIES = ['Install Satrine.exe', 'README.txt']
STAMP = (2026, 12, 22, 0, 0, 0)
CHUNK = 1024 * 1024


def fail(message):
    print('ERROR: ' + message)
    sys.exit(1)


def sha256_of(path):
    digest = hashlib.sha256()
    with path.open('rb') as f:
        while True:
            chunk = f.read(CHUNK)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def main():
    if not EXE.is_file():
        fail(f'{EXE} not found. Run "npm run dist" first.')
    if not README_SRC.is_file():
        fail(f'{README_SRC} not found.')

    readme = README_SRC.read_bytes().replace(b'\r\n', b'\n').replace(b'\r', b'\n').replace(b'\n', b'\r\n')
    if not readme.strip():
        fail('docs/MOCK_RUN_README.txt is empty.')
    first_line = readme.split(b'\n', 1)[0].decode('utf-8', 'replace').strip()
    if f'Satrine Browser {VERSION} -' not in first_line:
        fail(f'docs/MOCK_RUN_README.txt starts with "{first_line}"; update it to name Satrine Browser {VERSION} before building the clean zip.')
    crlf = readme.count(b'\r\n')
    bare_lf = readme.count(b'\n') - crlf
    bare_cr = readme.count(b'\r') - crlf
    if bare_lf or bare_cr:
        fail(f'docs/MOCK_RUN_README.txt has line ends that are not CRLF (LF={bare_lf}, CR={bare_cr}).')
    exe_size = EXE.stat().st_size

    tmp = OUT.with_name(OUT.name + '.tmp')
    try:
        try:
            with zipfile.ZipFile(tmp, 'w') as zf:
                # Installer: streamed in 1 MB chunks so the whole file is never held in memory.
                zi = zipfile.ZipInfo('Install Satrine.exe', date_time=STAMP)
                zi.compress_type = zipfile.ZIP_DEFLATED
                zi.external_attr = 0o644 << 16
                with EXE.open('rb') as src, zf.open(zi, 'w') as dst:
                    while True:
                        chunk = src.read(CHUNK)
                        if not chunk:
                            break
                        dst.write(chunk)
                # README: small text file, best compression.
                zi2 = zipfile.ZipInfo('README.txt', date_time=STAMP)
                zi2.compress_type = zipfile.ZIP_DEFLATED
                zi2.external_attr = 0o644 << 16
                zf.writestr(zi2, readme, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        except OSError as err:
            fail(f'cannot write the zip in {OUT.parent}: {err}')

        # Check the new zip (still under its temporary name) before it replaces the old one.
        try:
            with zipfile.ZipFile(tmp) as zf:
                names = zf.namelist()
                bad = zf.testzip()
                infos = {i.filename: i for i in zf.infolist()}
                back = zf.read('README.txt') if 'README.txt' in names else b''
        except (OSError, zipfile.BadZipFile) as err:
            fail(f'the new zip could not be read back: {err}')
        if names != ENTRIES:
            fail('entries are ' + repr(names) + ', expected ' + repr(ENTRIES))
        if bad is not None:
            fail('zip entry failed its CRC check: ' + bad)
        if back != readme:
            fail('README.txt inside the zip differs from docs/MOCK_RUN_README.txt')
        if infos['Install Satrine.exe'].file_size != exe_size or EXE.stat().st_size != exe_size:
            fail('dist/Install Satrine.exe changed while the zip was made. Close the build and run this script again.')

        try:
            tmp.replace(OUT)
        except OSError as err:
            fail(f'cannot replace {OUT}: {err}. Close any program that has the zip open and try again.')
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass

    zip_size = OUT.stat().st_size
    exe_in_zip = infos['Install Satrine.exe'].compress_size
    print('Clean mock-run zip: ' + str(OUT))
    print(f'  Install Satrine.exe  {exe_size:,} bytes -> {exe_in_zip:,} bytes in zip')
    print(f'  README.txt           {len(readme):,} bytes, {crlf} CRLF line ends, no bare LF ({infos["README.txt"].compress_size:,} bytes in zip)')
    print(f'  Zip size: {zip_size:,} bytes')
    print('  SHA-256:  ' + sha256_of(OUT))
    print('Checks passed: only the two top-level files, CRC test clean, README line endings CRLF.')


if __name__ == '__main__':
    main()
