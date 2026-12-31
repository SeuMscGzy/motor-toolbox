/* Compare two acquisitions after an explicit event, without aligning feedback
   peaks automatically. Every native sample in the overlap enters its own metrics. */
(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./drive-core.js'):root.DriveCore,
    server?require('./scope-measure.js'):root.MotorScope);
  if(server)module.exports=api;
  else root.MotorCompare=api;
})(globalThis,function(core,scope){
  'use strict';
  const {span,fail,channels,readColumn,describeTrace}=core;

  function anchor(d,reads,options,tracking) {
    const rows=d.rows,mode=options.align;
    const ordinal=options.nth??1;
    const atIndex=k=>({at:rows[k][0],index:k});
    if(mode==='start')return atIndex(0);
    if(mode==='manual'){
      const origin=options.at;
      if(!Number.isFinite(origin)||origin<rows[0][0]||origin>rows.at(-1)[0])
        fail('手动零点须在该记录内，单位为秒。');
      return {at:origin,index:core.io.nearest(rows,origin)};
    }
    if(!Number.isSafeInteger(ordinal)||ordinal<1)fail('事件序号应从 1 开始。');
    if(mode==='step'){
      if(!tracking)fail('按给定变化对齐须先选择给定信号。');
      let n=0;
      for(let i=1;i<rows.length;i++) {
        if(reads.ref(rows[i])!==reads.ref(rows[i-1])&&++n===ordinal)return atIndex(i);
      }
      fail('未找到第 '+ordinal+' 次给定变化，请检查信号或事件序号。');
    }
    if(!['rise','fall'].includes(mode))fail('请指定对齐方式。');
    const event=readColumn(d,options.event,'对齐事件');
    const positions=scope.events(rows,event.index+1,mode,options.threshold,options.hold??1);
    if(positions.length<ordinal)fail('只找到 '+positions.length+' 次阈值穿越，请检查事件列、阈值与持续点数。');
    return atIndex(positions[ordinal-1]);
  }
  function prepare(data,c,opt,tracking,label){
    try{
      const range=span(data);
      const fields=[['fb',tracking?'反馈':'信号']];
      if(tracking)fields.push(['ref','给定']);
      const reads=channels(data,c,fields);
      const align=anchor(data,reads,opt,tracking);
      const times=data.rows.map(row=>row[0]-align.at);
      for(let i=1;i<times.length;i++)if(!(times[i]>times[i-1]))fail('对齐后时刻无法区分，请先将时间归零。');
      return {data,align,reads,times,range};
    }catch(err){fail('记录 '+label+' · '+err.message);}
  }
  function bracket(t,times,first=0) {
    let lo=first,hi=times.length-1;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(times[mid]<t)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  function epsilon(...vals){return Number.EPSILON*12*Math.max(1e-9,...vals.map(Math.abs));}
  // Feedback is interpolated only at the shared interval edges and on the
  // aligned export grid. Reference uses the last command known at the time.
  function seek(rec,t,first=0){
    const {times,reads,data:{rows}}=rec;
    let hi=bracket(t,times,first);
    const tol=epsilon(t,rec.align.at,times[hi]);
    if(t<times[0]-tol||t>times.at(-1)+tol)fail('对照时刻超出两份记录的共同范围。');
    if(hi&&Math.abs(t-times[hi-1])<Math.abs(times[hi]-t)&&Math.abs(t-times[hi-1])<=tol)hi--;
    const exact=hi===0||Math.abs(times[hi]-t)<=tol;
    const lo=exact?hi:hi-1;
    const f=exact?0:(t-times[lo])/(times[hi]-times[lo]);
    const left=reads.fb(rows[lo]),value=left+(reads.fb(rows[hi])-left)*f;
    const target=reads.ref?reads.ref(rows[lo]):null;
    return {t,value,target,exact,lo,hi};
  }
  function segment(rec,from,to){
    const {times,reads,data:{rows}}=rec;
    const start=seek(rec,from),end=seek(rec,to);
    const first=start.exact?start.lo:start.hi,last=end.lo;
    if(last-first+1<2)fail('共同时间段内每份记录均须至少含两个原始样点，请扩大选区。');
    const native=[];
    function add(t,value,ref){
      native.push(reads.ref?[t,value,ref,ref-value]:[t,value]);
    }
    if(!start.exact)add(from,start.value,start.target);
    for(let k=first;k<=last;k++){
      const t=k===first&&start.exact?from:k===last&&end.exact?to:times[k];
      add(t,reads.fb(rows[k]),reads.ref?.(rows[k]));
    }
    if(!end.exact)add(to,end.value,end.target);
    const value=describeTrace(native,r=>r[1]);
    const error=reads.ref?describeTrace(native,r=>r[3]):null;
    const stamp=core.io.stats(rows.slice(first,last+1));
    return {rows:native,first,last,original:last-first+1,edgePoints:Number(!start.exact)+Number(!end.exact),
      align:rec.align,value,error,stamp,reads};
  }
  function compare(left,right,options={}){
    const tracking=options.mode!=='signal';
    const a=prepare(left.data,left.cols,{...options,...left.trigger},tracking,'A');
    const b=prepare(right.data,right.cols,{...options,...right.trigger},tracking,'B');
    const roles=[...Object.values(a.reads),...Object.values(b.reads)];
    const units=new Set(roles.map(r=>r.unit).filter(Boolean));
    if(units.size>1)fail('两份记录的信号单位不一致，请确认给定与反馈采用相同量纲。');
    if(units.size&&roles.some(r=>!r.unit))fail('部分信号缺少单位。请在「列与单位」中补全，避免混用量程。');
    const unit=roles[0].unit;
    const overlap=[Math.max(a.times[0],b.times[0]),Math.min(a.times.at(-1),b.times.at(-1))];
    if(overlap[1]<=overlap[0])fail('两份记录对齐后没有共同区间。');
    let from=options.from??overlap[0],to=options.to??overlap[1];
    const gap=epsilon(from,to,...overlap,a.align.at,b.align.at);
    if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to||from<overlap[0]-gap||to>overlap[1]+gap)
      fail('相对区间应位于 '+Number((overlap[0]*1000).toPrecision(7))+' 至 '+Number((overlap[1]*1000).toPrecision(7))+' ms 内。留空可取全部重叠时间。');
    from=Math.max(overlap[0],from);to=Math.min(overlap[1],to);
    const A=segment(a,from,to),B=segment(b,from,to);
    const names=tracking?['A_actual','A_ref','A_error','B_actual','B_ref','B_error','B_minus_A','B_interpolated']:
      ['A_actual','B_actual','B_minus_A','B_interpolated'];
    const rows=[];
    let j=0,refMax=0;
    for(const r of A.rows){
      const t=r[0],s=seek(b,t,j);
      j=s.lo;
      if(tracking)refMax=Math.max(refMax,Math.abs(r[2]-s.target));
      const v=tracking?[t,r[1],r[2],r[3],s.value,s.target,s.target-s.value]:[t,r[1],s.value];
      rows.push([...v,s.value-r[1],+!s.exact]);
    }
    // Also check B's own sample times. An extra command on B can fall
    // entirely between two samples in the A export grid.
    if(tracking){
      j=0;
      for(const r of B.rows){
        const s=seek(a,r[0],j);j=s.lo;
        refMax=Math.max(refMax,Math.abs(r[2]-s.target));
      }
    }
    const reference=tracking?Math.max(...[A,B].map(record=>Math.max(
      record.value.absPeak,record.error.absPeak))):0;
    const mismatch=tracking&&refMax>Math.max(reference,1e-100)*1e-8;
    const series={names,rows};
    return {A,B,unit,from,to,overlap,tracking,mismatch,refMax,series};
  }
  return {compare};
});
