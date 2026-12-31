(function(root){
  'use strict';
  const { $,form,read,num,set,display,field,text,el,fmt,measure,time,relative,preview,mapping,info,finish,clear,
    table,download,action,colors }=root.DriveDesk;
  const keys=['A','B'];
  const logs={},readers={},revision={A:0,B:0};
  let demo=true,bridge=null,computed=null;
  const io=root.MotorData;
  function reset(){
    computed=null;clear();
  }
  function choose(key,d){
    logs[key]=d;
    const label='origin'+key;
    text(label,d?.origin||'还未选择记录');
    readers[key].show(d||{});
    const fields=form.querySelectorAll('select[id^=dr-'+key+'-]');
    for(const s of fields){
      s.disabled=!d;
      if(!d)s.replaceChildren(new Option('先打开记录','-1'));
    }
    if(!d)return;
    const c=DriveCore.detect(d.names);
    let ref=c.ref,fb=c.fb;
    if(c.iq>=0&&c.iqRef>=0){ref=c.iqRef;fb=c.iq;}
    else if(c.id>=0&&c.idRef>=0){ref=c.idRef;fb=c.id;}
    if(d.names.length===1)fb=0;
    preview(d,key+'-',{ref,fb,event:c.flags>=0?c.flags:c.bus});
    set(key+'-at',d.rows[0][0]);
    set(key+'-threshold',c.flags>=0?.5:'');
  }
  function sync(){
    const tracking=read('mode')==='tracking';
    const step=$('align').querySelector('[value=step]');
    step.disabled=!tracking;
    if(!tracking&&read('align')==='step')set('align','start');
    const align=read('align'),edge=['rise','fall'].includes(align);
    for(const key of keys){
      field(key+'-ref',tracking);
      display(key+'-edge',edge);display(key+'-manual',align==='manual');
    }
    field('nth',edge||align==='step');
    field('hold',edge);
    display('copy',!demo&&!!logs.A&&logs.A!==logs.B);
    display('example',demo);display('exampleB',demo);
    const tips=edge?'阈值按所选列的原始单位填写，首次进入并保持达标的样点作为零点。':
      align==='step'?'适用于离散的给定阶跃。给定含连续斜坡或噪声时，可改用独立事件对齐。':
      align==='manual'?'分别填写两份记录中对应同一工况事件的原始时刻。':'两个零点分别取这两份记录的第一个采样点。';
    text('conditions',tips+' 相对时间留空时取全部重叠区间。');
  }
  function loadDemo(){
    const recover=read('sample')!=='supply';
    reset();bridge?.release();demo=true;
    for(const key of keys){revision[key]++;$('file'+key).value='';}
    choose('A',DriveTraces.loop(recover?'--csv':'--stiff'));
    choose('B',DriveTraces.loop(recover?'--no-aw':'--csv'));
    set('mode','tracking');set('align',recover?'rise':'step');
    set('nth',1);set('hold',1);
    for(const key of keys){set(key+'-event',6);set(key+'-threshold',39);}
    set('from',recover?-8:-2);set('to',recover?30:88);
    sync();calculate();
  }
  function loadLog(key,d,incoming=false){
    reset();if(!incoming)bridge?.release();
    if(demo||incoming||(key==='A'&&logs.A&&logs.A===logs.B)){
      const other=key==='A'?'B':'A';
      choose(other,null);demo=false;
      const c=DriveCore.detect(d.names);
      const pair=c.ref>=0&&c.fb>=0||c.iqRef>=0&&c.iq>=0||c.idRef>=0&&c.id>=0;
      set('sample','');set('mode',pair?'tracking':'signal');
      set('align','start');set('nth',1);set('hold',1);
    }
    choose(key,d);set('from','');set('to','');sync();
    info(keys.every(k=>!!logs[k])?'核对两个信号的量程与对齐方式后计算。':'已载入记录 '+key+'，请选择另一份记录。');
  }
  async function importFile(key,f,configure=false){
    const ticket=++revision[key];
    try{
      const d=await readers[key].read(f,()=>ticket===revision[key],configure);
      if(ticket!==revision[key]||!d)return;
      d.origin=f.name;loadLog(key,d);
    }catch(e){
      if(ticket===revision[key])info('记录 '+key+' 未载入新文件，已保留原读数。'+e.message,true);
    }
  }
  function params(key){
    if(!logs[key])throw Error('请先载入记录 '+key+'。');
    const cols=mapping(key+'-');
    return {data:logs[key],cols,trigger:{threshold:num(key+'-threshold'),event:cols.event,at:num(key+'-at')}};
  }
  function offset(key){return read(key)===''?null:num(key)/1000;}
  function calculate(){
    reset();
    try{
      const a=params('A'),b=params('B');
      const r=MotorCompare.compare(a,b,{mode:read('mode'),align:read('align'),nth:num('nth'),hold:num('hold'),
        from:offset('from'),to:offset('to')});
      const {A,B,series,unit,tracking}=r;
      const values=[
        ['最大值','max'],['最小值','min'],['峰峰值','peakToPeak'],['平均值','mean'],['有效值','rms']
      ].map(([name,key])=>[name,A.value[key],B.value[key],unit]);
      if(tracking)values.push(['均方根误差',A.error.rms,B.error.rms,unit],
        ['平均偏差',A.error.mean,B.error.mean,unit],
        ['最大绝对误差',A.error.absPeak,B.error.absPeak,unit],
        ['绝对误差积分',A.error.iae,B.error.iae,unit?unit+'·s':'原单位·s']);
      const summary=[['metric','unit','A','B','B_minus_A'],
        ...values.map(([label,x,y,u])=>[label,u,x,y,y-x]),
        ['event','s',A.align.at,B.align.at,B.align.at-A.align.at],
        ['from','s',r.from,r.from,0],['to','s',r.to,r.to,0],['native_samples','',A.original,B.original,B.original-A.original]];
      const lines=(col,labels=['记录 A','记录 B'])=>[
        {name:labels[0],rows:A.rows,col,color:colors[0]},
        {name:labels[1],rows:B.rows,col,color:colors[1]}
      ];
      const signals=lines(1,['A 反馈','B 反馈']);
      if(tracking){
        signals.unshift({name:r.mismatch?'A 给定':'共同给定',rows:A.rows,col:2,digital:true,dash:true,color:colors[2]});
        if(r.mismatch)signals.unshift({name:'B 给定',rows:B.rows,col:2,digital:true,dash:true,color:colors[3]});
      }
      const tracks=[{name:tracking?'给定与反馈':'测量值',unit,lines:tracking?signals:lines(1)}];
      if(tracking)tracks.push({name:'跟踪误差',unit,lines:lines(3),levels:[{y:0,color:'#668592'}]});
      const metric=tracking?'均方根误差':'信号有效值';
      const left=tracking?A.error.rms:A.value.rms,right=tracking?B.error.rms:B.value.rms;
      const entries=[
        ['A · '+metric,measure(left,unit),A.original+' 个原始点'],
        ['B · '+metric,measure(right,unit),B.original+' 个原始点'],
        ['变化量 B − A',measure(right-left,unit),'覆盖 '+time(r.to-r.from)],
        ['A · 最大值',measure(A.value.max,unit),'相对 '+time(A.rows[A.value.maxAt][0])],
        ['B · 最大值',measure(B.value.max,unit),'相对 '+time(B.rows[B.value.maxAt][0])]
      ];
      let finding='A 的零点为 '+time(A.align.at)+'，B 的零点为 '+time(B.align.at)+'。可比区间从 '+time(r.from)+' 到 '+time(r.to)+'。';
      if(r.mismatch)finding+='两次给定最多相差 '+measure(r.refMax,unit)+'，请先核对工况。';
      if(!unit)finding+='列名没有标明单位，请确认量纲与量程一致。';
      if(A.stamp.jitter>.01||B.stamp.jitter>.01)finding+='存在不等间隔记录。请检查两次采样的间隔与缺帧。';
      const suffix=unit?' ['+unit+']':'';
      const names=series.names.map(name=>name==='B_interpolated'?name:name+suffix);
      const rows=mergeTimes(A.rows,B.rows);
      const markers=[['A 最高点',io.nearest(rows,A.rows[A.value.maxAt][0])],
        ['B 最高点',io.nearest(rows,B.rows[B.value.maxAt][0])]];
      if(r.from<=0&&r.to>=0)markers.unshift(['对齐零点',io.nearest(rows,0)]);
      finish({
        title:'两次运行对照',entries,finding,tracks,rows,marks:markers,initial:markers[0][1],relative:true,
        render(){
          const readout=el('p','','dr-pair-clock');readout.id='dr-pair-time';$('inspector').append(readout);
          table('同一时间段内的测量结果',['指标','A','B','B − A','单位'],
            values.map(([label,x,y,u])=>[label,fmt(x,7),fmt(y,7),relative(y-x),u||'原单位']));
          const note=el('p','每份记录按自己的采样时刻统计。A 有 '+A.original+' 个原始点，B 有 '+B.original+' 个原始点。'+
            (A.edgePoints+B.edgePoints?'共同区间边界补入 '+(A.edgePoints+B.edgePoints)+' 个插值点。':'')+
            '对齐 CSV 以 A 的时刻为准，最后一列为 1 时，B 的反馈经过线性插值。','dr-footnote');
          $('table').append(note);
        },
        follow(k){
          const t=rows[k][0],i=io.nearest(A.rows,t),j=io.nearest(B.rows,t);
          text('pair-time','最近样点　A '+time(A.rows[i][0])+'　·　B '+time(B.rows[j][0])+
            '　·　样点间隔 '+time(Math.abs(A.rows[i][0]-B.rows[j][0])));
        },
        exportData:{names,rows:series.rows},file:'motor-aligned-runs',summary
      });
      computed={names,rows:series.rows};
      info('两路信号按各自时间轴显示。'+(tracking?'虚线表示给定。':'')+'表中保留各自的采样点。');
    }catch(e){reset();info(e.message,true);}
  }

  // The shared plot cursor may visit either recording's timestamp, so the
  // shorter waveform never loses a narrow peak when the other was sampled slowly.
  function mergeTimes(a,b){
    const result=[];
    let i=0,j=0;
    while(i<a.length||j<b.length){
      const av=a[i]?.[0]??Infinity,bv=b[j]?.[0]??Infinity;
      if(av<=bv)i++;
      if(bv<=av)j++;
      result.push([Math.min(av,bv)]);
    }
    return result;
  }
  for(const key of keys)readers[key]=MotorImport.create($('file'+key),2,(f,configure)=>importFile(key,f,configure));
  $('sample').querySelector('option[value=""]').disabled=true;
  form.addEventListener('submit',e=>{e.preventDefault();calculate();});
  form.addEventListener('input',e=>{
    if(e.target.type==='file'||e.target===$('sample'))return;
    reset();sync();info('设置已更改。核对对齐条件后重新计算。');
  });
  $('sample').onchange=loadDemo;
  $('copy').onclick=()=>{
    if(!logs.A)return;
    revision.B++;reset();
    choose('B',logs.A);$('fileB').value='';sync();
    info('A、B 使用同一份记录，可独立选择通道与对齐时刻。');
  };
  $('example').onclick=()=>download(io.csv(logs.A),'motor-trial-A.csv');
  $('exampleB').onclick=()=>download(io.csv(logs.B),'motor-trial-B.csv');
  const early=Object.fromEntries(keys.map(k=>[k,$('file'+k).files?.[0]]));
  loadDemo();
  for(const key of keys){
    const file=$('file'+key);
    file.onchange=()=>{
      const f=file.files?.[0];
      if(f){file.value='';importFile(key,f);}
    };
    if(early[key])importFile(key,early[key]);
  }
  bridge=root.MotorRecordTransfer?.connect({
    section:'drive',here:'compare',
    snapshot:()=>{
      if(!computed)throw Error('请先完成两次记录的对照，再传递对齐结果。');
      const sample=io.nearest(computed.rows,0);
      return {...root.MotorRecordTransfer.pack(computed,'两次运行 · 对齐结果',sample,
        computed.names.findIndex(name=>name.startsWith('B_minus_A'))),detached:true};
    },
    receive:(d,name,sample,channel,range,from,title)=>{
      revision.A++;revision.B++;
      if(range)d={origin:d.origin,names:d.names,rows:d.rows.slice(range.first,range.last+1)};
      loadLog('A',d,true);
      if(channel>=0&&read('mode')==='signal')set('A-fb',channel);
      info('来自'+title+'的'+(range?'选区':'记录')+'已作为 A。请选择记录 B 或用 A 的另一列对照。');
    },
    status:m=>info(m,true)
  });
})(globalThis);
