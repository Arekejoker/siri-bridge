'use strict';
showProgress(2);
const byId = id => document.getElementById(id);
byId('version').textContent = catalog.version;
// Only use this directory's release, never a URL supplied via the query or hash.
if (location.protocol === 'https:') {
  const url = byId('download').href;
  byId('open').href = 'stash://install-override?url=' + encodeURIComponent(url);
  byId('address').textContent = url;
  byId('address').hidden = byId('manual').hidden = false;
}
