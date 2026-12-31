/* Common local-file controls for all measurement desks. */
(() => {
  'use strict';
  const core=globalThis.MotorData,profiles=globalThis.MotorProfiles;
  let remembered=null;
  const el=(tag,cls='',text='')=>{
    const node=document.createElement(tag);
    node.className=cls;
    node.textContent=text;
    if(tag==='button')node.type='button';
    return node;
  };
  const option=(value,text)=>Object.assign(el('option','',text),{value});
  const fmt=x=>Number(x.toPrecision(7)).toString();
  function duration(t) {
    return t<1e-6?fmt(t*1e9)+' ns':t<.001?fmt(t*1e6)+' μs':t<1?fmt(t*1000)+' ms':fmt(t)+' s';
  }
  function decode(buffer){
    const bytes=new Uint8Array(buffer);
    let code=bytes[0]===255 && bytes[1]===254?'utf-16le':bytes[0]===254 && bytes[1]===255?'utf-16be':'utf-8';
    try{
      return {text:new TextDecoder(code,{fatal:true}).decode(bytes),code};
    } catch {
      if(code==='utf-8') {
        try{return {text:new TextDecoder('gb18030',{fatal:true}).decode(bytes),code:'gb18030'};}catch{}
      }
      throw Error('无法识别文字编码，请将记录另存为 UTF-8。');
    }
  }

  function selection(files){
    const parts=Array.from(files||[]);
    if(parts.length<=1)return parts[0];
    return {parts,name:parts.length+' 份分通道记录',size:parts.reduce((sum,f)=>sum+f.size,0)};
  }
  async function openDocument(file,active){
    if(!file.parts){
      const {text,code}=decode(await file.arrayBuffer());
      return active()?{doc:core.linesOf(text),code}:null;
    }
    if(file.parts.length>core.limits.channels)throw Error('一次合并最多 16 份文件。');
    const records=[],sources=[],notes=new Set();
    let count=0;
    for(const [k,part] of file.parts.entries()){
      if(!active())return null;
      try{
        const {text}=decode(await part.arrayBuffer());
        const view=core.inspect(text);
        if(!view.clock.unit||view.clock.unit==='index'||view.clock.index<0)
          throw Error('需要明确的时间列和时间单位。仅有采样序号或采样率时请单独导入。');
        if(!view.hasHeader||view.names.length<2)throw Error('需有列名和信号列。');
        if(count+view.names.length-1>core.limits.channels)throw Error('合计超过 16 路信号，请减少文件或通道。');
        const record=await core.parseAsync(view,2,{},null,active);
        if(!record||!active())return null;
        count+=record.names.length;
        records.push(record);sources.push(part.name);
        if(view.doc.scope)notes.add(view.doc.scope);
      }catch(e){
        throw Error('第 '+(k+1)+' 份记录「'+part.name+'」'+e.message);
      }
    }
    const doc=core.mergeChannels(records);
    doc.sources=sources;
    if(notes.size)doc.scope+=' '+[...notes].join(' ');
    return {doc,code:'同步核对'};
  }

  function confirmMap(doc, initial, previous, filename, encoding, min, active){
    const dlg=el('dialog','record-map');
    dlg.setAttribute('aria-label','导入记录');
    dlg.innerHTML='<form novalidate>'+
      '<div class="map-heading"><div><h2>确认时间轴与通道</h2><p class="map-name"></p></div><button type="button" class="map-x" aria-label="取消导入">×</button></div>'+
      '<div class="map-scroll">'+
      '<p class="map-instrument" hidden></p>'+
      '<div class="map-time">'+
      '<label>时间来源<select name="clock"></select></label>'+
      '<label>时间单位<select name="unit"><option value="">请选择单位</option></select></label>'+
      '<label hidden><span class="map-rate-label">实际采样率（Hz）</span><input name="rate" inputmode="decimal" type="number" step="any" min="0" placeholder="必填"></label>'+
      '<label class="map-check"><input type="checkbox" name="zero">首点设为 0 s</label>'+
      '<label>计数回绕<select name="counter"><option value="">不展开</option><option value="16">16 位</option><option value="24">24 位</option><option value="32">32 位</option></select></label></div>'+
      '<p class="map-assist" hidden></p>'+
      '<details class="map-layout"><summary>分隔符与表头</summary><div>'+
      '<label>分隔符<select name="delimiter"><option value=",">逗号</option><option value=";">分号</option><option value="tab">制表符</option></select></label>'+
      '<label>小数符号<select name="decimal"><option value=".">小数点</option><option value=",">小数逗号</option></select></label>'+
      '<label>从第几行开始<input type="number" min="1" max="501" name="startRow" step="1"></label>'+
      '<label class="map-check"><input type="checkbox" name="header">起始行是列名</label></div></details>'+
      '<div class="map-format" hidden><label>按记录格式预填<select name="preset"></select></label>'+
      '<label hidden>目标列含义<select name="goal"></select></label><p class="map-format-note"></p></div>'+
      '<div class="map-sub"><h3>信号通道 <span></span></h3><p>换算值 = 原始值 × 倍率 + 偏移。改变单位后，请同时修改列名。</p></div>'+
      '<table><thead><tr><th><input name="all" type="checkbox" aria-label="切换全部通道"></th><th>导入列名</th><th>原始首值</th><th>进制</th><th>倍率</th><th>偏移</th><th>换算首值</th></tr></thead><tbody></tbody></table>'+
      '<p class="map-hint"></p></div>'+
      '<div class="map-bottom"><p role="status" class="map-status"></p>'+
      '<button type="button" class="map-cancel">取消</button><button type="submit" class="map-apply">导入记录</button></div></form>';
    const find=q=>dlg.querySelector(q), form=find('form'), f=form.elements;
    document.body.append(dlg);
    find('.map-name').textContent=filename+' · '+encoding.toUpperCase();
    const status=find('.map-status'), apply=find('.map-apply'), tbody=find('tbody');
    const setStatus=(message,error=false)=>{
      status.classList.toggle('bad',error);
      status.textContent=message;
    };
    for(const [key,label] of Object.entries(core.unitLabels))
      f.unit.append(option(key,key==='index'?label:label+' ('+key+')'));
    let info=initial, lines=[], busy=false, outcome=null;
    if(doc.scope){
      const hint=find('.map-instrument');
      hint.hidden=false;hint.textContent=doc.scope;
      find('.map-layout').hidden=true;
      if(doc.source){
        apply.textContent='确认同次采集并合并';
        f.clock.disabled=f.unit.disabled=true;
      }
    }
    f.delimiter.value=info.delimiter==='\t'?'tab':info.delimiter;
    f.decimal.value=info.decimal;
    f.startRow.value=info.headerIndex+1;
    f.header.checked=info.hasHeader;
    f.zero.checked=!!previous?.zero;
    f.rate.value=previous?.time?.rate||'';
    f.counter.value=String(previous?.time?.wrap||'');
    find('.map-layout').open=info.commaHint || info.headerIndex!==doc.start || !info.hasHeader || info.names.length<2;
    function unitFromName(index){
      if(index<0)return '';
      return core.timeField(info.names[index])?.unit||'';
    }
    const presetBox=find('.map-format'), explanation=find('.map-assist');
    let presets=[],beforePlan=null;
    function layout(){
      const clock=Number(f.clock.value);
      presets=doc.scope?[]:profiles.plans(info,clock,remembered);
      presetBox.hidden=!presets.length;
      f.preset.replaceChildren(option('','不预填，手动核对'),...presets.map(plan=>option(plan.id,plan.label)));
      f.goal.closest('label').hidden=true;
      find('.map-format-note').textContent='选取格式可预填名称和倍率。只预选识别到的列，其他通道可手动勾选。';
      beforePlan=null;
    }
    function snapshot(){
      return {clock:f.clock.value,unit:f.unit.value,rate:f.rate.value,wrap:f.counter.value,zero:f.zero.checked,
        rows:lines.map(r=>({enabled:r.enabled.checked,name:r.title.value,gain:r.gain.value,offset:r.offset.value,base:r.base.value}))};
    }
    function usePlan(){
      const plan=presets.find(x=>x.id===f.preset.value);
      if(!beforePlan)beforePlan=snapshot();
      f.goal.closest('label').hidden=!plan?.targets;
      if(plan?.targets)f.goal.replaceChildren(...plan.targets.map(([key,label])=>option(key,label)));
      // Restore the user's own values before switching layouts, including
      // hidden or unselected rows. Do not apply a multiplier twice.
      const old=beforePlan;
      if(plan?.time){
        f.clock.value=String(plan.time.index);
        f.unit.value=plan.time.unit;f.rate.value=plan.time.rate||'';
        f.zero.checked=plan.zero;f.counter.value=String(plan.time.wrap||'');
      }else if(old.fromReuse){
        f.clock.value=old.clock;f.unit.value=old.unit;f.rate.value=old.rate;
        f.counter.value=old.wrap;f.zero.checked=old.zero;
      }
      old.fromReuse=!!plan?.time;
      for(const row of lines){
        const i=row.index,raw=old.rows[i],p=plan?.signals.find(x=>x.index===i);
        row.enabled.checked=plan?!!p:raw.enabled;
        row.title.value=p?.name??raw.name;
        row.gain.value=p?.gain??raw.gain;
        row.base.value=String(p?.base??raw.base);
        row.offset.value=p?.offset??raw.offset;
        row.tr.classList.toggle('preset-used',!!p);
      }
      find('.map-format-note').textContent=plan?.help||'已恢复预填前的设置。';
      if(!plan)beforePlan=null;
    }
    function updatePreset(){
      const plan=presets.find(x=>x.id===f.preset.value);
      if(!plan?.targets)return;
      const row=lines[plan.signals[0].index];
      row.title.value=f.goal.value;
    }
    function checkClock(){
      const hasColumn=Number(f.clock.value)>=0;
      f.counter.closest('label').hidden=!hasColumn||!!doc.scope;
      const wrap=hasColumn&&!!f.counter.value;
      const mode=hasColumn&&f.unit.value==='index';
      find('.map-rate-label').textContent=mode?'计数频率（Hz）':'实际采样率（Hz）';
      explanation.hidden=!wrap&&!mode;
      if(!explanation.hidden)explanation.textContent=(mode?'计数值每秒增加多少就填多少。若每次采样加 1，填实际采样率。':'')+
        (wrap?'仅用于连续向上计数，单次间隔须小于半个计数周期。计数器复位或记录拼接要先分段。':'');
    }
    function settings(){
      const index=Number(f.clock.value), unit=index<0?'row':f.unit.value;
      const time={index,unit};
      if(index>=0&&f.counter.value)time.wrap=Number(f.counter.value);
      if(index<0 || unit==='index')time.rate=f.rate.valueAsNumber;
      return {
        startRow:f.startRow.valueAsNumber, header:f.header.checked,
        delimiter:f.delimiter.value==='tab'?'\t':f.delimiter.value,decimal:f.decimal.value,
        time, zero:f.zero.checked,
        signals:lines.filter(row=>!row.tr.hidden && row.enabled.checked).map(row=>({
          index:row.index,name:row.title.value.trim(),base:Number(row.base.value),gain:row.gain.valueAsNumber,offset:row.offset.valueAsNumber
        }))
      };
    }
    function preview(){
      if(!info || busy)return;
      const clock=Number(f.clock.value), usingRate=clock<0 || f.unit.value==='index';
      checkClock();
      f.unit.closest('label').hidden=clock<0;
      f.rate.closest('label').hidden=!usingRate;
      f.zero.closest('label').hidden=clock<0;
      let n=0, available=0,invalidFirst=0;
      for(const row of lines) {
        row.tr.hidden=clock===row.index;
        if(row.tr.hidden)continue;
        ++available;
        if(row.enabled.checked)++n;
        row.tr.classList.toggle('unused',!row.enabled.checked);
        row.original.hidden=!info.hasHeader||row.title.value===row.original.textContent;
        for(const item of [row.gain,row.title,row.offset,row.base])item.disabled=!row.enabled.checked;
        const raw=core.signalValue(row.value,info.decimal,Number(row.base.value)), x=raw*row.gain.valueAsNumber+row.offset.valueAsNumber;
        if(row.enabled.checked&&!Number.isFinite(x))++invalidFirst;
        row.output.textContent=Number.isFinite(x)?fmt(x):'—';
      }
      f.all.checked=n>0 && n===available;
      f.all.indeterminate=n>0 && n<available;
      find('.map-sub h3 span').textContent=n+' / '+available;
      apply.disabled=true;
      try{
        if(info.count<min||info.count>core.limits.rows)throw Error('本工具需要 '+min+' 至 250,000 点，已识别 '+info.count+' 点。');
        const cfg=settings();
        const choice=core.selection(info,cfg);
        if(info.names.length<2 && clock>=0)throw Error('请检查分隔符或改为按固定采样频率读入。');
        const rowAt=j=>core.fields(doc.rows[info.dataIndex+j],info.delimiter,info.dataIndex+j+1);
        const converter=core.makeClock(choice.time,choice.scale,choice.zero,info.decimal);
        const first=converter(rowAt(0)[clock],0,info.dataIndex+1);
        const dt=converter(rowAt(1)[clock],1,info.dataIndex+2)-first;
        if(!(dt>0 && Number.isFinite(dt)))throw Error('起始两个时间值无效，请检查起始行、时间列和分隔符。');
        if(invalidFirst)throw Error(invalidFirst+' 列首值无效。请检查小数符号、进制，或取消勾选文字列。');
        const delay=duration(dt);
        setStatus(info.count.toLocaleString('en-US')+' 点 · 首个间隔 '+delay);
        apply.disabled=false;
      }catch(e){setStatus(e.message,true);}
    }
    function buildRows(saved){
      const options=info.names.map((c,i)=>option(i,(i+1)+' · '+c));
      f.clock.replaceChildren(...options,option(-1,'按行号与采样频率生成'));
      const index=saved?.time?.index ?? info.clock.index;
      f.clock.value=String(index);
      f.unit.value=saved?.time?.unit||unitFromName(index);
      const first=info.count ? core.fields(doc.rows[info.dataIndex],info.delimiter,info.dataIndex+1) : [];
      const sel=saved?.signals;
      lines=[];
      let n=0;
      tbody.replaceChildren();
      for(const [j,name] of info.names.entries()){
        const tr=el('tr');
        function td(text=''){const cell=el('td','',text);tr.append(cell);return cell;}
        function input(type,value,label,cls){
          const input=el('input',cls);
          input.type=type;
          input.setAttribute('aria-label','第 '+(j+1)+' 列'+label);
          if(type==='checkbox')input.checked=!!value;
          else {
            input.value=value;
            if(type==='number')input.step='any';
            if(type==='text')input.maxLength=80;
          }
          td().append(input);
          return input;
        }
        const prev=sel?.find(s=>s.index===j);
        const include=sel?!!prev:n<core.limits.channels;
        if(include&&j!==index)++n;
        const enabled=input('checkbox',include,'选用','map-use');
        const title=input('text',prev?.name??name,'导入名称','map-title');
        const original=el('small','map-raw-name',name);
        title.after(original);
        if(doc.source?.[j]){
          const no=doc.source[j],source=doc.sources[no-1];
          const tag=el('small','map-source-label',no+' · '+source);
          tag.title=source;original.after(tag);
        }
        title.title='第 '+(j+1)+' 列 · '+name;
        const value=first[j]??'';
        td(value.slice(0,48)).title=value;
        const base=el('select','map-base');
        base.setAttribute('aria-label','第 '+(j+1)+' 列进制');
        base.append(option(10,'十进制'),option(16,'十六进制'));
        base.value=String(prev?.base??(/^0x[0-9a-f]{1,8}$/i.test(value)?16:10));
        td().append(base);
        const gain=input('number',prev?.gain??1,'倍率','map-gain');
        const offset=input('number',prev?.offset??0,'偏移','map-offset');
        lines.push({index:j,tr,enabled,title,original,value,base,gain,offset,output:td()});
        tbody.append(tr);
      }
      layout();
      find('.map-hint').textContent=(doc.source?'':'数据从原文件第 '+(info.dataIndex+1+(doc.offset||0))+' 行开始。')+
        (info.unitRow?'已识别独立的单位行。':'')+
        (info.names.length>16?'最多导入 16 个信号，只读取已勾选的列。':'仅处理勾选的信号。')+
        '十六进制可带 0x 前缀，按无符号 32 位以内的整数读取。'+(info.commaHint?'请确认检测到的小数逗号。':'');
      preview();
    }
    function refresh(){
      if(busy)return;
      try {
        info=core.inspect(doc,{
          startRow:f.startRow.valueAsNumber,header:f.header.checked,decimal:f.decimal.value,
          delimiter:f.delimiter.value==='tab'?'\t':f.delimiter.value
        });
        buildRows(null);
      }catch(e){
        info=null;
        apply.disabled=true;
        tbody.replaceChildren();
        setStatus(e.message,true);
      }
    }
    form.addEventListener('input',e=>{
      if(e.target.closest('.map-layout')){refresh();return;}
      if(e.target===f.preset&&info)usePlan();
      if(e.target===f.goal&&info)updatePreset();
      if(e.target===f.clock&&info){
        const clock=Number(f.clock.value);
        if(beforePlan){f.preset.value='';usePlan();f.clock.value=String(clock);}
        f.unit.value=unitFromName(clock);f.counter.value='';
        layout();
      }
      if(e.target===f.all){
        let n=0;
        for(const row of lines)if(!row.tr.hidden)row.enabled.checked=f.all.checked && n++<core.limits.channels;
      }
      preview();
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      if(!info || busy || apply.disabled)return;
      busy=true;
      apply.disabled=true;
      find('.map-scroll').inert=true;
      try {
        const opts=settings();
        const record=await core.parseAsync(info,min,opts,x=>setStatus('正在读取 '+Math.floor(x*100)+'%'),
          ()=>active() && dlg.open);
        if(record)outcome={record,opts,template:doc.scope?null:profiles.remember(info,opts)};
        if(dlg.open)dlg.close();
      }catch(error){
        setStatus(error.message,true);
        find('.map-scroll').inert=false;
        busy=false;
        apply.disabled=false;
      }
    });
    for(const b of [find('.map-cancel'),find('.map-x')])b.addEventListener('click',()=>dlg.close());
    buildRows(previous);
    if(!previous&&presets.some(p=>p.id==='simple'))find('.map-layout').open=false;
    return new Promise(resolve=>{
      dlg.addEventListener('close',()=>{dlg.remove();resolve(outcome);},{once:true});
      dlg.showModal();
      if(f.unit.value==='' && Number(f.clock.value)>=0)f.unit.focus();
      else if(!f.rate.closest('label').hidden)f.rate.focus();
      else apply.focus({preventScroll:true});
    });
  }

  function create(input, min, open, onTable=null){
    if(!input || !core)return null;
    input.accept='.csv,.txt,.tsv,text/csv,text/tab-separated-values';
    const source=input.closest('.csv-source') || input.parentElement;
    const state=el('div','record-intake');
    const summary=el('span'), edit=el('button','intake-edit','列与单位');
    summary.setAttribute('role','status');
    state.append(summary,edit); state.hidden=true;
    source.after(state);
    source.title=input.multiple?'拖入或选择 CSV、TSV、TXT。同次采集且时间逐点对应的文件可以多选。':'拖入一份 CSV、TSV 或 TXT 记录，或点选本机文件';
    let last=null, revision=0;
    const context=new WeakMap();

    function show(record){
      const meta=record.meta;
      const saved=meta && context.get(meta);
      last=saved||null;
      state.hidden=!meta?.stats;
      edit.hidden=!saved;
      if(!meta?.stats)return;
      state.classList.remove('error');
      const {n,fs,jitter,span}=meta.stats;
      const steady=jitter<=.01+1e-10;
      const rate=fs>=1e6?fmt(fs/1e6)+' MHz':fs>=1e3?fmt(fs/1e3)+' kHz':fmt(fs)+' Hz';
      const text=steady?'平均采样率 '+rate:'非等间隔 · 最大间隔偏差 '+fmt(jitter*100)+'%';
      const scale=meta.time.unit;
      const clock=scale==='row'?'按采样率生成时间':scale==='index'?'序号转秒':
        scale==='s'?'':scale.replace('us','μs')+' → s';
      const changed=meta.signals.filter(s=>s.gain!==1 || s.offset!==0 || s.base===16).length;
      summary.textContent=[n.toLocaleString('en-US')+' 点',record.names.length+' 个通道',
        duration(span),text,clock,meta.time.wrap&&meta.time.wrap+' 位计数 · '+meta.wraps+' 次回绕',meta.zero && '首点归零',changed && changed+' 列已换算'].filter(Boolean).join('  ·  ');
      state.classList.toggle('nonuniform',!steady);
      edit.textContent='列与单位';
    }

    async function read(file, current=()=>true, configure=false){
      if(file.size>core.limits.bytes)throw Error('记录不能超过 32 MiB，请截取调试区间后再导入。');
      const ticket=++revision;
      const active=()=>current()&&revision===ticket;
      const saved=configure&&file===last?.file ? last.opts : null;
      let readingTable=false;
      try{
        const loaded=await openDocument(file,active);
        if(!loaded||!active())return null;
        const {doc,code}=loaded;
        const view=core.inspect(doc,saved||{});
        // Some workbenches accept a separate summary table without a time axis.
        // It must not replace the waveform, enter a Fourier transform or receive a fake clock.
        if(!configure&&onTable&&view.clock.index<0&&view.hasHeader){
          readingTable=true;
          const handled=onTable(view,file);
          readingTable=false;
          if(handled)return null;
        }
        let chosen;
        if(configure || view.needsMapping || code==='gb18030'||profiles.plans(view,view.clock.index,remembered).length){
          chosen=await confirmMap(doc,view,saved,file.name,code,min,active);
        }else{
          const record=await core.parseAsync(view,min,{},fraction=>{
            if(!active())return;
            state.hidden=false;
            edit.hidden=true;
            summary.textContent='正在读取 '+Math.floor(fraction*100)+'%…';
          },active);
          chosen={record,opts:null};
        }
        if(!chosen?.record || !active())return null;
        if(chosen.template)remembered=chosen.template;
        context.set(chosen.record.meta,{file,opts:chosen.opts});
        return chosen.record;
      }catch(err){
        if(!active())return null;
        // A recognised frequency table should never be re-offered as a
        // time log with an invented clock. The former record stays intact.
        if(readingTable)throw err;
        last={file,opts:saved};
        state.hidden=edit.hidden=false;
        edit.textContent='调整导入';
        state.classList.add('error');
        summary.textContent=file.name+' 尚未载入';
        throw err;
      }
    }
    edit.addEventListener('click',()=>{if(last)open(last.file,true);});
    const zone=input.closest('[data-record-drop]')||input.closest('main')||source;
    const files=e=>e.dataTransfer&&Array.from(e.dataTransfer.types).includes('Files')&&
      (e.target.closest('[data-record-drop]')||zone)===zone;
    zone.addEventListener('dragover',e=>{
      if(!files(e))return;
      e.preventDefault();source.classList.add('drag-file');
    });
    zone.addEventListener('dragleave',e=>{
      if(!zone.contains(e.relatedTarget))source.classList.remove('drag-file');
    });
    zone.addEventListener('drop',e=>{
      if(!files(e))return;
      e.preventDefault();source.classList.remove('drag-file');
      if(input.multiple&&e.dataTransfer.files.length)open(selection(e.dataTransfer.files));
      else if(e.dataTransfer.files.length===1)open(e.dataTransfer.files[0]);
      else {
        state.hidden=false;
        summary.textContent='请一次拖入一份记录。';
        state.classList.add('error');
      }
    });
    return {read,show};
  }
  globalThis.MotorImport={create,selection,decode};
})();
