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
  const isTable=()=>record?.domain==='frequency';
  const reader=MotorImport.create(file,2,read,(view,f)=>{
    if(window.OrderMapUI?.openArchive(view,f))return true;
    const data=window.MotorFrequencyTable?.fromView(view);
    if(!data)return false;
    bridge.release();
    record=data;record.origin='本机频响表 · '+f.name;
    hints={recommended:[{key:'sweep',operation:'response',
      reason:data.rows.length+' 个频点，按频率读取增益和相位。无需指定采样率。'}]};
    reader.show(record);refresh();return true;
  });
  const warn=message=>{msg.textContent=message;msg.classList.toggle('error',!!message);};
  const bridge=connect({here:'catalog',status:warn});
  function current(key){
    if(isTable())return {...pack(record,record.origin),detached:true};
    const hint=hints.recognized[key];
    const sample=key==='scope'?hint?.sample??record.rows.length-1:0;
    return {...pack(record,record.origin,sample,hint?.channel??hints.primary),detached:true};
  }
  // These checks concern only the named operation. The parent workbench
  // can still open with fewer channels, e.g. one for zero-offset checks.
  function taskError(desk,operation){
    const deskError=by('signal-needed-'+desk)?.textContent;
    if(!record||isTable())return '';
    if(deskError)return deskError;
    const limits={phase:[3,8],sequence:[3,64],angles:[3,2],dq:[3,2],rl:[2,32],
      load:[3,8],deadtime:[2,2],power:[2,2],levels:[3,2],duty:[4,2],edges:[2,8]};
    if(!Object.hasOwn(limits,operation))return '';
    const [channels,points]=limits[operation];
    if(record.names.length<channels)return '至少需要 '+channels+' 路信号，当前有 '+record.names.length+' 路。';
    if(record.rows.length<points)return '至少需要 '+points+' 个样本，当前有 '+record.rows.length+' 个。';
    return '';
  }
  function launch(key,operation){
    if(!record||busy||isTable()&&key!=='sweep')return;
    warn('');
    bridge.launch(key,{...current(key),operation});
  }
  function refresh(){
    state.replaceChildren();state.hidden=!record;
    container.classList.toggle('is-ready',!!record);
    guide?.refresh(isTable()?null:record);
    by('intake-clear').hidden=!record;
    by('intake-file-label').textContent=record?'更换记录':'打开运行记录';
    by('intake-caption').textContent=record?record.origin:'支持拖入 CSV、TSV 或 TXT，同次采集的分通道文件可多选';
    by('intake-notice').textContent=isTable()?'仅闭环扫频接收这份频响表，其他工具独立打开。':record?'选择工具后带入这份记录。':'在本机匹配通道，不上传文件。';
    for(const link of links){
      const key=keyFor(link);
      const row=link.closest('li');
      const icon=link.querySelector('span[aria-hidden]');
      if(icon)icon.textContent=record&&(!isTable()||key==='sweep')?' ↗':' →';
      row.classList.remove('intake-warning','intake-suggest');
      link.removeAttribute('aria-describedby');link.removeAttribute('aria-disabled');
      row.querySelector('.intake-advice')?.remove();
      if(!record)continue;
      if(isTable()){
        if(key==='sweep')row.classList.add('intake-suggest');
        continue;
      }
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
    refreshTasks();
    if(!record)return;
    if(hints.warning){
      const note=document.createElement('p');
      note.className='intake-caution';note.textContent=hints.warning;
      state.append(note);
    }
    const operations={duty:'死区补偿与装载',emf:'反电动势与磁链',response:'闭环扫频 · 频响表',sequence:'谐波相序与旋向',load:'负载扰动与回稳',rl:'绕组 R、L 辨识',angles:'零位与相对时延',edges:'互补 PWM 边沿',fault:'故障时序',power:'母线功率与回馈',levels:'死区多频复核',deadtime:'等效死区测算',zero:'零点与采样标定',dq:'三相电流转 dq'};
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
      if(!record||isTable()&&keyFor(link)!=='sweep'||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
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
      record:isTable()?null:record,launch,first:isTable()?null:hints?.recommended[0]?.key,
      error:taskError
    }));
  // The directory is the default view. A specific measurement can take
  // someone straight to a sub-mode without sending a file through the URL.
  function taskFinder(){
    const source=window.MotorCapturePlans?.items,input=by('task-search'),out=by('task-list');
    if(!source?.length||!input||!out)return ()=>{};
    const directory=document.querySelector('#records .instrument-directory');
    const table=JSON.parse(out.dataset.tasks);
    const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s_.;:，、。？?！!·/％%\-]+/g,'');
    const index=[];
    function include(plan){
      const {key,desk,title,terms,tail}=plan,main=links.find(a=>keyFor(a)===desk);
      const [signals,result,aliases]=table[key];
      const names=[title,desks[desk][1],...terms.split(' '),...aliases,
        ...plan.channels.map(c=>c.name)].map(clean);
      index.push({key,desk,title,main,signals,result,names,tail,
        keywords:[...names,clean(signals),clean(result)]});
    }
    for(const item of source){
      include(item);
      if(item.key==='phase')include({...item,key:'sequence',title:'谐波相序与旋向',terms:'逐次谐波相序',tail:'#sequence-check'});
    }
    function score(entry,t){
      const {names,keywords}=entry;
      if(t===names[0])return 180;
      if(t===names[1]&&entry.desk===entry.key)return 170;
      if(entry.key==='sequence'&&/谐波相序|谐波旋向/.test(t))return 160;
      if(names.includes(t))return 150;
      if(names[0].includes(t))return 120;
      if(names.some(w=>w.includes(t)))return 100;
      if(keywords.some(w=>w.includes(t)))return 80;
      if(t.length>2)return Math.max(0,...names.map(w=>w.length>=2&&t.includes(w)?10+w.length:0));
      return 0;
    }
    const add=(el,tag,txt,cls='')=>{
      const item=document.createElement(tag);item.textContent=txt;
      if(cls)item.className=cls;el.append(item);return item;
    };
    function show(){
      const query=input.value.trim(),count=by('task-count');
      const tokens=query.split(/[\s，、,]+/).map(clean).filter(Boolean);
      out.replaceChildren();out.hidden=!tokens.length;directory.hidden=!out.hidden;
      count.textContent='';
      if(out.hidden)return;
      const matches=index.map(entry=>{
        const points=tokens.map(t=>score(entry,t));
        const both=score(entry,tokens.join(''));
        const pointsAll=points.every(Boolean)?Math.max(...points):0;
        return {entry,score:Math.max(tokens.length===1||both>=80?both:0,pointsAll)};
      }).filter(x=>x.score).sort((a,b)=>b.score-a.score);
      count.textContent=matches.length+' 项';
      if(!matches.length){
        add(out,'p','没有找到这项测量。可以输入信号名或读数，例如“母线电压”“掉速”“电感”。','task-empty');
        return;
      }
      const bar=add(out,'div','','task-labels');
      for(const s of ['分析任务','需要的记录','可以读到'])add(bar,'span',s);
      const list=add(out,'ul','');
      for(const {entry} of matches){
        const {main,key,desk,title,signals,result,tail}=entry;
        const row=add(list,'li',''),link=add(row,'a','');
        link.href='../analysis/'+desks[desk][0]+'.html'+tail;
        link.dataset.task=key;
        const send=!!record&&(!isTable()||desk==='sweep');
        const reason=send&&taskError(desk,key);
        const label=add(link,'strong','');
        label.append(main.querySelector('svg').cloneNode(true),title);
        add(link,'span',signals);
        add(link,'span',reason||result,reason?'task-reason':'');
        add(link,'i',reason?'':send?'↗':'→').setAttribute('aria-hidden','true');
        if(reason)link.setAttribute('aria-disabled','true');
        if(send)link.onclick=e=>{
          if(reason){e.preventDefault();return;}
          if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
          e.preventDefault();
          if(!busy)launch(desk,key);
        };
      }
    }
    function changed(){
      show();
      const rect=out.getBoundingClientRect();
      if(!out.hidden&&(rect.top<135||rect.top>innerHeight-120))out.scrollIntoView({block:'start',behavior:'instant'});
    }
    function keys(e){
      if(e.isComposing||e.keyCode===229||out.hidden)return;
      if(e.key==='Escape'){
        e.preventDefault();input.value='';show();input.focus();return;
      }
      const rows=Array.from(out.querySelectorAll('a'));
      if(!rows.length)return;
      const i=rows.indexOf(e.target);
      if(e.target===input&&e.key==='Enter'){
        e.preventDefault();
        if(rows.length===1&&!rows[0].hasAttribute('aria-disabled'))rows[0].click();
        else rows[0].focus();
        return;
      }
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();
        const dest=i+(e.key==='ArrowDown'?1:-1);
        if(dest<0)input.focus();else{
          const next=rows[Math.min(dest,rows.length-1)];
          next.focus({preventScroll:true});next.scrollIntoView({block:'nearest',behavior:'instant'});
        }
      }
    }
    input.addEventListener('input',changed);
    input.addEventListener('keydown',keys);out.addEventListener('keydown',keys);
    window.addEventListener('hashchange',()=>{
      if(directory.querySelector('section:target')){input.value='';show();}
    });
    by('task-finder').hidden=false;
    show();
    return show;
  }
  const refreshTasks=taskFinder();
  container.hidden=false;
})();
