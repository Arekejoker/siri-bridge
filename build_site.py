"""Build a static installer. No user input, credentials, CDN or server code."""
import argparse
import json
from clients import build_clients, site_root
from shutil import copyfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import yaml

from build import ROOT, OUT, build, source, model_fields

DEST = ROOT / 'out' / 'install'
# Adding a choice here generates both its dropdown and the corresponding presets.
FEATURES = ('memory', 'compose', 'vision', 'pdf', 'web', 'image')
PROVIDERS = yaml.safe_load(source('form.yaml'))['catalog']
MODEL_FIELDS = model_fields()
KEY_LINKS = {
    'custom': None,
    'openai': 'https://platform.openai.com/api-keys',
    'deepseek': 'https://platform.deepseek.com/api_keys',
    'claude': 'https://platform.claude.com/settings/keys',
    'gemini': 'https://aistudio.google.com/apikey',
}


def features_for(provider):
    if provider == 'custom':
        return ['memory', 'compose']
    return [f for f in FEATURES if (provider == 'openai' or f != 'web')
            and ('image' in PROVIDERS[provider] or f != 'image')
            and (provider != 'deepseek' or f != 'pdf')]


def preset(doc, service, label, selected):
    fields = {**doc['arguments'], **MODEL_FIELDS}
    features = features_for(service)
    memory = dict(fields['memoryRoute'], default='last4' if 'memory' in selected else 'off')
    visible = {'memoryRoute': memory}
    settings = {k: v.get('default', '') for k, v in fields.items() if k not in visible and k != 'setupAddress'}
    for task in ['chat', *selected]:
        if task == 'memory':
            continue
        if task in ('compose', 'vision', 'pdf'):
            settings[task+'Route'] = 'inherit'
        else:
            group = 'image' if task == 'image' else 'chat'
            settings[task+'Route'] = service + '/' + PROVIDERS[service][group][0]['value']
    settings.update(guided=True, guidedProvider=service, profile=service+'-'+str(sum(
        1 << i for i, f in enumerate(features) if f in selected)))
    args = json.dumps(settings, ensure_ascii=False, separators=(',', ':'))[:-1]
    args += ''.join(',"' + k + '":${args.' + k + '|json}' for k in visible) + '}'
    summary = '、'.join(['文字问答'] + [fields[k+'Route']['title'].split('（')[0] for k in selected])
    header = {
        'name': 'SiriBridge · ' + label + ' 简明版',
        'desc': doc['desc'] + '预设功能为' + summary + '。',
        'homepage': doc['homepage'],
        'openUrl': doc['openUrl'],
        'author': doc['author'], 'category': doc['category'], 'version': doc['version'],
        'arguments-version': 1,
        'arguments': {'setupAddress': fields['setupAddress'], **visible},
        'http': {**doc['http'], 'script': [
            {**item, 'argument': args} if 'argument' in item else item
            for item in doc['http']['script']]},
        'tiles': doc['tiles']
    }
    return yaml.safe_dump(header, allow_unicode=True, sort_keys=False, width=100000)


def build_guide(dest, override):
    """Ship only reviewed public files. Keep private hosting URLs out of the guide."""
    skill = ROOT / 'skills' / 'siribridge-setup'
    text = (skill / 'SKILL.md').read_text(encoding='utf-8')
    _, marker, prompt = text.partition('\n## 逐步引导\n')
    if not marker or not prompt.strip():
        raise ValueError('Missing SiriBridge setup guide')
    files = {
        'SKILL.md': text.encode(),
        'agents/openai.yaml': (skill / 'agents/openai.yaml').read_bytes(),
        'assets/SiriBridge.stoverride': override,
        'LICENSE': (ROOT / 'LICENSE').read_bytes(),
    }
    with ZipFile(dest / 'siribridge-setup.zip', 'w') as archive:
        for name, data in files.items():
            archive.writestr(ZipInfo('siribridge-setup/' + name), data, compress_type=ZIP_DEFLATED)
    return prompt.strip()


def build_site(dest=DEST, base_url='https://install.example/test/'):
    base = site_root(base_url)
    source = build()
    if not OUT.exists() or OUT.read_bytes() != source:
        raise SystemExit('Run python3 build.py first')
    doc = yaml.safe_load(source)
    # Reuse the exact, already-tested inline JavaScript and the original license.
    license_text, _, rest = source.partition(b'\nname:')
    _, marker, scripts = rest.partition(b'\nscript-providers:\n')
    if not marker or not rest:
        raise ValueError('Unexpected override format')
    dest.mkdir(exist_ok=True, parents=True)
    packs = dest / 'packs'
    packs.mkdir(exist_ok=True)
    catalog = {}
    for service, group in PROVIDERS.items():
        label = group['name']
        features = features_for(service)
        catalog[service] = dict(label=label, model=group['chat'][0]['value'],
                                image=group.get('image', [{}])[0].get('label'),
                                keys=KEY_LINKS[service], features=features)
        for mask in range(1 << len(features)):
            selected = [f for bit, f in enumerate(features) if mask & (1 << bit)]
            body = preset(doc, service, label, selected)
            path = packs / f'{service}-{mask}.stoverride'
            path.write_bytes(license_text + b'\n' + body.encode() + marker + scripts)
    if set(catalog) != set(PROVIDERS):
        raise ValueError('Provider list mismatch')
    copyfile(OUT, dest / 'SiriBridge.stoverride')
    copyfile(ROOT / 'assets/aoman.jpg', dest / 'aoman.jpg')
    for path in (ROOT / 'wizard').iterdir():
        if path.suffix in ('.html', '.js', '.css'):
            copyfile(path, dest / path.name)
    clients = build_clients(doc, dest, base)
    info = dict(version=doc['version'], providers=catalog, clients=clients, base=base,
                guide=build_guide(dest, source))
    (dest / 'catalog.js').write_text('const catalog = ' + json.dumps(info, ensure_ascii=False) + ';\n')
    print(f"Built {sum(1 << len(p['features']) for p in catalog.values())} presets in {dest}")


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--base-url', default='https://install.example/test/',
                        help='HTTPS directory hosting the client scripts. Default is for offline tests.')
    build_site(base_url=parser.parse_args().base_url)
