// Both sites render the same tracker, without sharing state across origins.
function showProgress(step) {
  const progress = document.getElementById('progress');
  progress.replaceChildren();
  for (const [i, label] of ['客户端','安装','密钥','模型','完成'].entries()) {
    const n = i + 1;
    const done = n < step || step === 5;
    const item = document.createElement('li');
    const mark = document.createElement('span');
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = done ? '✓' : n;
    item.append(mark, label);
    if (done) item.className = 'complete';
    if (n === step) item.setAttribute('aria-current','step');
    item.setAttribute('aria-label', label + (done ? '，已完成' : ''));
    progress.append(item);
  }
  progress.hidden = false;
}
