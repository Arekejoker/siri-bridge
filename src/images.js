const SITE = 'https://prod-yabuli.qianwen.com';
function storePicture(b64,slot='picture') {
  if (typeof b64 !== 'string' || b64.length > 4194304 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return;
  const bytes = base64ToBytes(b64);
  const info = describeImage(bytes);
  if (!info.known || !info.width || !info.height || info.width > 16384 || info.height > 16384) return;
  const id = randomHex(32);
  const url = SITE + '/siri-bridge-local/' + id + '.' + info.ext;
  const item = {id,url,at:Date.now(),mime:info.mime,width:info.width,height:info.height,size:bytes.length};
  if (slot === 'picture') {
    if (!save('data', {id,b64})) return;
    const stored = read('data');
    if (stored?.id !== id || stored.b64 !== b64) {
      clearPicture();
      return;
    }
  }
  if (!save(slot,item)) {
    clearPicture(slot);
    return;
  }
  return item;
}
function pictureBody(common,item,prompt,caption) {
  const {url,width,height}=item;
  return buildSiriImageBody({...common,url,width,height,prompt,caption});
}
