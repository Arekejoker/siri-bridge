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
  const available=Object.keys(PROVIDERS).filter(i=>!opts.guided || i===opts.guidedProvider);
  const chat=resolveRoutes(opts).provider;
  const id=req.id || (available.includes(chat)?chat:available[0]);
  if (!available.includes(id)) return respond({},400);
  const p=PROVIDERS[id], keySlot='credential.'+id;
  const custom=id==='custom';
  function controls() {
    const account=available.includes('custom')?customAccount():null;
    const saved=savedRoutes(opts);
    const lists=Object.fromEntries(available.map(i=>[i,read('models.'+i)]));
    if (lists.custom?.revision!==account?.revision) delete lists.custom;
    const result=[];
    for (const [field,spec] of Object.entries(PICKS)) {
      const image=field==='imageRoute';
      const group=image?'image':'chat';
      const options=spec.options.filter(o=>!o.value.includes('/'));
      const selected=saved[field]?.value ?? opts[field];
      if (field!=='memoryRoute') {
        let supported=false;
        for (const service of available) {
          const prefix=service+'/';
          const builtins=spec.options.filter(o=>o.value.startsWith(prefix));
          if (!builtins.length) continue;
          supported=true;
          const models=new Map(builtins.map(o=>[o.value,o]));
          if (service==='custom') {
            const value='custom/@local';
            if (account?.model) models.set(value,{value,label:'自定义 · '+account.model});
            else if (account && lists.custom?.chat?.length && selected!==value) models.delete(value);
            else models.set(value,{value,label:account?'自定义 · 请选择型号':'自定义 · 请先在上方设置'});
          }
          for (const model of lists[service]?.[group] || []) {
            if (category(service,model)!==group ||
                (field==='visionRoute' && /^deepseek-v4-pro/.test(model))) continue;
            if (service==='custom' && model===account?.model && selected!==prefix+model) continue;
            const value=prefix+model;
            models.set(value,{value,label:models.get(value)?.label || PROVIDERS[service].name+' · '+model,live:true});
          }
          if (selected.startsWith(prefix) && !models.has(selected) && (service==='custom'?customID:validID)(selected.slice(prefix.length)))
            models.set(selected,{value:selected,label:PROVIDERS[service].name+' · '+selected.slice(prefix.length)+'（已选）'});
          options.push(...models.values());
        }
        if (!supported) continue;
      }
      result.push({field,title:spec.title,description:spec.description,base:opts[field],selected,options});
    }
    return result;
  }
  function state(error) {
    const account=custom && customAccount();
    const config=account ? {base:account.base,api:account.api,model:account.model,revision:account.revision} : undefined;
    return respond({id,config,customModelSet:available.includes('custom') && !!customAccount()?.model,
      providers:available.map(i=>({id:i,name:PROVIDERS[i].label || PROVIDERS[i].name,hasKey:!!read('credential.'+i)})),
      hasKey:!!read(keySlot),controls:controls(),updated:read('models.'+id)?.at,error});
  }
  if (req.action==='load') return state();
  if (req.action==='refresh') {
    const account=custom?customAccount():null;
    const key=custom ? account?.key : read(keySlot);
    if (!key) return state('请先保存密钥。');
    return refreshModels(id,key,state,account);
  }
  if (req.action==='saveKey' || req.action==='remove') {
    const remove=req.action==='remove';
    let key=remove?null:String(req.key||'').trim().replace(/^Bearer\s+/i,'');
    if (custom && !remove) {
      const prior=customAccount();
      const base=customBase(req.base), api=req.api || 'chat', model=String(req.model||'').trim();
      if (!base || !['chat','responses'].includes(api))
        return state('请填写 HTTPS 基础地址，保留版本路径，去掉查询参数和具体接口名。');
      if (prior && req.revision!==prior.revision) return state('设置已变化，请重新加载页面。');
      if (prior && base===prior.base && !key) key=prior.key;
      if (!key || (prior && base!==prior.base && prior.key===key))
        return state('请为此地址填写独立的 API Key，换地址不能沿用原密钥。');
      if (key.length>2048 || !/^[!-~]+$/.test(key) || /^(?:sk-admin-|sk-proj-|sk-ant-|AIza|AQ\.)/i.test(key) ||
          Object.keys(PROVIDERS).some(i=>i!=='custom' && read('credential.'+i)===key))
        return state('请使用自定义服务商专用的密钥，不要复用官方密钥。');
      if (model && !customID(model)) return state('请核对模型 ID，支持厂商名/模型名。');
      if (base.includes(key) || model.includes(key)) return state('请勿将密钥写入地址或模型 ID。');
      const same=prior && base===prior.base && api===prior.api && key===prior.key;
      const revision=same?prior.revision:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
      const account={base,api,key,model,revision};
      if (same) return state(save(keySlot,account)?undefined:'配置写入失败。');
      // Store endpoint and key together. A failed write cannot pair a new URL with a previous key.
      key=account;
    } else if (!remove) {
      if (customAccount()?.key===key) return state('请勿复用自定义接口的密钥。');
      const problem=routeProblem({id,name:p.name,model:DEFAULTS[id],key},'chat');
      if (problem || key.length>2048) return state(problem || '密钥过长。');
    }
    // A new account must not inherit the previous conversation or pending order.
    if (![!custom || save('voice',null),save('history',null),save('pending',null),save('choice.'+id,null),
        save('models.'+id,null)].every(Boolean) || !save(keySlot,key)) return state('本机写入失败，请重新检查。');
    return state();
  }
  if (req.action==='reset') return state(save(routeSlot(opts),null)?undefined:'无法恢复 Stash 参数。');
  if (req.action==='choose') {
    const choices=savedRoutes(opts);
    const allowed=controls();
    if (!req.values || typeof req.values!=='object') return state('请检查所选功能。');
    for (const [field,value] of Object.entries(req.values)) {
      const control=allowed.find(c=>c.field===field);
      if (!control?.options.some(o=>o.value===value)) return state('请选择列表中的模型。');
      if (value===opts[field]) delete choices[field];
      else choices[field]={base:opts[field],value,revision:value.startsWith('custom/')?customAccount()?.revision:undefined};
    }
    return state(save(routeSlot(opts),choices)?undefined:'设置保存失败。');
  }
  return respond({},400);
}
try { settings(); } catch { respond({error:'请检查当前覆写配置。'},400); }
