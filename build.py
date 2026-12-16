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
    'SiriBridgeSettings': 'storage providers usage catalog settings',
}

def source(name):
    return (ROOT / 'src' / name).read_text(encoding='utf-8').strip()

def model_fields():
    fields = yaml.safe_load(source('form.yaml'))['arguments']
    return {k: v for k, v in fields.items() if k.endswith('Route') and k != 'memoryRoute'}

def build():
    metadata = yaml.safe_load(source('form.yaml'))
    catalog = metadata.pop('catalog')
    defaults = {k: v['chat'][0]['value'] for k, v in catalog.items()}
    fields = metadata['arguments']
    for name, spec in fields.items():
        if name.endswith('Route'):
            options = spec['options'] = [dict(value='off', label='关闭')]
            if name == 'memoryRoute':
                options.extend(dict(value=f'last{n}', label=f'最近 {n} 轮') for n in (1, 2, 4))
                continue
            if name in ('visionRoute', 'composeRoute', 'pdfRoute'):
                options.append(dict(value='inherit', label='跟随默认模型'))
            for service, group in catalog.items():
                if service == 'custom' and name not in ('chatRoute', 'composeRoute'):
                    continue
                if name == 'webRoute' and service != 'openai' or name == 'pdfRoute' and service == 'deepseek':
                    continue
                for model in group.get('image' if name == 'imageRoute' else 'chat', []):
                    if name == 'visionRoute' and model['value'].startswith('deepseek-v4-pro'):
                        continue
                    label = model['label']
                    if not label.startswith(group['name']):
                        label = group['name'] + ' · ' + label
                    options.append(dict(value=service + '/' + model['value'], label=label))
        if name.lower().endswith('key') and 'default' in spec:
            raise ValueError('Never set a credential default')
    # Only the native parameter sheet needs directions to the local page.
    models = {k: v for k, v in fields.items() if k.endswith('Route')}
    # Stash's static sheet cannot know the user's live catalog. Only expose non-model inputs.
    routes = {k: fields.pop(k)['default'] for k in model_fields()}
    metadata['homepage'] = metadata['openUrl']
    # Display only. Never interpolate an editable address into script arguments.
    metadata['arguments'] = {
        'setupAddress': dict(type='input', title='勿填密钥 · 设置网址长按复制',
                             default=metadata['openUrl'],
                             description='启用后回 Stash 首页，向下滚动，点「SiriBridge · 配置 API Key ↗」卡片。找不到？用 Safari 打开上方网址，选服务商后粘贴 API Key。密钥保存在本机，不上传给作者。'),
        **fields,
    }
    form = yaml.safe_dump(metadata, sort_keys=False, allow_unicode=True, width=500).strip()
    pairs = [json.dumps(k) + ':' + json.dumps(v) for k, v in routes.items()]
    pairs += ['"' + name + '":${args.' + name + '|json}' for name in fields]
    rules = source('rules.yaml').replace('__ARGS__', "'{" + ','.join(pairs) + "}'")
    license_text = (ROOT / 'LICENSE').read_text(encoding='utf-8').strip()
    parts = [indent(license_text, '# '), form, '', rules]
    for name, files in SCRIPTS.items():
        code = '\n'.join(source(file + '.js') for file in files.split())
        code = code.replace('__BRIDGE_VERSION__', metadata['version'])
        code = code.replace('__DEFAULTS__', json.dumps(defaults))
        if name == 'SiriBridgeSettings':
            code = code.replace('__MODELS__', json.dumps(models, ensure_ascii=False))
            html = (source('settings.html').replace('__PANEL_CSS__', source('panel.css'))
                    .replace('__PANEL_JS__', source('panel.js'))
                    .replace('__BRIDGE_VERSION__', metadata['version']))
            for widget in ('address', 'progress'):
                for ext in ('css', 'js'):
                    asset = (ROOT / 'wizard' / (widget + '.' + ext)).read_text(encoding='utf-8')
                    html = html.replace(f'__{widget.upper()}_{ext.upper()}__', asset)
            code = code.replace('__PAGE__', json.dumps(html, ensure_ascii=False))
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
