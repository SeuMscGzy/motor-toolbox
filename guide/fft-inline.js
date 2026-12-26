/* Local teaching experiment: rectangular-window record length vs. DFT length. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else if(typeof document!=='undefined'){
    const start=()=>document.querySelectorAll('[data-fft-inline]').forEach(api.mount);
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
    else start();
  }
})(globalThis,function(){
  'use strict';
  const fs=1000, f0=50.5, xmin=46, xmax=55, ymax=1.12;
  const modes=Object.freeze([
    Object.freeze({id:'short',label:'1 秒记录',acquired:1000,transform:1000}),
    Object.freeze({id:'padded',label:'1 秒记录＋补零',acquired:1000,transform:2000}),
    Object.freeze({id:'long',label:'实际采集 2 秒',acquired:2000,transform:2000})
  ]);
  const source=Object.freeze(Array.from({length:2000},(_,n)=>Math.sin(2*Math.PI*f0*n/fs)));
  function amplitude(acquired,hz){
    if(![1000,2000].includes(acquired)||!Number.isFinite(hz)||hz<0||hz>fs/2)throw RangeError('Invalid record or frequency');
    const w=2*Math.PI*hz/fs;
    let re=0,im=0;
    for(let n=0;n<acquired;n++){const s=source[n], p=w*n; re+=s*Math.cos(p);im-=s*Math.sin(p);}
    return (hz===0||hz===fs/2?1:2)*Math.hypot(re,im)/acquired;
  }
  const saved=new Map(), curves=new Map();
  function compute(id){
    if(saved.has(id))return saved.get(id);
    const m=modes.find(v=>v.id===id);
    if(!m)throw RangeError('Unknown mode');
    const df=fs/m.transform, T=m.acquired/fs, guard=b=>Object.freeze(b);
    // In the padded case the tail is identically zero. Sum only the observed
    // terms and divide by the actual rectangular window sum, not N_DFT.
    const bins=Object.freeze(Array.from({length:Math.floor(xmax/df)-Math.ceil(xmin/df)+1},(_,i)=>{
      const hz=(Math.ceil(xmin/df)+i)*df;
      return guard({hz,amp:amplitude(m.acquired,hz)});
    }));
    if(!curves.has(m.acquired))curves.set(m.acquired,Object.freeze(Array.from({length:361},(_,i)=>{
      const hz=xmin+(xmax-xmin)*i/360;
      return guard({hz,amp:amplitude(m.acquired,hz)});
    })));
    const peak=bins.reduce((a,b)=>b.amp>a.amp?b:a);
    const result=guard({...m,bins,curve:curves.get(m.acquired),peak,T,df,firstNullOffset:1/T});
    saved.set(id,result);return result;
  }
  const fmt=(n,d)=>n.toFixed(d);
  const svg=(r,show)=>{
    const X=f=>66+(f-xmin)/(xmax-xmin)*484, Y=a=>210-a/ymax*178;
    let s='<svg class="fft-inline-plot" viewBox="0 0 576 256" aria-hidden="true" focusable="false">';
    for(const a of [0,.25,.5,.75,1]){
      const y=Y(a);
      s+=`<path class="fft-inline-grid" d="M66 ${y}H550"/><text x="58" y="${y+4}" text-anchor="end">${a}</text>`;
    }
    for(const f of [46,48,50,52,54,55]){
      const x=X(f);
      s+=`<path class="fft-inline-grid" d="M${x} 32V210"/><text x="${x}" y="229" text-anchor="middle">${f}</text>`;
    }
    const fX=X(f0);
    s+=`<path class="fft-inline-truth" d="M${fX} 29V210"/><text class="fft-inline-target" x="${fX}" y="21" text-anchor="middle">输入 50.5 Hz</text>`;
    if(show)s+=`<path class="fft-inline-envelope" d="${r.curve.map(({hz,amp},i)=>`${i?'L':'M'}${fmt(X(hz),2)} ${fmt(Y(amp),2)}`).join(' ')}"/>`;
    s+=r.bins.map(({hz,amp})=>`<path class="fft-inline-stem" d="M${X(hz)} 210V${Y(amp)}"/><circle class="fft-inline-dot" cx="${X(hz)}" cy="${Y(amp)}" r="3"><title>${fmt(hz,1)} Hz / ${fmt(amp,3)} V peak</title></circle>`).join('');
    return s+'<text x="67" y="20">幅值 / V peak</text><text x="550" y="248" text-anchor="end">频率 / Hz</text></svg>';
  };
  let instances=0;
  function mount(el){
    if(el.dataset.fftMounted)return;
    el.dataset.fftMounted='true';
    const envId='fft-inline-envelope-'+(++instances);
    el.classList.add('fft-inline');
    el.innerHTML=`<p class="fft-inline-kicker">嵌入实验 · 合成数据</p>
      <h3>频点更密，还是观测更久？</h3>
      <p>固定 50.5 Hz、1 V 峰值的正弦信号，采样率 1000 Sa/s，矩形窗。先只给同一秒记录补零，再换成真正连续采集的两秒记录。横纵轴范围始终不变。</p>
      <fieldset class="fft-inline-controls"><legend>切换记录与变换方式</legend>
        <div class="fft-inline-modes">${modes.map(m=>`<button type="button" data-fft-mode="${m.id}" aria-pressed="${m.id==='short'}"><strong>${m.label}</strong><span>${m.acquired} 采样点 · ${m.transform} 变换点</span></button>`).join('')}</div>
        <label for="${envId}"><input id="${envId}" type="checkbox" data-fft-envelope checked> 显示同一记录的密集频率响应（虚线）</label>
      </fieldset>
      <div class="fft-inline-readout" data-fft-readout role="status" aria-live="polite"></div>
      <div data-fft-chart></div>
      <p class="fft-inline-caption">点和竖线为 DFT 频点；虚线以更密的频率评估同一批采样数据，不是额外测量。红色参考线标记输入频率。记录时长按采样点数 ÷ 采样率计算。</p>
      <p class="fft-inline-caption">在这个单频例子中，补零后最大频点恰好对齐 50.5 Hz，但一秒记录的主瓣没有变窄。矩形窗的主瓣半宽（从中心到窗频响首个零点）为 1/T；真实记录从 1 秒变成 2 秒后才由 1 Hz 缩到 0.5 Hz。本例用直接求和计算 DFT；FFT 是计算 DFT 的快速算法。</p>`;
    let id='short';
    const buttons=Array.from(el.querySelectorAll('[data-fft-mode]'));
    const env=el.querySelector('[data-fft-envelope]'), report=el.querySelector('[data-fft-readout]'), chart=el.querySelector('[data-fft-chart]');
    function draw(metrics){
      const r=compute(id);
      if(metrics){
        buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.fftMode===id)));
        report.innerHTML=`<span>采样 ${r.acquired} 点（${r.T} s），变换 ${r.transform} 点</span><span>频点间隔 ${fmt(r.df,1)} Hz</span><span>矩形窗主瓣半宽 ${fmt(r.firstNullOffset,1)} Hz</span><span>图中最大频点 ${fmt(r.peak.hz,1)} Hz / ${fmt(r.peak.amp,3)} V peak</span>`;
      }
      chart.innerHTML=svg(r,env.checked);
    }
    buttons.forEach(b=>b.addEventListener('click',()=>{id=b.dataset.fftMode;draw(true);}));
    env.addEventListener('change',()=>draw(false));
    draw(true);
  }
  return {fs,f0,modes,source,amplitude,compute,mount};
});
