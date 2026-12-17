// Built-in endpoints are fixed. Only the custom slot uses a locally saved base URL.
const PROVIDERS = {
  openai: {name:'OpenAI'}, claude: {name:'Claude',label:'Anthropic'},
  gemini: {name:'Gemini'}, deepseek: {name:'DeepSeek'}, custom: {name:'自定义'}
};
const DEFAULTS=__DEFAULTS__;
const validID = s => typeof s === 'string' && /^[a-z0-9_.:-]{1,100}$/i.test(s) &&
  !/^(?:sk-|key_|AIza|AQ\.)/i.test(s);
// Stash script contexts need not expose the browser URL class. Accept a narrow
// HTTPS authority and plain path only. Never accept credentials, queries or fragments.
function customBase(input) {
  if (typeof input!=='string' || input.length>512) return;
  const m=/^https:\/\/([a-z0-9.-]+)(?::([0-9]{1,5}))?((?:\/[a-z0-9._~-]+)*)\/?$/i.exec(input.trim());
  if (!m) return;
  const host=m[1].toLowerCase(), labels=host.split('.'), path=m[3];
  if (host.length>253 || labels.length<2 || labels.some(l=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l)) ||
      !/^[a-z][a-z0-9-]+$/.test(labels.at(-1)) || /\.(invalid|localhost)$/.test(host) ||
      (m[2] && (+m[2]<1 || +m[2]>65535)) || path.split('/').some(x=>x==='.' || x==='..') ||
      /\/(?:chat\/completions|responses|models)$/i.test(path) || /\/(?:sk-|key_|AIza|AQ\.)/i.test(path)) return;
  return 'https://'+host+(m[2]?':'+m[2]:'')+path;
}
function customID(value) {
  return typeof value==='string' && value.length<=160 &&
    value.split('/').every(part=>validID(part) && part!=='.' && part!=='..');
}
// Legacy account IDs remain valid. Extra accounts have a stable, non-secret
// suffix. Provider protocol and credential storage must never be conflated.
function kindOf(slot) { return slot.split('~')[0]; }
function accountIndex() {
  const index=read('accounts');
  return index && typeof index==='object' && !Array.isArray(index) ? index : {};
}
function knownAccount(slot) {
  if (typeof slot!=='string' || !Object.hasOwn(PROVIDERS,kindOf(slot))) return false;
  return slot===kindOf(slot) || (/^[a-z]+~[a-z0-9]+$/.test(slot) && Object.hasOwn(accountIndex(),slot));
}
function accountSlots() {
  return [...Object.keys(PROVIDERS),...Object.keys(accountIndex()).filter(k=>k.includes('~') && knownAccount(k))];
}
function accountEnabled(slot) {
  return knownAccount(slot) && !accountIndex()[slot]?.disabled;
}
function customAccount(slot='custom') {
  const account=read('credential.'+slot);
  return account && typeof account.key==='string' && account.key && account.base && customBase(account.base)===account.base &&
    ['chat','responses'].includes(account.api) ? account : null;
}
function accountKey(slot) {
  if (kindOf(slot)==='custom') return customAccount(slot)?.key;
  const entry=read('credential.'+slot);
  return typeof entry==='string' ? entry : entry?.key;
}
function accountRevision(slot) {
  const entry=read('credential.'+slot);
  // Beta 12 stored built-in keys as strings. Only unmodified legacy entries
  // may use an old unversioned binding.
  return typeof entry==='string' ? 'legacy' : entry?.revision ?? null;
}
function modelCatalog(slot) {
  if (!accountEnabled(slot) || !accountKey(slot)) return null;
  const list=read('models.'+slot);
  if (!Array.isArray(list?.chat) || !Array.isArray(list.image) ||
      (list.revision ?? 'legacy')!==accountRevision(slot)) return null;
  return list;
}
function listed(id,model,feature) {
  const group=feature==='image'?'image':'chat';
  return modelCatalog(id)?.[group].includes(model) === true;
}
const TASKS=['chat','compose','vision','pdf','image','web','memory'];
function routeSlot(opts) {
  return 'routes.'+(opts.guided?'guided.'+opts.profile:'full');
}
function savedRoutes(opts) {
  const slot=routeSlot(opts), saved=read(slot);
  if (!saved || typeof saved!=='object' || Array.isArray(saved)) return null;
  let changed=false;
  for (const field of Object.keys(saved)) {
    if (field==='$version') continue;
    if (saved[field]?.base!==opts[field]) {
      delete saved[field];
      changed=true;
    }
  }
  // Include preset values even when the previous UI omitted unchanged rows.
  // Revocation is evaluated separately for EVERY profile, including dormant ones.
  let lostChat=false;
  for (const task of TASKS) {
    const field=task+'Route', entry=saved[field];
    const value=entry?.value ?? opts[field];
    if (typeof value!=='string' || !value.includes('/')) continue;
    const account=value.split('/')[0];
    const current=accountRevision(account);
    if (!entry && !current) continue;
    if ((entry?.revision ?? 'legacy')!==current) {
      saved[field]={base:opts[field],value:task==='chat'?'review':'off'};
      if (task==='chat') lostChat=true;
      changed=true;
    }
  }
  if (lostChat) {
    for (const field of ['composeRoute','pdfRoute','visionRoute']) {
      if ((saved[field]?.value ?? opts[field])==='inherit')
        saved[field]={base:opts[field],value:'off'};
    }
  }
  if (changed) save(slot,saved);
  return saved;
}
function resolveRoutes(base) {
  if (!base || typeof base.chatRoute!=='string') return null;
  const saved=savedRoutes(base);
  const opts={...base,approved:!!saved};
  for (const task of TASKS) {
    const field=task+'Route';
    opts[field]=saved?.[field]?.value ?? base[field];
    opts[task]=!!opts[field] && opts[field]!=='off';
  }
  opts.turns=({last1:1,last2:2,last4:4})[opts.memoryRoute];
  opts.memory=Number.isInteger(opts.turns);
  opts.provider=opts.chatRoute.split('/')[0];
  return opts;
}
function selectRoute(opts,feature) {
  let value=opts[feature+'Route'];
  if (value==='inherit' && ['compose','vision','pdf'].includes(feature)) value=opts.chatRoute;
  if (feature==='chat' && opts.chat && opts.provider!==opts.chatRoute.split('/')[0]) {
    const models=modelCatalog(opts.provider)?.chat || [];
    const preferred=DEFAULTS[kindOf(opts.provider)];
    value=opts.provider+'/'+(models.length===1?models[0]:preferred);
  }
  if (typeof value!=='string') return null;
  const [slot,...parts]=value.split('/');
  if (!knownAccount(slot)) return null;
  const id=kindOf(slot),enabled=accountEnabled(slot);
  if (opts.guided && id!==opts.guidedProvider) return null;
  const label=accountIndex()[slot]?.label;
  const name=PROVIDERS[id].name+(label?' · '+label:'');
  const common={id,slot,name,enabled,revision:accountRevision(slot),key:enabled ? accountKey(slot) || '' : ''};
  if (id==='custom') {
    const account=customAccount(slot);
    return {...common,model:parts[0]==='@local'?'':parts.join('/'),
      base:account?.base,api:account?.api,revision:account?.revision};
  }
  const model=parts[0];
  if (parts.length!==1 || !validID(model) ||
      (feature==='web' && id!=='openai') ||
      (feature==='image' && !['openai','gemini'].includes(id))) return null;
  return {...common,model};
}
function routeProblem({id,slot=id,name,key,model,enabled},feature,checkingKey=false) {
  if (enabled===false) return '账户已停用，请在本机设置中启用或更换账户。';
  const missing='请打开 https://siribridge.invalid/ 刷新'+name+'模型，选择列表中的型号并保存。';
  if (id==='custom') {
    if (!['chat','compose'].includes(feature)) return '自定义接口仅支持对话和写作，未发送附件。';
    if (!key) return '请打开 https://siribridge.invalid/ 在「自定义」中保存接口和 API Key。';
    if (!customID(model) || !listed(slot,model,feature)) return missing;
    return;
  }
  if (!key) return '请在 Safari 打开 https://siribridge.invalid/ 填写 '+name+' API Key。';
  if (/^key_/i.test(key)) return '填写的是密钥编号，请使用创建时显示的完整 API Key。';
  if (!/^[!-~]+$/.test(key) || /^sk-admin-/i.test(key) ||
      (id === 'openai' && !/^sk-/.test(key)) ||
      (id !== 'openai' && /^sk-proj-/.test(key)) ||
      (id !== 'claude' && /^sk-ant-/.test(key)) ||
      (id !== 'gemini' && /^(?:AIza|AQ\.)/.test(key)) ||
      (id === 'gemini' && /^sk-/.test(key))) return '请检查 '+name+' 的密钥格式。';
  if (!validID(model) || (id==='gemini' && !/^[a-z0-9_.-]+$/i.test(model))) return '请检查模型名称。';
  if (!checkingKey && !listed(slot,model,feature)) return missing;
  if (id==='deepseek' && feature==='pdf') return 'DeepSeek 路径不发送 PDF。请更换文档服务商。';
  if (id==='deepseek' && feature==='vision' && /^deepseek-v4-pro/.test(model)) return '该 DeepSeek 模型未启用图片支持。';
}
function binary(part) {
  const raw=part.file_data || part.image_url;
  const i=raw.indexOf(',');
  return {mimeType:raw.slice(5,raw.indexOf(';')),data:raw.slice(i+1)};
}
function makeRequest(route,{probe,drawing,search,message,prior,media,instructions,limit}) {
  const {id,model,key}=route;
  const headers={'Content-Type':'application/json'};
  const packet=(url,data)=>({url,headers,body:JSON.stringify(data),timeout:105,'auto-redirect':false});
  const prompt=probe ? 'Reply only with OK.' : message;
  if (probe) { instructions=''; limit=256; }
  if (id==='claude') {
    headers['x-api-key']=key;
    headers['anthropic-version']='2026-10-21';
    const parts=media.map(p=>{
      const {mimeType,data}=binary(p);
      return {type:p.file_data?'document':'image',source:{type:'base64',media_type:mimeType,data}};
    });
    return packet('https://api.anthropic.com/v1/messages',{
      model,max_tokens:limit,...(instructions && {system:instructions}),
      messages:[...prior,{role:'user',content:[...parts,{type:'text',text:prompt}]}]
    });
  }
  if (id==='gemini') {
    headers['x-goog-api-key']=key;
    if (drawing) return packet('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
      contents:[{role:'user',parts:[{text:drawing}]}],
      generationConfig:{responseModalities:['IMAGE'],candidateCount:1}
    });
    const contents=prior.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]}));
    contents.push({role:'user',parts:[...media.map(p=>({inlineData:binary(p)})),{text:prompt}]});
    return packet('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
      contents,...(instructions && {systemInstruction:{parts:[{text:instructions}]}}),
      generationConfig:{maxOutputTokens:limit}
    });
  }
  headers.Authorization='Bearer '+key;
  if (id==='custom') {
    if (drawing || search || media.length || !route.base || customBase(route.base)!==route.base)
      throw Error('Invalid custom request');
    if (route.api==='responses') return packet(route.base+'/responses',{
      model,store:false,stream:false,max_output_tokens:limit,...(instructions && {instructions}),
      input:[...prior,{role:'user',content:prompt}]
    });
    return packet(route.base+'/chat/completions',{
      model,stream:false,max_tokens:limit,
      messages:[...(instructions?[{role:'system',content:instructions}]:[]),...prior,{role:'user',content:prompt}]
    });
  }
  if (id==='deepseek') {
    const content=media.length ? [{type:'text',text:prompt},...media.map(p=>({
      type:'image_url',image_url:{url:p.image_url}
    }))] : prompt;
    return packet('https://api.deepseek.com/chat/completions',{
      model,stream:false,max_tokens:limit,thinking:{type:'disabled'},
      messages:[...(instructions?[{role:'system',content:instructions}]:[]),...prior,{role:'user',content}]
    });
  }
  if (id!=='openai') throw Error('Invalid provider');
  if (drawing) return packet('https://api.openai.com/v1/images/generations',
    {model,prompt:drawing,n:1,size:'1024x1024'});
  return packet('https://api.openai.com/v1/responses',{
    model,store:false,stream:false,max_output_tokens:limit,...(instructions && {instructions}),
    ...(search && {tools:[{type:'web_search'}],tool_choice:'required',max_tool_calls:1}),
    input:probe ? prompt : [...prior,{role:'user',content:[{type:'input_text',text:prompt},...media]}],
    ...(model==='gpt-6.3-astra' && {reasoning:{effort:'low'}})
  });
}
function responseDetails(route,data) {
  const id=route.id==='custom' ? (route.api==='responses'?'openai':'chat') : route.id;
  const result={model:data?.model, text:'',complete:false, partial:false};
  if (!data || data.error) return result;
  if (id==='gemini') {
    const c=data.candidates?.[0];
    result.model=data.modelVersion;
    result.complete=c?.finishReason==='STOP';
    result.partial=c?.finishReason==='MAX_TOKENS';
    result.text=c?.content?.parts?.filter(p=>!p.thought && typeof p.text==='string').map(p=>p.text).join('') || '';
  } else if (id==='claude') {
    result.complete=['end_turn','stop_sequence'].includes(data.stop_reason);
    result.partial=data.stop_reason==='max_tokens';
    result.text=data.content?.filter(p=>p.type==='text').map(p=>p.text).join('\n') || '';
  } else if (id==='deepseek' || id==='chat') {
    const choice=data.choices?.[0];
    result.complete=choice?.finish_reason==='stop';
    result.partial=choice?.finish_reason==='length';
    result.text=choice?.message?.content;
  } else {
    result.complete=data.status==='completed';
    result.partial=data.status==='incomplete';
    result.text=assistantText(data);
  }
  return result;
}

function imageBytes(id,data) {
  if (id==='openai') return data?.data?.[0]?.b64_json;
  const c=data?.candidates?.[0];
  if (id!=='gemini' || c?.finishReason!=='STOP') return;
  for (const part of c.content?.parts || []) {
    const item=part.inlineData || part.inline_data;
    if (!part.thought && /^image\/(jpeg|png|webp)$/.test(item?.mimeType || item?.mime_type)) return item.data;
  }
}

function assistantText(data) {
  if (typeof data?.output_text === 'string') return data.output_text.trim();
  if (!Array.isArray(data?.output)) return '';
  return data.output.filter(x => x?.type === 'message' && Array.isArray(x.content))
    .flatMap(x => x.content).map(x => x?.type === 'output_text' ? x.text :
      x?.type === 'refusal' ? x.refusal : '').filter(x => typeof x === 'string').join('\n').trim();
}
