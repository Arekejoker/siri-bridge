// Only the private, in-app settings origin can update the local preferences.
const ORIGIN='https://siribridge.invalid';
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; connect-src 'self'; img-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"};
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
  const index=accountIndex();
  const slots=accountSlots();
  const available=slots.filter(k=>!opts.guided || kindOf(k)===opts.guidedProvider);
  const resolved=resolveRoutes(opts);
  const chat=resolved.provider;
  let id=req.id || (available.includes(chat)?chat:available[0]);
  if (!available.includes(id)) return respond({},400);
  const type=kindOf(id), p=PROVIDERS[type], keySlot='credential.'+id;
  const custom=type==='custom';
  const accountName=slot=>{
    const provider=PROVIDERS[kindOf(slot)];
    return (provider.label || provider.name)+(index[slot]?.label?' · '+index[slot].label:'');
  };
  function snapshot() {
    const revisions=Object.fromEntries(available.map(slot=>[slot,accountRevision(slot)]));
    const saved=read(routeSlot(opts));
    return {profile:routeSlot(opts),version:saved ? saved.$version ?? 'legacy' : null,revisions};
  }
  function controls() {
    const saved=savedRoutes(opts) || {};
    const lists=Object.fromEntries(available.map(i=>[i,modelCatalog(i)]));
    const result=[];
    for (const [field,spec] of Object.entries(PICKS)) {
      const group=field==='imageRoute'?'image':'chat';
      const options=spec.options.filter(o=>!o.value.includes('/'));
      if (field!=='memoryRoute') {
        const labels=new Map(spec.options.map(o=>[o.value,o.label]));
        const services=available.filter(slot=>spec.options.some(o=>o.value.startsWith(kindOf(slot)+'/')));
        if (!services.length) continue;
        for (const slot of services) {
          const service=kindOf(slot);
          for (const model of lists[slot]?.[group] || []) {
            if (category(service,model)!==group ||
                (field==='visionRoute' && /^deepseek-v4-pro/.test(model))) continue;
            const value=slot+'/'+model;
            options.push({value,label:(!index[slot]?.label && labels.get(value)) || accountName(slot)+' · '+model,live:true});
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
  function state(error,finished=false,notice) {
    const account=kindOf(id)==='custom' && customAccount(id);
    const config=account ? {base:account.base,api:account.api,revision:account.revision} : undefined;
    const fields=controls();
    const approved=!!read(routeSlot(opts));
    const active=approved && fields.some(c=>c.options.some(o=>o.live && o.value===c.selected));
    const providers=available.map(slot=>{
      const list=modelCatalog(slot);
      return {id:slot,type:kindOf(slot),name:accountName(slot),label:index[slot]?.label || '',
        hasKey:!!accountKey(slot),enabled:accountEnabled(slot),count:(list?.chat.length||0)+(list?.image.length||0)};
    });
    const seen=!!read('setup.'+routeSlot(opts)) || approved;
    return respond({id,config,snapshot:snapshot(),finished,notice,providers,approved,active,seen,guided:!!opts.guided,
      hasKey:!!accountKey(id),controls:fields,updated:modelCatalog(id)?.at,error,
      usage:totals().rows,recent:recentActivity(),preferences:read('preferences') || {}});
  }
  if (req.action==='load') return state();
  if (['choose','probe','reset'].includes(req.action) &&
      JSON.stringify(req.snapshot)!==JSON.stringify(snapshot()))
    return state('账户或功能已变化，请核对当前账户和型号后重新选择。');
  if (req.action==='preferences') {
    if (!['system','light','dark'].includes(req.theme)) return state('请选择外观。');
    const prompts={};
    for (const field of ['chat','compose','vision']) {
      const value=req.prompts?.[field];
      if (typeof value!=='string' || value.length>1000) return state('每条提示词最多 1000 字。');
      prompts[field]=value.trim();
    }
    return state(save('preferences',{theme:req.theme,prompts})?undefined:'设置保存失败。');
  }
  if (req.action==='clear') return state(clearRecords()?undefined:'部分本机记录清除失败。');
  if (req.action==='add' || req.action==='rename') {
    const label=String(req.label||'').trim();
    if (!label || label.length>24 || /[\x00-\x1f]|(?:sk-|key_|AIza|AQ\.)/i.test(label) ||
        slots.some(k=>accountKey(k) && label.includes(accountKey(k))))
      return state('请填写 1 到 24 字的账户备注，勿填密钥。');
    if (available.some(k=>kindOf(k)===type && index[k]?.label===label && (req.action==='add' || k!==id)))
      return state('该备注已使用，请换一个。');
    const target=req.action==='add'?type+'~'+Date.now().toString(36)+Math.random().toString(36).slice(2):id;
    index[target]={...index[target],label};
    if (!save('accounts',index)) return state('账户保存失败。');
    if (target!==id) available.push(target);
    id=target;
    return state();
  }
  if (req.action==='toggle') {
    if (typeof req.enabled!=='boolean' || !accountKey(id)) return state('请先添加密钥。');
    if (!req.enabled && pendingDrawing()?.provider===id && !save('pending',null)) return state('无法取消待确认绘图。');
    index[id]={...index[id],disabled:!req.enabled};
    if (!save('accounts',index)) return state('账户保存失败。');
    return state();
  }
  if (req.action==='probe') {
    if (req.confirm!==true || typeof req.model!=='string' || !controls().find(c=>c.field==='chatRoute')
        .options.some(o=>o.live && o.value===id+'/'+req.model)) return state('请选择当前账户的对话模型并确认测试。');
    const route=selectRoute({...opts,chat:true,chatRoute:id+'/'+req.model,provider:id},'chat');
    const issue=route && routeProblem(route,'chat');
    if (!route || issue) return state(issue || '账户不可用。');
    const request=makeRequest(route,{probe:true,prior:[],media:[]});
    const start=Date.now(), records=read('recordsVersion');
    request.timeout=25;
    return $httpClient.post(request,(err,res,raw)=>{
      if (read('recordsVersion')!==records) return state('已清除记录，本次测试结果已丢弃。');
      if (accountKey(id)!==route.key || !accountEnabled(id) ||
          accountRevision(id)!==route.revision) return state('账户已变更，请重新测试。');
      const status=Number(res?.status ?? res?.statusCode);
      const entry={provider:route.name,feature:'测试连接',model:route.model,at:Date.now(),ms:Date.now()-start};
      try {
        if (err || status!==200) throw Error();
        const data=typeof raw==='string'?JSON.parse(raw):raw;
        const reply=responseDetails(route,data);
        if (!reply.complete || !reply.text?.trim()) throw Error();
        const usage=counts(type,data);
        track(route,'chat',usage,opts.rates);
        recordActivity({...entry,tokens:usage.total,result:'连接成功'});
        return state(undefined,false,'连接成功 · '+entry.ms+' ms');
      } catch {
        recordActivity({...entry,result:'连接测试失败'});
        return state('测试失败'+(status?'（HTTP '+status+'）':'')+'，请检查权限或额度。');
      }
    });
  }
  if (req.action==='refresh') {
    const account=custom?customAccount(id):null;
    const key=accountKey(id);
    if (!key) return state('请先保存密钥。');
    if (!accountEnabled(id)) return state('请先启用该账户。');
    return refreshModels(id,key,state,account);
  }
  if (req.action==='saveKey' || req.action==='remove') {
    const remove=req.action==='remove';
    let key=remove?null:String(req.key||'').trim().replace(/^Bearer\s+/i,'');
    if (custom && !remove) {
      const prior=customAccount(id);
      const base=customBase(req.base), api=req.api || 'chat';
      if (!base || !['chat','responses'].includes(api))
        return state('请填写 HTTPS 基础地址，保留版本路径，去掉查询参数和具体接口名。');
      if (prior && req.revision!==prior.revision) return state('设置已变化，请重新加载页面。');
      if (prior && base===prior.base && !key) key=prior.key;
      if (!key || (prior && base!==prior.base && prior.key===key))
        return state('请为此地址填写独立的 API Key，换地址不能沿用原密钥。');
      if (key.length>2048 || !/^[!-~]+$/.test(key) || /^(?:sk-admin-|sk-proj-|sk-ant-|AIza|AQ\.)/i.test(key) ||
          slots.some(i=>i!==id && accountKey(i)===key))
        return state('请使用自定义服务商专用的密钥，不要复用官方密钥。');
      if (req.model) return state('请刷新列表后在下一步选择型号。');
      if (base.includes(key)) return state('请勿将密钥写入地址。');
      const same=prior && base===prior.base && api===prior.api && key===prior.key;
      const revision=same?prior.revision:changeStamp();
      const account={base,api,key,revision};
      if (same) return state(save(keySlot,account)?undefined:'配置写入失败。');
      // Store endpoint and key together. A failed write cannot pair a new URL with a previous key.
      key=account;
    } else if (!remove) {
      if (slots.some(i=>kindOf(i)==='custom' && accountKey(i)===key)) return state('请勿复用自定义接口的密钥。');
      const problem=routeProblem({id:type,name:p.name,model:DEFAULTS[type],key},'chat',true);
      if (problem || key.length>2048) return state(problem || '密钥过长。');
      if (key===accountKey(id)) return state();
      key={key,revision:changeStamp()};
    }
    // A new account must not inherit the previous conversation or pending order.
    if (![save('memoryVersion',changeStamp()),save('voice',null),save('history',null),save('pending',null),save('choice.'+id,null),
        save('models.'+id,null)].every(Boolean) || !save(keySlot,key)) return state('本机写入失败，请重新检查。');
    if (remove && index[id]) {
      delete index[id];
      if (!save('accounts',index)) return state('密钥已删除，账户列表更新失败。');
      if (id!==type) {
        available.splice(available.indexOf(id),1);
        id=type;
      }
    }
    return state();
  }
  function invalidateTransient(memory,image) {
    if (memory && (!save('memoryVersion',changeStamp()) || !save('history',null))) return false;
    return !image || save('pending',null);
  }
  if (req.action==='reset') {
    if (!invalidateTransient(true,true) || !save('voice',null) || !save(routeSlot(opts),null))
      return state('无法恢复默认选项。');
    return state();
  }
  if (req.action==='choose') {
    const choices=savedRoutes(opts) || {};
    const allowed=controls();
    if (!req.values || typeof req.values!=='object') return state('请检查所选功能。');
    for (const [field,value] of Object.entries(req.values)) {
      const control=allowed.find(c=>c.field===field);
      if (!control?.options.some(o=>o.value===value)) return state('请选择列表中的模型。');
      if (value===opts[field]) delete choices[field];
      else choices[field]={base:opts[field],value};
    }
    // Re-check the complete selection against the current catalog, including
    // unchanged rows. Another tab may have replaced a key or refreshed the list.
    const value=c=>req.values[c.field] ?? (c.pending?'':c.selected);
    const chat=value(allowed.find(c=>c.field==='chatRoute'));
    let active=false;
    for (const c of allowed) {
      const selected=value(c);
      if (!selected) return state('请为待选择的功能选择型号或关闭。');
      if (selected==='inherit' && !c.options.some(o=>o.live && o.value===chat))
        return state('默认对话模型不支持此功能，请单独选模型。');
      if (c.options.some(o=>o.live && o.value===selected)) {
        active=true;
        const slot=selected.split('/')[0];
        // Pin even unchanged defaults to the credential the user reviewed.
        choices[c.field]={base:opts[c.field],value:selected,revision:req.snapshot.revisions[slot]};
      }
    }
    if (req.finish===true && !active) return state('请至少选择一个可用型号。');
    if (active && req.finish!==true) return state('请确认并保存功能设置。');
    const memory=choices.memoryRoute?.value ?? opts.memoryRoute;
    const image=choices.imageRoute?.value ?? opts.imageRoute;
    if (!invalidateTransient(memory!==resolved.memoryRoute,image!==resolved.imageRoute))
      return state('无法清除旧记录，请重试。');
    if (JSON.stringify(snapshot())!==JSON.stringify(req.snapshot)) return state('配置已变化，请重新选择。');
    choices.$version=changeStamp();
    if (!save(routeSlot(opts),choices)) return state('设置保存失败。');
    return state(undefined,req.finish===true);
  }
  return respond({},400);
}
try { settings(); } catch { respond({error:'请检查当前插件配置。'},400); }
