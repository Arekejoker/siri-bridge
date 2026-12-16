sessions();
pendingDrawing();
pictureInfo();
pictureInfo("sample");
const activity=recent(read('status')) ? statusText() : '点此填写 API Key → 选服务商 → 保存并读取模型';
$done({title: 'SiriBridge · 配置 API Key ↗', url: 'https://siribridge.invalid/',
  content: activity + '\n' + usageText(), icon: 'waveform'});
