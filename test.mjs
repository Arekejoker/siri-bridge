// Exercise the actual installable override in isolated Stash-like contexts.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
const cfg = JSON.parse(execFileSync('python3',['-c',
  "import yaml,json;print(json.dumps(yaml.safe_load(open('dist/SiriBridge.stoverride'))))"
],{cwd:new URL('.',import.meta.url)}));
const [main,picture] = cfg.http.script;
const scripts = Object.fromEntries(Object.entries(cfg['script-providers']).map(([name,{payload}])=>[name,new vm.Script(payload)]));
const defaults = JSON.parse(main.argument.replace(/\$\{args\.(\w+)\|json\}/g,(_,k)=>JSON.stringify(cfg.arguments[k].default??'')));
const chat={openai:defaults.chatRoute,deepseek:'deepseek/deepseek-flash',claude:'claude/claude-sonnet-5-5',gemini:'gemini/gemini-3.8-flash'};
const art={openai:'openai/gpt-image-2.5-flare',gemini:'gemini/gemini-3.1-flash-image'};
const user = content => ({type:'message',message:{role:'user',content}});
const url = 'https://prod-yabuli.qianwen.com/v1/sessions/';
const fake = 'sk-unusable-test-only';
const say = text => ({output:[{type:'reasoning'},{type:'message',content:[{type:'output_text',text}]}]});
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const img = {type:'image_url', image_url:{url:'data:image/png;base64,' + png}};
const file = {type:'file', file:{file_data:'data:application/pdf;base64,JVBERi0xLjQK',filename:'personal.pdf'}};
function phone(mockCatalogs=true) {
  let time=1700000000000;
  const db = {};
  function run({script=main, template=script.argument, options={}, words='让千问你好', session='', ua='Siri (iPhone)', method='POST',raw,
    body={input:[user(words)]}, urlOverride, code=200, error=null, result=say('你好👋'),badArgs=false,write=true,beforeReply}={}) {
    const {key=fake,deepseekKey,claudeKey,geminiKey,...argsOnly}=options;
    const vault={openai:key,deepseek:deepseekKey,claude:claudeKey,gemini:geminiKey};
    const settings={...defaults,...argsOnly};
    let args=template?.replace(/\$\{args\.(\w+)\|json\}/g,(_,name)=>JSON.stringify(settings[name]));
    // Inject individual route scenarios into the compiled full-version defaults.
    if (template===main.argument) {
      const rendered=JSON.parse(args);
      for (const k of Object.keys(argsOnly)) if (k.endsWith('Route')) rendered[k]=argsOnly[k];
      args=JSON.stringify(rendered);
    }
    if (script===main && template===main.argument) assert.deepEqual(JSON.parse(args),settings);
    const calls=[], done=[], logs=[];
    function readSlot(k) {
      if (k in db) return db[k];
      if (!mockCatalogs) return;
      if (k.startsWith('SiriBridge.v1.routes.')) return '{}'; // Legacy saved profile
      const id=k.split('.').at(-1);
      if (k.startsWith('SiriBridge.v1.credential.')) return JSON.stringify(vault[id]);
      if (k.startsWith('SiriBridge.v1.models.')) {
        const group=field=>Object.entries(settings).filter(([k,v])=>k.endsWith('Route') &&
          (k==='imageRoute')===field && v.startsWith(id+'/')).map(([,v])=>v.slice(id.length+1));
        return JSON.stringify({chat:[chat[id]?.split('/')[1],...group(false)],image:group(true)});
      }
    }
    const requestUrl=urlOverride || url+(session?session+'/':'')+'responses';
    if(script.match)assert.match(requestUrl,new RegExp(script.match));
    scripts[script.name].runInNewContext({
      console:{log:message=>logs.push(message)},
      Date:class extends Date {static now(){return time}},
      $request:{url:requestUrl,method,body:JSON.stringify(body),headers:{'User-Agent':ua,Authorization:'phone-secret',Cookie:'phone-cookie'}},
      $argument:badArgs?'broken':args,
      $persistentStore:{read:readSlot,write:(v,k)=>{if(!write)return false;db[k]=v;return true}},
      $httpClient:{post:(c,cb)=>{
        assert.equal(c['auto-redirect'],false);
        calls.push(JSON.parse(JSON.stringify(c)));
        beforeReply?.();
        cb(error,{status:code},raw??JSON.stringify(result));
      }},
      $done:x=>done.push(x)
    },{timeout:1800});
    assert.equal(done.length,1);
    assert.doesNotMatch(JSON.stringify({db,done,logs}),/sk-unusable|phone-secret|phone-cookie/);
    assert.doesNotMatch(JSON.stringify(calls),/phone-secret|phone-cookie/);
    const output={calls,logs,reply:done[0],request:calls[0]&&JSON.parse(calls[0].body)};
    if(script!==main)return output;
    if(!done[0].response) {
      assert.equal(calls.length,0);
      assert.equal(JSON.stringify(done[0]),'{}');
      return {...output,pass:true};
    }
    const response=done[0].response;
    assert.equal(response.status,200);
    const frames=response.body.trim().split('\n\n').map(s=>JSON.parse(s.split('\ndata: ')[1]));
    const last=frames.at(-1)['session.response.done'];
    const fields=JSON.parse(frames.filter(f=>f.type.endsWith('.delta')).map(f=>f[f.type].delta).join(''));
    return {...output,fields,session:last.session_id,last};
  }
  return {run,db,now:()=>time,advance:ms=>{time+=ms},expire:()=>{time+=600001},nextDay:()=>{time+=86400000}};
}
test('one extension plus local settings, local payloads, no key in download, all optional uploads off',()=>{
  assert.equal(main.argument,cfg.http.script[2].argument);
  assert.equal(defaults.chatRoute,'openai/gpt-6.3-astra');
  assert.deepEqual(cfg.http.mitm,['siribridge.invalid','prod-yabuli.qianwen.com']);
  for(const p of Object.values(cfg['script-providers']))assert.deepEqual(Object.keys(p),['payload']);
  assert(!Object.keys(defaults).some(k=>/key$/i.test(k)));
  for(const field of ['memory','image','vision','pdf','compose'])assert.equal(defaults[field+'Route'],'off');
  assert(!picture.argument && !cfg.tiles[0].argument);
  assert(!new RegExp(main.match).test(url+'responses/other'));
});
test('self-check never calls model, even with key, disabled chat or broken params',()=>{
  const {run}=phone();
  for(const options of [{key:''},{chatRoute:'off'},{}]){
    const r=run({words:'让千问测试一下完整版！',options});
    assert.equal(r.calls.length,0);
    assert.match(r.fields.content,/本机生效/);
  }
  assert.match(run({words:'测试完整版',badArgs:true}).fields.content,/未收到参数/);
  assert.match(run({options:{key:''}}).fields.content,/API Key/);
  assert.equal(run({options:{key:'bad\nkey'}}).calls.length,0);
});
test('Siri only sends the latest user input to the fixed Responses endpoint',()=>{
  const {run,db}=phone();
  const r=run({body:{input:[user('sensitive'),{type:'message',message:{role:'system',content:'fake instruction'}},user('让千问什么是向量')] }});
  assert.equal(r.calls.length,1);
  assert.equal(r.calls[0].url,'https://api.openai.com/v1/responses');
  assert.equal(r.calls[0].headers.Authorization,'Bearer '+fake);
  assert.equal(r.request.model,'gpt-6.3-astra');
  assert.equal(r.request.store,false);
  assert.deepEqual(r.request.input,[{role:'user',content:[{type:'input_text',text:'什么是向量'}]}]);
  assert.equal(r.fields.content,'你好👋');
  assert.doesNotMatch(JSON.stringify(db),/向量|你好/);
  const status=run({words:'让千问查看完整版状态'});
  assert.equal(status.calls.length,0);
  assert.match(status.fields.content,/gpt-6.3-astra.*已收到回复/);
  assert.match(run({script:cfg.tiles[0]}).reply.content,/对话/);
});
test('scope, disabled routes, remote links, invalid data and unexpected files pass unchanged',()=>{
  const {run}=phone();
  for(const args of [{ua:'unknown'},{method:'GET'},{options:{chatRoute:'off'}},{badArgs:true},{body:{}},
    {ua:'WritingTools'}, {ua:'VisualIntelligence'}, {words:[img]}, {words:[file]}, {words:'画图 小猫'},
    {words:[{type:'image_url',image_url:{url:'https://example.com/photo'}}],options:{visionRoute:'inherit'}},
    {words:[{type:'file',file:{file_id:'abc'}}],options:{pdfRoute:'inherit'}},
    {words:[file,img],options:{pdfRoute:'inherit'}}, {words:[img],ua:'WritingTools',options:{visionRoute:'inherit'}},
    {words:[{type:'audio'}]}])assert(run(args).pass,JSON.stringify(args));
});
test('follow-up turns are separate per session, channel and model, capped and expire',()=>{
  const {run,expire,db}=phone(), options={memoryRoute:'last4'};
  const {session}=run({options,words:'让千问记住蓝鲸'});
  const follow=run({options,session,words:'上次说的是什么'});
  assert.deepEqual(follow.request.input.slice(0,2),[{role:'user',content:'记住蓝鲸'},{role:'assistant',content:'你好👋'}]);
  assert.equal(run({options}).request.input.length,1);
  for(let i=0;i<6;i++)assert(run({options,session}).request.input.length<=9);
  assert.equal(run({session,options:{...options,chatRoute:'openai/other'}}).request.input.length,1);
  assert.equal(run({session,ua:'WritingTools',options:{...options,composeRoute:'inherit'}}).request.input.length,1);
  expire();
  assert.equal(run({session,options}).request.input.length,1);
  assert.equal(run({words:'让千问清除完整版记录'}).calls.length,0);
  assert.deepEqual(Object.keys(db).filter(k=>db[k]),['SiriBridge.v1.recordsVersion']);
});
test('writing tool returns editable body, with three refinements and a configured model',()=>{
  const {run}=phone();
  const r=run({ua:'WritingTools',options:{composeRoute:'inherit',chatRoute:'openai/writer'},words:'让千问创作',
    result:say('初稿\n@@@\n1. 更短\n2. 更正式')});
  assert.equal(r.fields.body,'初稿');
  assert.equal(r.fields.refinements.length,3);
  assert.equal(r.request.input[0].content[0].text,'让千问创作');
  assert.equal(r.request.model,'writer');
  assert.equal(r.request.reasoning,undefined);
});
test('camera and screenshot use inline images without caching originals',()=>{
  const {run,db}=phone();
  for(const ua of ['VisualIntelligence','Siri']){
    const r=run({ua,words:[img],options:{visionRoute:'inherit',chatRoute:'openai/eye',memoryRoute:'last4'}});
    assert.equal(r.request.input[0].content[1].image_url,img.image_url.url);
    assert.equal(r.request.model,'eye');
    if(ua!=='Siri')assert.equal(r.last.model,'qwenapp-apple-vqa-siri');
    assert(!JSON.stringify(db).includes(png));
  }
});
test('attachments use simple names and explicit file inputs, never download remote files',()=>{
  const {run,db}=phone();
  const r=run({options:{pdfRoute:'inherit',memoryRoute:'last4'},words:[file,{text:'请总结'}]});
  assert.deepEqual(r.request.input[0].content[1],{type:'input_file',filename:'document.pdf',file_data:file.file.file_data});
  assert(!JSON.stringify(db).includes('JVBER'));
});
test('image generation uses separate endpoint, serves local bytes once requested, expires',()=>{
  const {run,expire}=phone();
  const r=confirmed(run,{words:'让千问画图 一座灯塔',options:{imageRoute:art.openai},result:{data:[{b64_json:png}]}});
  assert.equal(r.calls[0].url,'https://api.openai.com/v1/images/generations');
  assert.equal(r.request.prompt,'一座灯塔');
  const urlOverride=r.last.choices[0].output[0].image_generator_call.images[0].url;
  const fetch=()=>run({script:picture,method:'GET',urlOverride}).reply.response;
  assert.equal(fetch().status,200);
  assert.equal(Buffer.from(fetch().body).toString('base64'),png);
  expire();
  assert.equal(fetch().status,404);
});
test('no auto-download, retry or silent provider fallback on malformed or rejected image',()=>{
  const {run}=phone();
  for(const result of [{data:[{url:'https://example.com/x'}]},{data:[{b64_json:'AAAA'}]}]){
    const r=confirmed(run,{words:'画一张猫',options:{imageRoute:art.openai},result});
    assert.equal(r.calls.length,1);
    assert.match(r.fields.content,/缓存失败/);
  }
});
for(const code of [302,400,401,403,404,413,429,500]){
  test('sanitized HTTP '+code+' without retries',()=>{
    const {run}=phone();
    const r=run({code,raw:'sk-unusable-test-only'});
    assert.equal(r.calls.length,1);
    assert.match(r.fields.content,new RegExp('HTTP '+code));
  });
}
test('malformed upstream, timeout, refusal, incomplete output and storage errors',()=>{
  const {run}=phone();
  assert.match(run({error:'timeout'}).fields.content,/超时/);
  assert.match(run({raw:'{' }).fields.content,/解析/);
  assert.match(run({result:{status:'incomplete'}}).fields.content,/未完成/);
  assert.equal(run({result:{output:[{type:'message',content:[{type:'refusal',refusal:'拒绝'}]}]}}).fields.content,'拒绝');
  assert.match(run({write:false,words:'清除完整版记录'}).fields.content,/无法确认/);
});
test('feature groups also route without a UA while ignoring system tools and extra fields',()=>{
  const {run}=phone();
  for (const [group,key,content] of [['compose_none','body',[{text:'写一句'}]],['siri.visualIntelligenceCamera','content',[img]]]) {
    const body={configuration:{response_configuration_group_id:group},input:[user(content)],
      response_format:{json_schema:{content_property:key}},server_tools:[{type:'image_generator'}],
      client_tools:[{type:'function',function:{name:'RequestUserInfoTool'}}]};
    const r=run({ua:'',body,options:{composeRoute:'inherit',visionRoute:'inherit'}});
    assert.equal(r.fields[key],'你好👋');
    assert.doesNotMatch(JSON.stringify(r.calls),/RequestUserInfoTool|image_generator|client_tools|server_tools/);
  }
});
test('local code matches the log, and last status is not overwritten by local tests',()=>{
  const {run}=phone();
  run({code:429});
  const r=run({words:'测试完整版'});
  assert.match(r.fields.content,/校验码 \d{4}/);
  assert(r.logs[0].endsWith(r.fields.content.match(/校验码 (\d{4})/)[1]));
  assert.match(run({words:'查看完整版状态'}).fields.content,/429/);
});
test('a missing key does not send even when optional routes are enabled',()=>{
  const {run}=phone();
  for(const opts of [{words:'画图 一座灯塔'},{words:[img]},{words:[file]},{ua:'WritingTools'}]){
    const r=run({...opts,options:{key:'',composeRoute:'inherit',visionRoute:'inherit',imageRoute:art.openai,pdfRoute:'inherit'}});
    assert.equal(r.calls.length,0);
    assert.match(r.fields.body||r.fields.content,/API Key/);
  }
});
test('model probe speaks the confirmed Astra name and keeps chat history private',()=>{
  const {run,db}=phone();
  const options={memoryRoute:'last4',style:'private style'};
  const {session}=run({words:'private history',options});
  const prior=db['SiriBridge.v1.history'];
  for(const model of ['gpt-6.3-astra','gpt-6.3-astra-2026-12-15']){
    const result={...say('OK'),model,status:'completed'};
    const r=run({words:'让千问测试一下模型。',session,options,result});
    assert.equal(r.calls.length,1);
    assert.equal(r.calls[0].url,'https://api.openai.com/v1/responses');
    assert.equal(r.request.model,defaults.chatRoute.split('/')[1]);
    assert.equal(r.request.store,false);
    assert.doesNotMatch(JSON.stringify(r.request),/private history|private style|我是|测试一下/);
    assert.equal(r.fields.content,'我是 GPT 6.3 Astra。');
    assert.equal(prior,db['SiriBridge.v1.history']);
    assert.ok(run({options,words:'查看完整版状态'}).fields.content.includes('模型测试 · '+model+' · 已核对'));
  }
});
test('probe ignores self-description, unconfirmed IDs, failures and close variants',()=>{
  const {run}=phone();
  const words='让千问测试模型';
  for(const overrides of [{model:'other'},{model:'gpt-6.3-astra-mini'},{model:'gpt-6.3-astra-preview'},
    {model:null},{model:'sk-unusable-test-only'},{status:'failed'},{status:'incomplete'},{error:{message:'bad'}}]){
    const result={...say('我是 GPT 6.3 Astra。'),model:'gpt-6.3-astra',status:'completed',...overrides};
    const r=run({words,result});
    assert.doesNotMatch(r.fields.content,/我是 GPT/);
    if(overrides.model==='other')assert.match(r.fields.content,/other/);
  }
  assert.match(run({words,code:401}).fields.content,/401/);
  for(const args of [{options:{key:''}},{options:{chatRoute:'off'}},{badArgs:true}])
    assert.equal(run({words,...args}).calls.length,0);
});
test('probe only fires on exact Siri text commands',()=>{
  const {run}=phone();
  for(const args of [{words:'如何测试模型性能'},{words:'测试模型',ua:'WritingTools',options:{composeRoute:'inherit'}},
    {words:[{text:'测试模型'},img],options:{visionRoute:'inherit'}}]){
    const r=run(args);
    assert(Array.isArray(r.request.input));
    assert.equal(r.fields.content||r.fields.body,'你好👋');
  }
});

