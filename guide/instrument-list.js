/* Route a bench log in memory after the user chooses a destination. */
(()=>{
  'use strict';
  const by=id=>document.getElementById(id),file=by('intake-file');
  if(!file||!window.MotorImport||!window.MotorRecordTransfer||!window.SignalMatch)return;
  const {desks,pack,check,connect}=MotorRecordTransfer;
  const container=by('record-intake'),state=by('record-recommend'),msg=by('intake-status');
  const links=Array.from(document.querySelectorAll('#records .analysis-tool-row'));
  const keyFor=link=>Object.keys(desks).find(k=>link.pathname.endsWith('/'+desks[k][0]+'.html'));
  if(links.length!==Object.keys(desks).length||links.some(link=>!keyFor(link)))return;
  let record=null,hints=null,revision=0,busy=false;
  const reader=MotorImport.create(file,2,read);
  const warn=message=>{msg.textContent=message;msg.classList.toggle('error',!!message);};
  const bridge=connect({here:'catalog',status:warn});
  function current(key){
    const hint=hints.recognized[key];
    const sample=key==='scope'?hint?.sample??record.rows.length-1:0;
    return {...pack(record,record.origin,sample,hint?.channel??hints.primary),detached:true};
  }
  function launch(key,operation){
    if(!record||busy)return;
    warn('');
    bridge.launch(key,{...current(key),operation});
  }
  function refresh(){
    state.replaceChildren();state.hidden=!record;
    container.classList.toggle('is-ready',!!record);
    guide?.refresh(record);
    by('intake-clear').hidden=!record;
    by('intake-file-label').textContent=record?'更换记录':'打开运行记录';
    by('intake-caption').textContent=record?record.origin:'支持拖入 CSV、TSV 或 TXT，同次采集的分通道文件可多选';
    by('intake-notice').textContent=record?'选择工具后带入这份记录。':'在本机匹配通道，不上传文件。';
    for(const link of links){
      const key=keyFor(link);
      const row=link.closest('li');
      const icon=link.querySelector('span[aria-hidden]');
      if(icon)icon.textContent=record?' ↗':' →';
      row.classList.remove('intake-warning','intake-suggest');
      link.removeAttribute('aria-describedby');link.removeAttribute('aria-disabled');
      row.querySelector('.intake-advice')?.remove();
      if(!record)continue;
      const packet=current(key);
      try{check(key,record.names,record.rows.length,packet.sample,packet.channel,null);}
      catch(e){
        const tip=document.createElement('span');
        tip.id='signal-needed-'+key;tip.className='intake-advice';tip.textContent=e.message;
        link.append(tip);
        link.setAttribute('aria-describedby',tip.id);
        link.setAttribute('aria-disabled','true');
        row.classList.add('intake-warning');
        continue;
      }
      if(hints.recommended.some(r=>r.key===key))row.classList.add('intake-suggest');
    }
    if(!record)return;
    if(hints.warning){
      const note=document.createElement('p');
      note.className='intake-caution';note.textContent=hints.warning;
      state.append(note);
    }
    const operations={load:'负载扰动与回稳',rl:'绕组 R、L 辨识',angles:'零位与相对时延',edges:'互补 PWM 边沿',fault:'故障时序',power:'母线功率与回馈',levels:'死区多频复核',deadtime:'等效死区测算',zero:'零点与采样标定',dq:'三相电流转 dq'};
    for(const item of hints.recommended){
      const row=document.createElement('div'),button=document.createElement('button'),reason=document.createElement('p');
      const link=links.find(a=>keyFor(a)===item.key);
      if(link.getAttribute('aria-disabled'))continue;
      button.type='button';
      button.textContent=(operations[item.operation]||desks[item.key][1])+'  ↗';
      button.dataset.intakeTo=item.key;
      if(item.operation)button.dataset.operation=item.operation;
      button.onclick=()=>launch(item.key,item.operation);
      reason.textContent=item.reason;
      row.append(button,reason);state.append(row);
    }
  }
  function clear(){
    revision++;record=null;hints=null;busy=false;
    bridge.release();reader.show({});file.value='';warn('');refresh();
  }
  async function read(f,configure=false){
    const ticket=++revision;
    warn('');busy=true;
    container.setAttribute('aria-busy','true');
    try{
      const d=await reader.read(f,()=>ticket===revision,configure);
      if(!d||ticket!==revision)return;
      const suggestions=SignalMatch.inspect(d);
      bridge.release();
      record=d;hints=suggestions;
      d.origin='本机记录 · '+f.name;
      reader.show(d);refresh();
      if(container.getBoundingClientRect().top<80)container.scrollIntoView({block:'start'});
    }catch(err){
      if(ticket!==revision)return;
      warn('未载入新文件。'+err.message+(record?' 下方仍使用之前的记录。':''));
    }finally{
      if(ticket===revision){
        busy=false;container.removeAttribute('aria-busy');
      }
    }
  }
  for(const link of links){
    link.addEventListener('click',e=>{
      if(!record||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      e.preventDefault();
      if(link.getAttribute('aria-disabled'))return;
      launch(keyFor(link));
    });
  }
  file.onchange=()=>{
    const f=MotorImport.selection(file.files);file.value='';
    if(f)read(f);
  };
  by('intake-clear').onclick=()=>{
    clear();container.removeAttribute('aria-busy');file.focus();
  };
  const guide=window.MotorCaptureGuide&&window.MotorCapturePlans&&MotorCaptureGuide.attach(()=>({
      record,launch,first:hints?.recommended[0]?.key,
      error:key=>by('signal-needed-'+key)?.textContent||''
    }));
  container.hidden=false;
})();
