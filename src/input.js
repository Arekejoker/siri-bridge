// Only the latest explicitly supplied user message is eligible. Never fetch a URL or a file ID.
function parseInput(req) {
  if (req.method?.toUpperCase() !== 'POST') return;
  const ua = String(Object.entries(req.headers || {}).find(([k]) => k.toLowerCase() === 'user-agent')?.[1] || '').trim();
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const group = String(body?.configuration?.response_configuration_group_id || '');
  const property = body?.response_format?.json_schema?.content_property;
  const isWriting = /^WritingTools\b/i.test(ua) || /^compose/i.test(group);
  const isCamera = /^VisualIntelligence\b/i.test(ua) || /visualintelligence/i.test(group);
  if (isWriting && isCamera) return;
  if (!isWriting && !isCamera && !/^Siri\b/i.test(ua) && !/^siri\./i.test(group)) return;
  if (property && property !== 'content' && !(isWriting && ['body','article'].includes(property))) return;
  if (!Array.isArray(body?.input)) return;
  const messages = body.input.filter(m => m?.type === 'message' && m.message?.role === 'user');
  const raw = messages.at(-1)?.message.content;
  const parts = typeof raw === 'string' ? [{text:raw}] : raw;
  if (!Array.isArray(parts) || !parts.length) return;
  const words = [], media = [];
  let photo = false, document = false;
  for (const p of parts) {
    if (typeof p?.text === 'string' && (!p.type || ['text','input_text'].includes(p.type))) {
      words.push(p.text);
    } else if (['image_url','input_image'].includes(p?.type)) {
      const url = p.image_url?.url ?? p.image_url;
      if (typeof url !== 'string' || !/^data:image\/(?:jpeg|png|webp|gif);base64,[a-z0-9+/]+=*$/i.test(url)) return;
      photo = true;
      media.push({type:'input_image', image_url:url, detail:'auto'});
    } else if (['file','input_file'].includes(p?.type)) {
      const file = p.file ?? p;
      let value = file.file_data;
      if (typeof value !== 'string') return;
      if (value.startsWith('JVBERi0')) value = 'data:application/pdf;base64,' + value;
      if (!/^data:application\/pdf;base64,JVBERi0[A-Za-z0-9+/]+=*$/.test(value)) return;
      document = true;
      media.push({type:'input_file',filename:'document.pdf',file_data:value});
    } else return;
  }
  const input = words.join('\n').trim();
  const question = isWriting || isCamera ? input : cleanSpeech(input);
  if ((!question && !media.length) || media.length > 6) return;
  return {isWriting, isCamera, property, photo, document, media, question};
}
function siriCommand(q) {
  const s = q.replace(/[\s。！？.!?,，、:：]/g, '');
  if (/^(?:查看插件作者|查看作者头像|插件作者是谁|关于插件)$/.test(s)) return 'author';
  if (/^(?:查看当前模型|当前模型|现在用的是什么模型|现在用的哪个模型)$/.test(s)) return 'current';
  if (/^(?:取消|停止)(?:画图|绘图|生图)$/.test(s)) return 'cancel';
  if (/^(?:查看)?插件(?:帮助|指令)$/.test(s)) return 'help';
  if (/^(?:请|帮我)?测试(?:一下)?(?:当前)?模型(?:吧)?$/.test(s)) return 'model';
  if (/^(?:请|帮我)?测试(?:一下)?(?:完整[版板]|插件)(?:吧)?$/.test(s)) return 'check';
  if (/^(?:查看|查询)?(?:完整[版板]|插件)状态$/.test(s)) return 'status';
  if (/^(?:请|帮我)?测试(?:一下)?图片(?:显示)?$/.test(s)) return 'sample';
  if (/^(?:查看|查询)?图片状态$/.test(s)) return 'pictureStatus';
  if (/^(?:重新显示|查看)(?:上次绘图|上一张图(?:片)?)$/.test(s)) return 'replay';
  if (/^(?:查看|查询)?(?:完整[版板]|插件)功能$/.test(s)) return 'features';
  if (/^(?:查看|查询)?(?:今日|今天)(?:的)?用量$/.test(s)) return 'usage';
  if (/^清除(?:完整[版板]|插件)记录$/.test(s)) return 'clear';
}

function enabledFeatures(opts,chatName) {
  const names = {chat:'文字',memory:'记忆',compose:'写作',vision:'识图',pdf:'PDF',image:'绘图',web:'联网'};
  const list = on => Object.keys(names).filter(k => (opts[k] === true) === on).map(k => names[k]).join('、') || '无';
  const route = id => selectRoute(opts,id)?.name || '待设置';
  const providers = ['对话 '+chatName];
  if (opts.compose === true) providers.push('写作 '+route('compose'));
  if (opts.vision) providers.push('识图 '+route('vision'));
  if (opts.pdf) providers.push('PDF '+route('pdf'));
  if (opts.web) providers.push('联网 '+route('web'));
  if (opts.image === true) providers.push('绘图 '+route('image'));
  return providers.join('，')+'。已开启：' + list(true) + '。已关闭：' + list(false) + '。';
}
