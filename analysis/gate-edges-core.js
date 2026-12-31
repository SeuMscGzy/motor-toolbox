/* Compare two recorded logic outputs. A voltage threshold is not the time
   that a power semiconductor begins to carry current. All internal times are
   in microseconds relative to the first selected sample. */
(function(root, factory){
  const local=typeof module==='object'&&module.exports;
  const api=factory(local?require('./drive-core.js'):root.DriveCore);
  if(local)module.exports=api;else root.MotorGateEdges=api;
})(globalThis,function(core){
  'use strict';
  const {span,number,channels,fail}=core;
  const rounded=x=>Math.abs(x)<1e-10?0:Number(x.toPrecision(11));
  function median(values){
    const n=values.length,k=n>>1;
    values.sort((a,b)=>a-b);
    return n%2?values[k]:(values[k-1]+values[k])/2;
  }

  function pulses(trace,values,level,band,inverted){
    const {n,t}=trace,sign=inverted?-1:1;
    let state=0,previous=0,crossing=null,edge=null,bounces=0;
    const out=[];
    // A crossing is timed at the mid-level. Hysteresis only qualifies the
    // transition. Flat samples on the threshold widen its time bracket.
    for(let i=0;i<n;i++){
      const y=(values[i]-level)*sign;
      if(y===0)continue;
      const dir=Math.sign(y);
      if(!state){
        if(Math.abs(y)>=band/2)state=dir;
        previous=i;continue;
      }
      if(dir!==state){
        if(!crossing){
          const v=(values[previous]-level)*sign;
          const a=t[previous],b=t[i];
          crossing={a,b,t:a+(b-a)*(-v)/(y-v),left:previous,right:i};
        }
        if(Math.abs(y)>=band/2){
          if(dir>0)edge=crossing;
          else if(edge){
            out.push({on:edge,off:crossing,center:(edge.t+crossing.t)/2,
              thin:crossing.left-edge.right<1});
            edge=null;
          }
          state=dir;crossing=null;
        }
      }else if(crossing){crossing=null;bounces++;}
      previous=i;
    }
    return {list:out,bounces};
  }

  function interval(off,on,skew){
    const value=rounded(on.t-off.t);
    const min=rounded(on.a-off.b-skew),max=rounded(on.b-off.a+skew);
    return {off,on,value,min,max,state:min>0?'positive':max<0?'overlap':'uncertain'};
  }
  function evaluate(data,cols,options={}){
    const window=span(data,options,8);
    const {first,n,start}=window;
    const {gateH:h,gateL:l}=channels(data,cols,[
      ['gateH','上路 PWM','V'],['gateL','下路 PWM','V']
    ]);
    const th=number(options.high,'上路门限'),tl=number(options.low,'下路门限');
    const band=number(options.band,'滞回宽度',0),skew=number(options.skewNs,'通道时差上限',0)*.001;
    const t=new Float64Array(n),high=new Float64Array(n),low=new Float64Array(n);
    const steps=new Float64Array(n-1);
    let maxStep=0,largest=0;
    for(let i=0;i<n;i++){
      const row=data.rows[first+i];
      t[i]=(row[0]-start)*1e6;
      high[i]=h(row);low[i]=l(row);
      if(![t[i],high[i],low[i]].every(Number.isFinite))fail('两路 PWM 均须有有限数值。');
      if(i){
        const step=t[i]-t[i-1];
        if(step<=0)fail('时间戳须严格递增，请核对采集时钟。');
        steps[i-1]=step;
        if(step>maxStep){largest=i;maxStep=step;}
      }
    }
    const dt=median(steps);
    if(maxStep>dt*4.000001)fail('第 '+(first+largest+1)+' 个样点前有超过典型间隔四倍的时间断层。请截取连续的等间隔采样段，不能用只记边沿的事件表。');
    const trace={n,t,high,low,th,tl,dt,maxStep,band,skew,start,first};
    const a=pulses(trace,high,th,band,!!options.invertH);
    const b=pulses(trace,low,tl,band,!!options.invertL);
    if(a.list.length<2||!b.list.length)fail('没有足够的完整脉冲。请核对门限、极性和滞回，至少保留上路两个、下路一个完整有效脉冲。');
    const cycles=[],skipped=[];
    let j=0;
    for(let i=0;i+1<a.list.length;i++){
      const H=a.list[i],next=a.list[i+1];
      // Match pulse centres, not rising edges. An overlap can reverse the
      // edge order without changing which two pulses belong together.
      while(j<b.list.length&&b.list[j].center<=H.center)j++;
      const begin=j;
      while(j<b.list.length&&b.list[j].center<next.center)j++;
      const L=b.list[begin];
      let reason='';
      if(j===begin)reason='两次上路脉冲中心之间没有完整下路脉冲';
      else if(j!==begin+1)reason='两次上路脉冲中心之间有多个下路脉冲';
      else if(H.thin||L.thin||next.thin)reason='有效脉冲内不足两个门限同侧样点';
      else if(!(L.on.t>H.on.t&&L.off.t>H.off.t&&L.on.t<next.on.t&&L.off.t<next.off.t))
        reason='两路脉冲顺序异常，无法一一配对';
      const period=next.on.t-H.on.t;
      if(!reason&&skew>=period/2)reason='通道时差上限过大，不能可靠配对';
      const at=start+H.on.t/1e6;
      if(reason){
        skipped.push({cycle:i+1,at,reason});
        continue;
      }
      const hl=interval(H.off,L.on,skew),lh=interval(L.off,next.on,skew);
      const width=H.off.t-H.on.t;
      cycles.push({cycle:i+1,at,H,L,next,hl,lh,period:rounded(period),
        highWidth:rounded(width),lowWidth:rounded(L.off.t-L.on.t),duty:rounded(width/period*100)});
    }
    if(!cycles.length)fail('没有可一一配对的周期。'+skipped[0].reason+'。请检查两路极性、门限、通道时差和采样分辨率。');
    let minHL=0,minLH=0,overlap=0,uncertain=0,alert=-1,firstOverlap=-1;
    for(let i=0;i<cycles.length;i++){
      const c=cycles[i];
      if(c.hl.value<cycles[minHL].hl.value)minHL=i;
      if(c.lh.value<cycles[minLH].lh.value)minLH=i;
      for(const gap of [c.hl,c.lh]){
        if(gap.state==='positive')continue;
        if(alert<0)alert=i;
        if(gap.state==='overlap'){overlap++;if(firstOverlap<0)firstOverlap=i;}
        else uncertain++;
      }
    }
    return {trace,cycles,skipped,minHL,minLH,overlap,uncertain,alert,firstOverlap,
      bounces:a.bounces+b.bounces,period:median(cycles.map(c=>c.period))};
  }

  // Include invalid cycles in the export so a missing or doubled pulse is
  // visible without inventing an interval. Relative durations use µs.
  function columns(r){
    const headings=['time_s','cycle','period_us','high_duty_pct','high_width_us','low_width_us',
      'high_off_s','low_on_s','low_off_s','next_high_on_s',
      'HL_us','HL_min_us','HL_max_us','HL_state','LH_us','LH_min_us','LH_max_us','LH_state','exclusion'];
    const sec=e=>r.trace.start+e.t/1e6;
    const gap=x=>[x.value,x.min,x.max,x.state];
    const result=r.cycles.map(c=>[c.at,c.cycle,c.period,c.duty,c.highWidth,c.lowWidth,
      sec(c.H.off),sec(c.L.on),sec(c.L.off),sec(c.next.on),...gap(c.hl),...gap(c.lh),'']);
    for(const x of r.skipped)
      result.push([x.at,x.cycle,...Array(headings.length-3).fill(''),x.reason]);
    return [headings,...result.sort((a,b)=>a[1]-b[1])];
  }
  return {evaluate,columns};
});
