"""Run the embedded settings UI against the packaged handler. All routes are local fixtures."""
import json
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright
import yaml

root = Path(__file__).resolve().parent
package = yaml.safe_load((root / 'dist/SiriBridge.stoverride').read_bytes())
settings = package['script-providers']['SiriBridgeSettings']['payload']
opts = {k: v.get('default', '') for k, v in package['arguments'].items() if k != 'setupAddress'}
harness = """
const fs=require('fs'),vm=require('vm');
const {settings,request,db,opts}=JSON.parse(fs.readFileSync(0,'utf8'));
new vm.Script(settings).runInNewContext({
  $argument:opts, $request:request,
  $persistentStore:{read:k=>db[k],write:(v,k)=>{db[k]=v;return true}},
  $httpClient:{get:(req,cb)=>cb(null,{status:200},{data:[{id:'gpt-6-example'}]})},
  $done:({response})=>process.stdout.write(JSON.stringify({response,db}))
});
"""
db = {}
errors = []


def handle(route):
    req = route.request
    if req.url not in ('https://siribridge.invalid/', 'https://siribridge.invalid/settings'):
        errors.append('Unexpected request')
        route.abort()
        return
    request = dict(url=req.url, method=req.method, headers=req.headers, body=req.post_data)
    payload = dict(settings=settings, opts=opts, request=request, db=db)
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
    page.goto('https://siribridge.invalid/')
    page.wait_for_selector('#panel')
    assert page.locator('#key').get_attribute('type') == 'password'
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
    assert page.is_visible('#privacy')
    assert page.input_value('#key') == '' and not page.is_visible('#key')
    page.click('#refresh')
    page.wait_for_selector('select[name=chatRoute] option[value="openai/gpt-6-example"]', state='attached')
    assert page.locator('#controls select').count()==7
    page.select_option('select[name=chatRoute]', 'openai/gpt-6-example')
    page.select_option('select[name=composeRoute]', 'inherit')
    page.select_option('select[name=imageRoute]', 'gemini/gemini-3-pro-image')
    page.get_by_text('请先在上方保存 Gemini 密钥。').wait_for()
    page.click('#choose')
    page.get_by_text('模型选择已保存。').wait_for()
    page.reload()
    page.wait_for_selector('#manage')
    assert page.input_value('select[name=chatRoute]')=='openai/gpt-6-example'
    assert page.input_value('select[name=composeRoute]')=='inherit'
    assert page.input_value('select[name=imageRoute]')=='gemini/gemini-3-pro-image'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.select_option('#service','gemini')
    page.get_by_text('Gemini 密钥', exact=True).wait_for()
    assert page.is_visible('#key') and not page.input_value('#key')
    page.select_option('#service','openai')
    page.wait_for_selector('#manage')
    page.on('dialog',lambda dialog:dialog.accept())
    page.click('#reset')
    page.get_by_text('已恢复默认选项。').wait_for()
    assert page.input_value('select[name=imageRoute]')=='off'
    assert page.input_value('select[name=chatRoute]')==opts['chatRoute']
    page.click('#delete')
    page.wait_for_selector('#key')
    assert 'sk-demo-only' not in json.dumps(db)
    page.select_option('#service','custom')
    page.wait_for_selector('#customFields')
    page.fill('#base','https://relay.example.org/api/v1/')
    page.fill('#model','org/model-1:fast')
    page.fill('#key','sk-demo-only')
    page.click('#saveKey')
    page.wait_for_selector('#customSummary')
    assert not page.is_visible('#customFields') and not page.input_value('#key')
    page.select_option('select[name=chatRoute]', 'custom/@local')
    page.click('#choose')
    page.get_by_text('模型选择已保存。').wait_for()
    page.reload()
    page.wait_for_selector('#customSummary')
    assert page.input_value('#service')=='custom'
    assert page.input_value('select[name=chatRoute]')=='custom/@local'
    assert 'org/model-1:fast' in page.locator('#customSummary').inner_text()
    page.click('#replace')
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
    assert not errors,errors
    print('Masked input, API list, runtime preference, account switching and deletion passed')
    browser.close()
