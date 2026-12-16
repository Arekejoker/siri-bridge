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
    const saved=savedRoutes(opts);
    const lists=Object.fromEntries(available.map(i=>[i,modelCatalog(i)]));
    const result=[];
    for (const [field,spec] of Object.entries(PICKS)) {
      const group=field==='imageRoute'?'image':'chat';
      const options=spec.options.filter(o=>!o.value.includes('/'));
      if (field!=='memoryRoute') {
        const labels=new Map(spec.options.map(o=>[o.value,o.label]));
        const services=available.filter(id=>spec.options.some(o=>o.value.startsWith(id+'/')));
        if (!services.length) continue;
        for (const service of services) {
          for (const model of lists[service]?.[group] || []) {
            if (category(service,model)!==group ||
                (field==='visionRoute' && /^deepseek-v4-pro/.test(model))) continue;
            const value=service+'/'+model;
            options.push({value,label:labels.get(value) || PROVIDERS[service].name+' · '+model,live:true});
          }
        }
      }
      const visible=value=>options.some(o=>o.value===value)?value:'off';
      const configured=saved[field]?.value ?? opts[field];
      const selected=visible(configured);
      result.push({field,title:spec.title,description:spec.description,base:visible(opts[field]),
        selected,pending:selected!==configured,options});
    }
    return result;
  }
  function state(error,finished=false) {
    const account=custom && customAccount();
    const config=account ? {base:account.base,api:account.api,revision:account.revision} : undefined;
    return respond({id,config,finished,
      providers:available.map(i=>({id:i,name:PROVIDERS[i].label || PROVIDERS[i].name,hasKey:!!read('credential.'+i)})),
      hasKey:!!read(keySlot),controls:controls(),updated:modelCatalog(id)?.at,error});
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
      const base=customBase(req.base), api=req.api || 'chat';
      if (!base || !['chat','responses'].includes(api))
        return state('请填写 HTTPS 基础地址，保留版本路径，去掉查询参数和具体接口名。');
      if (prior && req.revision!==prior.revision) return state('设置已变化，请重新加载页面。');
      if (prior && base===prior.base && !key) key=prior.key;
      if (!key || (prior && base!==prior.base && prior.key===key))
        return state('请为此地址填写独立的 API Key，换地址不能沿用原密钥。');
      if (key.length>2048 || !/^[!-~]+$/.test(key) || /^(?:sk-admin-|sk-proj-|sk-ant-|AIza|AQ\.)/i.test(key) ||
          Object.keys(PROVIDERS).some(i=>i!=='custom' && read('credential.'+i)===key))
        return state('请使用自定义服务商专用的密钥，不要复用官方密钥。');
      if (req.model) return state('请刷新列表后在下一步选择型号。');
      if (base.includes(key)) return state('请勿将密钥写入地址。');
      const same=prior && base===prior.base && api===prior.api && key===prior.key;
      const revision=same?prior.revision:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
      const account={base,api,key,revision};
      if (same) return state(save(keySlot,account)?undefined:'配置写入失败。');
      // Store endpoint and key together. A failed write cannot pair a new URL with a previous key.
      key=account;
    } else if (!remove) {
      if (customAccount()?.key===key) return state('请勿复用自定义接口的密钥。');
      const problem=routeProblem({id,name:p.name,model:DEFAULTS[id],key},'chat',true);
      if (problem || key.length>2048) return state(problem || '密钥过长。');
    }
    // A new account must not inherit the previous conversation or pending order.
    if (![save('voice',null),save('history',null),save('pending',null),save('choice.'+id,null),
        save('models.'+id,null)].every(Boolean) || !save(keySlot,key)) return state('本机写入失败，请重新检查。');
    return state();
  }
  if (req.action==='reset') return state(save(routeSlot(opts),null)?undefined:'无法恢复默认选项。');
  if (req.action==='choose') {
    const choices=savedRoutes(opts);
    const allowed=controls();
    if (!req.values || typeof req.values!=='object') return state('请检查所选功能。');
    for (const [field,value] of Object.entries(req.values)) {
      const control=allowed.find(c=>c.field===field);
      if (!control?.options.some(o=>o.value===value)) return state('请选择列表中的模型。');
      if (value==='inherit') {
        const chat=req.values.chatRoute ?? allowed.find(c=>c.field==='chatRoute').selected;
        if (!control.options.some(o=>o.live && o.value===chat)) return state('默认对话模型不支持此功能，请单独选模型。');
      }
      if (value===opts[field]) delete choices[field];
      else choices[field]={base:opts[field],value,revision:value.startsWith('custom/')?customAccount()?.revision:undefined};
    }
    // Re-check the complete selection against the current catalog, including
    // unchanged rows. Another tab may have replaced a key or refreshed the list.
    if (req.finish===true) {
      const value=c=>req.values[c.field] ?? (c.pending?'':c.selected);
      const chat=value(allowed.find(c=>c.field==='chatRoute'));
      let active=false;
      for (const c of allowed) {
        const selected=value(c);
        if (!selected) return state('请为待选择的功能选择型号或关闭。');
        if (selected==='inherit' && !c.options.some(o=>o.live && o.value===chat))
          return state('默认对话模型不支持此功能，请单独选模型。');
        if (c.options.some(o=>o.live && o.value===selected)) active=true;
      }
      if (!active) return state('请至少选择一个可用型号。');
    }
    if (!save(routeSlot(opts),choices)) return state('设置保存失败。');
    return state(undefined,req.finish===true);
  }
  return respond({},400);
}
try { settings(); } catch { respond({error:'请检查当前插件配置。'},400); }
