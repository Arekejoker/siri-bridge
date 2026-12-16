"""Validate every preset, including packages that are never used in the UI smoke test."""
import json
import re
import yaml

from build_site import DEST, FEATURES, OUT, PROVIDERS, ROOT


def check_site(directory=DEST):
    catalog = json.loads((directory / 'catalog.js').read_text().removeprefix('const catalog = ').removesuffix(';\n'))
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
        key, model, url = PROVIDERS[name]
        assert info['keys'] == url
        assert info['model'] == template['arguments'][model]['default']
        allowed = {'memory', 'compose', 'vision'}
        if name != 'deepseek':
            allowed.add('pdf')
        if name == 'openai':
            allowed.update(['web','image'])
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
            assert list(obj['arguments']) == [key]
            spec = obj['arguments'][key]
            assert spec['type'] == 'input' and spec['required'] is True and 'default' not in spec
            arg = obj['http']['script'][0]['argument']
            assert re.findall(r'\$\{args\.(\w+)\|json\}', arg) == [key]
            mock = 'example-"quoted"'
            opts = json.loads(re.sub(r'\$\{args\.\w+\|json\}', lambda _: json.dumps(mock), arg))
            assert {k:v for k,v in opts.items() if k.lower().endswith('key')} == {key:mock}
            assert opts['guided'] and opts['chat'] and opts['provider'] == name
            assert opts[model] == info['model']
            assert opts['writingProvider'] == opts['mediaProvider'] == 'inherit'
            expected = {feature for i,feature in enumerate(info['features']) if mask & (1 << i)}
            assert {f for f in FEATURES if opts[f]} == expected
    assert {p.name for p in (directory / 'packs').iterdir()} == files
    assert {p.name for p in directory.iterdir()} == {'packs','aoman.jpg','catalog.js','index.html',
                                                     'style.css','app.js','SiriBridge.stoverride'}
    print(f'Validated {len(files)} one-key presets')


if __name__ == '__main__':
    check_site()
