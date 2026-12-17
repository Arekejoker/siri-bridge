from pathlib import Path
import json
from urllib.parse import urlsplit,parse_qs
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent / 'out' / 'install'
catalog=json.loads((root/'catalog.js').read_text().removeprefix('const catalog = ').removesuffix(';\n'))
base=catalog['base']
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1, color_scheme='light')
    page.set_default_timeout(3500)
    errors=[]
    page.on("pageerror", lambda err: errors.append(str(err)))
    def handle(route):
        url=route.request.url
        u=urlsplit(url)
        if not url.startswith(base):
            errors.append(u.netloc)
            return route.abort()
        route.fulfill(path=root/(u.path[len(urlsplit(base).path):] or 'index.html'))
    page.route('**/*', handle)
    def check_address(scope, denied=False):
        card = page.locator(scope+' .sb-address')
        address = card.locator('.sb-url')
        url = 'https://siribridge.invalid/'
        assert address.inner_text() == url
        assert address.evaluate('el=>el.scrollWidth<=el.clientWidth && el.offsetHeight<=parseFloat(getComputedStyle(el).lineHeight)+1')
        assert card.locator('.local').get_attribute('href') == url
        page.evaluate('''denied=>{
          window.copied=null;
          Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
            writeText:async s=>{if(denied)throw Error('denied'); window.copied=s}
          }});
        }''', denied)
        card.locator('button').tap()
        if denied:
            assert page.evaluate('getSelection().toString()') == url
            assert '长按' in card.locator('[role=status]').inner_text()
        else:
            assert page.evaluate('window.copied') == url
            assert '已复制' in card.locator('button').inner_text()
    def check_guide(client='', denied=False):
        card=page.locator('#agentGuide')
        page.evaluate("""denied=>{
          window.agentCopy=null;
          Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
            writeText:async text=>{if(denied)throw Error('denied'); window.agentCopy=text}
          }});
        }""",denied)
        assert card.locator('[download]').evaluate('a=>a.href')==base+'siribridge-setup.zip'
        card.locator('button').tap()
        text=card.locator('pre').text_content()
        prefix='我正在看 SiriBridge '+catalog['version']+' 安装页。'
        if client:
            prefix+='我选择了 '+client+'。'
        assert text==prefix+'\n\n'+catalog['guide']
        assert base not in text and 'ignored' not in text
        if denied:
            assert page.evaluate('window.agentCopy') is None
            assert page.evaluate('getSelection().toString()')==text
            assert card.locator('pre').is_visible()
        else:
            assert page.evaluate('window.agentCopy')==text
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')

    page.goto(base+'?url=ignored')
    check_guide()
    def stage(number):
        assert page.locator('#progress li').count()==5
        assert page.locator('#progress li:nth-child('+str(number)+')[aria-current=step]').count()==1
        assert page.locator('#progress .complete').count()==number-1
    def check_stash_return(button):
        guide=page.locator('#stashHelp')
        assert guide.is_visible()
        assert 'Stash 首页' in guide.inner_text()
        assert 'SiriBridge · 配置 API Key ↗' in guide.inner_text()
        assert page.locator('#stashHelp + .sb-address .local').get_attribute('href')=='https://siribridge.invalid/'
        # Exercise the return path without launching a real proxy client.
        page.evaluate('''selector=>{
          const a=document.querySelector(selector);
          a.addEventListener('click',e=>e.preventDefault(),{once:true});
          a.click();
          document.dispatchEvent(new Event('visibilitychange'));
        }''', button)
        stage(2)
        assert page.locator('#stashHelp + .sb-address .local').evaluate(
            'el=>el.getBoundingClientRect().top>=0 && el.getBoundingClientRect().bottom<=innerHeight')
    stage(1)
    check_address('#picker')
    assert page.locator('#choices button').count()==5
    assert not page.locator('input,textarea').count()
    for client,prefix in [('shadowrocket','shadowrocket://install?module='),('surge','surge:///install-module?url='),
                          ('loon','loon://import?plugin='),('quantumult','quantumult-x:///add-resource?remote-resource='),
                          ('stash','stash://install-override?url=')]:
        page.click('[data-client="'+client+'"]')
        assert page.is_visible('#launch') and not page.is_visible('#wrongHost')
        assert page.locator('#package .local:not(#simple)').get_attribute('href')=='https://siribridge.invalid/'
        stage(2)
        check_address('#package')
        check_guide('Stash 完整版' if client=='stash' else catalog['clients'][client]['name'])
        assert page.locator('#simple').is_visible()==(client=='stash')
        assert page.locator('#scriptsHint').is_visible()==(client!='stash')
        scheme=page.locator('#launch').get_attribute('href')
        target=base+('SiriBridge.stoverride' if client=='stash' else catalog['clients'][client]['file'])
        assert scheme.startswith(prefix) and page.locator('#file').get_attribute('href')==target
        query=parse_qs(urlsplit(scheme).query)
        if client=='quantumult':
            assert json.loads(query['remote-resource'][0])=={'rewrite_remote':[target+', tag=SiriBridge, enabled=true']}
        else:
            assert list(query.values())==[[target]]
        if client=='stash':
            check_stash_return('#launch')
        else:
            assert not page.is_visible('#stashHelp') and page.is_visible('#otherHelp')
        page.click('#alternatives summary')
        assert page.locator('#resource').text_content()==target
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.click('#back')
        stage(1)
    check_guide()
    page.click('[data-client=stash]')
    page.click('#simple')
    page.wait_for_selector('#wizard')
    stage(2)
    assert page.locator('#wizard').is_visible(),errors
    for selector in ['#install .local','footer .local']:
        link=page.locator(selector)
        assert link.get_attribute('href')=='https://siribridge.invalid/'
        assert 'API Key' in link.text_content()
    assert page.locator('input[type=text],input[type=password],textarea').count()==0
    def check_width():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    check_width()
    page.click('#next')
    check_width()
    page.click('#continue')
    check_width()
    check_stash_return('#open')
    check_address('#install', denied=True)
    page.evaluate("Object.defineProperty(navigator, 'clipboard', {value:{writeText: async s=>window.copyForTest=s}})")
    page.click('#copy')
    assert page.evaluate('window.copyForTest')==base+'packs/openai-0.stoverride'
    page.evaluate("navigator.clipboard.writeText=async ()=>{throw Error('rejected')}; void 0")
    page.click('#copy')
    assert page.locator('#manual').get_attribute('open') is not None
    page.click('#install .back')
    page.click('#features .back')
    page.set_viewport_size({'width':320,'height':700})
    page.emulate_media(color_scheme='dark')
    check_guide('Stash 简明版',denied=True)
    count=0
    for service,size in [('openai',64),('claude',16),('gemini',32),('deepseek',8),('custom',4)]:
        page.select_option('#service',service)
        page.click('#next')
        assert page.locator('#options select:has(option[value=on]:checked)').count()==0
        assert page.locator('#options select').count()==size.bit_length()-1
        urls=page.evaluate('''() => {
          const fields = Array.from(document.querySelectorAll('#options select'));
          return Array.from({length:2**fields.length}, (_,i)=>{
            fields.forEach((f,j)=>{ f.selectedIndex=Number(Boolean(i & (1<<j))); f.dispatchEvent(new Event('change')) });
            return [document.querySelector('#open').href,document.querySelector('#download').href];
          });
        }''')
        for mask,(scheme,target) in enumerate(urls):
            expected=f'{base}packs/{service}-{mask}.stoverride'
            assert target==expected and parse_qs(urlsplit(scheme).query)=={'url':[expected]}
            assert scheme.startswith('stash://install-override?url=')
            assert (root/expected.removeprefix(base)).exists()
            count+=1
        page.click('#continue')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert page.locator('#keyName').text_content().lower().startswith({'custom':'自定义','claude':'anthropic'}.get(service,service))
        if service=='custom':
            assert not page.locator('#install .getKey').is_visible()
            assert '@local' not in page.locator('#install').inner_text()
        if service=='deepseek': check_width()
        page.click('#install .back')
        assert page.locator('#options select:has(option[value=on]:checked)').count()==size.bit_length()-1
        page.click('#features .back')
    page.goto(base+'install.html?url=https://ignored.example/#other')
    target=base+'SiriBridge.stoverride'
    direct=urlsplit(page.locator('#open').get_attribute('href'))
    assert (direct.scheme,direct.netloc)==('stash','install-override')
    assert parse_qs(direct.query)=={'url':[target]}
    assert page.locator('.local').get_attribute('href')=='https://siribridge.invalid/'
    assert page.locator('#open').is_visible() and page.locator('.local').is_visible()
    assert not page.locator('input,textarea').count()
    stage(2)
    check_stash_return('#open')
    check_address('article')
    check_address('article', denied=True)
    check_guide('Stash 完整版')
    page.click('summary')
    assert page.locator('#address').inner_text()==target
    check_width()
    assert not errors,errors
    print(count,'browser selections passed')
    browser.close()
