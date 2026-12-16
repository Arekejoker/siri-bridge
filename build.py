"""Produce a self-contained Stash override. No network, environment or secret inputs."""
import argparse
import json
import base64
from pathlib import Path
from textwrap import indent

import yaml

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'dist/SiriBridge.stoverride'
SCRIPTS = {
    'SiriBridgeRequest': 'frames sample extras compose bytes storage usage images input providers controls main',
    'SiriBridgePicture': 'sample bytes storage picture',
    'SiriBridgeStatus': 'providers storage usage tile',
    'SiriBridgeSettings': 'storage providers catalog settings',
}

def source(name):
    return (ROOT / 'src' / name).read_text(encoding='utf-8').strip()

def build():
    form = source('form.yaml')
    metadata = yaml.safe_load(form)
    fields = metadata['arguments']
    for name, spec in fields.items():
        if name.lower().endswith('key') and 'default' in spec:
            raise ValueError('Never set a credential default')
    pairs = ['"' + name + '":${args.' + name + '|json}' for name in fields]
    rules = source('rules.yaml').replace('__ARGS__', "'{" + ','.join(pairs) + "}'")
    license_text = (ROOT / 'LICENSE').read_text(encoding='utf-8').strip()
    parts = [indent(license_text, '# '), form, '', rules]
    for name, files in SCRIPTS.items():
        code = '\n'.join(source(file + '.js') for file in files.split())
        code = code.replace('__BRIDGE_VERSION__', metadata['version'])
        if name == 'SiriBridgeSettings':
            models = {k: v['options'] for k, v in fields.items() if k.lower().endswith('model')}
            code = code.replace('__MODELS__', json.dumps(models, ensure_ascii=False))
            code = code.replace('__PAGE__', json.dumps(source('settings.html'), ensure_ascii=False))
        if name == 'SiriBridgePicture':
            avatar = (ROOT / 'assets/aoman.jpg').read_bytes()
            code = code.replace('__AUTHOR_JPG__', base64.b64encode(avatar).decode('ascii'))
        block = '(function () {\n"use strict";\n' + code + '\n})();'
        parts.extend(['  ' + name + ':', '    payload: |', indent(block, '      ')])
    output = '\n'.join(parts) + '\n'
    doc = yaml.safe_load(output)
    entries = doc['http']['script'] + doc['tiles']
    if set(doc['script-providers']) != {entry['name'] for entry in entries}:
        raise ValueError('Unmatched script provider')
    return output.encode('utf-8')

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    options = parser.parse_args()
    output = build()
    if options.check:
        if not OUT.exists() or OUT.read_bytes() != output:
            raise SystemExit('Rebuild with python3 build.py')
    else:
        OUT.parent.mkdir(exist_ok=True)
        OUT.write_bytes(output)
