// Only the private, in-app settings origin can update the local preferences.
const ORIGIN='https://siribridge.invalid';
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"};
function respond(value,status=200,html=false) {
  return $done({response:{status,headers:{...headers,'Content-Type':(html?'text/html':'application/json')+'; charset=utf-8'},
    body:html?value:JSON.stringify(value)}});
}
function settings() {
  if ($request.url===ORIGIN+'/' && $request.method==='GET') return respond(__PAGE__,200,true);
  const h={};
  for (const [k,v] of Object.entries($request.headers||{})) h[k.toLowerCase()]=v;
  if ($request.url!==ORIGIN+'/settings' || $request.method!=='POST' || h.origin!==ORIGIN ||
      h['x-siribridge']!=='local' || !/^application\/json(?:;|$)/i.test(h['content-type'])) return respond({},403);
  const opts=typeof $argument==='string'?JSON.parse($argument):$argument;
  const req=typeof $request.body==='string'?JSON.parse($request.body):$request.body;
  const available=Object.keys(PROVIDERS).filter(i=>!opts.guided || i===opts.provider);
  const id=req.id || opts.provider;
  if (!available.includes(id)) return respond({},400);
  const p=PROVIDERS[id], keySlot='credential.'+id;
  const fields=[p.model,...(p.image && (!opts.guided || opts.image)?[p.image]:[])];
  const allowed=(field,model)=>PICKS[field].some(o=>o.value===model) ||
    read('models.'+id)?.[field===p.model?'chat':'image']?.includes(model);
  function state(error) {
    const selected=read('choice.'+id) || {};
    const list=read('models.'+id);
    const controls=fields.map(field=>{
      const group=field===p.model?'chat':'image';
      const value=selected[field];
      return {field,group,base:opts[field],defaults:PICKS[field],models:list?.[group] || [],
        selected:value?.base===opts[field] && validID(value.id)?value.id:''};
    });
    return respond({id,providers:available.map(i=>({id:i,name:PROVIDERS[i].name})),
      hasKey:!!read(keySlot),controls,updated:list?.at,error,
      image:opts.image?opts.imageProvider:null,chat:opts.provider});
  }
  if (req.action==='load') return state();
  if (req.action==='refresh') {
    const key=read(keySlot);
    if (!key) return state('请先保存密钥。');
    return refreshModels(id,key,state);
  }
  if (req.action==='saveKey' || req.action==='remove') {
    const remove=req.action==='remove';
    const key=remove?null:String(req.key||'').trim().replace(/^Bearer\s+/i,'');
    if (!remove) {
      const problem=routeProblem({id,name:p.name,model:opts[p.model],key},'chat');
      if (problem || key.length>2048) return state(problem || '密钥过长。');
    }
    // A new account must not inherit the previous conversation or pending order.
    if (![save('history',null),save('pending',null),save('choice.'+id,null),
        save('models.'+id,null)].every(Boolean) || !save(keySlot,key)) return state('本机写入失败，请重新检查。');
    return state();
  }
  if (req.action==='choose') {
    const choices=read('choice.'+id) || {};
    for (const field of fields) {
      const model=req.values?.[field];
      if (model==='') {delete choices[field];continue;}
      const prior=read('choice.'+id)?.[field];
      if (!validID(model) || (!allowed(field,model) && !(prior?.id===model && prior.base===opts[field])))
        return state('请选择列表中的模型。');
      choices[field]={base:opts[field],id:model};
    }
    return state(save('choice.'+id,choices)?undefined:'设置保存失败。');
  }
  return respond({},400);
}
try { settings(); } catch { respond({error:'请检查当前覆写配置。'},400); }
