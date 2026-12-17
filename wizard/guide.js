// Only the release version, client choice and fixed guide can enter the clipboard.
(() => {
  const card = document.getElementById('agentGuide');
  if (!catalog.guide) return;
  card.innerHTML = `
    <h2>让 AI 带我一步步装</h2>
    <p>复制指引，粘贴到常用的 AI 对话里。告诉它你卡在哪一步，别发密钥、证书或订阅地址。</p>
    <button type="button" class="primary">复制给 AI</button>
    <p role="status"></p>
    <details>
      <summary>查看要复制的内容</summary>
      <pre></pre>
    </details>
    <details>
      <summary>安装 Agent Skill</summary>
      <p>解压后把 siribridge-setup 整个目录放入 Agent 的技能目录。新对话里说「用 siribridge-setup 带我配置 SiriBridge」。</p>
      <p>包内附 Stash 完整版覆写。用其他客户端请从上方安装页导入对应资源。</p>
      <a href="siribridge-setup.zip" download>下载 Skill 压缩包 ↓</a>
    </details>`;
  const status = card.querySelector('[role=status]');
  const preview = card.querySelector('pre');
  const selected = new Set([...Object.values(catalog.clients).map(c=>c.name),'Stash 简明版','Stash 完整版']);
  function reset() {
    const client = card.dataset.client;
    const hint = selected.has(client) ? '我选择了 '+client+'。' : '';
    preview.textContent = '我正在看 SiriBridge '+catalog.version+' 安装页。'+hint+'\n\n'+catalog.guide;
    status.textContent = '';
    for (const details of card.querySelectorAll('details')) details.open = false;
  }
  reset();
  new MutationObserver(reset).observe(card,{attributes:true,attributeFilter:['data-client']});
  card.querySelector('button').onclick = async () => {
    const text = preview.textContent;
    try {
      await navigator.clipboard.writeText(text);
      if (text===preview.textContent) status.textContent = '已复制。去 AI 对话里粘贴即可。';
    } catch {
      if (text!==preview.textContent) return;
      preview.parentElement.open = true;
      status.textContent = '请长按下方指引，选择全部并复制。';
      const range = document.createRange();
      range.selectNodeContents(preview);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
  };
  card.hidden = false;
})();
