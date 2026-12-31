/* Short-time transforms on a mechanical-angle grid. A map cell never
   represents a bin at or above the local native angular Nyquist limit. */
(function(root,factory){
  const local=typeof module==='object'&&module.exports;
  const api=local?factory(require('./motor-results-core.js'),require('./record-spectrum-core.js')):
    factory(root.MotorResults,root.RecordSpectrum);
  if(local)module.exports=api;else root.MotorOrderMap=api;
})(globalThis,(base,fft)=>{
  'use strict';
  const limit={frames:176,columns:768,total:2400000};
  const until=(a,t)=>{
    let lo=0,hi=a.length-1;
    while(lo<hi){
      const m=(lo+hi)>>>1;
      if(a[m]<t)lo=m+1;else hi=m;
    }
    return lo;
  };
  const bound=(v,l,h)=>Math.max(l,Math.min(h,v));
  function build(data,options) {
    const m=base.motion(data,options);
    const {turns,rows,span,first,signalIndex}=m;
    const width=options.width,requested=options.maxOrder;
    if(!Number.isInteger(width)||width<2||width>256)throw Error('每窗圈数应为 2 至 256 的整数。');
    if(!Number.isFinite(requested)||requested<1||requested>512)throw Error('最高阶次须在 1 至 512 阶之间。');
    const possible=Math.floor((span-width)/(width/4)+1e-9)+1;
    if(possible<2)throw Error('所选窗口至少需要 '+(width*1.25)+' 圈才能比较两窗。请减小每窗圈数、延长记录或看整段阶次谱。');
    // Retain the ends of the interval, with equally spaced window centres.
    // Adjacent windows must overlap or touch. Never silently skip a run segment.
    const n=Math.min(possible,limit.frames);
    const hop=(span-width)/(n-1);
    if(hop>width*(1+1e-9))throw Error('当前圈数会留下未覆盖的区间。每窗至少取 '+Math.ceil(span/limit.frames)+' 圈，或缩短分析区间。');
    const frames=[];
    let points=0,maximum=0,maxBin=0,usable=0,highest=0;
    const needle=(q,j,col)=>{
      const ratio=bound((q-turns[j])/(turns[j+1]-turns[j]),0,1);
      return rows[j][col]+ratio*(rows[j+1][col]-rows[j][col]);
    };
    for(let k=0;k<n;k++){
      const start=k===n-1?span-width:k*hop;
      const stop=k===n-1?span:start+width;
      let a=until(turns,start),b=until(turns,stop);
      if(a>0&&turns[a]>start)a--;
      const beginT=needle(start,a,0),endT=needle(stop,b-1,0);
      const rpm=60*width/(endT-beginT);
      if(!Number.isFinite(rpm)||rpm<=0)throw Error('角度插值区间异常，请核对轴角和时间分辨率。');
      let min=Infinity,max=0;
      for(let j=a;j<b;j++){
        const delta=turns[j+1]-turns[j];
        min=Math.min(min,delta);max=Math.max(max,delta);
      }
      const nfft=Math.max(64,2**Math.ceil(Math.log2(width/min*(1-1e-10))));
      const last=Math.min(nfft/2-1,Math.ceil(width/(2*max)*(1-1e-10))-1,
        Math.floor(requested*width+1e-10));
      maxBin=Math.max(maxBin,last);
      if(maxBin>limit.columns)throw Error('本次阶次格数超过 '+limit.columns+'。请把上限降到 '+Math.floor(limit.columns/width)+' 阶以内，或减小每窗圈数。');
      if(last>0){
        if(nfft>fft.maxPoints)throw Error('第 '+(k+1)+' 窗内转角步长过小。请减小每窗圈数或检查接近停转的记录。');
        points+=nfft;usable++;
      }
      const j=until(turns,start+width/2);
      frames.push({a,b,first:first+a,last:first+b,start:beginT,end:endT,center:needle(start+width/2,j-1,0),
        turn:start+width/2,rpm,left:start,nfft,lastBin:Math.max(0,last),maxGap:max});
    }
    if(usable<2||maxBin<2)throw Error('可读阶次不足。请检查原记录的转速、角度单位和最大时间空档。');
    if(points>limit.total)throw Error('等角网格过密。请缩短时段，检查转速突变和时间间隔。');
    for(let k=0;k<n;k++){
      const f=frames[k];
      if(!f.lastBin){f.bins=new Float64Array(1);f.peak=0;continue;}
      const dq=width/f.nfft;
      let j=f.a;
      const axis=Array.from({length:f.nfft},(_,i)=>{
        const q=f.left+i*dq;
        while(turns[j+1]<q&&j<f.b-1)++j;
        return [i*dq,needle(q,j,signalIndex)];
      });
      f.bins=fft.calculate(axis,0,0,f.nfft,options.window,true,f.lastBin+1);
      let peak=0;
      for(let i=1;i<=f.lastBin;i++){
        if(f.bins[i]>f.bins[peak])peak=i;
        if(f.bins[i]>maximum){maximum=f.bins[i];highest=k;}
      }
      f.peak=peak;
    }
    const masked=frames.filter(f=>f.lastBin<maxBin).length;
    return {direction:m.direction,start:rows[0][0],end:rows.at(-1)[0],span,frames,highest,maxBin,
      width,hop,step:1/width,maximum,requested,masked,points,usable,n};
  }
  function at(r,i,bin){
    if(!Number.isInteger(i)||i<0||i>=r.n||!Number.isInteger(bin)||bin<1||bin>r.maxBin)
      throw Error('请在图内选择窗口与阶次格。');
    const frame=r.frames[i],order=bin*r.step;
    return {frame,order,amplitude:bin<=frame.lastBin?frame.bins[bin]:null,hz:order*frame.rpm/60};
  }
  function table(r){
    // Long format, one row per valid cell. A missing cell has no measured amplitude.
    const out=[['frame','start_s','end_s','center_s','center_rev','mean_abs_rpm','mechanical_order',
      'frequency_at_mean_hz','peak_amplitude','direction','width_rev','nfft']];
    r.frames.forEach((frame,i)=>{
      for(let j=1;j<=frame.lastBin;++j){
        const order=j*r.step;
        out.push([i+1,frame.start,frame.end,frame.center,frame.turn,frame.rpm,order,order*frame.rpm/60,
          frame.bins[j],r.direction,r.width,frame.nfft]);
      }
    });
    return out;
  }
  return {build,at,table,limit};
});
