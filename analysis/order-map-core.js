/* Short-time transforms on a mechanical-angle grid. A map cell never
   represents a bin at or above the local native angular Nyquist limit. */
(function(root,factory){
  const local=typeof module==='object'&&module.exports;
  const api=local?factory(require('./motor-results-core.js'),require('./record-spectrum-core.js'),require('./record-data.js')):
    factory(root.MotorResults,root.RecordSpectrum,root.MotorData);
  if(local)module.exports=api;else root.MotorOrderMap=api;
})(globalThis,(base,fft,io)=>{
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
  function table(r,unit=''){
    const keepUnit=io.knownUnits.includes(unit);
    // Long format, one row per valid cell. A missing cell has no measured amplitude.
    const out=[['frame','start_s','end_s','center_s','center_rev','mean_abs_rpm','mechanical_order',
      'frequency_at_mean_hz','peak_amplitude','direction','width_rev','nfft']];
    if(keepUnit)out[0].push('amplitude_unit');
    r.frames.forEach((frame,i)=>{
      for(let j=1;j<=frame.lastBin;++j){
        const order=j*r.step;
        out.push([i+1,frame.start,frame.end,frame.center,frame.turn,frame.rpm,order,order*frame.rpm/60,
          frame.bins[j],r.direction,r.width,frame.nfft]);
        if(keepUnit)out.at(-1).push(unit);
      }
    });
    return out;
  }
  // The CLI writes five columns and the workbench adds window metadata.
  // This is a long-form result, never a row stream with an implicit clock.
  function fromView(view) {
    if(!view?.hasHeader||view.clock.index>=0)return null;
    const names=view.names.map(name=>name.trim().toLowerCase());
    const required=['frame','center_rev','mean_abs_rpm','mechanical_order','peak_amplitude'];
    if(!names.includes('mechanical_order')||!names.includes('frame')||
        !(names.includes('center_rev')||names.includes('peak_amplitude')))return null;
    const fail=msg=>{throw Error('分段阶次表'+msg);};
    for(const name of required)if(!names.includes(name))fail('缺少列 '+name+'。请使用完整的阶次结果文件。');
    if(names.length>io.limits.columns||new Set(names).size!==names.length)fail('存在重复的列名或列数过多。');
    const col=Object.fromEntries(names.map((s,i)=>[s,i]));
    const extra=['start_s','end_s','center_s','frequency_at_mean_hz','direction','width_rev','nfft'];
    const full=extra.some(k=>names.includes(k));
    if(full&&!extra.every(k=>names.includes(k)))fail('的窗口信息不完整，请保留导出的全部列。');
    const {doc,delimiter,decimal,dataIndex}=view;
    if(doc.rows.length-dataIndex>limit.frames*limit.columns)fail('过长，请减少窗口或最高阶次。');
    const frames=[];
    let f,width=0,direction=0,step=0,highest=0,maximum=0,maxBin=0,unit='';
    const near=(x,y)=>Math.abs(x-y)<=1e-7*Math.max(1,Math.abs(x),Math.abs(y));
    for(let i=dataIndex;i<doc.rows.length;i++){
      const cells=io.fields(doc.rows[i],delimiter,i+1);
      const stop=msg=>fail('第 '+(i+1)+' 行'+msg);
      if(cells.length!==names.length)stop('列数与表头不符。');
      const value=key=>{
        const n=io.numeric(cells[col[key]],decimal);
        if(!Number.isFinite(n))stop('的 '+key+' 缺少有效数值。');
        return n;
      };
      if(Object.hasOwn(col,'amplitude_unit')){
        const label=cells[col.amplitude_unit].trim();
        if(!io.knownUnits.includes(label)||unit&&label!==unit)stop('幅值单位无法识别或与前文不一致。');
        unit=label;
      }
      const index=value('frame'),turn=value('center_rev'),rpm=value('mean_abs_rpm');
      const order=value('mechanical_order'),amp=value('peak_amplitude');
      if(!Number.isSafeInteger(index)||index<1||index>limit.frames)stop('的窗口编号超出范围。');
      if(!(turn>=0&&rpm>0&&order>0&&order<=512&&amp>=0&&Number.isFinite(rpm*order)))stop('请核对圈数、平均转速、机械阶次和非负峰值。');
      if(!step){
        step=order;width=Math.round(1/step);
        if(width<2||width>256||!near(width*step,1))stop('不是首个有效阶次格。应从每窗圈数的倒数开始。');
      }
      if(!f||index!==f.index){
        if(f&&(index<f.index||turn<=f.turn))stop('请按原始窗口编号和累计圈数递增排列。');
        f={index,turn,rpm,bins:[0],peak:0,lastBin:0};
        frames.push(f);
      }else if(!near(rpm,f.rpm)||!near(turn,f.turn))stop('同窗转速或中心圈数不一致。');
      const bin=f.bins.length;
      if(!near(order,bin*step)||bin>limit.columns)stop('阶次格缺失、重复或乱序。请勿补零或拼接窗口。');
      if(full){
        const start=value('start_s'),end=value('end_s'),center=value('center_s'),nfft=value('nfft');
        const dir=value('direction');
        if(![-1,1].includes(dir)||(direction&&dir!==direction))stop('转动方向应保持一致且为 1 或 −1。');
        direction=dir;
        if(!Number.isSafeInteger(nfft)||nfft<64||bin>=nfft/2||value('width_rev')!==width||
           !(start<center&&center<end)||!near(rpm,60*width/(end-start))||
           !near(value('frequency_at_mean_hz'),order*rpm/60))stop('窗长、转速、时间或折算频率与阶次格不符。');
        if(bin===1){
          if(frames.length>1&&center<=frames.at(-2).center)stop('中心时间没有递增。');
          Object.assign(f,{start,end,center,nfft});
        }else if(start!==f.start||end!==f.end||center!==f.center||nfft!==f.nfft)
          stop('同一窗口内的起止时间、中心时间和变换点数应一致。');
      }
      f.bins.push(amp);f.lastBin=bin;
      if(amp>f.bins[f.peak])f.peak=bin;
      if(amp>maximum){maximum=amp;highest=frames.length-1;}
      maxBin=Math.max(maxBin,bin);
    }
    const n=frames.length;
    if(n<2||maxBin<2)fail('至少需要两个窗口和两个有效阶次格。');
    return {frames,n,step,width,maximum,highest,maxBin,direction,unit,
      masked:frames.filter(item=>item.lastBin<maxBin).length,
      omitted:frames.at(-1).index-frames[0].index+1-n};
  }
  return {build,at,table,limit,fromView};
});