function imageLocation(r) {
  return r.last.choices[0].output[0].image_generator_call.images[0].url;
}
test('offline picture check uses no key, API request or image quota and tracks GET independently of HEAD',()=>{
  const {run,expire}=phone();
  const r=run({words:'让千问测试一下图片显示。', options:{key:'',chatRoute:'off'}});
  assert.equal(r.calls.length,0);
  const urlOverride=imageLocation(r);
  const fetch=method=>run({script:picture,method,urlOverride}).reply.response;
  const check=()=>run({words:'让千问查看图片状态'}).fields.content;
  assert.match(check(),/测试图：尚未收到/);
  const head=fetch('HEAD');
  assert.equal(head.status,200);
  assert.equal(head.body.length,0);
  assert.match(check(),/测试图：尚未收到/);
  const get=fetch('GET');
  assert.equal(get.headers['Content-Type'],'image/png');
  assert.equal(get.body.length,Number(head.headers['Content-Length']));
  assert.equal(Buffer.from(get.body).readUInt32BE(16),360);
  assert.equal(Buffer.from(get.body).readUInt32BE(20),180);
  assert.match(check(),/测试图：已向客户端返回图片数据/);
  assert.equal(fetch('POST').status,404);
  expire();
  assert.equal(fetch('GET').status,404);
});
test('test picture cannot overwrite paid output and replay cannot create a charge',()=>{
  const {run,db,expire}=phone();
  const options={imageRoute:art.openai}, words='让千问查看上次绘图';
  const first=confirmed(run,{words:'画一幅油画',options,result:{data:[{b64_json:png}]}});
  const original=imageLocation(first);
  assert.equal(first.request.prompt,'油画');
  const sample=imageLocation(run({words:'测试图片'}));
  assert.notEqual(original,sample);
  assert.equal(run({words,options}).calls.length,0);
  assert.equal(imageLocation(run({words,options})),original);
  assert.match(run({words}).fields.content,/绘图已关闭/);
  assert.match(run({words:'查看完整版状态'}).fields.content,/尚未收到取图请求/);
  assert.equal(run({script:picture,method:'GET',urlOverride:original}).reply.response.status,200);
  assert.match(run({words:'查看完整版状态'}).fields.content,/已向客户端返回图片数据/);
  assert(!JSON.stringify(db).includes('油画'));
  expire();
  assert.match(run({words,options}).fields.content,/没有可重看/);
  assert(!JSON.stringify(db).includes(png));
});
test('photo display refuses corrupt cached bytes and the local clear command purges both images',()=>{
  const {run,db}=phone();
  const r=confirmed(run,{words:'画图 一只猫',options:{imageRoute:art.openai},result:{data:[{b64_json:png}]}});
  const slot='SiriBridge.v1.data';
  db[slot]=JSON.stringify({...JSON.parse(db[slot]),b64:'AAAA'});
  assert.equal(run({script:picture,method:'GET',urlOverride:imageLocation(r)}).reply.response.status,404);
  assert.match(run({words:'图片状态'}).fields.content,/本地取图失败/);
  const sample=imageLocation(run({words:'测试图片'}));
  run({words:'清除完整版记录'});
  assert.deepEqual(Object.keys(db).filter(k=>db[k]),['SiriBridge.v1.recordsVersion']);
  assert.equal(run({script:picture,method:'GET',urlOverride:sample}).reply.response.status,404);
});
test('feature inventory and diagnostics are local, typed and do not expose settings or send uploaded data',()=>{
  const {run}=phone();
  const r=run({words:'让千问查看完整版功能',options:{memoryRoute:'last4',composeRoute:'inherit'}});
  assert.equal(r.calls.length,0);
  assert.match(r.fields.content,/已开启：文字、记忆、写作。已关闭：识图、PDF、绘图/);
  assert(run({options:{visionRoute:'off'},words:[img]}).pass);
  assert.match(run({words:'查看完整版状态'}).fields.content,/识图已关闭/);
  assert(run({words:'画一张鸟',options:{imageRoute:'off'}}).pass);
  assert(run({words:[file],options:{pdfRoute:'off'}}).pass);
  assert(run({ua:'WritingTools',options:{composeRoute:'off'}}).pass);
  for(const key of ['key_test-id','sk-admin-test-only','bad key']){
    assert.equal(run({options:{key}}).calls.length,0);
  }
});
test('normal answers report returned ID, requested alias, usage and elapsed time only when available',()=>{
  const {run,db}=phone();
  const status=()=>run({words:'查看完整版状态'}).fields.content;
  run({words:'private request',result:{...say('private answer'),model:'gpt-6.3-astra-2026-12-15',usage:{total_tokens:327}}});
  assert.match(status(),/对话 · gpt-6.3-astra-2026-12-15 · 已收到回复 · 请求 gpt-6.3-astra · 0.0 秒 · 327 tokens/);
  assert(!JSON.stringify(db).includes('private'));
  run({result:{...say('x'),model:'sk-unusable-test-only',usage:{total_tokens:-1}}});
  assert.match(status(),/配置 gpt-6.3-astra/);
  assert.doesNotMatch(status(),/tokens/);
  run({result:{status:'failed',...say('x')}});
  assert.match(status(),/没有成功/);
  run({options:{key:''}});
  assert.match(status(),/未调用模型/);
});
test('asking about image generation never uses the paid generation endpoint',()=>{
  const {run}=phone();
  for(const words of ['画图功能怎么用','画图 工具怎么用','画图多少钱','画图，怎么收费','画图！','画一张多少钱','绘图失败怎么办']){
    const r=run({words,options:{imageRoute:art.openai}});
    assert(r.calls.every(c=>c.url==='https://api.openai.com/v1/responses'));
    assert.doesNotMatch(r.fields.content,/确认绘图/);
  }
});
test('the same session maintains separate writing and chat histories and local controls can turn off memory',()=>{
  const {run,db}=phone(), options={memoryRoute:'last4',composeRoute:'inherit'};
  const {session}=run({options,words:'chat only'});
  run({options,ua:'WritingTools',session,words:'writing only'});
  const follow=run({options,session});
  assert.equal(follow.request.input[0].content,'chat only');
  assert(!JSON.stringify(follow.request).includes('writing only'));
  run({words:'查看完整版功能',options:{memoryRoute:'off'}});
  assert.equal(db['SiriBridge.v1.history'],'');
});
test('switching off memory purges the history even when checking status locally',()=>{
  const {run,db}=phone();
  const {session}=run({options:{memoryRoute:'last4'}});
  assert(db['SiriBridge.v1.history']);
  assert.equal(run({words:'让千问查看完整版状态',options:{memoryRoute:'off'}}).calls.length,0);
  assert.equal(db['SiriBridge.v1.history'],'');
  assert.equal(run({options:{memoryRoute:'last4'},session}).request.input.length,1);
});

