// Keep installation and credential entry on separate origins. Returning to
// Safari is a cue to show directions, never proof that Stash finished importing.
(() => {
  const guide = document.getElementById('stashHelp');
  const launch = document.getElementById('launch') || document.getElementById('open');
  const heading = document.createElement('h2');
  heading.textContent = '导入后，在哪里填 API Key？';
  const enable = document.createElement('p');
  enable.textContent = '在 Stash「覆写」里启用 SiriBridge，保持已连接。';
  const path = document.createElement('p');
  const tile = document.createElement('b');
  tile.textContent = 'SiriBridge · 配置 API Key ↗';
  path.append('回到 Stash 首页，向下滚动，点「', tile, '」卡片。');
  const fallback = document.createElement('p');
  fallback.textContent = '找不到卡片？点下方「配置 API Key」。';
  guide.append(heading, enable, path, fallback);

  let pending = false;
  launch.addEventListener('click', () => {
    pending = !guide.hidden && launch.protocol === 'stash:';
  });
  document.addEventListener('visibilitychange', () => {
    if (!pending || document.hidden) return;
    pending = false;
    if (guide.getClientRects().length) guide.scrollIntoView({block:'start'});
  });
})();
