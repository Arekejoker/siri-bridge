const method = String($request.method || '').toUpperCase();
const sample = pictureInfo('sample');
const slot = sample && sample.url === $request.url ? 'sample' : 'picture';
const item = slot === 'sample' ? sample : pictureInfo();
let bytes;
if (item && item.url === $request.url && (method === 'GET' || method === 'HEAD')) {
  const data = slot === 'sample' ? {id:item.id,b64:TEST_PNG} : read('data');
  if (data?.id === item.id && typeof data.b64 === 'string') {
    const decoded = base64ToBytes(data.b64);
    const info = describeImage(decoded);
    if (decoded.length === item.size && info.known && info.mime === item.mime &&
        info.width === item.width && info.height === item.height) bytes = decoded;
  }
  if (method === 'GET' && read(slot)?.id === item.id) {
    save(slot,{...item,served:!!bytes,failed:!bytes});
  }
}
const headers = {'Content-Type':bytes ? item.mime : 'text/plain','Cache-Control':'no-store'};
if (bytes) headers['Content-Length'] = String(bytes.length);
$done({response:{status:bytes ? 200 : 404, headers,
  body:bytes && method !== 'HEAD' ? bytes : new Uint8Array(0)}});
