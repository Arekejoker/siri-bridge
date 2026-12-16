"""Small release guard for the tracked source tree and generated override."""
from pathlib import Path
import hashlib
import re
import subprocess
from urllib.parse import urlparse

import yaml

ROOT = Path(__file__).resolve().parent
FORBIDDEN = re.compile(
    r'(?i)(?:\bsk-[a-z0-9_-]{25,}|\bkey_[a-z0-9_-]{12,}|\bAIza[\w-]{28,}|'
    r'\bgh[pousr]_[\w-]{26,}|-----BEGIN [A-Z ]*PRIVATE KEY|'
    r'\.ts\.net\b|/(?:home|Users)/[^/\s]+/|\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+\b)'
)

def check(files):
    for path in files:
        if path.is_symlink() or path.suffix.lower() in {'.key', '.pem', '.p12', '.zip', '.png'}:
            raise SystemExit(f'Unexpected file: {path.name}')
        if path == ROOT / 'assets/aoman.jpg':
            if hashlib.sha256(path.read_bytes()).hexdigest() != '2050e54069681f2c9b3a626a0f560b9e48d62c3e50545ca297d23550fb25232c':
                raise SystemExit('Unexpected avatar. Review bytes and metadata first.')
            continue
        if FORBIDDEN.search(path.read_text(encoding='utf-8')):
            raise SystemExit(f'Review possible credential or local path in {path.name}')
    raw = (ROOT / 'dist/SiriBridge.stoverride').read_text()
    if not raw.startswith('# MIT License') or 'baby (Yu9191)' not in raw:
        raise SystemExit('Missing attribution')
    package = yaml.safe_load(raw)
    for key, spec in package['arguments'].items():
        if key.lower().endswith('key') and 'default' in spec:
            raise SystemExit('Credential defaults are forbidden')
    hosts = {urlparse(url).hostname for url in re.findall(r'https?://[a-zA-Z0-9.-]+', raw.replace(r'\.', '.'))}
    if hosts != {'siribridge.invalid', 'prod-yabuli.qianwen.com', 'm.qianwen.com', 'api.openai.com',
                 'api.deepseek.com', 'api.anthropic.com', 'generativelanguage.googleapis.com'}:
        raise SystemExit('Review runtime host list')
    print('Release checks passed for', package['version'])

if __name__ == '__main__':
    if (ROOT / '.git').exists():
        names = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0')
        check(ROOT / name for name in names if name)
    else:
        check(path for path in ROOT.rglob('*') if path.is_file())
