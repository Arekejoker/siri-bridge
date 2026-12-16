"""Validate every preset, including packages that are never used in the UI smoke test."""
import json
import re
import yaml

from clients import site_root, CLIENTS
from build_site import DEST, FEATURES, OUT, PROVIDERS, ROOT, KEY_LINKS


def check_site(directory=DEST):
    catalog = json.loads((directory / 'catalog.js').read_text().removeprefix('const catalog = ').removesuffix(';\n'))
    assert site_root(catalog['base'])==catalog['base']
    assert list(catalog['clients'])==list(CLIENTS)
    for invalid in ['http://invalid.example/', 'https://user@test.example/x', 'https://test.example/x?y',
                    'https://test.example/x#frag', 'https://test.example/../a', 'https://test.example:99999/']:
        try:
            site_root(invalid)
        except ValueError:
            continue
        raise AssertionError('Unsafe hosting URL')
    base = OUT.read_bytes()
    assert (directory / 'SiriBridge.stoverride').read_bytes() == base
    assert (directory / 'aoman.jpg').read_bytes() == (ROOT / 'assets/aoman.jpg').read_bytes()
    for path in (ROOT / 'wizard').iterdir():
        assert path.read_bytes() == (directory / path.name).read_bytes()
    template = yaml.safe_load(base)
    assert catalog['version'] == template['version']
    assert set(catalog['providers']) == set(PROVIDERS)
    marker = b'\nscript-providers:\n'
    body = base.split(marker, 1)[1]
    files = set()
    for name, info in catalog['providers'].items():
        assert info['keys'] == KEY_LINKS[name]
        assert info['model'] == PROVIDERS[name]['chat'][0]['value']
        allowed = {'memory', 'compose', 'vision'}
        if name=='custom':
            allowed.remove('vision')
        elif name != 'deepseek':
            allowed.add('pdf')
        if name == 'openai':
            allowed.update(['web','image'])
        if name=='gemini':
            allowed.add('image')
        assert set(info['features']) == allowed
        for mask in range(1 << len(allowed)):
            filename = f'{name}-{mask}.stoverride'
            files.add(filename)
            raw = (directory / 'packs' / filename).read_bytes()
            head, scripts = raw.split(marker, 1)
            assert scripts == body
            assert head.startswith(b'# MIT License')
            # Parse the full override, not a reconstructed header.
            obj = yaml.load(raw, Loader=getattr(yaml, 'CSafeLoader', yaml.SafeLoader))
            assert obj['version'] == catalog['version']
            assert obj['http']['mitm'] == template['http']['mitm']
            assert obj['tiles'] == template['tiles']
            page = 'https://siribridge.invalid/'
            assert obj['openUrl'] == obj['homepage'] == obj['tiles'][0]['url'] == page
            address = obj['arguments']['setupAddress']
            assert address == template['arguments']['setupAddress']
            hint = address['description']
            assert address['type'] == 'input' and '长按复制' in address['title']
            assert page in obj['desc'].splitlines() and address['default'] == page
            assert obj['tiles'][0]['title'] in hint and '首页' in hint
            selected = {f for i,f in enumerate(info['features']) if mask & (1 << i)}
            visible = [k for k in template['arguments'] if k=='chatRoute' or k[:-5] in allowed]
            assert list(obj['arguments']) == ['setupAddress', *visible]
            fields = {k: obj['arguments'][k] for k in visible}
            assert all(spec['type']=='select' and spec['options'] for spec in fields.values())
            arg = obj['http']['script'][0]['argument']
            assert obj['http']['script'][2]['argument']==arg
            assert re.findall(r'\$\{args\.(\w+)\|json\}', arg) == visible
            opts = json.loads(re.sub(r'\$\{args\.(\w+)\|json\}',
                              lambda m:json.dumps(obj['arguments'][m[1]]['default']),arg))
            assert not any(k.lower().endswith('key') for k in opts)
            assert opts['guided'] and opts['guidedProvider']==name and opts['profile']==f'{name}-{mask}'
            assert opts['chatRoute']==name+'/'+info['model']
            assert 'setupAddress' not in opts
            for k, spec in fields.items():
                values = [o['value'] for o in spec['options']]
                assert spec['default'] in values and 'off' in values
                assert all('/' not in v or v.startswith(name+'/') for v in values)
            assert {f for f in FEATURES if opts[f+'Route']!='off'} == selected
            for f in selected:
                value = opts[f+'Route']
                if f in ('web', 'image'):
                    assert value.startswith(name+'/')
                else:
                    assert value == ('last4' if f=='memory' else 'inherit')
    assert {p.name for p in (directory / 'packs').iterdir()} == files
    assert {p.name for p in directory.iterdir()} == {'packs','aoman.jpg','catalog.js','index.html',
                                                     'style.css','app.js','install.html','install.js','SiriBridge.stoverride',
                                                     'clients','clients.js','stash.html','address.css','address.js'}
    print(f'Validated {len(files)} keyless presets')


if __name__ == '__main__':
    check_site()
