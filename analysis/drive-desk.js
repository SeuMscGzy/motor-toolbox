/* Shared presentation and file handling. Domain math lives in pure, testable modules. */
(function(root){
  'use strict';
  const $=key=>document.getElementById('dr-'+key);
  const form=document.getElementById('drive');
  const {fmt,colors}=root.DrivePlot;
  const io=root.MotorData;
  const {detect,span}=root.DriveCore;
  // A capture has one active cursor. An optional specialised view (such as
  // angle residuals) can use the same tools without treating gaps as samples.
  const regularPlot=(root.SweepPlot||root.DrivePlot).create($('plot'));
  let activePlot=regularPlot;
  const plot={
    show(options){
      activePlot=options.chart?.renderer||regularPlot;
      activePlot.show(options);
    },
    clear(){activePlot.clear();activePlot=regularPlot;},
    jump(i){activePlot.jump(i);},
    window(...args){activePlot.window?.(...args);},
    get index(){return activePlot.index;}
  };
  const read=key=>$(key).value;
  const num=key=>$(key).valueAsNumber;
  const set=(key,value)=>{$(key).value=String(value??'');};
  const field=(key,visible)=>{$(key).closest('label').hidden=!visible;};
  const display=(key,visible)=>{$(key).hidden=!visible;};
  const text=(key,value)=>{$(key).textContent=value;};
  const el=(tag,label='',name='')=>{
    const node=document.createElement(tag);
    node.textContent=label;if(name)node.className=name;
    if(tag==='button')node.type='button';
    return node;
  };
  const measure=(v,u='',n=5)=>v==null?'—':fmt(v,n)+(u?' '+u:'');
  const time=t=>t==null?'—':!t?'0 s':Math.abs(t)<1e-6?measure(t*1e9,'ns'):Math.abs(t)<.001?measure(t*1e6,'μs'):Math.abs(t)<1?measure(t*1e3,'ms'):measure(t,'s');
  const relative=v=>(v>0?'+':'')+fmt(v);
  function info(value,bad=false){
    text('info',value);$('info').classList.toggle('error',bad);
  }
  function download(content,name) {
    const h=URL.createObjectURL(new Blob(['\ufeff'+content],{type:'text/csv;charset=utf-8'}));
    const a=el('a');a.href=h;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(h),10000);
  }
  function csv(rows){
    return rows.map(row=>row.map(v=>io.quote(v)).join(',')).join('\r\n')+'\r\n';
  }
  function preview(data,group='',preferred={}){
    const recognized={...detect(data.names),...preferred};
    const prefix='dr-'+group;
    for(const field of form.querySelectorAll('select[data-signal]')){
      if(field.id!==prefix+field.dataset.signal)continue;
      const value=recognized[field.dataset.signal]??-1;
      field.replaceChildren(new Option('未选取','-1'),...data.names.map((n,i)=>new Option(n,String(i))));
      field.value=String(value);
    }
  }
  function mapping(group=''){
    const c={};
    for(const field of form.querySelectorAll('select[data-signal]')){
      if(field.id==='dr-'+group+field.dataset.signal)c[field.dataset.signal]=Number(field.value);
    }
    return c;
  }
  function clear(){
    display('results',false);plot.clear();
    for(const key of ['inspector','metrics','marks','table'])$(key).replaceChildren();
    $('export').disabled=true;$('export').onclick=null;
    if($('summary')){$('summary').disabled=true;$('summary').onclick=null;}
  }
  function metrics(entries){
    $('metrics').replaceChildren(...entries.filter(Boolean).map(([title,value,sub,attention])=>{
      const tile=el('div','',attention?'attention':'');
      tile.append(el('dt',title),el('dd',value));
      if(sub)tile.append(el('dd',sub,'dr-detail'));
      return tile;
    }));
  }
  function table(title,headers,rows,container=$('table')){
    const section=el('section','','dr-tabulation');
    if(title)section.append(el('h3',title));
    const div=el('div','','dr-scroll'),grid=el('table');
    const head=grid.createTHead().insertRow();
    for(const x of headers){const cell=el('th',x);cell.scope='col';head.append(cell);}
    const body=grid.createTBody();
    for(const items of rows){
      const row=body.insertRow();
      items.forEach((value,i)=>{
        const cell=i?row.insertCell():el('th');
        if(!i){cell.scope='row';row.append(cell);}
        if(value instanceof Node)cell.append(value);
        else cell.textContent=String(value);
      });
    }
    div.append(grid);section.append(div);container.append(section);
    return section;
  }
  function action(title,index,scroll=false) {
    const b=el('button',title);
    b.onclick=()=>{
      plot.jump(index);
      if(scroll)$('plot').scrollIntoView({block:'center'});
      $('cursor').focus({preventScroll:true});
    };
    return b;
  }
  function finish({title,finding,entries,tracks,rows,initial=0,bands=[],marks=[],relative=false,
      render,follow,exportData,file,summary,chart}) {
    display('results',true);
    text('title',title);text('finding',finding);
    metrics(entries);
    $('marks').replaceChildren(...marks.filter(Boolean).map(([label,k])=>action(label,k)));
    if(render)render();
    plot.show({rows,tracks,initial,bands,relative,onProbe:follow,chart});
    $('export').disabled=false;
    $('export').onclick=()=>download(typeof exportData==='function'?exportData():io.csv(exportData),file+'.csv');
    if($('summary')&&summary){
      $('summary').disabled=false;
      $('summary').onclick=()=>download(csv(summary),file+'-metrics.csv');
    }
  }
  function selection(data){
    if(!data)throw Error('请先打开记录。');
    const {first,last}=span(data,{start:num('start'),end:num('end')});
    return {first,last};
  }
  function startSingle(page){
    let data=null,revision=0,link,selected=0,range=null,computed=null;
    function resultSnapshot(){
      if(!computed)return null;
      if(computed.recordAt){
        const record=computed.recordAt(plot.index);
        if(!record)return null;
        return {...root.MotorRecordTransfer.pack(record.series,record.title+' · '+data.origin,record.index??0,record.channel),pair:record.pair,detached:true};
      }
      const {series,signal,columns,title}=computed;
      // The timing desk computes more than sixteen columns. Send its derived
      // margins and event markers, not a second copy of all input channels.
      let transfer=series;
      if(columns){
        const names=columns.filter(name=>series.map[name]>0);
        const indices=names.map(name=>series.map[name]);
        transfer={names,rows:series.rows.map(row=>[row[0],...indices.map(i=>row[i])])};
      }
      const channel=Math.max(0,transfer.names.indexOf(signal));
      const source=title+' · '+data.origin;
      return {...root.MotorRecordTransfer.pack(transfer,source,plot.index,channel),detached:true};
    }
    const file=$('file'),sample=$('sample');
    const reader=MotorImport.create(file,2,importFile,page.fromTable?(view,file)=>{
      const table=page.fromTable(view);
      if(!table)return false;
      table.origin='本机频响表 · '+file.name;
      reset(table);
      return true;
    }:null);
    const frequencyMode=()=>data?.domain==='frequency';
    sample.querySelector('option[value=""]').disabled=true;
    function applyRange(window=null) {
      if(frequencyMode()){set('min-hz','');set('max-hz','');return;}
      set('start',data.rows[window?.first??0][0]);
      set('end',data.rows[window?.last??data.rows.length-1][0]);
    }
    function calculate(){
      computed=null;clear();
      try{
        const interval=frequencyMode()?null:{start:num('start'),end:num('end')};
        const r=interval&&span(data,interval);
        const result=interval?page.run(data,interval):page.runTable(data);
        finish(result);computed=result;
        info(frequencyMode()?result.prefix:r.n.toLocaleString('en-US')+' 点　·　'+time(r.start)+' 至 '+time(r.end)+'。'+(result.prefix||''));
        if(result.selected!=null&&result.selected>=0)selected=result.selected;
        $('config').open=false;
      }catch(e){
        clear();info(e.message,true);$('config').open=true;
      }
    }
    function reset(record,kind='',window=null,source=''){
      if(data&&!source)link?.release();
      computed=null;clear();data=record;range=window;selected=0;
      reader.show(data);text('origin',data.origin);
      sample.value=kind;
      display('example',!!kind);
      applyRange(range);
      if(page.setDomain)page.setDomain(data);
      if(frequencyMode())page.tableDefaults(data);
      else{
        preview(data);
        page.defaults(data,kind,detect(data.names));
      }
      page.sync(data,null);
      $('config').open=!kind;
      if(kind)calculate();
      else info((source?'来自'+source+'。':'')+(window?'已带入选区 '+(window.last-window.first+1)+' 点。':'')+
        '请核对各列和单位，再计算结果。');
    }
    function selectExample(){
      const kind=sample.value||sample.options[0].value;
      revision++;file.value='';reset(page.example(kind),kind);
    }
    async function importFile(f,configure=false){
      const ticket=++revision;
      try{
        const d=await reader.read(f,()=>ticket===revision,configure);
        if(d&&ticket===revision){
          d.origin='本机 CSV · '+f.name;
          reset(d);
        }
      }catch(e){
        if(ticket===revision)info('未打开新文件，已保留原记录。'+e.message,true);
      }
    }
    function changed(ev){
      if(!data)return;
      const key=ev?.target?.id?.replace(/^dr-/,'');
      if(key==='file'||key==='sample')return;
      computed=null;clear();
      page.sync(data,key);
      if(key==='mode')$('config').open=true;
      info('设置已更改。确认后重新计算。');
    }
    form.addEventListener('submit',e=>{e.preventDefault();calculate();});
    form.addEventListener('input',changed);
    sample.addEventListener('change',selectExample);
    $('example').onclick=()=>download(frequencyMode()?page.tableCsv(data):io.csv(data),data.source+'-'+sample.value+'.csv');
    $('all').onclick=()=>{applyRange();changed(null);};
    RecordSpectrum.startCsv(file,selectExample,importFile);
    link=root.MotorRecordTransfer?.connect({
      section:'drive',resultSnapshot,
      snapshot:()=>{
        if(frequencyMode())throw Error('频响表没有时间轴，不能按时域录波传递。');
        range=selection(data);
        return root.MotorRecordTransfer.pack(data,data.origin,range.first,selected,range);
      },
      receive:(d,name,index,channel,range,from,title)=>{
        revision++;file.value='';reset(d,'',range,title);selected=channel;
      },
      status:s=>info(s,true)
    });
  }
  root.DriveDesk={$,form,plot,read,num,set,field,display,text,el,fmt,colors,time,measure,relative,
    info,download,csv,preview,mapping,clear,metrics,table,action,finish,startSingle};
})(globalThis);
