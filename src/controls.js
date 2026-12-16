// Only direct Siri text reaches these commands. Do not change the recipient of attachments.
function speechKey(s) {
  return s.toLowerCase().replace(/[\s。！？.!?,，、:：-]/g,'');
}
function switchTarget(s) {
  const q=speechKey(s);
  if (/^(?:请|帮我)?(?:恢复|切回|换回)(?:默认|原来)(?:的)?(?:模型|服务商)?$/.test(q)) return 'reset';
  const m=/^(?:请|帮我)?(?:把对话模型|把模型)?(?:切换到|切换成|换到|换成|切到|切回|换回)([a-z0-9\u4e00-\u9fff]+?)(?:模型)?$/.exec(q);
  if (!m) return;
  const names={openai:'openai',chatgpt:'openai',gpt:'openai',deepseek:'deepseek',深度求索:'deepseek',
    anthropic:'claude',claude:'claude',克劳德:'claude',gemini:'gemini',双子座:'gemini',自定义:'custom'};
  return Object.prototype.hasOwnProperty.call(names,m[1]) ? names[m[1]] : undefined;
}
function voiceChoice(opts) {
  const s=read('voice');
  if (!s) return opts.provider;
  if (!recent(s) || s.base!==opts.chatRoute || !knownAccount(s.id)) {
    save('voice',null);
    return opts.provider;
  }
  return s.id;
}
function switchChat(opts,id) {
  if (!opts.chat) return '文字问答已关闭，请先选择默认对话模型。';
  const reset=id==='reset' || id===kindOf(opts.provider);
  if (!reset) {
    const candidates=accountSlots().filter(k=>kindOf(k)===id && modelCatalog(k)?.chat.length);
    if (candidates.length>1) return '未切换。该服务商有多个可用账户，请在「功能」中指定账户和模型。';
    if (candidates.length) id=candidates[0];
  }
  const target=selectRoute({...opts,provider:reset?opts.provider:id},'chat');
  if (!target) return '请检查对话服务商。';
  if (!reset) {
    if (modelCatalog(id)?.chat.length>1 && !listed(id,target.model,'chat'))
      return '未切换。请在本机设置中选择具体对话模型。';
    const problem=routeProblem(target,'chat');
    if (problem) return '未切换。'+problem;
  }
  if (!save('voice',reset?null:{base:opts.chatRoute,id,at:Date.now()})) return '切换失败，请检查本机存储。';
  return (reset?'已恢复默认对话服务商 ':'接下来十分钟的文字对话使用 ')+target.name+'。写作和附件设置不变。';
}
function drawingQuestion(text) {
  const q=speechKey(text);
  return /^(?:请|帮我|给我|麻烦|能不能|可以|想|如果|请问)*(?:绘图|生图|画|生成|制作|做一张)/.test(q) &&
    /(?:多少钱|要多少|收费|计费|价格|费用|价钱|成本|花费|免费|扣费|扣钱|消耗多少|付费|怎么收|贵不贵|贵吗|要钱|几个钱|多少[美元块钱])/.test(q);
}
function drawingPrompt(text) {
  const q=text.trim().replace(/^(?:(?:能不能|可以|麻烦|请|帮我|给我|替我|帮忙|想让你)\s*)+/,'');
  if (/^(?:生成|制作)(?:一|1)?(?:张|幅)(?:表格|清单|发票|列表|工作表|时间表|计划表|数据表|统计表|报价单|Excel)/i.test(q)) return '';
  if (drawingQuestion(q) || /(?:如何|怎么|为什么|要多久|需要多久|是什么意思|是什么|能否|失败|报错|提示词|教程)/.test(q)) return '';
  const match=/^(?:画(?:一|1)?(?:张|幅|只|个|座|条|匹|辆|朵|头|棵|对)|画出|(?:生成|制作)(?:一|1)?(?:张|幅)(?:图片|图像|图)?|(?:画图|绘图|生图)[\s，,：:]+)[\s，,：:]*([\s\S]+)$/.exec(q);
  if (!match) return '';
  const prompt=match[1].replace(/(?:可以吗|好吗|行吗|吧|吗)?[。！？!？，,\s]*$/,'').trim();
  if (!prompt || /^(?:功能|工具|模型|需要|可以吗|能不能|图片$|图像$|图$)/.test(prompt)) return '';
  return prompt;
}
function confirmCode(q) {
  const normalized=speechKey(q).replace(/[零〇一幺二两三四五六七八九０-９]/g,c=>{
    if (c>='０' && c<='９') return String(c.charCodeAt(0)-'０'.charCodeAt(0));
    return String('零一二三四五六七八九'.indexOf(({〇:'零',幺:'一',两:'二'})[c] || c));
  });
  const m=/^(?:请)?确认(?:绘图|画图|生图)(\d*)$/.exec(normalized);
  return m ? m[1] : null;
}
function queueDrawing(prompt,route) {
  if (!save('pending',null)) return '暂时无法保存绘图确认，未调用模型。';
  if (prompt.length>1500) return '请将绘图描述缩短至 1500 字以内。';
  const code=String(Math.floor(Math.random()*9000)+1000);
  if (!save('pending',{prompt,model:route.model,provider:route.slot,code,at:Date.now()})) return '无法保存绘图确认，未调用模型。';
  return route.name+' 绘图将单独计费。模型 '+route.model+'。主题「'+prompt.slice(0,90)+(prompt.length>90?'…':'')+
    '」。请在 60 秒内说「让千问确认绘图 '+code+'」，或说「让千问取消绘图」。';
}
function webQuery(q) {
  const m=/^(?:请|帮我|给我)?(?:联网搜索|联网搜一下|联网搜|联网查一下|联网查查|联网查询|联网查|上网查一下|上网搜索|上网搜一下)[\s，,：:]*(.*)$/s.exec(q);
  return m ? m[1].trim() : null;
}
// Retain inline links supplied by the API and surface the cited URLs in plain-text clients.
function webText(data,text) {
  if (data.status!=='completed' || !Array.isArray(data.output) ||
      !data.output.some(x=>x?.type==='web_search_call' && x.status==='completed')) return '';
  const urls=new Set();
  for (const message of data.output) {
    if (message?.type!=='message') continue;
    for (const part of message.content || []) {
      if (part?.type!=='output_text') continue;
      for (const a of part.annotations || []) {
        if (a?.type==='url_citation' && typeof a.url==='string' &&
            /^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#][^\s<>"\\]*)?$/i.test(a.url)) urls.add(a.url);
      }
    }
  }
  if (!urls.size) return '';
  const missing=[...urls].filter(url=>!text.includes(url));
  if (missing.length) text+=' '+missing.map((url,i)=>'[来源 '+(i+1)+']('+url.replace(/\(/g,'%28').replace(/\)/g,'%29')+')').join(' ');
  return text;
}
