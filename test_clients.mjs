// Parse the actual per-client install files and run their referenced scripts offline.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const root = new URL('./out/install/',import.meta.url);
const read = file => readFileSync(new URL(file,root),'utf8');
const catalog = JSON.parse(read('catalog.js').slice('const catalog = '.length,-2));
const origin = 'https://siribridge.invalid';
const siri = 'https://prod-yabuli.qianwen.com/v1/sessions/responses';
const secret = 'sk-offline-fixture';
const headers = {Origin:origin,'Content-Type':'application/json','X-SiriBridge':'local'};
const answer = {status:'completed',model:'gpt-6-example',output_text:'offline answer'};

function parse(client,file) {
  const text=read(file), routes=[];
  const hosts=text.match(/^hostname = (.*)$/m)[1];
  assert.equal(hosts,(['surge','shadowrocket'].includes(client)?'%APPEND% ':'')+'siribridge.invalid, prod-yabuli.qianwen.com');
  assert(!/ca-p12|ca-passphrase|\[Proxy|\[General|\[Rule|\[Server/i.test(text));
  for (const line of text.split('\n')) {
    if(!line || line.startsWith('#') || line.startsWith('[') || line.startsWith('hostname')) continue;
    let pattern,url;
    if(client==='quantumult') {
      [,pattern,url]=line.match(/^(\S+) url script-(?:request-body|echo-response|analyze-echo-response) (\S+)$/);
    } else {
      pattern=client==='loon'?line.match(/^http-request (\S+) /)[1]:line.match(/type=http-request, pattern=([^,]+),/)[1];
      url=line.match(/script-path=([^,]+)/)[1];
      assert(line.includes('Picture')?line.includes('binary-body-mode=true'):line.includes('requires-body=true'));
    }
    assert(url.startsWith(catalog.base+'clients/'));
    const path=url.slice(catalog.base.length);
    const source=read(path), hash=createHash('sha256').update(source).digest('hex').slice(0,16);
    assert(path.endsWith('-'+hash+'.js'));
    assert(!source.includes('__RUN__'));
    routes.push({match:new RegExp(pattern),script:new vm.Script(source,{filename:path})});
  }
  assert.equal(routes.length,client==='quantumult'?4:3);
  for(const url of [siri+'/extra','https://example.org/',origin+'/settings?key=x',origin+'/other'])
    assert(!routes.some(r=>r.match.test(url)));
  return routes;
}

for (const [id,{file}] of Object.entries(catalog.clients)) {
  test(id+' · settings, storage, model listing, Siri, pass-through, picture and key removal',async()=>{
    const routes=parse(id,file);
    const db=new Map(), calls=[];
    const qx=id==='quantumult';
    function handle(method,req) {
      calls.push([method,req.url]);
      assert.equal(req.headers.Authorization,'Bearer '+secret);
      assert.equal(qx?req.opts.redirection:req['auto-redirect'],false);
      assert(!req.url.includes(secret));
      if(method==='GET') {
        assert.equal(req.url,'https://api.openai.com/v1/models');
        return JSON.stringify({data:[{id:'gpt-6-example'}]});
      }
      assert.equal(req.url,'https://api.openai.com/v1/responses');
      assert.equal(JSON.parse(req.body).model,answer.model);
      return JSON.stringify(answer);
    }
    async function run(request) {
      const match=routes.filter(r=>r.match.test(request.url));
      assert.equal(match.length,1);
      const done=[];
      const env={$request:request,$done:x=>done.push(x),console:{log:()=>{}}};
      const readKey=k=>db.get(k), write=(v,k)=>{db.set(k,v);return true;};
      if(qx) {
        env.$prefs={valueForKey:readKey,setValueForKey:write};
        env.$task={fetch:req=>Promise.resolve({statusCode:200,body:handle(req.method,req)})};
      } else {
        env.$persistentStore={read:readKey,write};
        const send=method=>(req,cb)=>cb(null,{status:200},handle(method,req));
        env.$httpClient={get:send('GET'),post:send('POST')};
      }
      match[0].script.runInNewContext(env,{timeout:1500});
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(done.length,1);
      if(!Object.keys(done[0]).length) return null;
      const res=qx?done[0]:done[0].response;
      if(qx) assert.match(res.status,/^HTTP\/1.1 (200 OK|403 Forbidden)$/);
      else assert.equal(typeof res.status,'number');
      assert(!String(res.body).includes(secret));
      return res;
    }
    const settings=async data=>JSON.parse((await run({url:origin+'/settings',method:'POST',headers,body:JSON.stringify(data)})).body);
    const ask=words=>run({url:siri,method:'POST',headers:{'User-Agent':'Siri'},
      body:JSON.stringify({input:[{type:'message',message:{role:'user',content:words}}]})});
    const page=await run({url:origin+'/',method:'GET',headers:{}});
    const avatar=await run({url:origin+'/avatar.jpg',method:'GET',headers:{}});
    assert.deepEqual([...new Uint8Array(qx?avatar.bodyBytes:avatar.body).slice(0,3)],[255,216,255]);
    assert.match(page.body,/type="password"/);
    assert.equal(page.headers['Cache-Control'],'no-store');
    assert.equal((await run({url:origin+'/settings',method:'POST',headers:{},body:'{}'})).status,qx?'HTTP/1.1 403 Forbidden':403);
    const check=(await ask('让千问测试插件')).body;
    assert.match(check,/已在本机生效/);
    assert.match(check,/Safari/);
    assert.doesNotMatch(check,/Stash 首页/);
    assert.equal(await run({url:siri,method:'POST',headers:{},body:'{}'}),null);
    assert((await settings({action:'saveKey',key:secret})).hasKey);
    const pic=await ask('让千问测试图片');
    const url=JSON.parse(db.get('SiriBridge.v1.sample')).url;
    assert(pic.body.includes(url));
    const image=await run({url,method:'GET',headers:{}});
    const bytes=new Uint8Array(qx?image.bodyBytes:image.body);
    assert.deepEqual([...bytes.slice(0,4)],[137,80,78,71]);
    assert.equal(calls.length,0);
    const {updated,snapshot}=await settings({action:'refresh'});
    assert(updated);
    assert(!(await settings({action:'choose',snapshot,finish:true,values:{chatRoute:'openai/'+answer.model}})).error);
    assert.match((await ask('你好')).body,/offline answer/);
    assert(!(await settings({action:'remove'})).hasKey);
    assert.match((await ask('你好')).body,/API Key/);
    assert.equal(calls.length,2);
  });
}
