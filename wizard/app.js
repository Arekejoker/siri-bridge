'use strict';
const byId = id => document.getElementById(id);
const services = catalog.providers;
const picker = byId('service');
const steps = [...document.querySelectorAll('article > section')];
const markers = [...document.querySelectorAll('.steps li')];
const hosted = location.protocol === 'https:';
let step = 0;
let mask = 0;
const descriptions = {
  memory: ['记住上下文', '最近 4 轮文字明文暂存本机，10 分钟失效。'],
  compose: ['写作工具', '发送创作要求和选中的文字。'],
  vision: ['图片识别', '发送随问题附带的照片或截图。'],
  pdf: ['PDF 摘要 · 实验功能', '发送随问题附带的小型 PDF。'],
  web: ['联网搜索', '说「联网搜索」时调用，可能另计费。'],
  image: ['AI 绘图', '主题暂存 60 秒，确认后才计费生成。']
};

function changeStep(next, focus = true) {
  step = next;
  steps.forEach((section, i) => {
    section.hidden = i !== step;
    markers[i].classList.toggle('active', i <= step);
    if (step === i) markers[i].setAttribute('aria-current', 'step');
    else markers[i].removeAttribute('aria-current');
  });
  if (focus) {
    steps[step].querySelector('h1').focus({preventScroll:true});
    window.scrollTo(0, 0);
  }
}

function selectProvider() {
  const provider = services[picker.value];
  mask = 0;
  const custom = picker.value === 'custom';
  byId('model').textContent = custom ? '导入后选择' : provider.model;
  byId('keyHelp').hidden = custom;
  byId('customHelp').hidden = !custom;
  byId('field').textContent = custom ? '地址和专用密钥' : '1 个 ' + provider.label + ' 密钥';
  for (const link of document.querySelectorAll('.getKey')) {
    link.hidden = custom;
    if (custom) { link.removeAttribute('href'); continue; }
    link.href = provider.keys;
    link.textContent = '前往 ' + provider.label + ' 获取密钥 ↗';
  }
  byId('options').replaceChildren();
  provider.features.forEach((key, bit) => {
    const row = document.createElement('label');
    row.className = 'option';
    const text = document.createElement('span');
    const name = document.createElement('b');
    const help = document.createElement('small');
    [name.textContent, help.textContent] = descriptions[key];
    text.append(name, help);
    const input = document.createElement('select');
    const choice = {memory:'最近 4 轮',image:provider.image,web:provider.model}[key] || '跟随默认模型';
    input.add(new Option('关闭', 'off'));
    input.add(new Option(choice, 'on'));
    input.name = key;
    input.addEventListener('change', () => {
      mask = input.value==='on' ? mask | (1 << bit) : mask & ~(1 << bit);
      updateLinks();
    });
    row.append(text, input);
    byId('options').append(row);
  });
  byId('limits').textContent = '所选功能交给 ' + provider.label +
    '，其他功能可能仍由千问处理。' +
    (picker.value === 'openai' ? '' : picker.value === 'gemini' ? '联网搜索仅限 OpenAI。' : '可选 OpenAI 或 Gemini 版使用绘图。');
  updateLinks();
}

function installLink(id, url) {
  const link = byId(id);
  if (hosted) {
    link.href = 'stash://install-override?url=' + encodeURIComponent(url.href);
  } else {
    link.href = url.href;
    link.download = '';
    link.textContent = id === 'full' ? '保存完整版' : '下载后用 Stash 打开';
  }
}

function updateLinks() {
  const provider = services[picker.value];
  const enabled = provider.features.filter((_, bit) => mask & (1 << bit));
  byId('continue').textContent = mask ? '下一步' : '先用文字问答';
  byId('selected').textContent = provider.label;
  byId('chosenModel').textContent = provider.keys ? provider.model : 'OpenAI 兼容';
  byId('enabled').textContent = ['文字问答', ...enabled.map(k => descriptions[k][0])].join(' · ');
  byId('keyName').textContent = provider.keys ? provider.label + ' API Key' : '自定义接口地址和专用 API Key';
  byId('consent').textContent = '文字和已启用功能的输入将发给 ' + provider.label +
    '。请核对服务商及额度，不要分享已填密钥的配置。';
  byId('extraHelp').textContent = [
    enabled.includes('web') ? '联网示例「让千问联网搜索今天的科技新闻」。' : '',
    enabled.includes('image') ? '绘图示例「让千问画一只猫」。确认前请先核对主题和费用。' : ''
  ].join(' ');
  const url = new URL('packs/' + picker.value + '-' + mask + '.stoverride', location.href);
  installLink('open', url);
  byId('download').href = url.href;
  byId('address').textContent = url.href;
  byId('manual').open = false;
  byId('copied').textContent = '';
}

byId('next').onclick = () => changeStep(1);
byId('continue').onclick = () => changeStep(2);
for (const back of document.querySelectorAll('.back')) back.onclick = () => changeStep(step-1);
byId('copy').onclick = async () => {
  const url = byId('address').textContent;
  try {
    await navigator.clipboard.writeText(url);
    if (url === byId('address').textContent)
      byId('copied').textContent = '已复制。请在 Stash → 覆写 → ＋ 中从 URL 下载。';
  } catch {
    byId('manual').open = true;
    byId('copied').textContent = '请长按下方地址复制。';
  }
};
byId('copy').hidden = byId('manual').hidden = !hosted;
byId('version').textContent = catalog.version;
installLink('full', new URL('SiriBridge.stoverride', location.href));
for (const [id, service] of Object.entries(services)) picker.add(new Option(service.label, id));
picker.onchange = selectProvider;
selectProvider();
byId('wizard').hidden = false;
changeStep(0, false);
