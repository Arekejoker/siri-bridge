"""Package the same local handlers for clients that load scripts from HTTPS."""
from hashlib import sha256
import json
import re
from urllib.parse import urlsplit

from build import ROOT, source, model_fields

CLIENTS = {
    'shadowrocket': ('Shadowrocket', 'shadowrocket.sgmodule'),
    'surge': ('Surge', 'surge.sgmodule'),
    'loon': ('Loon', 'loon.plugin'),
    'quantumult': ('Quantumult X', 'quantumult.conf'),
}


def site_root(value):
    # A public, non-secret path. Never embed userinfo, query strings or fragments.
    if not re.fullmatch(r'https://[a-zA-Z0-9.-]+(?::[0-9]+)?(?:/[a-zA-Z0-9_~-][a-zA-Z0-9_.~-]*)*/?', value):
        raise ValueError('Use the HTTPS directory URL without query, credentials or fragment')
    parsed = urlsplit(value)
    if not parsed.hostname or parsed.port == 0:
        raise ValueError('Invalid download host')
    return value.rstrip('/') + '/'


def portable(payload, defaults, quantumult):
    # Keep the original clients' global variables untouched.
    runner = '(function ($argument) {\n' + payload + '\n})(' + json.dumps(defaults, ensure_ascii=False) + ');'
    if quantumult:
        runner = source('quantumult.js').replace('__RUN__', runner)
    license_text = (ROOT / 'LICENSE').read_text().strip()
    return ('/*\n' + license_text + '\n*/\n' + runner + '\n').encode()


def manifest(doc, client, urls):
    name, _ = CLIENTS[client]
    hosts = ', '.join(doc['http']['mitm'])
    lines = ['#!name=SiriBridge · ' + name,
             '#!desc=启用后用 Safari 打开 ' + doc['openUrl'] + ' 配置密钥和模型。测试版，请先用「让千问测试插件」验证。',
             '#!author=' + doc['author'], '#!homepage=' + doc['openUrl'],
             '# ' + doc['version'], '']
    qx = client == 'quantumult'
    lines.append('hostname = ' + hosts if qx else '[Script]')
    for entry in doc['http']['script']:
        tag = entry['name']
        url = urls[tag]
        pattern = entry['match']
        if ',' in pattern:
            raise ValueError('Comma in module pattern')
        if qx:
            if tag == 'SiriBridgeSettings':
                # Body rewrites do not run for a GET with an empty body.
                lines.append(r'^https://siribridge\.invalid/$ url script-echo-response ' + url)
                lines.append(r'^https://siribridge\.invalid/settings$ url script-analyze-echo-response ' + url)
            else:
                mode = 'script-echo-response' if tag == 'SiriBridgePicture' else 'script-request-body'
                lines.append(f'{pattern} url {mode} {url}')
            continue
        params = ['script-path=' + url, 'timeout=' + str(entry['timeout'])]
        if entry.get('require-body'):
            params.extend(['requires-body=true', 'max-size=' + str(entry['max-size'])])
        if entry.get('binary-mode'):
            params.append('binary-body-mode=true')
        if client == 'loon':
            lines.append('http-request ' + pattern + ' ' + ', '.join(params + ['tag=' + tag]))
        else:
            lines.append(tag + ' = type=http-request, pattern=' + pattern + ', ' + ', '.join(params))
    if not qx:
        lines.extend(['', '[MITM]', 'hostname = ' + ('' if client=='loon' else '%APPEND% ') + hosts])
    return '\n'.join(lines) + '\n'


def build_clients(doc, dest, base):
    folder = dest / 'clients'
    folder.mkdir(exist_ok=True)
    defaults = {k:v.get('default','') for k,v in doc['arguments'].items() if k != 'setupAddress'}
    defaults.update({k: spec['default'] for k, spec in model_fields().items()})
    defaults['portable'] = True
    result = {}
    scripts = {}
    for client, (name, filename) in CLIENTS.items():
        qx = client == 'quantumult'
        if qx not in scripts:
            urls = scripts[qx] = {}
            for entry in doc['http']['script']:
                tag = entry['name']
                code = portable(doc['script-providers'][tag]['payload'], defaults, qx)
                path = tag + '-' + sha256(code).hexdigest()[:16] + '.js'
                (folder / path).write_bytes(code)
                urls[tag] = base + 'clients/' + path
        (folder / filename).write_text(manifest(doc,client,scripts[qx]))
        result[client] = dict(name=name, file='clients/'+filename)
    return result
