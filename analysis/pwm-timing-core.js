/* All edge timestamps are offsets from the same carrier-cycle origin, in µs
   after unit conversion. The left CSV column is the separate recording time. */
(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./drive-core.js'):root.DriveCore);
  if(server)module.exports=api;
  else root.MotorTiming=api;
})(globalThis,function(core){
  'use strict';
  const {span,number,positive,fail,channels,stretches}=core;
  const present=i=>Number.isInteger(i)&&i>=0;
  const positiveOrZero=(v,key)=>number(v,key,0,1e12);
  const eps=(...values)=>Math.max(...values.map(Math.abs),1)*Number.EPSILON*24;

  function summarize(rows,column){
    const series=rows.map(row=>row[column]);
    const sorted=series.slice().sort((a,b)=>a-b),n=sorted.length;
    const mean=series.reduce((a,b)=>a+b/n,0);
    return {min:sorted[0],max:sorted[n-1],minAt:series.indexOf(sorted[0]),maxAt:series.indexOf(sorted[n-1]),
      mean,p95:sorted[Math.ceil(.95*n)-1]};
  }
  // Safe window in trigger-clock coordinates, including symmetric uncertainty.
  // This is not a hardware compare-register value on an up/down counter.
  function windowFor(left,right,trigger,hold,opt) {
    const {settling,guard,jitter,latency,tick}=opt;
    if(trigger<0)fail('触发须以本周期起点为零。');
    const start=trigger+latency;
    const acquire=hold-start;
    if(!(right>left&&acquire>0))fail('后沿须晚于前沿，保持时刻须晚于起采。');
    const opening=left+settling+jitter,closing=right-guard-jitter;
    const a=Math.max(0,opening-latency),b=closing-acquire-latency;
    const tol=eps(a,b,hold,trigger);
    const zero=v=>Math.abs(v)<=tol?0:v;
    const head=zero(start-opening),tail=zero(closing-hold),width=zero(b-a);
    const margin=Math.min(head,tail);
    let suggested=null,count=null;
    if(width>=0) {
      if(tick>0){
        const first=Math.ceil((a-tol)/tick),last=Math.floor((b+tol)/tick);
        if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last))fail('计数分辨率相对时间范围过小。');
        if(first<=last){
          count=Math.max(first,Math.min(last,Math.round((a+b)/(2*tick))));
          suggested=count*tick;
        }
      }else suggested=(a+b)*.5;
    }
    return {start,acquire,opening,closing,a,b,head,tail,width,margin,suggested,count};
  }
  function evaluate(data,c,opt={}){
    const range=span(data,opt);
    const mode=opt.mode||'both';
    if(!['both','sample','update'].includes(mode))fail('请选取分析方式。');
    const useSample=mode!=='update',useWrite=mode!=='sample';
    const timing={},spec=[],names=[];
    const add=(key,title)=>spec.push([key,title,'μs']);
    if(useSample){
      timing.settling=positiveOrZero(opt.settling,'建立时间');
      timing.guard=positiveOrZero(opt.guard,'后沿预留时间');
      timing.jitter=positiveOrZero(opt.jitter??0,'触发不确定度');
      timing.latency=positiveOrZero(opt.latency??0,'触发至起采延迟');
      timing.tick=positiveOrZero(opt.tickNs??0,'计数步长')/1000;
      add('edge','前开关沿');add('trigger','触发');
      if(present(c.hold))add('hold','保持时刻');
      else timing.duration=positive(opt.duration,'采集时长');
      add('nextEdge','后开关沿');
      names.push('edge_us','trigger_us','acquire_start_us','hold_us','next_edge_us',
        'opening_us','closing_us','headroom_us','tailroom_us','sample_margin_us','window_us','infeasible');
    }
    if(useWrite){
      timing.setup=positiveOrZero(opt.setup??0,'写入预留');
      timing.tolerance=positiveOrZero(opt.tolerance??0,'装载时间容差');
      if(present(c.eoc)){
        add('eoc','转换完成');names.push('eoc_us','compute_us');
      }
      add('write','写入');add('target','目标装载');
      names.push('write_us','target_us','deadline_us','write_margin_us');
      if(present(c.loaded)){
        add('loaded','实测装载');names.push('loaded_us','load_delta_us','late_load','early_load','load_before_write');
      }
    }
    const reads=channels(data,c,spec),rows=[];
    const map=Object.fromEntries(names.map((s,i)=>[s,i+1]));
    let previous=data.rows[range.first][0];
    for(let k=range.first;k<=range.last;++k){
      const src=data.rows[k],row=[src[0]];
      const at='第 '+(k+1)+' 个样本';
      if(!Number.isFinite(src[0])||(k!==range.first&&src[0]<=previous))fail(at+'的记录时间没有递增。');
      previous=src[0];
      let ready=-Infinity;
      if(useSample){
        const left=reads.edge(src),right=reads.nextEdge(src),trig=reads.trigger(src);
        const hold=reads.hold?reads.hold(src):trig+timing.latency+timing.duration;
        let s;
        try{s=windowFor(left,right,trig,hold,timing);}
        catch(e){fail(at+'，'+e.message);}
        row.push(left,trig,s.start,hold,right,s.opening,s.closing,s.head,s.tail,s.margin,s.width,+(s.suggested===null));
        ready=hold;
      }
      if(useWrite){
        const w=reads.write(src),t=reads.target(src),deadline=t-timing.setup;
        if(reads.eoc){
          const e=reads.eoc(src);
          if(e<ready)fail(at+'的转换完成早于保持。请核对周期起点与列单位。');
          ready=e;
          row.push(e,w-e);
        }
        if(w<ready)fail(at+'的写入早于数据就绪。请核对是否将不同周期的事件放在同一行。');
        const spare=deadline-w;
        row.push(w,t,deadline,Math.abs(spare)<=eps(w,t)?0:spare);
        if(reads.loaded){
          const load=reads.loaded(src),delta=load-t,tol=timing.tolerance+eps(t,load);
          row.push(load,delta,+(delta>tol),+(delta< -tol),+(load<w-eps(w,load)));
        }
      }
      if(!row.every(Number.isFinite))fail(at+'的周期偏移量超出数值范围。');
      rows.push(row);
    }
    const stats=key=>summarize(rows,map[key]);
    const events=(key,test=v=>v>0)=>stretches(rows,row=>test(row[map[key]]));
    const sample=useSample?{
      margin:stats('sample_margin_us'),window:stats('window_us'),violations:events('sample_margin_us',v=>v<0),
      infeasible:events('infeasible'),atEdge:events('sample_margin_us',v=>v===0)
    }:null;
    const write=useWrite?{
      margin:stats('write_margin_us'),risk:events('write_margin_us',v=>v<=0),
      compute:reads.eoc?stats('compute_us'):null
    }:null;
    const observed=reads.loaded?{
      delta:stats('load_delta_us'),late:events('late_load'),early:events('early_load'),
      mismatch:events('load_before_write')
    }:null;
    return {series:{names,rows,map},range,sample,write,observed,timing,reads};
  }
  function inspect(result,k){
    const {rows,map}=result.series;
    if(!Number.isInteger(k)||k<0||k>=rows.length)fail('记录位置超出范围。');
    const r=rows[k];
    const row={time_s:r[0]};
    for(const key of Object.keys(map))row[key]=r[map[key]];
    if(result.sample)row.window=windowFor(row.edge_us,row.next_edge_us,row.trigger_us,row.hold_us,result.timing);
    return row;
  }
  return {evaluate,windowFor,inspect};
});
