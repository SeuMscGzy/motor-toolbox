/* Coherent estimates of closed-loop response from recorded setpoint and
   feedback. No hardware interface. Fit a constant plus two quadratures at
   the recorded timestamps, including when a dwell is not an integer cycle. */
(function(root,factory){
  const local=typeof module==='object'&&module.exports;
  const api=factory(local?require('./drive-core.js'):root.DriveCore);
  if(local)module.exports=api;
  else root.SweepResponse=api;
})(globalThis,function(core){
  'use strict';
  const {tau,number,positive,fail,span,channels}=core;
  const deg=360/tau;
  const phase=(a,b)=>Math.atan2(a.sin*b.cos-a.cos*b.sin,a.cos*b.cos+a.sin*b.sin)*deg;

  function defaults(c) {
    const pair=c.iqRef>=0&&c.iq>=0?[c.iqRef,c.iq]:
      c.idRef>=0&&c.id>=0?[c.idRef,c.id]:[c.ref,c.fb];
    return {ref:pair[0],fb:pair[1],tone:c.tone??-1,limited:c.limited??-1};
  }

  // Remove the DC offsets by centering all columns of the design matrix.
  // The sin/cos Gram matrix is not assumed diagonal. The input signal can
  // have arbitrary phase relative to the first recorded sample.
  function fit(rows,first,last,f,reads){
    const n=last-first+1,t0=rows[first][0];
    if(n<6)return null;
    const omega=tau*f;
    let c0=0,s0=0,x0=0,y0=0;
    const x=reads.ref,y=reads.fb;
    const cc=new Float64Array(n), ss=new Float64Array(n);
    for(let i=first;i<=last;i++){
      const row=rows[i], angle=omega*(row[0]-t0);
      c0+=cc[i-first]=Math.cos(angle);
      s0+=ss[i-first]=Math.sin(angle);
      x0+=x(row);y0+=y(row);
    }
    c0/=n;s0/=n;x0/=n;y0/=n;
    let c2=0,s2=0,cs=0,xc=0,xs=0,yc=0,ys=0;
    for(let i=first;i<=last;i++){
      const c=cc[i-first]-c0, s=ss[i-first]-s0;
      const dx=x(rows[i])-x0,dy=y(rows[i])-y0;
      c2+=c*c;s2+=s*s;cs+=c*s;
      xc+=c*dx;xs+=s*dx;yc+=c*dy;ys+=s*dy;
    }
    const det=c2*s2-cs*cs;
    if(!(det>1e-8*n*n))return null;
    function components(read,mean,vc,vs){
      const cos=(vc*s2-vs*cs)/det,sin=(vs*c2-vc*cs)/det;
      const offset=mean-cos*c0-sin*s0,amp=Math.hypot(cos,sin);
      if(!(amp>Math.max(Number.MIN_VALUE,Math.abs(mean)*1e-11))||!Number.isFinite(amp))return null;
      let diff=0;
      for(let k=first;k<=last;k++){
        const r=read(rows[k])-offset-cos*cc[k-first]-sin*ss[k-first];
        diff+=r*r;
      }
      // The denominator is the RMS of a fitted sine over a whole period.
      const residual=100*Math.sqrt(2*diff/n)/amp;
      return Number.isFinite(residual)?{cos,sin,offset,amp,residual}:null;
    }
    const ref=components(x,x0,xc,xs),fb=components(y,y0,yc,ys);
    if(!ref||!fb)return {ref,fb};
    const ratio=fb.amp/ref.amp;
    const gain=20*Math.log10(ratio);
    const angle=phase(ref,fb);
    return Number.isFinite(gain)&&Number.isFinite(angle)?{ref,fb,ratio,gain,phase:angle}:null;
  }

  function segments(rows,range,tone){
    let parts=[],previous=null;
    for(let k=range.first;k<=range.last;k++){
      const f=tone(rows[k]);
      if(!Number.isFinite(f)||f<0)fail('频率列必须为非负频率，单位 Hz。用 0 分隔停顿。');
      if(!f){previous=null;continue;}
      if(!previous||f!==previous.f){
        previous={f,first:k,last:k};
        parts.push(previous);
        if(parts.length>256)fail('分段超过 256 个。请截取一段记录，频率列须在每段保持固定，连续调频请改用单频稳态片段。');
      }
      previous.last=k;
    }
    if(!parts.length)fail('区间内没有正的激励频率。请核对频率列或选用单个频点。');
    return parts;
  }

  function evaluate(part,data,reads,skip,residualMax){
    const {f,first,last}=part,rows=data.rows,issues=[];
    const t0=rows[first][0],t1=rows[last][0];
    const result={...part,t0,t1,issues,used:0,limited:reads.limited?0:null,
      status:'',valid:false,begin:null,cycles:0};
    const finish=()=>{
      result.valid=issues.length===0;
      result.status=issues.join('、')||'可用';
      return result;
    };
    let begin=first;
    while(begin<=last && (rows[begin][0]-t0)*f<skip-1e-8)++begin;
    if(last-begin+1<2){
      issues.push('暂态丢弃后数据不足');return finish();
    }
    let widest=0;
    const start=rows[begin][0];
    for(let i=begin;i<=last;i++){
      const row=rows[i];
      if(i>begin)widest=Math.max(widest,row[0]-rows[i-1][0]);
      if(reads.limited){
        const mark=reads.limited(row);
        if(mark!==0&&mark!==1)fail('限幅标志仅接受 0 或 1。位域请先拆为单独的标志列。');
        result.limited+=mark;
      }
    }
    const used=last-begin+1;
    const cycles=f*(t1-start)*used/(used-1);
    Object.assign(result,{used,begin,start,cycles,widest});
    if(result.limited)issues.push('发生限幅');
    if(widest*f>.125+1e-8)issues.push('采样过疏或有缺口');
    if(cycles<3-1e-7)issues.push('不足 3 周期');
    if(used<24&&!issues.length)issues.push('拟合点数不足');
    if(used<24 || widest*f>=.5 || cycles<3-1e-7)return finish();
    const measured=fit(rows,begin,last,f,reads);
    if(!measured){issues.push('拟合条件不足');return finish();}
    if(!measured.ref)issues.push('给定缺少激励分量');
    if(!measured.fb)issues.push('反馈分量过小');
    if(!measured.ref||!measured.fb)return finish();
    Object.assign(result,measured);
    if(measured.ref.residual>residualMax)issues.push('给定残差偏大');
    if(measured.fb.residual>residualMax)issues.push('反馈残差偏大');
    // Compare the response phasors in two halves. A small total residual
    // alone can hide a slow change in gain or phase while the loop settles.
    const middle=begin+Math.floor(used/2);
    const a=fit(rows,begin,middle-1,f,reads),b=fit(rows,middle,last,f,reads);
    if(a?.ratio && b?.ratio){
      const u=a.phase/deg,v=b.phase/deg;
      const gap=Math.hypot(a.ratio*Math.cos(u)-b.ratio*Math.cos(v),a.ratio*Math.sin(u)-b.ratio*Math.sin(v));
      result.drift=100*gap/measured.ratio;
      if(result.drift>residualMax)issues.push('前后半段响应变化');
    }else issues.push('两半段无法复核');
    return finish();
  }

  // Crossing is defined relative to the reference gain, not the peak.
  // Do not bridge a discarded dwell or extrapolate beyond the observed band.
  function crossing(points,reference){
    const anchor=points[0];
    const manual=reference!=null;
    const base=manual?number(reference,'参考增益（dB）',-300,300):anchor.valid?anchor.gain:null;
    const target=base==null?null:base-3;
    const out={base,target,manual,hz:null,phase:null,lo:null,hi:null};
    const omit=message=>({...out,message});
    if(points.length<2)return omit('单个频点只能测得该处的增益与相位。');
    if(!anchor.valid)return omit('最低频点未通过筛选，无法确定首个下降交点。');
    if(anchor.gain<=target)return omit('最低频点已在目标增益或其下方，请向低频补测。');
    let missing=false;
    for(let j=1;j<points.length;++j){
      const b=points[j],a=points[j-1];
      if(!b.valid){missing=true;continue;}
      if(b.gain>target)continue;
      if(missing||!a.valid)return omit('交点前存在未通过筛选的频点，补测后再判断带宽。');
      const mix=(target-a.gain)/(b.gain-a.gain);
      const hz=a.f*Math.pow(b.f/a.f,mix);
      const turn=b.phase-a.phase,wrapped=((turn+540)%360)-180;
      const angle=((a.phase+mix*wrapped+540)%360)-180;
      return {...out,lo:a.f,hi:b.f,hz,phase:Math.abs(wrapped)<150?angle:null,message:''};
    }
    return omit(missing?'存在未通过筛选的频点，无法确认交点。':'有效频段内未下降到目标增益，请检查扫频范围。');
  }

  function analyze(data,cols,opt={}){
    const range=span(data,opt,2);
    const reads=channels(data,cols,[['ref','给定'],['fb','反馈'],['tone','激励频率','Hz',true],['limited','限幅标志','',true]]);
    if(reads.ref.unit!==reads.fb.unit)
      fail('给定和反馈须使用相同量纲。请同时标注单位，或先在导入设置中换算。');
    if(reads.limited?.unit)fail('限幅标志应为无单位的 0、1 列。');
    const f=reads.tone?null:positive(opt.frequency,'单频激励频率');
    const skip=number(opt.skip??4,'丢弃周期数',0,10000);
    if(!Number.isInteger(skip))fail('丢弃周期数须为非负整数。');
    const limit=positive(opt.limit??10,'残差与稳定性筛选值');
    if(limit>100)fail('筛选值须在 0 至 100% 之间。');
    for(let i=range.first;i<=range.last;i++){
      if(!Number.isFinite(data.rows[i][0])||(i>range.first&&data.rows[i][0]<=data.rows[i-1][0]))
        fail('采样时刻须严格递增。');
      for(const read of Object.values(reads))
        if(!Number.isFinite(read(data.rows[i])))fail('请核对「'+read.label+'」的缺失值或单位换算。');
    }
    const raw=segments(data.rows,range,reads.tone||(()=>f));
    const points=raw.map(part=>evaluate(part,data,reads,skip,limit)).sort((a,b)=>a.f-b.f);
    for(let i=1;i<points.length;i++)if(points[i].f===points[i-1].f)
      fail('发现分开的同频记录。请用起止时间选择一次完整扫频，避免混合不同工况。');
    return {...summarize(points,opt.reference),skip,limit,reads,range,unit:reads.ref.unit};
  }

  function summarize(points,reference){
    if(!points.length)fail('所选频率范围内没有频点。');
    const good=points.filter(p=>p.valid),bad=points.find(p=>!p.valid);
    const band=crossing(points,reference);
    const focus=bad||points.find(p=>p.f===band.lo)||good[0]||points[0];
    const peak=good.reduce((best,p)=>!best||p.gain>best.gain?p:best,null);
    return {points,good,focus,peak,band};
  }
  return {analyze,defaults,fit,crossing,summarize};
});
