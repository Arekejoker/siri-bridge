// Aggregate only counts and costs, never the prompt, files, key or response ID.
function today() {
  const date=new Date(Date.now());
  return [date.getFullYear(),date.getMonth()+1,date.getDate()].join('-');
}
function totals() {
  const value=read('usage');
  if (value?.day===today() && Array.isArray(value.rows)) {
    const index=accountIndex();
    for (const row of value.rows) {
      if (!row.slot || !knownAccount(row.slot)) continue;
      const label=index[row.slot]?.label;
      row.name=PROVIDERS[kindOf(row.slot)].name+(label?' · '+label:'');
    }
    return value;
  }
  if (value) save('usage',null);
  return {day:today(),rows:[]};
}
function counts(id,data) {
  const u=data?.usage || {}, g=data?.usageMetadata || {};
  const num=n=>Number.isSafeInteger(n) && n>=0 ? n : undefined;
  const input=num(u.input_tokens ?? u.prompt_tokens ?? g.promptTokenCount);
  const total=num(u.total_tokens ?? g.totalTokenCount);
  const output=num(u.output_tokens ?? u.completion_tokens ?? (total-input));
  return {input,output,total:total ?? num(input+output)};
}
function estimate(rates,model,count) {
  if (!Number.isFinite(count.input+count.output)) return;
  for (const entry of String(rates || '').split(/[,，]/)) {
    const m=/^\s*([\w.:\/-]+)\s*=\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/.exec(entry);
    if (!m || m[1]!==model) continue;
    const cost=(count.input*Number(m[2])+count.output*Number(m[3]))/1e6;
    if (Number.isFinite(cost)) return cost;
  }
}
function track(route,feature,count,rates) {
  const value=totals();
  let row=value.rows.find(r=>r.slot===route.slot);
  if (!row) {
    row={slot:route.slot,name:route.name,calls:0,tokens:0,missing:0,images:0,priced:0,cost:0};
    value.rows.push(row);
  }
  row.name=route.name;
  row.calls++;
  if (count.total===undefined) row.missing++;
  else row.tokens+=count.total;
  if (feature==='image') row.images++;
  else if (feature==='web') row.searches=(row.searches||0)+1;
  else {
    const cost=estimate(rates,route.model,count);
    if (cost!==undefined) {row.cost+=cost;row.priced++;}
  }
  return save('usage',value);
}
function usageText() {
  const {rows}=totals();
  if (!rows.length) return '今天还没有收到成功的 API 响应。';
  return rows.map(r=>r.name+' '+r.calls+' 次，已知 '+r.tokens+' tokens'+
    (r.missing?'，其中 '+r.missing+' 次缺少用量':'')+(r.images?'，绘图 '+r.images+' 次':'')+
    (r.searches?'，联网请求 '+r.searches+' 次':'')+
    (r.priced?'，仅 '+r.priced+' 次估算约 $'+r.cost.toFixed(6):'，未估价')).join('\n');
}