const keys = {deepseekKey:'fake-deepseek',claudeKey:'fake-claude',geminiKey:'fake-gemini'};
const ds = {model:'ds-from-server',choices:[{finish_reason:'stop',message:{content:'蓝色',reasoning_content:'private'}}],
  usage:{prompt_tokens:100,completion_tokens:50}};
const ant = {model:'claude-returned',stop_reason:'end_turn',
  content:[{type:'thinking',thinking:'private'},{type:'text',text:'绿色'}],usage:{input_tokens:7,output_tokens:3}};
const goog = {modelVersion:'gemini-returned',candidates:[{finishReason:'STOP',
  content:{parts:[{text:'private',thought:true},{text:'红色'}]}}],usageMetadata:{promptTokenCount:14,totalTokenCount:20}};
for(const [provider,endpoint,header,credential,result,answer] of [
  ['deepseek','https://api.deepseek.com/chat/completions','Authorization','Bearer '+keys.deepseekKey,ds,'蓝色'],
  ['claude','https://api.anthropic.com/v1/messages','x-api-key',keys.claudeKey,ant,'绿色'],
  ['gemini','https://generativelanguage.googleapis.com/v1beta/models/'+'gemini-3.8-flash'+':generateContent','x-goog-api-key',keys.geminiKey,goog,'红色']
]){
  test(provider+' routes only its credential and reports the returned model',()=>{
    const {run,db}=phone(),options={chatRoute:chat[provider],...keys,style:'讲得简单些'};
    const local=run({options,words:'让千问测试插件'});
    assert.equal(local.calls.length,0);
    assert.match(local.fields.content,/本机生效/);
    const r=run({options,result});
    assert.equal(r.calls.length,1);
    assert.equal(r.calls[0].url,endpoint);
    assert.equal(r.calls[0].headers[header],credential);
    assert.ok(JSON.stringify(r.request).includes(options.style));
    assert.equal(r.fields.content,answer);
    const probe=run({options,result,words:'让千问测试模型'});
    assert.ok(probe.fields.content.includes(result.model || result.modelVersion));
    assert.ok(!JSON.stringify(probe.request).includes(options.style));
    for(const k of [fake,...Object.values(keys)]) {
      assert(!JSON.stringify([r.logs,db,r.reply,probe.reply,r.request]).includes(k));
      if(!credential.includes(k))assert(!JSON.stringify([r.calls,probe.calls]).includes(k));
    }
    const fail=run({options,code:429,raw:'secret-error'});
    assert.equal(fail.calls.length,1);
    assert.doesNotMatch(fail.fields.content,/secret-error/);
  });
}
test('service changes isolate history even if the model IDs match',()=>{
  const {run}=phone();
  const options={...keys,chatRoute:'deepseek/same',memoryRoute:'last4'};
  const {session}=run({options,words:'private to DeepSeek',result:ds});
  const switched={...options,chatRoute:'gemini/same'};
  const second=run({options:switched,result:goog,session,words:'private to Gemini'});
  assert.equal(second.request.contents.length,1);
  assert.doesNotMatch(JSON.stringify(second.calls),/private to DeepSeek/);
  const third=run({options:switched,result:goog,session});
  assert.equal(third.request.contents[1].role,'model');
  assert.equal(third.request.contents[1].parts[0].text,'红色');
  const back=run({options,result:ds,session});
  assert.match(JSON.stringify(back.request),/private to DeepSeek/);
  assert.doesNotMatch(JSON.stringify(back.request),/private to Gemini/);
});
test('attachment selection overrides writing and distinct access toggles apply',()=>{
  const {run}=phone(), ua='WritingTools';
  const options={...keys,chatRoute:chat.deepseek,composeRoute:chat.claude,visionRoute:chat.gemini,pdfRoute:chat.gemini};
  const r=run({options,ua,result:ant});
  assert.equal(r.fields.body,'绿色');
  assert.equal(r.calls[0].headers['x-api-key'],keys.claudeKey);
  const photo=run({ua,options,words:[img,{text:'颜色'}],result:goog});
  assert.equal(photo.calls[0].headers['x-goog-api-key'],keys.geminiKey);
  assert.deepEqual(photo.request.contents[0].parts[0].inlineData,{mimeType:'image/png',data:png});
  assert(run({ua,options:{...options,visionRoute:'off'},words:[img]}).pass);
  const doc=run({options:{...options,pdfRoute:chat.claude},words:[file],result:ant});
  assert.equal(doc.request.messages[0].content[0].source.media_type,'application/pdf');
  const rejected=run({options:{...options,pdfRoute:'inherit'},words:[file]});
  assert.equal(rejected.calls.length,0);
  assert.match(rejected.fields.content,/PDF/);
  const photoDS=run({options:{...options,visionRoute:'inherit'},words:[img],result:ds});
  assert.equal(photoDS.request.messages.at(-1).content[1].image_url.url,img.image_url.url);
});
test('invalid routes, absent or recognizable wrong keys and invalid model names stop locally',()=>{
  const {run}=phone();
  for(const overrides of [{chatRoute:'constructor/id'},{chatRoute:'openai'},{chatRoute:'none/x'},
    {chatRoute:chat.claude,claudeKey:''},{chatRoute:chat.claude,claudeKey:'sk-proj-example'},
    {chatRoute:chat.deepseek,deepseekKey:'sk-ant-example'},{chatRoute:chat.gemini,geminiKey:fake},
    {chatRoute:'gemini/x?key=bad'},{chatRoute:'openai/key_test'},{chatRoute:'openai/sk-abc'}]){
    const r=run({options:{...keys,...overrides}});
    assert.equal(r.calls.length,0);
    assert(!r.pass);
  }
});
test('only opt-in drawing uses the OpenAI key with a different chat provider',()=>{
  const {run}=phone(),options={...keys,chatRoute:chat.claude},words='让千问画一张海边灯塔';
  assert(run({options,words}).pass);
  const r=confirmed(run,{options:{...options,imageRoute:art.openai},words,result:{data:[{b64_json:png}]}});
  assert.equal(r.calls[0].url,'https://api.openai.com/v1/images/generations');
  assert.equal(r.calls[0].headers.Authorization,'Bearer '+fake);
  assert.doesNotMatch(JSON.stringify(r.calls),/fake-claude/);
  assert.match(run({words:'查看今日用量'}).fields.content,/OpenAI 1 次.*绘图 1 次.*未估价/);
});
test('local daily totals, optional estimates, failures, no raw content and date rollover',()=>{
  const {run,db,nextDay}=phone();
  const options={...keys,chatRoute:chat.deepseek,rates:'deepseek-flash'+'=2/4'};
  const usage=()=>run({words:'让千问查看今日用量'}).fields.content;
  run({options,result:ds,words:'sensitive-sentence'});
  run({options,code:401});
  run({options:{...options,chatRoute:chat.claude},result:ant});
  run({options:{...options,chatRoute:chat.gemini},result:goog});
  assert.match(usage(),/DeepSeek 1 次，已知 150 tokens，仅 1 次估算约 \$0.000400/);
  assert.match(usage(),/Claude 1 次，已知 10 tokens，未估价/);
  assert.match(usage(),/Gemini 1 次，已知 20 tokens，未估价/);
  assert.doesNotMatch(JSON.stringify(db),/sensitive-sentence|private|红色|蓝色|绿色/);
  nextDay();
  assert.match(usage(),/今天还没有/);
  run({options,result:ds});
  run({words:'让千问清除插件记录'});
  assert.deepEqual(Object.keys(db).filter(k=>db[k]),['SiriBridge.v1.recordsVersion']);
});
test('truncated answers are never spoken as complete and reported usage is counted',()=>{
  const {run}=phone();
  for(const [provider,result] of [['claude',{...ant,stop_reason:'max_tokens'}],
    ['deepseek',{...ds,choices:[{finish_reason:'length',message:{content:'private'}}]}],
    ['gemini',{...goog,candidates:[{finishReason:'MAX_TOKENS'}]}]]){
    const r=run({options:{...keys,chatRoute:chat[provider]},result});
    assert.match(r.fields.content,/未完成/);
    assert.doesNotMatch(r.fields.content,/private/);
  }
  assert.match(run({words:'查看今日用量'}).fields.content,/Claude 1 次.*10 tokens/);
});
test('built-in help and version work locally before entering any credentials',()=>{
  const {run}=phone(),options={key:'',chatRoute:'off'};
  const r=run({words:'让千问查看插件帮助',options});
  assert.equal(r.calls.length,0);
  assert.match(r.fields.content,/测试模型.*计费/);
  assert.ok(run({words:'让千问测试插件',options}).fields.content.includes(cfg.version));
  for(const [name,spec] of Object.entries(cfg.arguments))if(/key$/i.test(name))assert.equal(spec.default,undefined);
});
test('status tile reads only aggregates, no credentials and no requests',()=>{
  const {run}=phone();
  run({options:{...keys,chatRoute:chat.claude},result:ant,words:'sensitive'});
  const tile=run({script:cfg.tiles[0]});
  assert.equal(tile.calls.length,0);
  assert.match(tile.reply.content,/Claude 1 次，已知 10 tokens/);
  assert.doesNotMatch(tile.reply.content,/sensitive|fake-claude|绿色/);
});

