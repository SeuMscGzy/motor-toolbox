/* A measured load step at a fixed reference. Never infer the disturbance
   from the speed minimum, iq or motor torque: they are response channels. */
(function(root,factory){
  const local=typeof module==='object'&&module.exports;
  const api=factory(local?require('./drive-core.js'):root.DriveCore);
  if(local)module.exports=api;
  else root.MotorLoadStep=api;
})(globalThis,function(core){
  'use strict';
  const fail=message=>{throw Error(message);};
  const same=(a,b)=>Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
  const events=core.loadEvents;
  function speed(data,index,label){
    const value=core.readColumn(data,index,label);
    const factor={'':1,'rpm':1,'rad/s':60/(2*Math.PI),'deg/s':1/6};
    if(!Object.hasOwn(factor,value.unit))fail(label+'应使用 r/min、r/s、rad/s 或 °/s。');
    const k=factor[value.unit];
    return r=>value(r)*k;
  }
  function inspect(data,options){
    const {load,reference,signal,edge,band,hold}=options;
    const {first,last}=core.span(data,options,8);
    if(new Set([load,reference,signal]).size!==3)fail('转速给定、转速反馈和独立负载标志须取自不同通道。');
    const v=core.readColumn(data,load,'负载指令或标志');
    if(!['','N·m','pu','%'].includes(v.unit))fail('负载列应是离散的加载指令或标志，不能用电流或速度代替。');
    const target=speed(data,reference,'机械转速给定'),feedback=speed(data,signal,'机械转速反馈');
    core.positive(band,'转速允许偏差');core.positive(hold,'最短保持时间');
    const rows=data.rows,k=edge,guard=hold/1000;
    if(!Number.isInteger(k)||k<=first||k>=last||same(v(rows[k]),v(rows[k-1])))
      fail('所选时间内没有这次负载切换。选择跳变前后都有平台的离散负载指令或同步标志。');
    const level=v(rows[k]),prior=v(rows[k-1]),t0=rows[k][0],goal=target(rows[k]);
    const eps=Math.max(1,Math.abs(t0),Math.abs(rows[last][0]))*Number.EPSILON*8;
    if(!same(target(rows[k-1]),goal))fail('转速给定和负载同时变化，无法单独评价抗扰响应。');
    let lo=k,hi=k;
    // The next reference or load change terminates this measurement even
    // when the file contains other steps. Keep context on both sides.
    while(lo>first&&same(v(rows[lo-1]),prior)&&same(target(rows[lo-1]),goal))lo--;
    while(hi<last&&same(v(rows[hi+1]),level)&&same(target(rows[hi+1]),goal))hi++;
    if(k-lo<3||t0-rows[lo][0]+eps<guard)
      fail('扰动前的固定转速给定和负载平台太短。至少保留 3 个采样点和一段完整的保持时间。');
    if(hi-k<2)fail('扰动后给定或负载立即又改变，请选取保持时间更长的一段。');
    // Include at most two hold windows before the edge in the plot.
    while(lo<k-1&&t0-rows[lo+1][0]>2*guard)lo++;
    const ticks=[];
    for(let j=lo+1;j<=hi;j++){
      const dt=rows[j][0]-rows[j-1][0];
      if(!(dt>0&&Number.isFinite(dt)))fail('时间列必须严格递增。');
      ticks.push(dt);
    }
    ticks.sort((a,b)=>a-b);
    if(ticks.at(-1)>4*ticks[Math.floor(ticks.length/2)]+eps)
      fail('事件附近存在超过中位间隔 4 倍的采样空隙，无法确认连续回稳。');
    const series=[],origin=k-lo;
    let peak=origin,lastOut=-1,preN=0,preWorst=0;
    for(let j=lo;j<=hi;j++){
      const r=rows[j],time=r[0]-t0,actual=feedback(r),error=actual-goal;
      if(![time,actual,goal,error,v(r)].every(Number.isFinite))fail('通道换算超出有效范围，请检查量纲。');
      series.push([r[0],time*1000,v(r),goal,actual,error]);
      if(j<k){
        if(time>=-guard-eps){preN++;preWorst=Math.max(preWorst,Math.abs(error));}
      }else{
        if(Math.abs(error)>Math.abs(series[peak][5]))peak=j-lo;
        if(Math.abs(error)>band)lastOut=j-lo;
      }
    }
    if(preN<3)fail('切换前的保持时间内不足 3 个采样点。请核对保持时间或提高记录频率。');
    if(preWorst>band)fail('切换前转速已超出允许偏差，无法区分原有波动与负载扰动。请先核对稳速段。');
    const end=series.length-1, candidate=Math.max(origin,lastOut+1);
    const dwell=candidate<=end?series[end][0]-series[candidate][0]:0;
    const recovered=dwell+eps>=guard&&end-candidate>=2;
    const recovery=recovered?candidate:null;
    const status=lastOut===-1?(recovered?'inside':'short'):(recovered?'back':lastOut===end?'outside':'short');
    return {series,peak,recovery,status,t0,goal,origin,offset:lo,prior,level,
      unit:v.unit,loadLabel:v.label,preWorst,band,hold,start:series[0][0],end:series[end][0],
      dwell:dwell*1000,recoveryMs:recovered?series[candidate][1]:null,
      change:series[peak][5],peakMs:series[peak][1],endError:series[end][5]};
  }
  function table(z){
    const meta=[z.t0,z.prior,z.level,z.band,z.hold,z.change,z.peakMs,z.recoveryMs??'',z.status];
    return [['time_s','relative_ms','load'+(z.unit?' ('+z.unit+')':''),'reference_rpm','feedback_rpm','error_rpm',
      'event_s','before','after','band_rpm','min_hold_ms','peak_error_rpm','peak_time_ms','recovery_ms','status'],
      ...z.series.map((r,i)=>i===0?[...r,...meta]:[...r,...Array(meta.length).fill('')])];
  }
  // The visible event selector defines the batch. For adjacent events the
  // post and pre intervals can overlap, but never include another edge.
  // Retain samples only for the requested event.
  function compare(data,options,list){
    const rows=[],unit=core.describe(data.names[options.load]||'').unit;
    let current;
    for(const event of list.slice(0,256)){
      const edge=event.index;
      try{
        const z=inspect(data,{...options,edge});
        const {series,...sample}=z;
        rows.push({...sample,n:series.length});
        if(edge===options.edge)current=z;
      }catch(error){
        rows.push({error:error.message,prior:event.before,level:event.after,t0:event.t,
          status:'invalid',band:options.band,hold:options.hold,unit});
      }
    }
    return {rows,current};
  }
  function eventTable(rows){
    const header=['event','event_s','load_before','load_after','load_unit','reference_rpm','band_rpm',
      'min_hold_ms','pre_max_abs_error_rpm','peak_error_rpm','peak_time_ms','recovery_ms','final_dwell_ms',
      'end_error_rpm','start_s','end_s','samples','status','check'];
    return [header,...rows.map((r,i)=>[i+1,r.t0,r.prior,r.level,r.unit,r.goal,r.band,r.hold,r.preWorst,
      r.change,r.peakMs,r.recoveryMs,r.dwell,r.endError,r.start,r.end,r.n,r.status,r.error].map(v=>v??''))];
  }
  return {inspect,events,table,compare,eventTable};
});
