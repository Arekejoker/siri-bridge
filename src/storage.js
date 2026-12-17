// Stash retains strings on disk. Only settings.js writes provider keys. Never save incoming credentials or attachments.
const TTL = 600000;
const SLOT = 'SiriBridge.v1.';
// Non-secret change stamps, never derived from credentials or prompts.
function changeStamp() {
  return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
}
function save(slot, data) {
  try { return $persistentStore.write(data === null ? '' : JSON.stringify(data), SLOT + slot) === true; }
  catch { return false; }
}
function read(slot) {
  try {
    const raw = $persistentStore.read(SLOT + slot);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function recent(record) {
  const age = Date.now() - record?.at;
  return age >= 0 && age < TTL;
}
function sessions() {
  const all = read('history');
  if (!Array.isArray(all)) return [];
  const alive = all.filter(recent);
  if (alive.length !== all.length) save('history', alive);
  return alive;
}
function statusText() {
  const last = read('status');
  if (!recent(last)) {
    if (last) save('status',null);
    return '近十分钟没有调用记录';
  }
  const details = [last.provider,last.feature].filter(Boolean);
  if (last.model) details.push((last.verified ? '' : '配置 ')+last.model);
  details.push(last.result);
  if (last.verified && last.requested !== last.model) details.push('请求 ' + last.requested);
  if (last.ms >= 0) details.push((last.ms/1000).toFixed(1)+' 秒');
  if (last.tokens > 0) details.push(last.tokens+' tokens');
  if (last.picture) details.push(pictureState('picture',last.picture));
  return details.join(' · ');
}
// Isolate the read-only display sample from the last paid generation.
function clearPicture(slot='picture') {
  if (slot === 'sample') return save(slot,null);
  return [save('picture', null), save('data', null)].every(Boolean);
}
function pictureInfo(slot='picture') {
  const item = read(slot);
  if (recent(item)) return item;
  if (item) clearPicture(slot);
  return null;
}
function pictureState(slot, id) {
  const item = pictureInfo(slot);
  if (!item || (id && id !== item.id)) return '没有可用缓存';
  if (item.failed) return '本地取图失败';
  return item.served ? '已向客户端返回图片数据' : '尚未收到取图请求';
}
function imageStatus() {
  return '测试图：' + pictureState('sample') + '。最近绘图：' + pictureState('picture') + '。';
}
function pendingDrawing() {
  const p=read('pending');
  if (!p) return;
  const age=Date.now()-p.at;
  if (age>=0 && age<60000 && typeof p.prompt==='string' && p.prompt.length>0 &&
      /^\d{4}$/.test(p.code) && validID(p.model)) return p;
  save('pending',null);
}

// Bounded local activity, never request/response bodies, headers or attachments.
function recentActivity() {
  const rows=read('activity');
  if (!Array.isArray(rows)) return [];
  const fresh=rows.filter(recent).slice(0,8);
  if (fresh.length!==rows.length) save('activity',fresh);
  return fresh;
}
function recordActivity(entry) {
  save('status',entry);
  const {provider,feature,model,result,at,ms,tokens}=entry;
  save('activity',[{provider,feature,model,result,at,ms,tokens},...recentActivity()].slice(0,8));
}
function clearRecords() {
  // Invalidate callbacks before erasing their destinations.
  if (!save('recordsVersion',changeStamp())) return false;
  return ['voice','pending','history','status','activity','usage','picture','data','sample']
    .map(k=>save(k,null)).every(Boolean);
}
