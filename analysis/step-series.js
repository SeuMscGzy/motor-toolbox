/* Repeated command edges share one capture and one set of measurement
   criteria. Never extend an automatically selected window across the next
   command or substitute another event when an individual row is invalid. */
(function(root){
  'use strict';
  const core=root.MotorResults;
  function clock(result){
    const span=result.end-result.t0,t90=result.crossings[1].at;
    if(span<.002||t90>0&&t90<.00002)return {unit:'µs',scale:1e6};
    if(span<.5||t90>0&&t90<.01)return {unit:'ms',scale:1000};
    return {unit:'s',scale:1};
  }
  const stepName=r=>r.condition==='outside'?'末点在带外':r.condition==='short'?'带内记录不足':'已保持';
  function crossing(r,i){
    return r.crossings[i].alreadyPast?null:r.crossings[i].at;
  }
  function annotations(r){
    const notes=[];
    if(r.rise===null)notes.push(r.crossings[0].alreadyPast?'首点已越过阈值':'未达到 90%');
    else if(r.underSampled)notes.push('两阈值间无采样点');
    if(r.condition!=='settled')notes.push(stepName(r));
    if(Math.abs(r.initial-r.before)>r.bound)notes.push('初始反馈有偏差');
    if(r.maxGap>1.5*r.median)notes.push('采样间隔有变化');
    return notes;
  }
  // Single-event and batch CSVs use the same SI values. No interpolated
  // timestamp is emitted if the first post-step sample is already above it.
  function details(r,opt){
    return [['start_s',r.t0],['end_s',r.end],['command_before',r.before],
      ['crossing_10_level',r.crossings[0].level],['crossing_90_level',r.crossings[1].level],
      ['crossing_10_s',crossing(r,0)],['crossing_90_s',crossing(r,1)],
      ['crossing_10_already_past',+r.crossings[0].alreadyPast],['crossing_90_already_past',+r.crossings[1].alreadyPast],
      ['no_sample_between_thresholds',+r.underSampled],['band_pct',opt.band],
      ['minimum_hold_ms',r.holdMs],['last_entry_s',r.candidate],['confirmed_at_s',r.confirm],
      ['samples_in_final_band',r.inside],['settling_status',r.condition],
      ['median_interval_s',r.median],['max_interval_s',r.maxGap],['limited_samples',r.limitedSamples],
      ['first_limited_s',r.firstLimit]];
  }
  function create({$,fmt,download,calculate}){
    const section=$('series'),box=$('events'),picker=$('flag'),menu=$('jump');
    const showFlag=()=>!picker.disabled&&picker.value!==''?Number(picker.value):-1;
    let events=[],record=null;
    function reset(){
      section.hidden=true;
      box.replaceChildren();
      $('series-export').onclick=null;
    }
    function setup(data,closed){
      reset();events=[];record=data;
      const flag=closed?root.DriveCore.detect(data.names).limited:-1;
      picker.closest('label').hidden=picker.disabled=flag<0;
      picker.replaceChildren(new Option('不使用','-1'));
      if(flag>=0){
        picker.add(new Option(data.names[flag],String(flag)));
        picker.value=String(flag);
      }
      $('response').hidden=flag<0;
    }
    function select(i){
      if(!events[i])return;
      const w=events[i],rows=record.rows;
      $('start').value=String(rows[w.start][0]);
      $('end').value=String(rows[w.end][0]);
      menu.value=String(i);
    }
    function list(windows){
      events=windows.slice(0,256);
      const panel=$('steps');
      panel.hidden=events.length<2;
      menu.replaceChildren(...events.map((w,i)=>new Option(
        fmt(record.rows[w.start][0])+' s　'+fmt(w.before)+' → '+fmt(w.target),String(i))));
      menu.oninput=()=>select(Number(menu.value));
      if(!events.length)return;
      $('detected').textContent=windows.length>256?'检测到 '+windows.length+' 处变化，列出前 256 处。':
        '共 '+events.length+' 处给定变化';
      const full=record.source==='current_dq'&&record.mode==='--steps'&&events.length===4;
      const col=Number($('reference').value)+1;
      const best=events.findIndex(w=>w.start===1||record.rows[w.start-2][col]===w.before);
      select(full?2:Math.max(0,best));
    }
    function render(result,options,unit){
      if(events.length<2)return;
      $('series-title').textContent='同一记录中的各次阶跃';
      const batch=core.stepSeries(record,options,events);
      const active=batch.findIndex(r=>r.t0===result.t0&&r.end===result.end);
      const ok=batch.filter(r=>!r.error),flag=options.limited>=0;
      if(active>=0)menu.value=String(active);
      const current=active<0?'上方为手动截取的片段。':'上方显示第 '+(active+1)+' 段。';
      $('series-hint').textContent=current+'各段止于下次给定变化前或记录末点。'+
        (ok.length<batch.length?'标有“需复核”的行未参与计算。':'')+
        (flag?'限幅列统计标志为 1 的样本数。':'');
      const table=document.createElement('table');
      const title=['跳变时刻 / s','给定'+(unit?' / '+unit:''),'10–90% / ms','超调 / %','调节时间 / ms',
        '带内时长 / ms',...(flag?['限幅点数']:[]),'判读'];
      const top=table.createTHead().insertRow();
      for(const value of title){
        const cell=document.createElement('th');
        cell.scope='col';cell.textContent=value;top.append(cell);
      }
      const body=table.createTBody(),format=(v,scale=1)=>v==null?'—':String(+((v*scale).toPrecision(5)));
      for(const [index,r] of batch.entries()){
        const tr=body.insertRow();
        const button=document.createElement('button');
        button.type='button';button.textContent=fmt(r.t0);
        button.setAttribute('aria-label','查看第 '+(index+1)+' 段，跳变时刻 '+fmt(r.t0)+' 秒');
        button.disabled=!!r.error;
        button.onclick=()=>{
          select(index);calculate();
          const anchor=$('results').hidden?$('status'):$('summary');
          anchor.tabIndex=-1;
          anchor.focus({preventScroll:true});
          anchor.scrollIntoView({block:'start'});
        };
        if(index===active)tr.setAttribute('aria-current','true');
        tr.insertCell().append(button);
        tr.insertCell().textContent=fmt(r.before)+' → '+fmt(r.target);
        if(r.error){
          const why=tr.insertCell();
          why.colSpan=title.length-2;
          why.textContent='需复核　'+r.error;why.className='step-alert';
          continue;
        }
        for(const v of [format(r.rise,1000),format(r.overshoot),format(r.settling,1000),format(r.hold,1000)])
          tr.insertCell().textContent=v;
        if(flag){
          const cell=tr.insertCell();cell.textContent=r.limitedSamples;
          if(r.limitedSamples)cell.className='step-alert';
        }
        const review=annotations(r),cell=tr.insertCell();
        cell.textContent=review.length?review.join('、'):stepName(r);
        if(review.length)cell.className='step-alert';
      }
      table.setAttribute('aria-labelledby','measure-series-title');
      section.hidden=false;
      box.replaceChildren(table);box.scrollTop=0;
      const row=table.querySelector('[aria-current]');
      if(row)box.scrollTop=Math.max(0,row.offsetTop-box.clientHeight/2);
      const headers=details(result,options).map(([name])=>name);
      const fields=['event','target','initial','peak','peak_time_s','rise_time_s','overshoot_pct','settling_time_s',
        'hold_in_band_s','final_error','iae','band_half_width','samples',...headers,'status'];
      $('series-export').onclick=()=>{
        const values=batch.map((r,i)=>{
          if(r.error){
            const data={event:i+1,target:r.target,samples:r.n,start_s:r.t0,end_s:r.end,command_before:r.before,
              band_pct:options.band,minimum_hold_ms:options.holdMs,settling_status:'invalid',status:r.error};
            return fields.map(name=>data[name]??'');
          }
          return [i+1,r.target,r.initial,r.peakValue,r.peakAt,r.rise,r.overshoot,r.settling,r.hold,r.tailError,r.iae,
            r.bound,r.n,...details(r,options).map(([,v])=>v),annotations(r).join('、')||stepName(r)];
        });
        download([fields,...values],'motor-step-events.csv');
      };
    }
    return {setup,reset,list,render,showFlag};
  }
  // Same timestamps and continuous response as csv_lab.py and csv_lab.c.
  function unitExample(){
    const rows=Array.from({length:501},(_,i)=>{
      const t=i*.01;
      return [t,+(i>=50),i<50?0:1-Math.exp(-(t-.5)/.2)];
    });
    return {source:'csv_lab',origin:'合成样例 · τ = 0.2 s',names:['reference','measurement'],rows};
  }
  root.StepSeries={create,clock,details,annotations,unitExample};
})(globalThis);
