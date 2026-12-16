// Only authenticated requests to the selected provider. Custom URLs come from local settings only. Never follow redirects.
const PICKS=__MODELS__;
function category(id,model) {
  if (id==='custom') return customID(model) && !/embed|rerank|tts|whisper|gpt-image|moderation/i.test(model) ? 'chat' : undefined;
  if (!validID(model)) return;
  if (id==='gemini') {
    if (!/^gemini-[a-z0-9._-]+$/.test(model)) return;
    if (/-(?:image(?:-|$)|nano-banana)/.test(model)) return 'image';
    if (!/audio|tts|live|robotics|embedding|video/.test(model)) return 'chat';
  }
  if (id==='openai') {
    if (/^gpt-image-/.test(model)) return 'image';
    if (/^(gpt-\d|o[134])/.test(model) && !/audio|embed|realtime|tts|transcribe|image|search|moderation/.test(model)) return 'chat';
  }
  if (id==='claude' && /^claude-/.test(model)) return 'chat';
  if (id==='deepseek' && /^deepseek-/.test(model) && !/embed/.test(model)) return 'chat';
}
function listingRequest(id,key,cursor,account) {
  const headers={Accept:'application/json'};
  let url;
  if (id==='gemini') {
    headers['x-goog-api-key']=key;
    url='https://generativelanguage.googleapis.com/v1beta/models?pageSize=100'+
        (cursor?'&pageToken='+encodeURIComponent(cursor):'');
  } else if (id==='claude') {
    headers['x-api-key']=key;
    headers['anthropic-version']='2026-10-21';
    url='https://api.anthropic.com/v1/models?limit=100'+(cursor?'&after_id='+encodeURIComponent(cursor):'');
  } else {
    headers.Authorization='Bearer '+key;
    url=id==='custom'?account.base+'/models':id==='openai'?'https://api.openai.com/v1/models':'https://api.deepseek.com/models';
  }
  return {url,headers,timeout:7,'auto-redirect':false};
}
function refreshModels(slot,key,finish,account) {
  const id=kindOf(slot);
  const seen=new Set(), sets={chat:new Set(),image:new Set()};
  const error=modelCatalog(slot)?.at?'未能读取完整列表，已保留上次读取的型号。':'未能读取完整列表。请检查接口和网络，再点「刷新模型」。';
  const changed=()=>!accountEnabled(slot) || (account ? customAccount(slot)?.revision!==account.revision : accountKey(slot)!==key);
  function page(cursor) {
    if (seen.has(cursor) || seen.size>=5) return finish(error);
    seen.add(cursor);
    try {
      $httpClient.get(listingRequest(id,key,cursor,account),(err,res,raw)=>{
        const status=Number(res?.status ?? res?.statusCode);
        if (changed()) return finish('密钥已更换，请重新刷新。');
        if (status===401 || status===403) {
          if (!save('models.'+slot,null)) return finish('本机列表清除失败。');
          return finish('请检查这家服务商的密钥和读取模型列表的权限。');
        }
        if (err || status!==200) return finish(error);
        try {
          const data=typeof raw==='string'?JSON.parse(raw):raw;
          const list=id==='gemini'?data.models:data.data;
          if (!Array.isArray(list)) return finish(error);
          for (const row of list) {
            if (id==='gemini' && Array.isArray(row?.supportedGenerationMethods) &&
                !row.supportedGenerationMethods.includes('generateContent')) continue;
            const model=id==='gemini'?String(row?.name||'').replace(/^models\//,''):row?.id;
            const group=category(id,model);
            if (group && !model.includes(key)) sets[group].add(model);
          }
          if (id!=='claude' && data.has_more) return finish(error);
          const next=id==='gemini'?data.nextPageToken:id==='claude' && data.has_more?data.last_id:null;
          if (next && typeof next==='string' && next.length<=4096) return page(next);
          if (next || (id==='claude' && data.has_more)) return finish(error);
          if (changed()) return finish('密钥已更换，请重新刷新。');
          const catalog={at:Date.now(),revision:account?.revision,chat:[...sets.chat].sort(),image:[...sets.image].sort()};
          if (!save('models.'+slot,catalog)) return finish('列表保存失败。');
          finish(sets.chat.size || sets.image.size ? undefined : '接口未返回插件支持的模型。请检查账户权限。');
        } catch { finish(error); }
      });
    } catch { finish(error); }
  }
  page('');
}
