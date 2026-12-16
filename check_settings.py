"""Run the embedded settings UI against the packaged handler. All routes are local fixtures."""
import json
import re
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright
import yaml

root = Path(__file__).resolve().parent
package = yaml.safe_load((root / 'dist/SiriBridge.stoverride').read_bytes())
settings = package['script-providers']['SiriBridgeSettings']['payload']
opts = json.loads(re.sub(r'\$\{args\.(\w+)\|json\}',
                         lambda m:json.dumps(package['arguments'][m[1]].get('default','')),
                         package['http']['script'][2]['argument']))
harness = """
const fs=require('fs'),vm=require('vm');
const {settings,request,db,opts,geminiStatus}=JSON.parse(fs.readFileSync(0,'utf8'));
new vm.Script(settings).runInNewContext({
  $argument:opts, $request:request,
  $persistentStore:{read:k=>db[k],write:(v,k)=>{db[k]=v;return true}},
  $httpClient:{get:(req,cb)=>req.url.includes('googleapis.com/')
    ? cb(null,{status:geminiStatus},{models:[{name:'models/gemini-3-pro-image'},{name:'models/gemini-chat'}]})
    : cb(null,{status:200},{data:[{id:'gpt-6-example'}]})},
  $done:({response})=>process.stdout.write(JSON.stringify({response,db}))
});
"""
gemini_status = 200
db = {}
errors = []


