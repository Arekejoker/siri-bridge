const el=id=>document.getElementById(id);
let current,busy=false,page='',onboarding=true;
const activeAccount=()=>current.providers.find(p=>p.id===current.id);
const liveOptions=field=>current.controls.find(c=>c.field===field)?.options.filter(o=>o.live) || [];
const accountModels=field=>liveOptions(field).filter(o=>o.value.startsWith(current.id+'/'));
const modelID=value=>value.slice(value.indexOf('/')+1);
const node=(tag,text,style)=>{
  const item=document.createElement(tag);
  if (text!==undefined) item.textContent=text;
  if (style) item.className=style;
  return item;
};
function row(title,text) {
  const item=node('div',undefined,'list-item');
  item.append(node('span',title),node('small',text));
  return item;
}
function notify(text='',bad=false) {
  el('message').textContent=text;
  el('message').classList.toggle('error',bad);
}
function show(next) {
  if (page==='keys' && next!==page) {
    if (el('key').value && !confirm('离开会清空尚未保存的密钥，继续吗？')) return;
    renderKeys(current);
    keyGate();
  }
  page=next;
  notify();
  el('newAccount').hidden=true;
  for (const view of document.querySelectorAll('#panel > section')) view.hidden=view.id!==page;
  if (onboarding) showProgress(page==='models'?4:page==='finish'?5:3);
  el('progress').hidden=!onboarding;
  el('tabs').hidden=onboarding;
  for (const tab of el('tabs').children) {
    if (tab.dataset.page===(page==='keys'?'accounts':page)) tab.setAttribute('aria-current','page');
    else tab.removeAttribute('aria-current');
  }
  el(page).querySelector('h2').focus({preventScroll:true});
  window.scrollTo(0,0);
}
for (const button of document.querySelectorAll('button[data-page]')) button.onclick=()=>show(button.dataset.page);
for (let i=0;i<21;i++) {
  const path=document.createElementNS(el('waves').namespaceURI,'path');
  path.setAttribute('fill','none');
  path.setAttribute('stroke',i%3?'#a79aff':'#6be6fd');
  path.setAttribute('stroke-width','.85');
  path.setAttribute('d','M0 '+(70+i)+' C65 '+(95-i*3)+' 94 '+(-60+i*6)+' 132 '+(50+i)+' S180 '+(95-4*i)+' 200 48');
  el('waves').append(path);
}
function renderHome(state) {
  const chat=state.controls.find(c=>c.field==='chatRoute');
  const option=state.active && chat.options.find(o=>o.live && o.value===chat.selected);
  el('currentModel').textContent=option?modelID(option.value):!state.approved?'待保存配置':chat.pending?'待选择模型':'文字问答已关闭';
  el('currentAccount').textContent=option?state.providers.find(p=>p.id===option.value.split('/')[0]).name:
    state.active?'其他功能可独立使用':'在服务商中配置 API Key';
  const total=field=>state.usage.reduce((n,r)=>n+(r[field]||0),0);
  for (const field of ['calls','tokens','images']) el(field).textContent=total(field).toLocaleString('zh-CN');
  el('active').replaceChildren();
  for (const c of state.controls) {
    if (!state.approved || (c.selected==='off' && !c.pending)) continue;
    const item=c.options.find(o=>o.value===c.selected);
    const missing=c.pending || (c.selected==='inherit' && !c.options.some(o=>o.live && o.value===chat.selected));
    el('active').append(row(c.title,missing?'待重新选择':item.label));
  }
  if (!el('active').childElementCount) el('active').append(node('p','暂无已开启的功能。'));
  el('activity').replaceChildren();
  for (const a of state.recent) {
    const time=new Date(a.at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
    el('activity').append(row([a.feature,a.provider,a.model].join(' · '),
      [time,a.result,a.ms+' ms',a.tokens!=null?a.tokens+' tokens':''].filter(Boolean).join(' · ')));
  }
  if (!state.recent.length) el('activity').append(node('p','暂无请求记录。这里仅显示状态和用量。'));
}
function renderAccounts(state) {
  el('accountIntro').textContent=state.guided?'简明版仅显示所选服务商。可分别添加多个账户，跨服务商请安装完整版。':
    '点服务商填写 API Key。同一家可添加多个账户，每项功能都能单独选用。';
  el('providerType').replaceChildren(...state.providers.filter(p=>p.id===p.type)
    .map(p=>new Option(p.name.split(' · ')[0],p.type)));
  el('accountList').replaceChildren();
  const groups=new Map([['已启用',[]],['待配置',[]],['已停用',[]]]);
  for (const p of state.providers) {
    const group=!p.enabled?'已停用':p.count?'已启用':'待配置';
    const button=node('button',undefined,'account');
    button.dataset.account=p.id;
    const icon=node('i',({openai:'O',claude:'A',gemini:'G',deepseek:'D',custom:'＋'})[p.type]);
    icon.dataset.brand=p.type;
    const info=node('span',p.name);
    info.append(node('small',!p.enabled?'已停用 · 点击管理':p.count?p.count+' 个型号':p.hasKey?'密钥已保存 · 需刷新列表':'填写 API Key'));
    button.append(icon,info);
    button.onclick=()=>call('load',{id:p.id},'keys');
    groups.get(group).push(button);
  }
  for (const [name,buttons] of groups) {
    if (!buttons.length) continue;
    const box=node('div',undefined,'card rows');
    box.append(...buttons);
    el('accountList').append(node('h3',name+' · '+buttons.length),box);
  }
}
function catalog() {
  const query=el('search').value.trim().toLowerCase();
  const list=el('catalogList');
  list.replaceChildren();
  const text=accountModels('chatRoute');
  for (const [label,options] of [['对话',text],['绘图',accountModels('imageRoute')]]) {
    for (const o of options) {
      const model=modelID(o.value);
      if ((model+' '+o.label+' '+label).toLowerCase().includes(query)) list.append(row(model,label));
    }
  }
  if (!list.childElementCount) list.append(node('p','没有匹配的型号。'));
}
function keyGate() {
  const account=activeAccount();
  const ready=current.providers.filter(p=>p.count);
  const editing=!el('entry').hidden && (account.hasKey || !!el('key').value);
  const valid=account.hasKey && account.enabled && !editing;
  el('saveKey').hidden=el('entry').hidden;
  el('refresh').disabled=busy || !valid;
  el('probe').disabled=busy || !valid || !el('probeModel').value;
  el('toggle').disabled=busy || editing;
  el('nextModels').disabled=busy || !ready.length || editing;
  el('continueModels').disabled=busy || !ready.length;
  el('nextModels').textContent=el('continueModels').textContent=onboarding?'下一步 · 选择模型 →':'为功能分配模型 →';
  el('keyStatus').classList.toggle('ready',!!ready.length && !editing);
  el('keyStatus').textContent=editing?'请先保存或取消编辑。':ready.length?
    '共 '+ready.length+' 个账户有可选模型，可一起用于不同功能。':'读取到可用型号后即可继续。';
}
function renderKeys(state) {
  const p=activeAccount();
  const custom=p.type==='custom';
  el('name').textContent=p.name;
  el('badge').textContent=!p.enabled?'已停用':p.hasKey?'已保存':'未设置';
  el('badge').classList.toggle('ok',!!p.count);
  el('customFields').hidden=!custom;
  el('format').value=state.config?.api || 'chat';
  el('base').value=state.config?.base || '';
  el('key').value='';
  el('key').placeholder=state.config?'同一地址留空可保留原密钥':'在这里粘贴 '+(custom?'专用':p.name)+' API Key';
  el('customSummary').hidden=!state.config;
  el('customSummary').textContent=state.config ? state.config.base+' · '+el('format').selectedOptions[0].textContent:'';
  el('delete').hidden=!p.hasKey && p.id===p.type;
  el('delete').textContent=p.id!==p.type?'删除账户':custom?'移除自定义接口':'移除密钥';
  el('entry').hidden=p.hasKey;
  el('manage').hidden=!p.hasKey;
  el('replace').hidden=!p.enabled;
  el('replace').textContent=custom?'编辑配置':'更换密钥';
  el('toggle').textContent=p.enabled?'停用账户':'启用账户';
  el('catalogCard').hidden=!p.hasKey || !p.enabled;
  el('time').textContent=state.updated?'最近刷新 · '+new Date(state.updated).toLocaleString('zh-CN'):'尚无可选型号，请刷新列表或检查权限。';
  el('modelBrowser').hidden=!p.count;
  el('search').value='';
  const text=accountModels('chatRoute');
  el('probeModel').replaceChildren(...text.map(o=>new Option(modelID(o.value),modelID(o.value))));
  el('probeModel').parentElement.querySelector('label').hidden=el('probeModel').hidden=el('probe').hidden=!text.length;
  catalog();
}
function summary(state) {
  const tips={
    composeRoute:'打开备忘录的写作工具，选择「创作」，试着写一封邀请函。',
    visionRoute:'用一张不含隐私的照片，询问画面里有什么。',
    pdfRoute:'选一份简短 PDF，让千问总结主要内容。',
    imageRoute:'说「让千问画一只猫」。核对提示后再确认绘图，生成图片单独计费。',
    webRoute:'说「让千问联网搜索今天的科技新闻」。搜索可能单独计费。',
    memoryRoute:'说「让千问清除插件记录」可以清除对话记忆及本机使用记录。'
  };
  el('summary').replaceChildren();
  el('tips').replaceChildren();
  for (const c of state.controls) {
    const option=c.options.find(o=>o.value===c.selected);
    if (!option || c.selected==='off') continue;
    el('summary').append(row(c.title,option.label));
    if (tips[c.field]) {
      const tip=document.createElement('p');
      tip.textContent=tips[c.field];
      el('tips').append(tip);
    }
  }
  el('chatTest').hidden=state.controls.find(c=>c.field==='chatRoute').selected==='off';
}
function hints() {
  const chat=el('controls').querySelector('[name=chatRoute]').value;
  let problem='',active=false;
  for (const select of el('controls').querySelectorAll('select')) {
    if (!select.value && !problem) problem='请为待选择的功能选一个型号，或选择「关闭」。';
    if (select.value.includes('/')) active=true;
    const inherit=select.querySelector('option[value=inherit]');
    if (!inherit) continue;
    const compatible=!!chat && chat!=='off' && [...select.options].some(o=>o.value===chat);
    inherit.disabled=!compatible;
    select.parentElement.querySelector('.warning').textContent=
      select.value==='inherit' && !compatible?'请先选兼容的默认对话模型，或为此项单独选择。':'';
    if (select.value==='inherit' && !compatible) problem='请检查跟随默认模型的功能。';
  }
  el('choose').textContent=onboarding?'保存并完成配置':'保存功能设置';
  el('choose').disabled=busy || !!problem || !active;
  el('disableAll').hidden=!!problem || active || !Object.keys(choices()).length;
  el('modelStatus').textContent=problem || (active?'保存后下次请求生效。':'请至少选择一个可用型号。');
}
function renderControls(state,draft) {
  el('modelIntro').textContent=state.providers.some(p=>p.count)?'按账户选择模型，保存后生效。关闭记忆会清空历史，变更绘图模型会作废待确认订单。':'请先到「服务商」添加账户并读取模型。';
  const ready=state.controls.some(c=>c.options.some(o=>o.live));
  el('controls').replaceChildren();
  for (const c of state.controls) {
    const label=document.createElement('label'), select=document.createElement('select');
    label.textContent=c.title;
    select.name=c.field;
    label.hidden=!ready;
    const empty=c.field!=='memoryRoute' && !c.options.some(o=>o.live);
    if (empty && !c.pending && c.selected==='off') {
      select.dataset.empty='true';
      select.disabled=true;
    }
    if (c.pending) {
      const placeholder=new Option('待选择','');
      placeholder.disabled=true;
      select.add(placeholder);
    }
    const groups=new Map();
    for (const o of c.options) {
      if (!o.live) {select.add(new Option(o.label,o.value));continue;}
      const slot=o.value.split('/')[0];
      if (!groups.has(slot)) {
        const group=document.createElement('optgroup');
        group.label=state.providers.find(p=>p.id===slot).name;
        select.append(group);
        groups.set(slot,group);
      }
      groups.get(slot).append(new Option(o.label,o.value));
    }
    const value=draft?.[c.field];
    select.value=c.options.some(o=>o.value===value)?value:(c.pending?'':c.selected);
    select.onchange=hints;
    const help=document.createElement('small'), warn=document.createElement('small');
    help.textContent=empty?'已读取的列表中没有适用的型号。':c.description;
    warn.className='warning';
    label.append(select,help,warn);
    el('controls').append(label);
  }
  el('reset').hidden=!ready || !state.controls.some(c=>c.selected!==c.base);
}
// Only send edited rows. A native change to an untouched task must survive an open tab.
const choices=()=>Object.fromEntries([...document.querySelectorAll('#controls select')]
  .filter(x=>{
    const field=current.controls.find(c=>c.field===x.name);
    return x.value && (field.pending || field.selected!==x.value);
  })
  .map(x=>[x.name,x.value]));
const promptFields={chat:'pChat',compose:'pCompose',vision:'pVision'};
function render(state,draft,action) {
  const initial=!current;
  current=state;
  if (initial) onboarding=!state.seen;
  if (initial || action==='preferences') {
    const prefs=state.preferences;
    document.documentElement.dataset.theme=el('theme').value=prefs.theme || 'system';
    for (const [field,id] of Object.entries(promptFields)) el(id).value=prefs.prompts?.[field] || '';
  }
  el('tag').textContent=state.active?'已配置':'待配置';
  el('tag').classList.toggle('ok',state.active);
  el('edition').textContent=state.guided?'简明版 · 单一服务商':'完整版 · 多服务商';
  renderAccounts(state);
  renderKeys(state);
  renderControls(state,draft);
  renderHome(state);
  el('panel').hidden=false;
  if (initial) show(onboarding?'accounts':'home');
}
async function call(action,data={},destination) {
  if (busy) return;
  if (page==='keys' && !['saveKey','remove','load'].includes(action) &&
      (el('key').value || (current.hasKey && !el('entry').hidden))) return notify('请先保存或取消编辑。',true);
  const draft=current?choices():{};
  busy=true;
  const id=data.id || current?.id;
  let refreshAfterSave=false;
  const inputs='button,select,input,textarea';
  document.querySelectorAll(inputs).forEach(x=>x.disabled=true);
  notify(action==='refresh'?'正在读取模型列表…':action==='probe'?'正在测试连接…':'处理中…');
  try {
    const res=await fetch('/settings',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
      headers:{'Content-Type':'application/json','X-SiriBridge':'local'},body:JSON.stringify({action,id,...data,snapshot:current?.snapshot})});
    if (!res.ok) throw Error();
    const state=await res.json();
    // Never carry a draft selection across a credential change, even when
    // both services advertise the same model name.
    const prior=current?.snapshot, next=state.snapshot;
    if (prior && next) {
      if (prior.version!==next.version || prior.profile!==next.profile) {
        for (const field of Object.keys(draft)) delete draft[field];
      }
      const chat=draft.chatRoute || current.controls[0].selected;
      for (const [field,value] of Object.entries(draft)) {
        const slot=(value==='inherit' ? chat : value).split('/')[0];
        if (prior.revisions[slot]!==next.revisions[slot]) delete draft[field];
      }
    }
    if (state.error) {
      if (['refresh','choose','probe','reset'].includes(action)) render(state,action==='choose'?null:draft,action);
      notify(state.error,true);
      return;
    }
    render(state,['choose','reset'].includes(action)?null:draft,action);
    if (destination) show(destination);
    if (action==='choose' && data.finish) {
      if (!state.finished) return notify('配置已变化，请重新检查模型选择。',true);
      if (onboarding) {
        summary(state);
        show('finish');
        return;
      }
    }
    refreshAfterSave=action==='saveKey';
    notify(state.notice || ({reset:'已恢复默认选项。',saveKey:'密钥已保存。',choose:data.finish?'功能设置已保存。':'已保存，模型功能已关闭。',
      remove:'账户密钥已移除。',refresh:'已更新该账户的模型列表。',clear:'本机记录已清除。',preferences:'设置已保存。'})[action]);
  } catch {
    notify('无法读取本机设置。检查代理连接和插件版本后重新打开此页。',true);
  } finally {
    busy=false;
    document.querySelectorAll(inputs).forEach(x=>x.disabled=x.dataset.empty==='true');
    if (current) {keyGate();hints();}
  }
  if (refreshAfterSave) return call('refresh');
}
el('add').onclick=()=>{
  el('newAccount').hidden=false;
  el('nickname').value='';
  el('providerType').focus();
};
el('cancelAdd').onclick=()=>el('newAccount').hidden=true;
el('create').onclick=()=>call('add',{id:el('providerType').value,label:el('nickname').value},'keys');
el('rename').onclick=()=>{
  const label=prompt('账户备注（请勿填写密钥）',activeAccount().label);
  if (label!==null) call('rename',{label});
};
el('replace').onclick=()=>{
  el('key').value='';
  if (!el('entry').hidden) renderKeys(current);
  else {
    el('entry').hidden=false;
    el('replace').textContent='取消编辑';
  }
  keyGate();
};
el('key').oninput=keyGate;
el('delete').onclick=()=>{
  if (confirm('删除该账户的密钥和模型列表？会一并清除会话记忆和待确认绘图。')) call('remove',{},'accounts');
};
el('toggle').onclick=()=>call('toggle',{enabled:!activeAccount().enabled});
el('search').oninput=catalog;
el('probe').onclick=()=>{
  const model=el('probeModel').value;
  if (model && confirm('使用 '+activeAccount().name+' 的 '+model+' 测试连接？将发送一次简短请求，可能计费。'))
    call('probe',{model,confirm:true});
};
el('refresh').onclick=()=>call('refresh');
el('reload').onclick=()=>call('load');
el('nextModels').onclick=el('continueModels').onclick=()=>show('models');
el('enter').onclick=()=>{onboarding=false;show('home')};
el('choose').onclick=()=>call('choose',{values:choices(),finish:true});
el('disableAll').onclick=()=>call('choose',{values:choices()});
el('reset').onclick=()=>{if(confirm('恢复默认选项将暂停调用，清除记忆和待确认绘图。保留密钥，重新保存后启用。'))call('reset')};
el('savePrefs').onclick=()=>call('preferences',{theme:el('theme').value,
  prompts:Object.fromEntries(Object.entries(promptFields).map(([field,id])=>[field,el(id).value]))});
el('clear').onclick=()=>{if (confirm('清除全部本机使用记录和缓存？密钥与功能设置会保留。'))call('clear')};
el('saveKey').onclick=()=>{
  const key=el('key').value.trim();
  if (activeAccount().type==='custom') {
    const base=el('base').value.trim(), api=el('format').value;
    if (!base || (!key && !current.config)) return notify('请填写 HTTPS 基础地址和专用密钥。',true);
    if (!confirm('请确认自定义服务地址为 '+base+' 。保存后会立即向该服务发送专用密钥，读取模型列表。更换服务或密钥后请重新选择模型。')) return;
    el('key').value='';
    return call('saveKey',{base,api,key,revision:current.config?.revision});
  }
  if (!key) return notify('请先粘贴 API 密钥。',true);
  if (current.hasKey && !confirm('更换后需重新选择此账户的模型，并会清除会话记忆和待确认绘图。继续吗？')) return;
  el('key').value='';
  call('saveKey',{key});
};
window.addEventListener('pagehide',()=>{el('key').value=''});
call('load');
