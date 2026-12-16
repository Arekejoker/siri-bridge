// Routes are fixed. Never copy an incoming header or try a second provider.
const PROVIDERS = {
  openai: {name:'OpenAI', key:'key', model:'model'},
  deepseek: {name:'DeepSeek', key:'deepseekKey', model:'deepseekModel'},
  claude: {name:'Claude', key:'claudeKey', model:'claudeModel'},
  gemini: {name:'Gemini', key:'geminiKey', model:'geminiModel'}
};
const validID = s => typeof s === 'string' && /^[a-z0-9_.:-]{1,100}$/i.test(s) &&
  !/^(?:sk-|key_|AIza|AQ\.)/i.test(s);
function selectRoute(opts, feature) {
  const override = feature === 'compose' ? opts.writingProvider :
    ['vision','pdf'].includes(feature) ? opts.mediaProvider : 'inherit';
  const id = feature === 'image' ? 'openai' : override === 'inherit' ? opts.provider : override;
  if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(PROVIDERS,id)) return null;
  const p=PROVIDERS[id];
  return {id,name:p.name,key:String(opts[p.key] || '').trim().replace(/^Bearer\s+/i,''),
    model:String(opts[feature === 'image' ? 'imageModel' : p.model] || '').trim()};
}
function routeProblem({id,name,key,model},feature) {
  if (!key) return '请在 SiriBridge 参数中填写 '+name+' API Key。';
  if (/^key_/i.test(key)) return '填写的是密钥编号，请使用创建时显示的完整 API Key。';
  if (!/^[!-~]+$/.test(key) || /^sk-admin-/i.test(key) ||
      (id === 'openai' && !/^sk-/.test(key)) ||
      (id !== 'openai' && /^sk-proj-/.test(key)) ||
      (id !== 'claude' && /^sk-ant-/.test(key)) ||
      (id !== 'gemini' && /^(?:AIza|AQ\.)/.test(key)) ||
      (id === 'gemini' && /^sk-/.test(key))) return '请检查 '+name+' 的密钥格式。';
  if (!validID(model) || (id==='gemini' && !/^[a-z0-9_.-]+$/i.test(model))) return '请检查模型名称。';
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
    const contents=prior.map(m=>({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]}));
    contents.push({role:'user',parts:[...media.map(p=>({inlineData:binary(p)})),{text:prompt}]});
    return packet('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
      contents,...(instructions && {systemInstruction:{parts:[{text:instructions}]}}),
      generationConfig:{maxOutputTokens:limit}
    });
  }
  headers.Authorization='Bearer '+key;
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
function responseDetails(id,data) {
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
  } else if (id==='deepseek') {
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
