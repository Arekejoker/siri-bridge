"""Build a static installer. No user input, credentials, CDN or server code."""
import json
from shutil import copyfile

import yaml

from build import ROOT, OUT, build

DEST = ROOT / 'out' / 'install'
# Adding a choice here generates both its switch and the corresponding presets.
FEATURES = ('memory', 'compose', 'vision', 'pdf', 'web', 'image')
PROVIDERS = {
    'openai': ('imageModel', 'model', 'https://platform.openai.com/api-keys'),
    'deepseek': (None, 'deepseekModel', 'https://platform.deepseek.com/api_keys'),
    'claude': (None, 'claudeModel', 'https://platform.claude.com/settings/keys'),
    'gemini': ('geminiImageModel', 'geminiModel', 'https://aistudio.google.com/apikey'),
}


def features_for(provider):
    return [f for f in FEATURES if (provider == 'openai' or f != 'web')
            and (PROVIDERS[provider][0] or f != 'image')
            and (provider != 'deepseek' or f != 'pdf')]


def preset(doc, service, label, selected):
    fields = doc['arguments']
    image, model, _ = PROVIDERS[service]
    visible = [model] + ([image] if 'image' in selected and image else [])
    settings = {k: v.get('default', '') for k, v in fields.items() if k not in visible}
    settings.update(provider=service, guided=True, imageProvider=service if image else 'openai')
    settings.update({name: name in selected for name in FEATURES})
    args = json.dumps(settings, ensure_ascii=False, separators=(',', ':'))[:-1]
    args += ''.join(',"' + k + '":${args.' + k + '|json}' for k in visible) + '}'
    summary = '、'.join(['文字问答'] + [fields[k]['title'].split('（')[0] for k in selected])
    header = {
        'name': 'SiriBridge · ' + label + ' 简明版',
        'desc': f"{summary}。启用后在 Safari 打开 https://siribridge.invalid/ 保存密钥，刷新模型。API 单独计费。",
        'openUrl': doc['openUrl'],
        'author': doc['author'], 'category': doc['category'], 'version': doc['version'],
        'arguments-version': 1,
        'arguments': {k: fields[k] for k in visible},
        'http': {**doc['http'], 'script': [
            {**item, 'argument': args} if 'argument' in item else item
            for item in doc['http']['script']]},
        'tiles': doc['tiles']
    }
    return yaml.safe_dump(header, allow_unicode=True, sort_keys=False, width=100000)


def build_site(dest=DEST):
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
    for option in doc['arguments']['provider']['options']:
        service, label = option['value'], option['label']
        _, model, link = PROVIDERS[service]
        features = features_for(service)
        catalog[service] = dict(label=label, model=doc['arguments'][model]['default'],
                                keys=link, features=features)
        for mask in range(1 << len(features)):
            selected = [f for bit, f in enumerate(features) if mask & (1 << bit)]
            body = preset(doc, service, label, selected)
            path = packs / f'{service}-{mask}.stoverride'
            path.write_bytes(license_text + b'\n' + body.encode() + marker + scripts)
    if set(catalog) != set(PROVIDERS):
        raise ValueError('Provider list mismatch')
    copyfile(OUT, dest / 'SiriBridge.stoverride')
    copyfile(ROOT / 'assets/aoman.jpg', dest / 'aoman.jpg')
    for name in ('index.html', 'style.css', 'app.js'):
        copyfile(ROOT / 'wizard' / name, dest / name)
    info = dict(version=doc['version'], providers=catalog)
    (dest / 'catalog.js').write_text('const catalog = ' + json.dumps(info, ensure_ascii=False) + ';\n')
    print(f"Built {sum(1 << len(p['features']) for p in catalog.values())} presets in {dest}")


if __name__ == '__main__':
    build_site()