def handle(route):
    req = route.request
    if req.url not in ('https://siribridge.invalid/', 'https://siribridge.invalid/settings'):
        errors.append('Unexpected request')
        route.abort()
        return
    request = dict(url=req.url, method=req.method, headers=req.headers, body=req.post_data)
    payload = dict(settings=settings, opts=opts, request=request, db=db, geminiStatus=gemini_status)
    reply = json.loads(subprocess.check_output(['node', '-e', harness], input=json.dumps(payload).encode()))
    db.update(reply['db'])
    assert 'sk-demo-only' not in reply['response']['body']
    route.fulfill(**reply['response'])


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={'width':375,'height':812},is_mobile=True,has_touch=True)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', handle)
    page.set_default_timeout(3500)
    def stage(n):
        page.wait_for_selector('#progress li:nth-child('+str(n)+')[aria-current=step]')
        assert page.locator('#progress .complete').count()==(n-1 if n<5 else 5)
        assert page.locator('#panel section:visible').count()==1
        assert page.is_visible('#'+{3:'keys',4:'models',5:'finish'}[n])
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    def models():
        page.click('#nextModels')
        stage(4)
    def finish():
        page.click('#choose')
        stage(5)
        assert page.is_visible('#chatTest')
        assert not page.is_visible('#key')
        assert 'sk-demo-only' not in page.locator('#finish').inner_text()
    page.goto('https://siribridge.invalid/')
    page.wait_for_selector('#panel')
    stage(3)
    assert page.is_disabled('#nextModels') and not page.is_visible('#models')
    assert not page.locator('#controls option[value*="/"]').count()
    assert page.locator('#key').get_attribute('type') == 'password'
    assert '在这里粘贴 OpenAI API Key' == page.locator('#key').get_attribute('placeholder')
    assert page.locator('#key').evaluate('el=>el.getBoundingClientRect().bottom<innerHeight')
    assert page.is_visible('#saveKey')
    assert page.locator('#service option').all_text_contents()==['OpenAI','Anthropic','Gemini','DeepSeek','自定义']
    assert not page.is_visible('#customFields')
    assert not page.is_visible('#manage')
    assert page.locator('#key').get_attribute('aria-describedby')=='privacy'
    privacy=page.locator('#privacy')
    assert '不上传给插件作者或下载站' in privacy.inner_text()
    assert '发给对应的模型服务商' in privacy.inner_text()
    privacy.locator('summary').click()
    assert '明文' in privacy.inner_text()
    privacy.locator('summary').click()
    page.fill('#key','sk-demo-only')
    page.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText: async s=>window.copied=s}})")
    page.click('.sb-address button')
    assert page.evaluate('window.copied') == 'https://siribridge.invalid/'
    assert page.input_value('#key') == 'sk-demo-only'
    page.click('#saveKey')
    page.wait_for_selector('#manage')
    assert page.is_visible('#privacy') and not page.is_visible('#saveKey')
    assert page.input_value('#key') == '' and not page.is_visible('#key')
    page.wait_for_selector('select[name=chatRoute] option[value="openai/gpt-6-example"]', state='attached')
    assert not page.is_visible('#models')
    models()
    assert page.is_disabled('#choose')
    assert page.locator('#controls select').count()==7
    page.select_option('select[name=chatRoute]', 'openai/gpt-6-example')
    page.select_option('select[name=composeRoute]', 'inherit')
    assert page.locator('select[name=imageRoute]').is_disabled()
    assert page.locator('select[name=chatRoute] option').all_text_contents()==['待选择','关闭','OpenAI · gpt-6-example']
    assert not page.locator('#controls option[value^="gemini/"]').count()
    page.click('#backKeys')
    stage(3)
    models()
    assert page.input_value('select[name=chatRoute]')=='openai/gpt-6-example'
    assert page.input_value('select[name=composeRoute]')=='inherit'
    finish()
    assert 'gpt-6-example' in page.locator('#summary').inner_text()
    assert '写作工具' in page.locator('#tips').inner_text()
    page.click('#editModels')
    stage(4)
    page.select_option('select[name=chatRoute]', 'off')
    assert page.is_disabled('#choose')
    page.reload()
    page.wait_for_selector('#manage')
    stage(3)
    models()
    assert page.input_value('select[name=chatRoute]')=='openai/gpt-6-example'
    assert page.input_value('select[name=composeRoute]')=='inherit'
    assert page.input_value('select[name=imageRoute]')=='off'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.click('#backKeys')
    stage(3)
    page.select_option('#service','gemini')
    page.get_by_text('Gemini 密钥', exact=True).wait_for()
    assert page.is_visible('#key') and not page.input_value('#key')
    page.fill('#key','fake-gemini')
    page.click('#saveKey')
    page.wait_for_selector('select[name=imageRoute] option[value="gemini/gemini-3-pro-image"]',state='attached')
    assert not page.locator('select[name=chatRoute] option[value$="-image"]').count()
    assert page.input_value('select[name=chatRoute]')=='openai/gpt-6-example'
    models()
    page.select_option('select[name=imageRoute]','gemini/gemini-3-pro-image')
    finish()
    assert '绘图' in page.locator('#tips').inner_text()
    page.click('#editKeys')
    stage(3)
    gemini_status=403
    page.click('#refresh')
    page.get_by_text('请检查这家服务商的密钥和读取模型列表的权限。').wait_for()
    assert not page.locator('#controls option[value^="gemini/"]').count()
    assert page.input_value('select[name=chatRoute]')=='openai/gpt-6-example'
    assert page.is_disabled('#nextModels')
    page.select_option('#service','openai')
    page.wait_for_selector('#manage')
    page.on('dialog',lambda dialog:dialog.accept())
    models()
    page.click('#reset')
    page.get_by_text('已恢复默认选项。').wait_for()
    assert page.input_value('select[name=imageRoute]')=='off'
    assert page.input_value('select[name=chatRoute]')==''
    assert page.is_disabled('#choose')
    page.click('#backKeys')
    page.click('#delete')
    page.wait_for_selector('#key')
    assert 'sk-demo-only' not in json.dumps(db)
    assert not page.locator('#controls option[value*="/"]').count()
    assert page.is_disabled('#nextModels') and not page.is_visible('#models')
    page.set_viewport_size({'width':320,'height':700})
    page.emulate_media(color_scheme='dark')
    page.select_option('#service','custom')
    page.wait_for_selector('#customFields')
    page.fill('#base','https://relay.example.org/api/v1/')
    assert not page.locator('#model').count()
    page.fill('#key','sk-demo-only')
    page.click('#saveKey')
    page.wait_for_selector('#customSummary')
    assert not page.is_visible('#customFields') and not page.input_value('#key')
    page.wait_for_selector('select[name=chatRoute] option[value="custom/gpt-6-example"]',state='attached')
    models()
    page.select_option('select[name=chatRoute]', 'custom/gpt-6-example')
    finish()
    page.reload()
    page.wait_for_selector('#customSummary')
    assert page.input_value('#service')=='custom'
    assert page.input_value('select[name=chatRoute]')=='custom/gpt-6-example'
    assert 'relay.example.org' in page.locator('#customSummary').inner_text()
    page.click('#replace')
    assert page.is_disabled('#nextModels')
    page.fill('#base','https://other.example.org/v1')
    page.click('#saveKey')
    page.get_by_text('请为此地址填写独立的 API Key，换地址不能沿用原密钥。').wait_for()
    page.click('#replace')
    page.click('#refresh')
    page.wait_for_selector('select[name=chatRoute] option[value="custom/gpt-6-example"]',state='attached')
    assert not page.locator('select[name=visionRoute] option[value^="custom/"]').count()
    page.click('#delete')
    page.wait_for_selector('#key')
    assert 'sk-demo-only' not in json.dumps(db)
    assert not page.locator('#controls option[value*="/"]').count()
    assert page.is_disabled('#nextModels') and not page.is_visible('#models')
    assert not errors,errors
    print('Key gate, model selection, progress, completion, account switching and deletion passed')
    browser.close()
