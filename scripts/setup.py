"""Prepare XI Studio once and refresh dependencies when lockfiles change."""
from hashlib import sha256
from pathlib import Path
import os
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.cache'
STAMP = CACHE / 'setup-version'
VENV_PYTHON = ROOT / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
NPM = 'npm.cmd' if os.name == 'nt' else 'npm'


def run(*args):
    subprocess.run(args, cwd=ROOT, check=True)


def digest():
    h = sha256(b'xi-setup-v1')
    for path in ('backend/requirements.txt', 'frontend/package-lock.json'):
        h.update((ROOT / path).read_bytes())
    for path in sorted((ROOT / 'frontend/src').rglob('*')):
        if path.is_file():
            h.update(str(path.relative_to(ROOT)).encode())
            h.update(path.read_bytes())
    for path in ('frontend/index.html', 'frontend/vite.config.ts', 'frontend/package.json'):
        h.update((ROOT / path).read_bytes())
    h.update(str(sys.version_info[:2]).encode())
    h.update(subprocess.check_output([NPM, '--version'], cwd=ROOT))
    return h.hexdigest()


def main():
    expected = digest()
    browser_dir = CACHE / 'playwright'
    ready = (
        STAMP.is_file() and STAMP.read_text() == expected
        and (ROOT / 'frontend/node_modules/.bin').is_dir()
        and (ROOT / 'frontend/dist/index.html').is_file()
        and any(browser_dir.glob('ffmpeg-*'))
        and any(browser_dir.glob('chromium_headless_shell-*'))
    )
    if ready:
        print('XI Studio готова к запуску.', flush=True)
        return
    os.environ['npm_config_cache'] = str(CACHE / 'npm')
    os.environ['PLAYWRIGHT_BROWSERS_PATH'] = str(browser_dir)
    run(str(VENV_PYTHON), '-m', 'pip', 'install', '-r', 'backend/requirements.txt')
    run(NPM, '--prefix', 'frontend', 'ci')
    run(NPM, '--prefix', 'frontend', 'run', 'build')
    run(NPM, '--prefix', 'frontend', 'exec', '--', 'playwright', 'install', 'chromium')
    CACHE.mkdir(exist_ok=True)
    STAMP.write_text(expected)


if __name__ == '__main__':
    try:
        main()
    except (OSError, subprocess.CalledProcessError) as error:
        print(f'Не удалось подготовить XI Studio: {error}', file=sys.stderr)
        sys.exit(1)
