"""Run the embedded settings UI against the packaged handler. All routes are local fixtures."""
import json
import os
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
    : cb(null,{status:200},{data:[{id:'gpt-6-example'}]}),
    post:(req,cb)=>cb(null,{status:200},{status:'completed',output_text:'OK',usage:{total_tokens:17}})},
  $done:({response})=>process.stdout.write(JSON.stringify({response,db}))
});
"""
gemini_status = 200
db = {}
errors = []


def handle(route):
    req = route.request
    if req.url == 'https://siribridge.invalid/avatar.jpg':
        return route.fulfill(path=root/'assets/aoman.jpg')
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
    context = browser.new_context(viewport={'width':375,'height':812},is_mobile=True,has_touch=True)
    page = context.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.route('**/*', handle)
    page.set_default_timeout(3500)
    page.on('dialog',lambda dialog:dialog.accept())
    def screen(name):
        page.wait_for_selector('#'+name)
        assert page.locator('#panel section:visible').count()==1
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),name
        if os.environ.get('SB_SHOTS'):
            page.screenshot(path=os.environ['SB_SHOTS']+'/'+name+'.png')
    def stage(n):
        page.wait_for_selector('#progress li:nth-child('+str(n)+')[aria-current=step]')
        assert page.locator('#progress .complete').count()==(n-1 if n<5 else 5)
        assert not page.is_visible('#tabs')
    def tab(name):
        page.click('#tabs [data-page="'+name+'"]')
        screen(name)
    def account(name):
        page.click('[data-account="'+name+'"]')
        screen('keys')
    def enter_key(key):
        page.fill('#key',key)
        page.click('#saveKey')
        page.get_by_text('已更新该账户的模型列表。').wait_for()
        assert not page.input_value('#key') and not page.is_visible('#key')
        assert not page.is_visible('#saveKey')
    def select(field,value):
        page.select_option('select[name='+field+'Route]',value)
    page.goto('https://siribridge.invalid/')
    screen('accounts')
    stage(3)
    assert page.is_disabled('#continueModels')
    assert page.locator('[data-account]').count()==5
    account('openai')
    assert page.is_disabled('#nextModels') and not page.is_visible('#models')
    assert not page.locator('#controls option[value*="/"]').count()
    assert page.locator('#key').get_attribute('type') == 'password'
    assert page.locator('#key').get_attribute('placeholder')=='在这里粘贴 OpenAI API Key'
    assert page.locator('#key').evaluate('el=>el.getBoundingClientRect().bottom<innerHeight')
    assert page.locator('#key').get_attribute('aria-describedby')=='privacy'
    privacy=page.locator('#privacy')
    assert '不上传给插件作者或下载站' in privacy.inner_text() and '对应的模型服务商' in privacy.inner_text()
    privacy.locator('summary').click()
    assert '明文' in privacy.inner_text()
    privacy.locator('summary').click()
    enter_key('sk-demo-only')
    assert page.is_visible('#privacy')
    assert page.is_enabled('#nextModels')
    page.fill('#search','no-such-model')
    assert '没有匹配' in page.locator('#catalogList').inner_text()
    page.fill('#search','example')
    assert 'gpt-6-example' in page.locator('#catalogList').inner_text()
    page.click('#probe')
    page.get_by_text('连接成功',exact=False).first.wait_for()
    page.click('#nextModels')
    screen('models')
    stage(4)
    assert page.is_disabled('#choose')
    assert page.locator('#controls select').count()==7
    select('chat','openai/gpt-6-example')
    select('compose','inherit')
    assert page.locator('select[name=imageRoute]').is_disabled()
    assert not page.locator('#controls option[value^="gemini/"]').count()
    page.click('#backKeys')
    screen('accounts')
    stage(3)
    account('gemini')
    assert page.is_enabled('#nextModels')
    enter_key('fake-gemini')
    assert not page.locator('select[name=chatRoute] option[value$="-image"]').count()
    page.click('#nextModels')
    assert page.input_value('select[name=chatRoute]')=='openai/gpt-6-example'
    assert page.input_value('select[name=composeRoute]')=='inherit'
    select('image','gemini/gemini-3-pro-image')
    page.click('#choose')
    screen('finish')
    stage(5)
    assert page.is_visible('#chatTest') and 'gpt-6-example' in page.locator('#summary').inner_text()
    assert '写作工具' in page.locator('#tips').inner_text() and '绘图' in page.locator('#tips').inner_text()
    page.click('#enter')
    screen('home')
    assert page.locator('#tabs button').count()==4 and not page.is_visible('#progress')
    assert page.inner_text('#calls')=='1' and page.inner_text('#tokens')=='17'
    assert '连接成功' in page.inner_text('#activity')
    page.reload()
    screen('home')
    assert page.inner_text('#currentModel')=='gpt-6-example'
    tab('models')
    assert page.input_value('select[name=imageRoute]')=='gemini/gemini-3-pro-image'
    select('chat','off')
    assert page.is_disabled('#choose')
    select('chat','openai/gpt-6-example')
    tab('accounts')
    account('gemini')
    gemini_status=403
    page.click('#refresh')
    page.get_by_text('请检查这家服务商的密钥和读取模型列表的权限。').wait_for()
    assert not page.locator('#controls option[value^="gemini/"]').count()
    assert page.is_enabled('#nextModels')
    page.click('#nextModels')
    page.click('#reset')
    page.get_by_text('已恢复默认选项。').wait_for()
    assert page.input_value('select[name=imageRoute]')=='off'
    tab('accounts')
    page.click('#add')
    page.fill('#nickname','工作')
    page.click('#create')
    screen('keys')
    assert '工作' in page.inner_text('#name')
    enter_key('sk-work-only')
    page.click('#toggle')
    page.get_by_text('启用账户',exact=True).wait_for()
    assert not page.locator('#controls option[value^="openai~"]').count()
    page.click('#toggle')
    page.get_by_text('停用账户',exact=True).wait_for()
    page.click('#nextModels')
    assert page.locator('select[name=chatRoute] optgroup').count()==2
    second=page.locator('select[name=chatRoute] option[value^="openai~"]').get_attribute('value')
    select('chat',second)
    page.click('#choose')
    page.get_by_text('功能设置已保存。').wait_for()
    tab('home')
    assert '工作' in page.inner_text('#currentAccount')
    tab('accounts')
    account(second.split('/')[0])
    page.click('#delete')
    screen('accounts')
    assert 'sk-work-only' not in json.dumps(db)
    account('openai')
    page.click('#delete')
    screen('accounts')
    assert 'sk-demo-only' not in json.dumps(db)
    assert page.is_disabled('#continueModels')
    page.set_viewport_size({'width':320,'height':700})
    page.emulate_media(color_scheme='dark')
    account('custom')
    assert page.is_visible('#customFields')
    page.fill('#base','https://relay.example.org/api/v1/')
    enter_key('sk-demo-only')
    page.click('#nextModels')
    select('chat','custom/gpt-6-example')
    page.click('#choose')
    page.get_by_text('功能设置已保存。').wait_for()
    page.reload()
    screen('home')
    tab('accounts')
    account('custom')
    assert 'relay.example.org' in page.inner_text('#customSummary')
    page.click('#replace')
    assert page.is_disabled('#nextModels')
    page.fill('#base','https://other.example.org/v1')
    page.click('#saveKey')
    page.get_by_text('请为此地址填写独立的 API Key，换地址不能沿用原密钥。').wait_for()
    page.click('#replace')
    assert not page.locator('select[name=visionRoute] option[value^="custom/"]').count()
    tab('settings')
    page.select_option('#theme','light')
    page.fill('#pChat','多用短句')
    page.click('#savePrefs')
    page.get_by_text('设置已保存。',exact=True).wait_for()
    page.reload()
    screen('home')
    assert page.locator('html').get_attribute('data-theme')=='light'
    tab('settings')
    assert page.input_value('#pChat')=='多用短句'
    page.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText: async s=>window.copied=s}})")
    page.click('.sb-address button')
    assert page.evaluate('window.copied')=='https://siribridge.invalid/'
    page.click('#clear')
    page.get_by_text('本机记录已清除。').wait_for()
    tab('home')
    assert page.inner_text('#calls')=='0' and '暂无请求' in page.inner_text('#activity')
    # Keep an unsaved selection in a separate tab. The replacement service
    # returns the same model ID, so an ID-only check would silently accept it.
    stale=page.context.new_page()
    stale.set_default_timeout(3500)
    stale.on('pageerror', lambda e: errors.append(str(e)))
    stale.route('**/*', handle)
    stale.goto('https://siribridge.invalid/')
    stale.click('#tabs [data-page="models"]')
    stale.select_option('select[name=composeRoute]','custom/gpt-6-example')
    tab('accounts')
    account('custom')
    page.click('#replace')
    page.fill('#base','https://other.example.org/v1')
    enter_key('sk-replacement-only')
    stale.click('#choose')
    stale.get_by_text('账户或功能已变化',exact=False).wait_for()
    assert stale.is_disabled('#choose')
    assert stale.input_value('select[name=composeRoute]')=='off'
    assert stale.input_value('select[name=chatRoute]')==''
    stale.close()
    page.click('#delete')
    screen('accounts')
    assert 'sk-demo-only' not in json.dumps(db)
    assert 'sk-replacement-only' not in json.dumps(db)
    assert not errors,errors
    print('Wizard, four tabs, isolated accounts, stale tab rejection, connection test, preferences and deletion passed')
    browser.close()
