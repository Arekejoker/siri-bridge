// The only copy target is the fixed public address, never a form value or location.
(() => {
  const url = 'https://siribridge.invalid/';
  for (const element of document.querySelectorAll('a.local[href="' + url + '"], [data-local-address]')) {
    const link = element.matches('a');
    const card = document.createElement('div');
    card.className = 'sb-address';
    element.replaceWith(card);
    const title = document.createElement('div');
    title.textContent = link ? '本机设置网址 · 启用后用 Safari 打开' : '本机设置网址';
    const address = document.createElement('div');
    address.className = 'sb-url';
    address.dir = 'ltr';
    address.textContent = url;
    const actions = document.createElement('div');
    actions.className = 'sb-actions';
    if (link) {
      element.textContent = '配置 API Key ↗';
      actions.append(element);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '复制网址';
    const status = document.createElement('div');
    status.setAttribute('role', 'status');
    actions.append(button);
    card.append(title, address, actions, status);
    let timer;
    button.addEventListener('click', async () => {
      clearTimeout(timer);
      status.textContent = '';
      try {
        await navigator.clipboard.writeText(url);
        button.textContent = '已复制 ✓';
        status.textContent = link ? '已复制，请粘贴到 Safari 地址栏。' : '已复制本机设置网址。';
        timer = setTimeout(() => {
          button.textContent = '复制网址';
          status.textContent = '';
        }, 3000);
      } catch {
        button.textContent = '复制网址';
        status.textContent = '请长按上方网址，选择「复制」。';
        const range = document.createRange();
        range.selectNodeContents(address);
        const selection = window.getSelection();
        if (selection) {
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }
    });
  }
})();
