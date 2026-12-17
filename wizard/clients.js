'use strict';
const element = id => document.getElementById(id);
const clients = {...catalog.clients,stash:{name:'Stash',file:'SiriBridge.stoverride'}};
const links = {
  shadowrocket: url => 'shadowrocket://install?module=' + encodeURIComponent(url),
  surge: url => 'surge:///install-module?url=' + encodeURIComponent(url),
  loon: url => 'loon://import?plugin=' + encodeURIComponent(url),
  quantumult: url => 'quantumult-x:///add-resource?remote-resource=' +
    encodeURIComponent(JSON.stringify({rewrite_remote:[url+', tag=SiriBridge, enabled=true']})),
  stash: url => 'stash://install-override?url=' + encodeURIComponent(url)
};
const tips = {
  shadowrocket: ['小火箭 · 模块','在 Shadowrocket 的模块列表里添加远程模块，粘贴下方地址。'],
  surge: ['模块','在 Surge 的模块中选择从 URL 安装，粘贴下方地址。'],
  loon: ['插件','在 Loon 的插件列表里添加插件，粘贴下方地址。'],
  quantumult: ['远程重写','在 Quantumult X 的重写资源中添加下方地址。请勿作为完整配置导入。'],
  stash: ['覆写 · 可选简明版','打开 Stash → 覆写 → ＋ → 从 URL 下载，粘贴下方地址。']
};
function selectClient(id) {
  const {name,file}=clients[id];
  const stash=id==='stash';
  element('agentGuide').dataset.client=stash?'Stash 完整版':name;
  const url=new URL(file,location.href).href;
  const ok=location.protocol==='https:' && (stash || new URL('.', location.href).href===catalog.base);
  element('clientTitle').textContent=name+(stash?' · 覆写':id==='shadowrocket'?' · 模块':' · '+tips[id][0]);
  element('intro').textContent=stash?'适用 Stash 5.0+。先停用旧版覆写，导入后去本机设置填写 API Key。':
    '测试版 · 安装时需从本站下载脚本。请保持下载地址可访问，等脚本加载完再测试。'+
    (id==='quantumult'?' 请先验证文字回复和图片显示，确认前暂缓付费绘图。':'');
  element('stashHelp').hidden=element('stashChecks').hidden=!stash;
  element('otherHelp').hidden=element('scriptsHint').hidden=stash;
  element('alternatives').hidden=!ok;
  element('wrongHost').hidden=ok;
  element('links').hidden=!ok;
  element('simple').hidden=!stash;
  element('launch').textContent=stash?'用 Stash 导入完整版 ↗':'用 '+name+' 导入 ↗';
  element('launch').href=links[id](url);
  element('resource').textContent=element('file').href=url;
  element('manualHint').textContent=tips[id][1];
  element('copyResult').textContent='';
  element('alternatives').querySelector('details').open=false;
  showProgress(2);
  element('picker').hidden=true;
  element('package').hidden=false;
  element('clientTitle').focus({preventScroll:true});
  window.scrollTo(0,0);
}
element('version').textContent=catalog.version;
for (const id of ['shadowrocket','surge','loon','quantumult','stash']) {
  const row=document.createElement('button'), title=document.createElement('b'), detail=document.createElement('small');
  row.dataset.client=id;
  title.textContent=clients[id].name;
  detail.textContent=tips[id][0];
  row.append(title,detail);
  row.onclick=()=>selectClient(id);
  element('choices').append(row);
}
showProgress(1);
element('back').onclick=()=>{
  element('agentGuide').dataset.client='';
  showProgress(1);
  element('package').hidden=true;
  element('picker').hidden=false;
  window.scrollTo(0,0);
};
element('copyLink').onclick=async()=>{
  const url=element('resource').textContent;
  let result;
  try {
    await navigator.clipboard.writeText(url);
    result='已复制安装地址。';
  } catch { result='请长按上方地址复制。'; }
  if (element('resource').textContent===url) element('copyResult').textContent=result;
};
