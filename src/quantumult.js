// Adapt the local store and HTTP callback contract to Quantumult X.
(function (finish, task, prefs) {
  'use strict';
  const store = {
    read: key => prefs.valueForKey(key),
    write: (value,key) => prefs.setValueForKey(value,key)
  };
  function request(method,options,callback) {
    const req={url:options.url,method,headers:options.headers,opts:{redirection:false}};
    if (options.body!==undefined) req.body=options.body;
    task.fetch(req).then(
      res=>callback(null,{status:res.statusCode,headers:res.headers},res.body),
      ()=>callback('request failed')
    );
  }
  const http={
    get:(options,callback)=>request('GET',options,callback),
    post:(options,callback)=>request('POST',options,callback)
  };
  function complete(result) {
    if (!result?.response) return finish({});
    const {status,headers,body}=result.response;
    const reason={200:'OK',400:'Bad Request',403:'Forbidden',404:'Not Found'}[status] || 'Error';
    const output={status:'HTTP/1.1 '+status+' '+reason,headers};
    if (body instanceof Uint8Array) output.bodyBytes=body.buffer.slice(body.byteOffset,body.byteOffset+body.byteLength);
    else output.body=body;
    return finish(output);
  }
  (function ($persistentStore,$httpClient,$done) {
    __RUN__
  })(store,http,complete);
})($done,$task,$prefs);
