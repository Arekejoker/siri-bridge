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
function refreshModels(id,key,finish,account) {
  const seen=new Set(), sets={chat:new Set(),image:new Set()};
  const error=account?'读取列表失败，原选择已保留。可在编辑配置中手填模型 ID。':'没有取得完整模型列表，已保留上次选择。';
  function page(cursor) {
    if (seen.has(cursor) || seen.size>=5) return finish(error);
    seen.add(cursor);
    try {
      $httpClient.get(listingRequest(id,key,cursor,account),(err,res,raw)=>{
        const status=Number(res?.status ?? res?.statusCode);
        if (err || status!==200) return finish(status===401 || status===403 ?
          '请检查这家服务商的密钥和读取模型列表的权限。' : error);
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
          if (account && data.has_more) return finish(error);
          const next=id==='gemini'?data.nextPageToken:id==='claude' && data.has_more?data.last_id:null;
          if (next && typeof next==='string' && next.length<=4096) return page(next);
          if (next || (id==='claude' && data.has_more) || (!sets.chat.size && !sets.image.size)) return finish(error);
          if (account ? customAccount()?.revision!==account.revision : read('credential.'+id)!==key) return finish('密钥已更换，请重新刷新。');
          const catalog={at:Date.now(),revision:account?.revision,chat:[...sets.chat].sort(),image:[...sets.image].sort()};
          if (!save('models.'+id,catalog)) return finish('列表保存失败。');
          finish();
        } catch { finish(error); }
      });
    } catch { finish(error); }
  }
  page('');
}