function invite(run,args) {
  const preview=run(args);
  assert.equal(preview.calls.length,0);
  assert.match(preview.fields.content,/OpenAI 绘图将单独计费/);
  return '让千问确认绘图 '+preview.fields.content.match(/确认绘图 (\d{4})/)[1];
}
function confirmed(run,args) {
  return run({...args,words:invite(run,args)});
}
test('drawing price questions never spend tokens, create a pending order or pass to the extension',()=>{
  const {run,db}=phone();
  for(const imageRoute of [art.openai,'off']) for(const words of ['画一张图多少钱','画一张图需要收费吗','生成一张图片要多少钱',
    '请问画一幅山水画要花多少钱？','让千问帮我画一只猫怎么收费','生成一张图扣钱吗','绘图免费吗']){
    const r=run({words,options:{imageRoute}});
    assert.equal(r.calls.length,0);
    assert.match(r.fields.content,/未发起绘图/);
    assert(!db['SiriBridge.v1.pending']);
  }
});
test('natural drawing phrases need a one-time confirmation, including a separate Siri turn',()=>{
  const {run,db}=phone(),options={imageRoute:art.openai};
  for(const words of ['让千问画一张猫','让千问画一只猫','让千问生成一张猫的图片','让千问帮我画个猫','请画出一只猫。']){
    const confirm=invite(run,{options,words});
    assert.equal(run({words:'确认绘图 0000',options}).calls.length,0);
    const r=run({options,words:confirm,session:'other',result:{data:[{b64_json:png}]}});
    assert.equal(r.calls.length,1);
    assert.match(r.calls[0].url,/images\/generations$/);
    assert.match(r.request.prompt,/猫/);
    assert.match(r.fields.content,/OpenAI · 配置/);
    assert(!db['SiriBridge.v1.pending']);
    assert.equal(run({options,words:confirm}).calls.length,0);
  }
});
test('cancellation, expired request, disabled drawing, changed model and failed store prevent spending',()=>{
  const {run,advance,db}=phone(), options={imageRoute:art.openai};
  const queue=()=>invite(run,{words:'画一只海豹',options});
  for (const cancel of ['取消绘图','清除插件记录']) {
    const words=queue();
    assert.equal(run({options,words:cancel}).calls.length,0);
    assert.equal(run({options,words}).calls.length,0);
  }
  const stale=queue();
  advance(60000);
  assert.equal(run({options,words:stale}).calls.length,0);
  assert(!JSON.stringify(db).includes('海豹'));
  assert.equal(run({words:queue()}).calls.length,0);
  assert.equal(run({words:queue(),options:{...options,imageRoute:'openai/new'}}).calls.length,0);
  assert.equal(run({words:queue(),options,write:false}).calls.length,0);
  assert.equal(run({words:'画一只海豹',options,write:false}).calls.length,0);
  const once=queue();
  assert.equal(run({words:once,options,error:'timeout'}).calls.length,1);
  assert.equal(run({words:once,options}).calls.length,0);
});
test('voice selection expires at 10 minutes and cannot redirect inherited attachment or writing routes',()=>{
  const {run,advance,db}=phone(),options={...keys,memoryRoute:'last4',visionRoute:'inherit',composeRoute:'inherit'};
  const {session}=run({options,words:'confidential-OpenAI'});
  const switcher=run({options,words:'让千问切换到 Claude。'});
  assert.equal(switcher.calls.length,0);
  assert.match(switcher.fields.content,/Claude/);
  const check=run({options,words:'让千问查看当前模型'});
  assert.match(check.fields.content,/Claude.*临时/);
  assert.equal(check.calls.length,0);
  const r=run({options,session,result:ant});
  assert.match(r.calls[0].url,/anthropic/);
  assert.doesNotMatch(JSON.stringify(r.calls),/confidential-OpenAI/);
  assert.match(r.fields.content,/绿色.*\nClaude · claude-returned/);
  assert.equal(run({options,words:[img]}).calls[0].headers.Authorization,'Bearer '+fake);
  assert.equal(run({options,ua:'WritingTools'}).calls[0].headers.Authorization,'Bearer '+fake);
  assert.doesNotMatch(JSON.stringify(db),/fake-claude/);
  advance(600000);
  assert.match(run({options}).calls[0].url,/openai/);
});
test('switching is local and limited to configured providers and direct commands',()=>{
  const {run}=phone(),options={...keys,composeRoute:'inherit'};
  assert.match(run({words:'切换到 Gemini'}).fields.content,/未切换/);
  assert.match(run({words:'切换到 Gemini',options,write:false}).fields.content,/失败/);
  assert.match(run({words:'让千问换成 Deep Seek',options}).fields.content,/DeepSeek/);
  assert.match(run({words:'测试模型',options,result:ds}).fields.content,/ds-from-server/);
  assert.equal(run({words:'让千问恢复默认模型',options}).calls.length,0);
  assert.match(run({options}).calls[0].url,/openai/);
  run({words:'切换到 Gemini',options,ua:'WritingTools'});
  run({words:'我想了解如何切换到 Claude',options});
  assert.match(run({options}).calls[0].url,/openai/);
  run({words:'切换到 Gemini',options});
  assert.match(run({options:{...options,chatRoute:chat.claude},result:ant}).calls[0].url,/anthropic/);
});
test('explicit web tool sees the current query only, requires completed searches and URL annotations',()=>{
  const {run,db}=phone(),options={webRoute:chat.openai,memoryRoute:'last4',style:'do-not-send'};
  const {session}=run({options,words:'prior-secret'});
  const words='让千问联网搜索 今天的新消息';
  const result={status:'completed',model:'server-id',output:[
    {type:'web_search_call',status:'completed'},
    {type:'message',content:[{type:'output_text',text:'新闻 [来源](https://example.org/news)',
      annotations:[{type:'url_citation',url:'https://example.org/news'},{type:'url_citation',url:'javascript:bad'}]}]}
  ]};
  const r=run({options,session,words,result});
  assert.equal(r.calls.length,1);
  assert.deepEqual(r.request.tools,[{type:'web_search'}]);
  assert.equal(r.request.tool_choice,'required');
  assert.equal(r.request.max_tool_calls,1);
  assert.equal(r.request.input[0].content[0].text,'今天的新消息');
  assert.doesNotMatch(JSON.stringify(r.request),/prior-secret|do-not-send/);
  assert.match(r.fields.content,/\[来源\]\(https:\/\/example.org\/news\)\nOpenAI · server-id/);
  assert.doesNotMatch(r.fields.content,/javascript/);
  assert.doesNotMatch(JSON.stringify(db),/example.org|今天的新消息/);
  assert.match(run({words:'查看今日用量'}).fields.content,/联网请求 1 次/);
  for(const output of [result.output.slice(1),[result.output[0],...say('no citation').output]]) {
    assert.match(run({options,words,result:{...result,output}}).fields.content,/没有可核对/);
  }
});
test('web does not activate without consent or reroute non-OpenAI questions',()=>{
  const {run}=phone();
  assert.equal(defaults.webRoute,'off');
  for (const options of [{},{webRoute:chat.deepseek,...keys},{webRoute:'inherit',chatRoute:'off'}]) {
    assert.equal(run({words:'联网查一下新闻',options}).calls.length,0);
  }
  for (const words of ['今天新闻','测试模型','解释一下联网搜索']) {
    assert.equal(run({words,options:{webRoute:chat.openai}}).request.tools,undefined);
  }
});
test('source label is optional and never saved to history or inserted into a writing document',()=>{
  const {run}=phone(),options={showSource:true,memoryRoute:'last4',composeRoute:'inherit'};
  const {fields,session}=run({options});
  assert.match(fields.content,/OpenAI · 配置/);
  assert.equal(run({options,session}).request.input[1].content,'你好👋');
  assert.equal(run({options,ua:'WritingTools'}).fields.body,'你好👋');
});
test('the offline author card matches the approved original and never replaces the generated picture',()=>{
  const {run}=phone(),options={imageRoute:art.openai};
  const made=confirmed(run,{options,words:'画一张山景',result:{data:[{b64_json:png}]}});
  const card=run({words:'让千问查看插件作者',options:{key:''}});
  assert.equal(card.calls.length,0);
  assert.match(card.fields.content,/傲慢.*Yu9191/);
  const urlOverride=imageLocation(card);
  const pic=run({script:picture,method:'GET',urlOverride});
  assert.equal(pic.calls.length,0);
  assert.equal(pic.reply.response.headers['Content-Type'],'image/jpeg');
  assert(Buffer.from(pic.reply.response.body).equals(readFileSync(new URL('assets/aoman.jpg',import.meta.url))));
  assert.equal(imageLocation(run({options,words:'查看上次绘图'})),imageLocation(made));
});
test('voice recognition can spell confirmation digits individually, never across attachments',()=>{
  const {run}=phone(),options={imageRoute:art.openai,visionRoute:'inherit'};
  const code=invite(run,{words:'画一只猫',options}).replace(/\d/g,c=>'零幺二三四五六七八九'[+c]);
  const media=run({words:[img,{text:code}],options});
  assert.equal(media.calls[0].url,'https://api.openai.com/v1/responses');
  assert.equal(run({words:code,options}).calls[0].url,'https://api.openai.com/v1/images/generations');
});
test('text documents, drawing instructions and usage questions stay outside paid image generation',()=>{
  const {run,db}=phone();
  for(const words of ['让千问生成一张表格','让千问制作一张时间表','如何画一只猫','画一张猫的提示词该怎么写']){
    assert.match(run({options:{imageRoute:art.openai},words}).calls[0].url,/responses$/);
  }
  assert(!db['SiriBridge.v1.pending']);
});
test('completed web searches without rendered inline links add working Markdown citations',()=>{
  const {run}=phone();
  const result={status:'completed',output:[{type:'web_search_call',status:'completed'},
    {type:'message',content:[{type:'output_text',text:'结果。',annotations:[
      {type:'url_citation',url:'https://example.org/topic(1)'},{type:'url_citation',url:'https://example.org/topic(1)'}]}]}]};
  const r=run({options:{webRoute:chat.openai},words:'让千问联网查询新闻',result});
  assert.match(r.fields.content,/结果。\s+\[来源 1\]\(https:\/\/example.org\/topic%281%29\)/);
  assert.equal(r.fields.content.match(/example.org/g).length,1);
});
test('guided mode ignores an old voice selection, stays on the chosen provider and explains the installer',()=>{
  const {run}=phone();
  const options={...keys,chatRoute:chat.deepseek};
  run({options,words:'让千问切换到 Claude'});
  const template=execFileSync('python3',['-B','-c',
    "from build_site import OUT,preset,yaml; doc=yaml.safe_load(OUT.read_bytes()); print(yaml.safe_load(preset(doc,'deepseek','DeepSeek',[]))['http']['script'][0]['argument'])"
  ],{cwd:new URL('.',import.meta.url),encoding:'utf8'}).trim();
  const guided={options:{chatRoute:chat.deepseek,deepseekKey:keys.deepseekKey},template};
  const answer=run({...guided,result:ds});
  assert.equal(answer.calls[0].url,'https://api.deepseek.com/chat/completions');
  assert.equal(answer.calls[0].headers.Authorization,'Bearer '+keys.deepseekKey);
  const ask=words=>run({...guided,words});
  assert.match(ask('让千问查看当前模型').fields.content,/DeepSeek/);
  assert.match(ask('让千问查看插件帮助').fields.content,/安装向导/);
  const change=ask('让千问切换到 GPT');
  assert.equal(change.calls.length,0);
  assert.match(change.fields.content,/简明版/);
  assert.match(ask('让千问联网搜索今天的新闻').fields.content,/安装向导/);
});

