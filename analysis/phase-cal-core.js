/* Statistical checks on independent current-sense records. Values are read
   from files only. This module never writes controller parameters. */
(function(root,factory){
  const local=typeof module==='object'&&module.exports;
  const api=factory(local?require('./drive-core.js'):root.DriveCore);
  if(local)module.exports=api;
  else root.PhaseCalibration=api;
})(globalThis,function(core) {
  'use strict';
  const {io,span,positive,number,fail}=core;
  const axes=['a','b','c'];
  function rails(format){
    if(!format||format==='none')return null;
    const m=/^([us])(8|10|12|14|16|18|20|24)$/.exec(format);
    if(!m)fail('请确认 ADC 编码格式。');
    const size=2**Number(m[2]),low=m[1]==='u'?0:-size/2;
    return {low,high:low+size-1};
  }
  function recognized(names){
    const raw=core.rawPhases(names);
    const d=core.detect(names);
    const phase=axes.map(k=>d['i'+k]);
    const isCode=labels=>labels.some(i=>i>=0&&io.signalLabel(names[i]).unit==='counts');
    return {phase,raw,preferZero:phase.filter(i=>i>=0).length<3&&(raw.some(i=>i>=0)||isCode(phase))};
  }
  function suggest(names){
    const {raw,phase}=recognized(names);
    const preferred=raw.some(i=>i>=0)?raw:phase;
    return preferred.some(i=>i>=0)?preferred:axes.map((_,i)=>i<names.length?i:-1);
  }
  function channels(data,cfg,limits){
    const parts=axes.flatMap(phase=>{
      const channel=cfg[phase];
      if(channel===-1||channel==null)return [];
      if(!Number.isInteger(channel)||channel<0||channel>=data.names.length)fail('请选择有效的标定通道。');
      const name=data.names[channel],{unit}=io.signalLabel(name);
      const isCode=core.rawPhases([name]).some(i=>i===0);
      const effective=unit||((limits||isCode)?'counts':'');
      if(limits&&effective!=='counts')fail('「'+name+'」已标注物理单位。检查电流或电压时请关闭 ADC 码值范围检查。');
      if(effective&&!['μA','mA','A','kA','V','μV','mV','counts'].includes(effective))fail('「'+name+'」应为原始码值、电压或电流。');
      return [{phase:phase.toUpperCase(),channel,name,unit:effective,read:r=>r[channel+1]}];
    });
    if(!parts.length)fail('请选择至少一路测量通道。');
    if(new Set(parts.map(p=>p.channel)).size!==parts.length)fail('请给各相选择不同的原始通道。');
    if(new Set(parts.map(p=>p.unit)).size>1)fail('请先统一各通道的单位，零点统计保留原始读数。');
    return parts;
  }
  function zero(data,cfg){
    const w=span(data,cfg,16);
    const limits=rails(cfg.format);
    const parts=channels(data,cfg,limits);
    const q=Math.floor(w.n/4);
    // The noise statistic is the sample standard deviation in the acquired
    // bandwidth. Give each conversion one vote, even if the time stamps jitter.
    for(const p of parts){
      let mean=0,m2=0,firstMean=0,lastMean=0,min=Infinity,max=-Infinity;
      let rail=0,outside=0,firstBad=null,lowAt=null,highAt=null;
      for(let k=w.first;k<=w.last;k++){
        const r=data.rows[k],v=number(p.read(r),p.phase+' 相读数');
        const i=k-w.first,d=v-mean;
        mean+=d/(i+1);m2+=d*(v-mean);
        if(i<q)firstMean+=v/q;
        if(k>w.last-q)lastMean+=v/q;
        if(v<min){min=v;lowAt=k;}
        if(v>max){max=v;highAt=k;}
        if(limits){
          if(v===limits.low||v===limits.high){++rail;firstBad??=k;}
          if(v<limits.low||v>limits.high){++outside;firstBad??=k;}
        }
      }
      const sigma=Math.sqrt(Math.max(0,m2)/(w.n-1));
      Object.assign(p,{mean,sigma,min,max,lowAt,highAt,firstMean,lastMean,drift:lastMean-firstMean,
        pp:max-min,rail,outside,firstBad});
    }
    const unit=parts[0].unit;
    const total=parts.reduce((n,p)=>n+p.rail+p.outside,0);
    const largest=key=>parts.reduce((a,b)=>Math.abs(a[key])>=Math.abs(b[key])?a:b);
    const maxSigma=largest('sigma'),maxDrift=largest('drift'),maxPP=largest('pp');
    const dt=w.end-w.start;
    return {...w,parts,q,limits,format:cfg.format||'none',unit,confirmed:!!cfg.confirmed,
      total,maxSigma,maxDrift,maxPP,dt};
  }
  function gains(baseline,refAmps,inputs){
    if(!baseline.confirmed)fail('需确认所选窗口内各通道的实际电流为零，才能把均值用作零点。');
    if(baseline.total>0)fail('零电流样本触及或越过码值端点，请先核对量程及原始记录。');
    positive(refAmps,'参考电流幅值');
    const parts=baseline.parts.map(p=>{
      const pair=inputs[p.phase]||{};
      const minus=number(pair.minus,p.phase+' 相负参考读数');
      const plus=number(pair.plus,p.phase+' 相正参考读数');
      const limits=baseline.limits;
      if(limits&&[minus,plus].some(v=>v<=limits.low||v>=limits.high))
        fail(p.phase+' 相参考读数触及或越过码值端点。');
      if(minus===plus)fail(p.phase+' 相两个参考读数相同，无法计算灵敏度。');
      if(p.mean<=Math.min(minus,plus)||p.mean>=Math.max(minus,plus))
        fail(p.phase+' 相的零点不在两侧参考读数之间。请核对方向、参考电流和读数。');
      const slope=(plus-minus)/(2*refAmps);
      const residual=(minus+plus)/2-p.mean;
      const biasA=residual/slope,sigmaA=p.sigma/Math.abs(slope);
      if(![slope,residual,biasA,sigmaA].every(Number.isFinite)||!slope)
        fail('换算超出数值范围。请检查单位和参考电流。');
      return {...p,minus,plus,slope,residual,biasA,sigmaA,
        smallSpan:Math.abs(plus-minus)<=p.pp};
    });
    return {refAmps,limits:baseline.limits,unit:baseline.unit,parts};
  }
  function convert(data,cal){
    const cols=cal.parts.map(p=>{
      const k=data.names.indexOf(p.name);
      if(k<0)fail('运行记录中找不到「'+p.name+'」。请使用通道名和单位一致的记录。');
      return k+1;
    });
    const {limits}=cal;
    if(data.meta?.signals?.some(s=>cols.includes(data.names.indexOf(s.name)+1)&&(s.offset!==0||s.gain!==1)))
      fail('请选择没有附加比例或偏移的原始记录。');
    const rows=data.rows.map((row,j)=>[row[0],...cal.parts.map((p,i)=>{
      const raw=row[cols[i]];
      if(limits&&(raw<=limits.low||raw>=limits.high))
        fail('第 '+(j+1)+' 个样点的 '+p.phase+' 相触及或越过码值端点，已停止换算。');
      const amps=(raw-p.mean)/p.slope;
      if(!Number.isFinite(amps)||Math.abs(amps)>1e100)fail('换算结果越界。请检查灵敏度与单位。');
      return amps;
    })]);
    return {names:cal.parts.map(p=>'i'+p.phase.toLowerCase()+'_A'),rows};
  }
  return {zero,rails,gains,convert,suggest,recognized};
});
