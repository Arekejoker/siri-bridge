from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent / 'out' / 'install'
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1, color_scheme='light')
    page.set_default_timeout(3500)
    errors=[]
    page.on("pageerror", lambda err: errors.append(str(err)))
    def handle(route):
        u=urlsplit(route.request.url)
        if u.netloc!='install.example' or not u.path.startswith('/test/'):
            errors.append(u.netloc)
            return route.abort()
        route.fulfill(path=root/(u.path[6:] or 'index.html'))
    page.route('**/*', handle)
    page.goto('https://install.example/test/')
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
    page.evaluate("Object.defineProperty(navigator, 'clipboard', {value:{writeText: async s=>window.copyForTest=s}})")
    page.click('#copy')
    assert page.evaluate('window.copyForTest')=='https://install.example/test/packs/openai-0.stoverride'
    page.evaluate("navigator.clipboard.writeText=async ()=>{throw Error('rejected')}; void 0")
    page.click('#copy')
    assert page.locator('#manual').get_attribute('open') is not None
    page.click('#install .back')
    page.click('#features .back')
    page.set_viewport_size({'width':320,'height':700})
    page.emulate_media(color_scheme='dark')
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
            expected=f'https://install.example/test/packs/{service}-{mask}.stoverride'
            assert target==expected and parse_qs(urlsplit(scheme).query)=={'url':[expected]}
            assert scheme.startswith('stash://install-override?url=')
            assert (root/urlsplit(expected).path[6:]).exists()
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
    page.goto('https://install.example/test/install.html?url=https://ignored.example/#other')
    target='https://install.example/test/SiriBridge.stoverride'
    direct=urlsplit(page.locator('#open').get_attribute('href'))
    assert (direct.scheme,direct.netloc)==('stash','install-override')
    assert parse_qs(direct.query)=={'url':[target]}
    assert page.locator('.local').get_attribute('href')=='https://siribridge.invalid/'
    assert page.locator('#open').is_visible() and page.locator('.local').is_visible()
    assert not page.locator('input,textarea').count()
    page.click('summary')
    assert page.locator('#address').inner_text()==target
    check_width()
    assert not errors,errors
    print(count,'browser selections passed')
    browser.close()