const local=cfg.http.script[2];
const origin='https://siribridge.invalid';
const settingsHeaders={Origin:origin,'X-SiriBridge':'local','Content-Type':'application/json'};
function settingsDevice(options={},template=local.argument) {
  const device=phone(false);
  const requests=[];
  let snapshot;
  function settings(data, pages=[], headers=settingsHeaders, failWrite=false) {
    if (data) data={snapshot,...data};
    const replies=[];
    const page=!data;
    const url=origin+(page?'/':'/settings');
    assert.match(url,new RegExp(local.match));
    const opts={...defaults,...options};
    scripts[local.name].runInNewContext({
      Date:class extends Date {static now(){return device.now()}},
      $argument:template.replace(/\$\{args\.(\w+)\|json\}/g,(_,name)=>JSON.stringify(opts[name])),
      $request:{url,headers,method:page?'GET':'POST',body:JSON.stringify(data)},
      $persistentStore:{read:k=>device.db[k],write:(v,k)=>{if(failWrite)return false;device.db[k]=v;return true}},
      $httpClient:Object.fromEntries(['get','post'].map(method=>[method,(req,cb)=>{
        requests.push(req);
        const next=pages.shift();
        if (!next) throw new Error('unexpected request');
        cb(null,{status:next.code||200},JSON.stringify(next));
      }])),
      $done:({response})=>replies.push(response)
    },{timeout:1500});
    assert.equal(replies.length,1);
    const r=replies[0];
    assert.equal(r.headers['Cache-Control'],'no-store');
    assert.doesNotMatch(r.body,/sk-local-only|fake-gemini|fake-claude|fake-deepseek/);
    const result={status:r.status,...(page?{html:r.body}:JSON.parse(r.body))};
    if (result.snapshot) snapshot=result.snapshot;
    return result;
  }
  return {...device,settings,requests};
}
test('model dropdowns are local only and the local settings page masks input',()=>{
  assert.deepEqual(Object.keys(defaults),['chatRoute','composeRoute','visionRoute','pdfRoute','imageRoute','webRoute','memoryRoute','showSource','style','rates']);
  for(const k of Object.keys(defaults).slice(0,6)) assert(!cfg.arguments[k]);
  for(const k of ['memoryRoute']) {
    const f=cfg.arguments[k];
    assert.equal(f.type,'select');
    assert(f.options.length>=2 && f.options.some(o=>o.value===f.default));
  }
  const {settings,requests}=settingsDevice();
  assert.match(settings().html,/type="password"/);
  for(const h of [{},{...settingsHeaders,Origin:'https://example.org'},{...settingsHeaders,'Content-Type':'text/plain'}]){
    assert.equal(settings({action:'saveKey',key:'sk-local-only'},[],h).status,403);
  }
  assert(!settings({action:'load'}).hasKey);
  assert.equal(settings({action:'load',id:'__proto__'}).status,400);
  assert(!settings({action:'saveKey',key:'sk-local-only'},[],settingsHeaders,true).hasKey);
  assert(settings({action:'saveKey',key:'sk-local-only'}).hasKey);
  assert(settings({action:'load'}).hasKey);
  assert(!settings({action:'remove'}).hasKey);
  assert.equal(requests.length,0);
});
function live(state,provider,field='chatRoute') {
  return state.controls.find(c=>c.field===field).options.filter(o=>o.live && o.value.startsWith(provider+'/')).map(o=>o.value.slice(provider.length+1));
}
test('runtime choices are applied on the next query, survive failed refresh, and reject unknown IDs',()=>{
  const {settings,run,requests}=settingsDevice();
  settings({action:'saveKey',key:'sk-local-only'});
  const result=settings({action:'refresh'},[{data:[{id:'gpt-6-abc'},{id:'gpt-image-3'},{id:'gpt-6-realtime'},
    {id:'gpt-6-abc'},{id:'gpt-6?token=oops'},{id:'gpt-6-sk-local-only'}]}]);
  assert.equal(requests[0].url,'https://api.openai.com/v1/models');
  assert.equal(requests[0]['auto-redirect'],false);
  assert.equal(requests[0].headers.Authorization,'Bearer sk-local-only');
  assert.deepEqual([live(result,'openai'),live(result,'openai','imageRoute')],[['gpt-6-abc'],['gpt-image-3']]);
  assert(settings({action:'choose',finish:true,values:{chatRoute:'openai/gpt-made-up'}}).error);
  assert(!settings({action:'choose',finish:true,values:{chatRoute:'openai/gpt-6-abc',imageRoute:'openai/gpt-image-3'}}).error);
  const failed=settings({action:'refresh'},[{code:503}]);
  assert.match(failed.error,/完整列表/);
  assert.equal(failed.controls[0].selected,'openai/gpt-6-abc');
  const reply=run();
  assert.equal(reply.request.model,'gpt-6-abc');
  assert.equal(reply.calls[0].headers.Authorization,'Bearer sk-local-only');
  assert.equal(run({options:{chatRoute:'openai/gpt-6.2-sol'}}).calls.length,0);
  assert.equal(confirmed(run,{words:'画一只猫'}).request.model,'gpt-image-3');
  settings({action:'remove'});
  assert.equal(run().calls.length,0);
});
test('model listings use each vendor authentication scheme and handle cursors',()=>{
  const {settings,requests}=settingsDevice();
  for(const [id,key] of [['deepseek',keys.deepseekKey],['claude',keys.claudeKey],['gemini',keys.geminiKey]]){
    assert(settings({action:'saveKey',id,key}).hasKey);
  }
  const dsList=settings({action:'refresh',id:'deepseek'},[{data:[{id:'deepseek-flash'}]}]);
  assert.deepEqual(live(dsList,'deepseek'),['deepseek-flash']);
  assert.equal(requests[0].url,'https://api.deepseek.com/models');
  assert.equal(requests[0].headers.Authorization,'Bearer '+keys.deepseekKey);
  const cl=settings({action:'refresh',id:'claude'},[{data:[{id:'claude-a'}],has_more:true,last_id:'abc/def'},
      {data:[{id:'claude-b'}],has_more:false}]);
  assert.deepEqual(live(cl,'claude'),['claude-a','claude-b']);
  assert.equal(requests[2].headers['x-api-key'],keys.claudeKey);
  assert.match(requests[2].url,/after_id=abc%2Fdef/);
  const gm=settings({action:'refresh',id:'gemini'},[{models:[{name:'models/gemini-x'},
    {name:'models/gemini-bad',supportedGenerationMethods:['embedContent']}],nextPageToken:'a=b'},
    {models:[{name:'models/gemini-3-pro-image'},{name:'models/gemini-nano-banana-3'}]}]);
  assert.deepEqual([live(gm,'gemini'),live(gm,'gemini','imageRoute')],[['gemini-x'],['gemini-3-pro-image','gemini-nano-banana-3']]);
  assert.equal(requests[4].headers['x-goog-api-key'],keys.geminiKey);
  assert.match(requests[4].url,/pageToken=a%3Db/);
  for(const r of requests)assert(!r.url.includes('fake-'));
});
test('Gemini drawing binds confirmation to provider and model and serves the actual non-thought image',()=>{
  const {run}=phone(), options={imageRoute:art.gemini,...keys};
  const words='让千问画一只猫';
  const ask=run({words,options});
  assert.equal(ask.calls.length,0);
  assert.match(ask.fields.content,/Gemini.*gemini-3.1-flash-image/);
  const confirm='确认绘图 '+ask.fields.content.match(/确认绘图 (\d{4})/)[1];
  assert.equal(run({options:{...options,imageRoute:art.openai},words:confirm}).calls.length,0);
  const prompt=run({options,words}).fields.content;
  const result={modelVersion:'gemini-3.1-flash-image',candidates:[{finishReason:'STOP',content:{parts:[
    {thought:true,inlineData:{mimeType:'image/png',data:'broken'}},{inlineData:{mimeType:'image/png',data:png}}]}}]};
  const r=run({options,words:'确认绘图 '+prompt.match(/确认绘图 (\d{4})/)[1],result});
  assert.equal(r.calls[0].url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent');
  assert.equal(r.calls[0].headers['x-goog-api-key'],keys.geminiKey);
  assert.deepEqual(r.request.generationConfig.responseModalities,['IMAGE']);
  assert.equal(r.request.contents[0].parts[0].text,'猫');
  assert.equal(Buffer.from(run({script:picture,method:'GET',urlOverride:imageLocation(r)}).reply.response.body).toString('base64'),png);
  assert.match(run({words:'查看今日用量'}).fields.content,/Gemini.*绘图 1 次/);
});

test('one selection per task, same-vendor models stay separate and disabled chat never becomes a fallback',()=>{
  const {run}=phone();
  const options={chatRoute:chat.openai,composeRoute:'openai/gpt-6.2-sol',visionRoute:chat.gemini,pdfRoute:chat.claude,...keys};
  const ua='WritingTools';
  assert.equal(run({options}).request.model,'gpt-6.3-astra');
  assert.equal(run({options,ua}).request.model,'gpt-6.2-sol');
  assert.equal(run({options,words:[file],result:ant}).request.model,'claude-sonnet-5-5');
  assert.match(run({options,words:[img],result:goog}).calls[0].url,/gemini-3.8-flash/);
  const mixed=run({options,words:[img,file]});
  assert.equal(mixed.calls.length,0);
  assert.match(mixed.fields.content,/分开/);
  const off={...options,chatRoute:'off'};
  assert(run({options:off}).pass);
  assert.equal(run({options:off,ua}).request.model,'gpt-6.2-sol');
  assert.equal(run({options:{...off,composeRoute:'inherit'},ua}).calls.length,0);
  assert.equal(run({options:{...off,composeRoute:chat.claude,claudeKey:''},ua}).calls.length,0);
  assert(run({options:{...off,composeRoute:'off'},ua}).pass);
  for(const chatRoute of ['off',chat.gemini]){
    const web=run({options:{...options,chatRoute,webRoute:'openai/gpt-6.2-sol'},words:'联网搜索天气'});
    assert.equal(web.request.model,'gpt-6.2-sol');
    assert.equal(web.request.tools[0].type,'web_search');
  }
});
test('per-task settings validate as a batch, respect native changes, and clear without removing keys',()=>{
  const {settings,run}=settingsDevice();
  const choose=values=>settings({action:'choose',finish:true,values});
  settings({action:'saveKey',key:'sk-local-only'});
  settings({action:'saveKey',id:'claude',key:keys.claudeKey});
  settings({action:'refresh',id:'openai'},[{data:[{id:'gpt-6.3-astra'}]}]);
  settings({action:'refresh',id:'claude'},[{data:[{id:'claude-sonnet-5-5'}]}]);
  for(const bad of [{pdfRoute:chat.deepseek},{visionRoute:'deepseek/deepseek-v4-pro'},
    {imageRoute:chat.gemini},{webRoute:chat.claude},{memoryRoute:'last100'},{unknown:'off'}]){
    assert(choose({composeRoute:chat.claude,...bad}).error);
    assert(run({ua:'WritingTools'}).pass);
  }
  assert(!choose({composeRoute:chat.claude,visionRoute:'inherit'}).error);
  const ua='WritingTools';
  assert.equal(run({ua,result:ant}).calls[0].headers['x-api-key'],keys.claudeKey);
  assert.equal(run({ua,options:{composeRoute:'inherit'}}).request.model,'gpt-6.3-astra');
  assert(run({ua}).pass);
  assert(run({words:[img]}).request);
  assert(settings({action:'reset'}).hasKey);
  assert(run({words:[img]}).pass);
});
test('memory selection limits recalled and stored rounds, including a reduction mid-session',()=>{
  const {run,db}=phone();
  const {session}=run({options:{memoryRoute:'last4'}});
  for(const n of [1,2,4,1]){
    const options={memoryRoute:'last'+n};
    for(let i=0;i<5;i++){
      const r=run({options,session});
      assert(r.request.input.length<=2*n+1);
      if(i===4)assert.equal(r.request.input.length,2*n+1);
      assert(JSON.parse(db['SiriBridge.v1.history'])[0].messages.length<=2*n);
    }
  }
  run({session});
  assert.equal(db['SiriBridge.v1.history'],'');
});
test('guided control list restricts provider, supported tasks and stored choices to one preset',()=>{
  const template=execFileSync('python3',['-B','-c',
    "from build_site import OUT,preset,yaml; doc=yaml.safe_load(OUT.read_bytes()); print(yaml.safe_load(preset(doc,'deepseek','DeepSeek',[]))['http']['script'][2]['argument'])"
  ],{cwd:new URL('.',import.meta.url),encoding:'utf8'}).trim();
  const options={chatRoute:chat.deepseek,deepseekKey:keys.deepseekKey};
  const {settings,run}=settingsDevice(options,template);
  const list=settings({action:'load'});
  assert.deepEqual(list.controls.map(c=>c.field),['chatRoute','composeRoute','visionRoute','memoryRoute']);
  assert(list.controls.every(c=>c.options.every(o=>!o.value.includes('/') || o.value.startsWith('deepseek/'))));
  assert.equal(settings({action:'load',id:'openai'}).status,400);
  assert(settings({action:'choose',finish:true,values:{imageRoute:art.gemini}}).error);
  assert(settings({action:'choose',finish:true,values:{composeRoute:'inherit'}}).error);
  settings({action:'saveKey',id:'deepseek',key:keys.deepseekKey});
  settings({action:'refresh',id:'deepseek'},[{data:[{id:'deepseek-flash'}]}]);
  assert(!settings({action:'choose',finish:true,values:{composeRoute:'inherit'}}).error);
  const ua='WritingTools';
  assert.equal(run({template,options,ua,result:ds}).request.model,'deepseek-flash');
  assert(run({options,ua}).pass);
  assert.equal(settings({action:'add',id:'openai',label:'不允许'}).status,400);
  const extra=settings({action:'add',id:'deepseek',label:'工作'}).id;
  assert.match(extra,/^deepseek~/);
  settings({action:'saveKey',id:extra,key:'sk-secondary'});
  settings({action:'refresh',id:extra},[{data:[{id:'deepseek-flash'}]}]);
  assert.ok(settings({action:'choose',finish:true,values:{chatRoute:extra+'/deepseek-flash'}}).finished);
  assert.equal(run({template,options,result:ds}).calls[0].headers.Authorization,'Bearer sk-secondary');
});

test('native help, missing-key prompt and tile before and after refresh point to the local page',()=>{
  const page=origin+'/';
  assert.equal(cfg.openUrl,page);
  assert.equal(cfg.homepage,page);
  const first=Object.values(cfg.arguments)[0];
  assert.equal(first,cfg.arguments.setupAddress);
  assert.equal(first.type,'input');
  assert.equal(first.default,page);
  assert.match(first.title,/长按复制/);
  assert(!main.argument.includes('setupAddress') && !local.argument.includes('setupAddress'));
  assert(cfg.desc.split('\n').includes(page));
  assert(first.description.includes(cfg.tiles[0].title));
  for(const text of [cfg.desc,first.description]) {
    assert(text.includes('API Key') && text.includes('不上传给作者'));
  }
  const {run}=phone();
  const check=run({words:'让千问测试插件',options:{key:''}});
  assert.equal(check.calls.length,0);
  assert(check.fields.content.includes('Stash 首页') && check.fields.content.includes(page));
  assert(cfg.desc.startsWith('填写 API Key'));
  assert.match(first.title,/勿填密钥/);
  const fresh=run({script:cfg.tiles[0]});
  assert(fresh.reply.content.startsWith('点此填写 API Key'));
  const missing=run({options:{key:''}});
  assert.equal(missing.calls.length,0);
  assert(missing.fields.content.includes(page));
  for(const tile of [cfg.tiles[0],run({script:cfg.tiles[0]}).reply]){
    assert.equal(tile.url,page);
    assert.match(tile.title,/配置 API Key/);
  }
  const {settings,requests}=settingsDevice();
  assert.match(settings().html,/本机设置/);
  assert(!settings({action:'load'}).hasKey);
  assert(settings({action:'saveKey',key:'sk-local-only'}).hasKey);
  assert.equal(requests.length,0);
});

const endpoint='https://relay.example.org/api/v1';
const customSetup={action:'saveKey',id:'custom',base:endpoint+'/',api:'chat',key:'relay-fixture-only'};
const customChat={chatRoute:'custom/org/model-1:fast'};
const listCustom=settings=>settings({action:'refresh',id:'custom'},[{data:[{id:'org/model-1:fast'}]}]);
test('exactly four built-in providers and one custom slot, with no credential fields in the override',()=>{
  const {settings,run,requests}=settingsDevice();
  const state=settings({action:'load'});
  assert.deepEqual(state.providers.map(p=>p.name),['OpenAI','Anthropic','Gemini','DeepSeek','自定义']);
  assert(!state.controls.some(c=>c.options.some(o=>o.value.includes('/'))));
  const missing=run({options:customChat});
  assert.equal(missing.calls.length,0);
  assert.match(missing.fields.content,/自定义/);
  const saved=settings(customSetup);
  assert.equal(saved.config.base,endpoint);
  assert(!saved.config.model);
  assert(!JSON.stringify(saved).includes(customSetup.key));
  assert.equal(requests.length,0);
  assert(!settings({action:'choose',finish:true,values:{visionRoute:'custom/@local'}}).controls.find(c=>c.field==='visionRoute').selected.startsWith('custom/'));
  assert.equal(run().calls.length,0);
});
test('custom chat and writing use only their own key, with no attachments or special provider fields',()=>{
  const {settings,run}=settingsDevice();
  settings(customSetup);
  listCustom(settings);
  assert(!settings({action:'choose',finish:true,values:{...customChat,composeRoute:'inherit'}}).error);
  const result={...ds,model:'org/actual:free'};
  for(const ua of ['Siri','WritingTools']){
    const r=run({ua,result});
    assert.equal(r.calls[0].url,endpoint+'/chat/completions');
    assert.equal(r.calls[0].headers.Authorization,'Bearer '+customSetup.key);
    assert.equal(r.request.model,'org/model-1:fast');
    assert.equal(r.request.thinking,undefined);
    assert.equal(r.request.messages.at(-1).role,'user');
    assert.equal(r.fields.content || r.fields.body,'蓝色');
  }
  assert.match(run({words:'测试模型',result}).fields.content,/org\/actual:free/);
  assert.match(run({words:'查看当前模型'}).fields.content,/org\/model-1:fast/);
  for(const words of [[img],[file],[img,file]]){
    const blocked=run({words,options:{visionRoute:'inherit',pdfRoute:'inherit'}});
    assert.equal(blocked.calls.length,0);
    assert.match(blocked.fields.content,/未发送附件/);
  }
  const failed=run({code:302});
  assert.equal(failed.calls.length,1);
  assert.match(failed.fields.content,/302/);
});
test('custom Responses and account model lists support vendor/model names and preserve prior choices on failure',()=>{
  const {settings,run,requests}=settingsDevice();
  settings({...customSetup,api:'responses',model:''});
  assert.equal(run({options:customChat}).calls.length,0);
  const refresh={action:'refresh',id:'custom'};
  const state=settings(refresh,[{data:[{id:'org/a'},{id:'vendor/b:test'},{id:'org/../path'},{id:'x/embedding'},
    {id:'org/a'},{id:'org/'+customSetup.key},{id:'<span>'}]}]);
  assert.equal(requests[0].url,endpoint+'/models');
  assert.equal(requests[0].headers.Authorization,'Bearer '+customSetup.key);
  assert.equal(requests[0]['auto-redirect'],false);
  assert.deepEqual(live(state,'custom'),['org/a','vendor/b:test']);
  assert(!settings({action:'choose',finish:true,values:{chatRoute:'custom/org/a',composeRoute:'custom/vendor/b:test'}}).error);
  assert(settings(refresh,[{code:404}]).error);
  const result={...say('OK'),status:'completed',model:'org/a'};
  const r=run({result});
  assert.equal(r.calls[0].url,endpoint+'/responses');
  assert.equal(r.request.input.at(-1).content,'你好');
  assert.equal(r.request.model,'org/a');
  assert.equal(r.request.store,false);
  assert.equal(r.fields.content,'OK');
  assert.equal(run({result,ua:'WritingTools'}).request.model,'vendor/b:test');
  assert.equal(run({words:'测试模型',result:{...result,model:'gpt-6.3-astra'}}).fields.content,'接口返回的模型是 gpt-6.3-astra。');
});
test('custom account changes cannot redirect saved credentials, retain model lists, or mix chat history',()=>{
  const {settings,run,requests}=settingsDevice();
  settings({action:'saveKey',id:'openai',key:'sk-local-only'});
  assert(settings({...customSetup,key:'sk-local-only'}).error);
  const first=settings(customSetup);
  listCustom(settings);
  settings({action:'refresh',id:'openai'},[{data:[{id:'gpt-6.3-astra'}]}]);
  const next={...customSetup,base:'https://second.example.org:8443/compatible/v1',revision:first.config.revision};
  for(const key of ['',customSetup.key,'sk-local-only'])assert(settings({...next,key}).error);
  const options={};
  assert(settings({action:'choose',finish:true,values:{...customChat,memoryRoute:'last4'}}).finished);
  const {session}=run({options,words:'private chat',result:ds});
  const refresh={action:'refresh',id:'custom'};
  settings(refresh,[{data:[{id:'vendor/specific'}]}]);
  settings({action:'choose',finish:true,values:{composeRoute:'custom/vendor/specific'}});
  assert.equal(requests[0].url,endpoint+'/models');
  const second=settings({...next,key:'relay-second-fixture'});
  assert(second.hasKey && !second.error);
  assert(!JSON.stringify(second).includes('vendor/specific'));
  assert(!JSON.stringify(second).includes('relay-second-fixture'));
  const changed=run({options,session,result:ds});
  assert.equal(changed.calls.length,0);
  listCustom(settings);
  assert.equal(run({options,session,result:ds}).calls.length,0);
  assert(settings({action:'choose',finish:true,values:customChat}).finished);
  const verified=run({options,session,result:ds});
  assert.equal(verified.calls[0].url,next.base+'/chat/completions');
  assert.equal(verified.calls[0].headers.Authorization,'Bearer relay-second-fixture');
  assert(!JSON.stringify(verified.calls).includes('private chat'));
  assert(settings({...next,key:'stale-new-key'}).error);
  assert(!settings({action:'remove',id:'custom'}).hasKey);
  assert.equal(run({options}).calls.length,0);
  assert.equal(run().calls.length,0);
  assert(settings({action:'choose',finish:true,values:{chatRoute:chat.openai}}).finished);
  assert.equal(run().calls[0].headers.Authorization,'Bearer sk-local-only');
});
test('malformed bases, model IDs and formats never trigger a custom request',()=>{
  const {settings,requests}=settingsDevice();
  for(const base of ['http://test.example.org/v1',endpoint+'?key=x',endpoint+'#query',endpoint+'/../path',
    'https://user:password@relay.example.org/v1','https://siribridge.invalid/',endpoint+'/chat/completions',
    'https://relay.example.org:99999','https://relay.example.org/%2Fpath','https://relay.example.org\\@other.example.org']){
    assert(settings({...customSetup,base}).error,base);
  }
  for(const invalid of [{model:'bad?id'},{model:'../model'},{model:'x//y'},{key:'bad\nheader'},{api:'other'}])
    assert(settings({...customSetup,...invalid}).error);
  assert.equal(requests.length,0);
});
test('custom guided installation starts with local setup, restricts tasks and rejects manual model edits',()=>{
  const template=execFileSync('python3',['-B','-c',
    "from build_site import OUT,preset,yaml; doc=yaml.safe_load(OUT.read_bytes()); print(yaml.safe_load(preset(doc,'custom','自定义',['compose']))['http']['script'][0]['argument'])"
  ],{cwd:new URL('.',import.meta.url),encoding:'utf8'}).trim();
  const options={...customChat,composeRoute:'inherit'};
  const {settings,run}=settingsDevice(options,template);
  const initial=settings({action:'load'});
  assert.deepEqual(initial.providers.map(p=>p.id),['custom']);
  assert.deepEqual(initial.controls.map(c=>c.field),['chatRoute','composeRoute','memoryRoute']);
  assert.equal(settings({action:'load',id:'openai'}).status,400);
  assert.equal(run({template,options}).calls.length,0);
  const saved=settings(customSetup);
  const edit=settings({...customSetup,model:'vendor/new-id',key:'',revision:saved.config.revision});
  assert(edit.error);
  settings({action:'refresh',id:'custom'},[{data:[{id:'vendor/new-id'}]}]);
  assert(!settings({action:'choose',finish:true,values:{chatRoute:'custom/vendor/new-id'}}).error);
  const r=run({template,options,ua:'WritingTools',result:ds});
  assert.equal(r.request.model,'vendor/new-id');
  assert.equal(r.calls[0].headers.Authorization,'Bearer '+customSetup.key);
  const echo=run({template,options,result:{choices:[{finish_reason:'stop',message:{content:customSetup.key}}]}});
  assert(!echo.fields.content.includes(customSetup.key));
});

test('only live models can be chosen, and empty lists, changed keys and revoked access fail closed',()=>{
  const {settings,run,db}=settingsDevice();
  const choose=value=>settings({action:'choose',finish:true,values:{chatRoute:value}});
  const refresh=page=>settings({action:'refresh',id:'openai'},[page]);
  const list={data:[{id:'gpt-6-abc'},{id:'gpt-image-example'}]};
  const models=state=>state.controls.flatMap(c=>c.options.filter(o=>o.value.includes('/')));
  db['SiriBridge.v1.models.openai']=JSON.stringify({chat:['gpt-6.3-astra'],image:[]});
  assert.equal(models(settings({action:'load'})).length,0);
  assert(choose(chat.openai).error);
  const saved=settings({action:'saveKey',key:'sk-local-only'});
  assert.equal(models(saved).length,0);
  assert.equal(run().calls.length,0);
  assert.equal(models(refresh({code:500})).length,0);
  const first=refresh(list);
  assert(models(first).every(o=>o.live && /^openai\/gpt-(6-abc|image-example)$/.test(o.value)));
  assert(choose(chat.openai).error);
  assert(!choose('openai/gpt-6-abc').error);
  assert.equal(run().request.model,'gpt-6-abc');
  const fewer=refresh({data:[{id:'gpt-6-other'}]});
  assert.equal(fewer.controls[0].selected,'off');
  assert(choose('openai/gpt-6-abc').error);
  assert.equal(run().calls.length,0);
  assert.equal(models(refresh({data:[]})).length,0);
  for (const code of [401,403]) {
    refresh(list);
    assert.equal(models(refresh({code})).length,0);
    assert.equal(run().calls.length,0);
  }
  refresh(list);
  assert.equal(models(settings({action:'saveKey',key:'sk-new-local-fixture'})).length,0);
  assert(choose('openai/gpt-6-abc').error);
  refresh(list);
  assert.equal(models(settings({action:'remove'})).length,0);
  assert(choose('openai/gpt-6-abc').error);
});

test('setup completion requires a saved, live model and compatible inherited choices',()=>{
  const {settings}=settingsDevice();
  const finish=(values,fail=false)=>settings({action:'choose',values,finish:true},[],settingsHeaders,fail);
  const valid={chatRoute:'openai/gpt-6-example',composeRoute:'inherit'};
  assert(!finish(valid).finished);
  settings({action:'saveKey',key:'sk-local-only'});
  assert(!finish(valid).finished);
  settings({action:'refresh'},[{data:[{id:'gpt-6-example'}]}]);
  assert(!finish({}).finished);
  assert(!finish({chatRoute:'off',memoryRoute:'last1'}).finished);
  assert(!finish(valid,true).finished);
  assert(finish(valid).finished);
  assert(!finish({chatRoute:'off'}).finished);
  assert(finish({}).finished);
  settings({action:'refresh'},[{data:[{id:'gpt-6-other'}]}]);
  assert(!finish({}).finished);
  assert(!finish(valid).finished);
});

test('legacy routes skip setup and a second account never borrows the first credential or memory',()=>{
  const {settings,run,db}=settingsDevice();
  const model='gpt-6-example', list=()=>[{data:[{id:model}]}];
  settings({action:'saveKey',id:'openai',key:'sk-local-only'});
  settings({action:'refresh',id:'openai'},list());
  settings({action:'choose',finish:true,values:{chatRoute:'openai/'+model,memoryRoute:'last2'}});
  assert.equal(settings({action:'load'}).seen,true);
  assert(!db['SiriBridge.v1.setup.routes.full']);
  const second=settings({action:'add',id:'openai',label:'工作'}).id;
  assert.match(second,/^openai~/);
  assert.ok(settings({action:'add',id:'openai',label:'工作'}).error);
  settings({action:'saveKey',id:second,key:'sk-secondary'});
  settings({action:'refresh',id:second},list());
  const choose=(chat,compose)=>settings({action:'choose',finish:true,values:{chatRoute:chat+'/'+model,composeRoute:compose+'/'+model}});
  assert.equal(choose('openai',second).finished,true);
  const session='session-123';
  assert.equal(run({session,words:'first-account-message'}).calls[0].headers.Authorization,'Bearer sk-local-only');
  assert.equal(run({ua:'WritingTools'}).calls[0].headers.Authorization,'Bearer sk-secondary');
  assert.equal(choose(second,'openai').finished,true);
  run({words:'让千问切换到 GPT'});
  const r=run({session});
  assert.equal(r.calls[0].headers.Authorization,'Bearer sk-secondary');
  assert.doesNotMatch(r.calls[0].body,/first-account-message/);
  const disabled=settings({action:'toggle',id:second,enabled:false});
  assert.ok(disabled.controls.find(c=>c.field==='chatRoute').pending);
  assert.equal(run().calls.length,0);
  assert.ok(choose(second,'openai').error);
  assert.equal(run({ua:'WritingTools'}).calls[0].headers.Authorization,'Bearer sk-local-only');
  settings({action:'remove',id:second});
  assert.equal(run().calls.length,0);
  assert.ok(!db['SiriBridge.v1.credential.'+second]);
});

test('independent custom endpoints can share a model ID without sharing a key',()=>{
  const {settings,run}=settingsDevice();
  const other=settings({action:'add',id:'custom',label:'第二个'}).id;
  const model='vendor/example';
  for (const [id,domain] of [['custom','one'],[other,'two']]) {
    const base='https://'+domain+'.example.com/v1';
    const save=key=>settings({action:'saveKey',id,key,base});
    if (id===other) assert.ok(save('fake-token-one').error);
    assert.ok(!save('fake-token-'+domain).error);
    assert.ok(!settings({action:'refresh',id},[{data:[{id:model}]}]).error);
  }
  assert.equal(settings({action:'choose',finish:true,values:{
    chatRoute:'custom/'+model,composeRoute:other+'/'+model
  }}).finished,true);
  for (const [ua,domain] of [['Siri','one'],['WritingTools','two']]) {
    const [request]=run({ua}).calls;
    assert.equal(request.url,'https://'+domain+'.example.com/v1/chat/completions');
    assert.equal(request.headers.Authorization,'Bearer fake-token-'+domain);
  }
});

test('only confirmed listed probes run, activity is bounded and clearing retains preferences and credentials',()=>{
  const {settings,run,requests,expire}=settingsDevice();
  const id='openai',model='gpt-6-example';
  settings({action:'saveKey',id,key:'sk-local-only'});
  settings({action:'refresh',id},[{data:[{id:model}]}]);
  settings({action:'choose',finish:true,values:{chatRoute:id+'/'+model}});
  const prompts={chat:'answer concisely',compose:'use a letter',vision:''};
  settings({action:'preferences',theme:'dark',prompts});
  assert.match(run().request.instructions,/answer concisely/);
  const probe={action:'probe',id,model};
  assert.ok(settings(probe).error);
  assert.ok(settings({...probe,confirm:true,model:'gpt-unknown'}).error);
  assert.equal(requests.length,1);
  const ok=settings({...probe,confirm:true},[{status:'completed',output_text:'probe-secret-result',usage:{total_tokens:17}}]);
  assert.match(ok.notice,/连接成功/);
  assert.equal(ok.recent[0].tokens,17);
  assert.doesNotMatch(JSON.stringify(ok),/probe-secret-result/);
  assert.equal(JSON.parse(requests.at(-1).body).input,'Reply only with OK.');
  for(let n=0;n<9;n++) run({words:'sensitive message'});
  const state=settings({action:'load'});
  assert.equal(state.recent.length,8);
  assert.doesNotMatch(JSON.stringify(state),/sensitive message/);
  expire();
  assert.deepEqual(settings({action:'load'}).recent,[]);
  run();
  const clear=settings({action:'clear'});
  assert.deepEqual(clear.recent,[]);
  assert.deepEqual(clear.usage,[]);
  assert.equal(clear.hasKey,true);
  assert.deepEqual(clear.preferences,{theme:'dark',prompts});
  const avatar=run({script:picture,method:'GET',urlOverride:origin+'/avatar.jpg'});
  assert.deepEqual(Buffer.from(avatar.reply.response.body),readFileSync('assets/aoman.jpg'));
});

test('voice switching can use a unique extra account but does not guess between two',()=>{
  const {settings,run}=settingsDevice();
  const extra=settings({action:'add',id:'deepseek',label:'工作'}).id;
  function configure(id,key) {
    settings({action:'saveKey',id,key});
    settings({action:'refresh',id},[{data:[{id:'deepseek-flash'}]}]);
  }
  settings({action:'saveKey',id:'openai',key:'sk-local-only'});
  settings({action:'refresh',id:'openai'},[{data:[{id:'gpt-6.3-astra'}]}]);
  assert(settings({action:'choose',finish:true,values:{chatRoute:chat.openai}}).finished);
  configure(extra,'sk-secondary');
  const change=()=>run({words:'让千问切换到 DeepSeek'}).fields.content;
  assert.match(change(),/工作/);
  assert.equal(run({result:ds}).calls[0].headers.Authorization,'Bearer sk-secondary');
  configure('deepseek','sk-primary');
  assert.match(change(),/多个可用账户/);
  assert.equal(run().calls[0].headers.Authorization,'Bearer sk-local-only');
});

// Regression cases from the Beta 12 release review. Exercise the actual
// override using only in-memory HTTP callbacks and synthetic credentials.
function reviewedDevice() {
  const d=settingsDevice();
  d.bind=(key='sk-local-only')=>{
    assert(!d.settings({action:'saveKey',id:'openai',key}).error);
    return d.settings({action:'refresh',id:'openai'},[{data:[{id:chat.openai.split('/')[1]},{id:art.openai.split('/')[1]}]}]);
  };
  d.choose=values=>assert(d.settings({action:'choose',values,finish:true}).finished);
  d.first=d.bind();
  return d;
}

test('initial catalog and reset cannot activate default routes without confirmation',()=>{
  const d=reviewedDevice();
  assert(!d.first.seen && !d.first.active);
  for(const words of ['你好','测试模型','切换到 GPT']) assert.equal(d.run({words}).calls.length,0);
  assert.match(d.run({words:'测试插件'}).fields.content,/校验码/);
  assert(d.settings({action:'choose',values:{chatRoute:chat.openai}}).error);
  assert.equal(d.run().calls.length,0);
  d.choose({});
  assert.equal(d.run().calls.length,1);
  assert(!d.settings({action:'reset'}).active);
  assert.equal(d.run().calls.length,0);
});

test('replacing or removing a credential revokes default, inherited and direct model permissions',()=>{
  for (const remove of [false,true]) {
    const d=reviewedDevice();
    d.choose({chatRoute:chat.openai,visionRoute:'inherit',pdfRoute:'inherit',
      composeRoute:chat.openai,imageRoute:art.openai,webRoute:chat.openai});
    if (remove) assert(!d.settings({action:'remove',id:'openai'}).error);
    const result=d.bind('sk-replacement');
    assert(!result.active);
    assert(result.controls.find(c=>c.field==='chatRoute').pending);
    assert.match(d.run().fields.content,/选择模型/);
    for (const args of [{words:[img]},{words:[file]},{ua:'WritingTools'},{words:'联网搜索 测试'}])
      assert.equal(d.run(args).calls.length,0);
    d.choose({chatRoute:chat.openai});
    assert.equal(d.run().calls[0].headers.Authorization,'Bearer sk-replacement');
    for (const args of [{words:[img]},{words:[file]},{ua:'WritingTools'}]) assert.equal(d.run(args).calls.length,0);
  }
});

test('stale tab cannot silently select or probe a replacement endpoint with the same model ID',()=>{
  const d=settingsDevice();
  const first=d.settings(customSetup);
  const {snapshot}=listCustom(d.settings);
  assert(!d.settings({...customSetup,revision:first.config.revision,key:'second-fixture',base:'https://second.example.org/v1'}).error);
  listCustom(d.settings);
  for(const stale of [undefined,snapshot]) {
    assert(d.settings({action:'choose',finish:true,values:customChat,snapshot:stale}).error);
    assert(d.settings({action:'probe',confirm:true,id:'custom',model:'org/model-1:fast',snapshot:stale}).error);
    assert.equal(d.run().calls.length,0);
  }
  assert.equal(d.requests.length,2);
  assert(d.settings({action:'choose',values:customChat,finish:true}).finished);
  assert.equal(d.run().calls[0].url,'https://second.example.org/v1/chat/completions');
});

test('late chat, failure and image callbacks cannot repopulate cleared records',()=>{
  const d=reviewedDevice();
  d.choose({chatRoute:chat.openai,memoryRoute:'last1',imageRoute:art.openai});
  let cleared=0;
  const beforeReply=()=>{assert(!d.settings({action:'clear'}).error);cleared++};
  for (const params of [{words:'sample-before-clear'},{code:503},{error:'offline'},{image:true}]) {
    if (params.image) {
      d.run({words:'画一只猫'});
      params.words='确认绘图 '+JSON.parse(d.db['SiriBridge.v1.pending']).code;
      params.result={data:[{b64_json:png}]};
    }
    const response=d.run({...params,beforeReply});
    assert.match(response.fields.content,/已清除/);
    for (const slot of ['history','status','activity','usage','picture','data']) assert(!d.db['SiriBridge.v1.'+slot]);
  }
  assert.equal(cleared,4);
});

test('memory off immediately clears history and invalidates late replies even when re-enabled',()=>{
  const d=reviewedDevice();
  d.choose({memoryRoute:'last1'});
  const {session}=d.run({words:'old-fixture-content'});
  assert(d.db['SiriBridge.v1.history'].includes('old-fixture-content'));
  const cycle=()=>{
    d.choose({memoryRoute:'off'});
    assert(!d.db['SiriBridge.v1.history']);
    d.choose({memoryRoute:'last1'});
  };
  cycle();
  const r=d.run({session,words:'later-fixture',beforeReply:cycle});
  assert(!r.calls[0].body.includes('old-fixture-content'));
  assert(!d.db['SiriBridge.v1.history']);
  assert(!d.run({session}).calls[0].body.includes('later-fixture'));
});

test('disabling and restoring drawing cancels a still-valid confirmation',()=>{
  const d=reviewedDevice();
  d.choose({imageRoute:art.openai});
  d.run({words:'画一只狗'});
  const {code}=JSON.parse(d.db['SiriBridge.v1.pending']);
  d.choose({imageRoute:'off'});
  assert(!d.db['SiriBridge.v1.pending']);
  d.choose({imageRoute:art.openai});
  assert.equal(d.run({words:'确认绘图 '+code}).calls.length,0);
});

test('daily totals are stable across display name changes, legacy rows remain separate',()=>{
  const d=reviewedDevice();
  d.choose({});
  d.run();
  const renamed=d.settings({action:'rename',id:'openai',label:'personal'});
  assert.equal(renamed.usage[0].name,'OpenAI · personal');
  d.run();
  const rows=d.settings({action:'load'}).usage;
  assert.equal(rows.length,1);
  assert.equal(rows[0].calls,2);
  const old=JSON.parse(d.db['SiriBridge.v1.usage']);
  delete old.rows[0].slot;
  d.db['SiriBridge.v1.usage']=JSON.stringify(old);
  d.run();
  assert.deepEqual(d.settings({action:'load'}).usage.map(r=>r.calls),[2,1]);
});

test('Beta 12 confirmed defaults migrate without silently approving a different preset or a rotated key',()=>{
  const d=settingsDevice();
  const slots=d.db;
  slots['SiriBridge.v1.credential.openai']=JSON.stringify('sk-local-only');
  slots['SiriBridge.v1.models.openai']=JSON.stringify({chat:['gpt-6.3-astra'],image:[]});
  assert.equal(d.run().calls.length,0);
  slots['SiriBridge.v1.routes.full']='{}';
  assert.equal(d.run().calls.length,1);
  const guided=JSON.stringify({...defaults,guided:true,guidedProvider:'openai',profile:'openai-1',composeRoute:'inherit'});
  assert.equal(d.run({template:guided,ua:'WritingTools'}).calls.length,0);
  slots['SiriBridge.v1.routes.guided.openai-1']='{}';
  assert.equal(d.run({template:guided,ua:'WritingTools'}).calls.length,1);
  d.settings({action:'saveKey',id:'openai',key:'sk-rotated'});
  d.settings({action:'refresh',id:'openai'},[{data:[{id:'gpt-6.3-astra'}]}]);
  assert.equal(d.run().calls.length,0);
  assert.equal(d.run({template:guided,ua:'WritingTools'}).calls.length,0);
});
