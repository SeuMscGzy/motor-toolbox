/* Teaching fixture: synthetic independent channels, replayed by the existing offline FFT core. */
(function(root,factory){
  const common=typeof module==='object'&&module.exports;
  const api=factory(common?require('../analysis/record-spectrum-core.js'):root.RecordSpectrum);
  if(common){module.exports=api;return;}
  if(root.document)root.addEventListener('DOMContentLoaded',()=>api.mount(root.document),{once:true});
})(globalThis,function(fft){
  'use strict';
  const configs=Object.freeze({
    base:{rpm:3000,fs:4096,dead:.24,drive:true},
    speed:{rpm:2400,fs:4096,dead:.24,drive:true},
    capture:{rpm:3000,fs:8192,dead:.24,drive:true},
    comp:{rpm:3000,fs:4096,dead:.06,drive:true},
    drag:{rpm:3000,fs:4096,dead:0,drive:false}
  });
  const N=4096,Tau=2*Math.PI,source=5296,p=4,slots=24,poles=2*p;
  let m=slots,n=poles;while(n){[m,n]=[n,m%n];}const cogOrder=slots*poles/m;
  const names={base:'基线',speed:'只改转速',capture:'只改记录采样率',comp:'只启用补偿',drag:'断驱拖动'};
  function alias(f,fs){
    const r=((f%fs)+fs)%fs;
    return Math.min(r,fs-r);
  }
  function setup(key){
    if(!Object.hasOwn(configs,key))throw new Error('未知试验');
    const c=configs[key], fm=c.rpm/60, fe=p*fm;
    return {...c,fm,fe,sw:source,e6:6*fe,cog:cogOrder*fm,alias:alias(source,c.fs)};
  }
  const sine=(a,f,t,phase)=>a*Math.sin(Tau*f*t+phase);
  function record(key){
    const o=setup(key);
    const rows=Array.from({length:N},(_,i)=>{
      const t=i/o.fs;
      // Do not sample an already aliased surrogate; generate the 5296-Hz analog component
      // and let sampling fold it without changing the motor-control rate.
      const dragTorque=sine(.18,o.cog,t,.4)+sine(.045,o.fm,t,-.5);
      if(!o.drive)return [t,dragTorque];
      const current=sine(o.dead,o.e6,t,0)+sine(.14,o.e6,t,.75)+sine(.11,o.sw,t,2.6);
      const torque=dragTorque+sine(.07,o.e6,t,-.9);
      return [t,current,torque];
    });
    return {config:o,rows,names:o.drive?['dq 残余电流 [A]','轴端转矩波动 [N·m]']:['拖动转矩波动 [N·m]']};
  }
  function compute(key){
    const r=record(key);
    if(!fft)throw Error('未找到离线 FFT 组件');
    const spectra=r.names.map((_,i)=>fft.calculate(r.rows,i,0,N,'rect',true));
    return {...r,spectra};
  }
  function csv(key){
    const {rows,names}=record(key);
    return ['time_s,'+names.join(','),...rows.map(row=>row.map((x,i)=>i===0?String(x):x.toFixed(9)).join(','))].join('\n');
  }
  function mount(doc){
    const section=doc.getElementById('hh-evidence');
    if(!section||!fft)return;
    const q=(id)=>doc.getElementById('he-'+id);
    const buttons=Array.from(section.querySelectorAll('[data-he-case]'));
    const fmt=(v,d=2)=>Number(v.toFixed(d)).toLocaleString('zh-CN',{maximumFractionDigits:d});
    const title=(a)=>a.split(' [')[0];
    const unit=(a)=>a.match(/\[(.+)\]/)[1];
    const activeText={
      base:'基线中，dq 的真实 6× 和载波混叠同是 1,200 Hz；齿槽预测也是 1,200 Hz，但这里看的是另一测量通道（转矩）。不能拿一条线的幅值当作三个独立证据。',
      speed:'真实 dq 6× 与齿槽都移到 960 Hz，无法靠变速互相分开。采集时钟、假设载波都不变，混叠留在 1,200 Hz；同一电流通道的原重合峰分开。',
      capture:'只提高独立记录器采样率，保持真实转速和逆变器载波不变。混叠移到 2,896 Hz；电气 6× 与齿槽依旧 1,200 Hz。新采样仍不足以直接看见 5,296 Hz。',
      comp:'只降低模拟死区通道的幅值。本例 dq 的 1,200 Hz 从约 0.291 A 降至 0.167 A，并未清零；反电势路径及混叠仍存在，同频项按相位叠加，不能用两个幅值直接相减来估计真死区。',
      drag:'模型中驱动侧电流不再记录；对照断驱拖动的轴端转矩仍有 1,200 Hz。若实机复现，还要核对于机械角是否重复和测试夹具本底，才支持齿槽假设。'
    };
    let current='base';
    function render(key){
      const {config:o,spectra,names:series}=compute(key);current=key;
      for(const btn of buttons)btn.setAttribute('aria-pressed',String(btn.dataset.heCase===key));
      q('current').textContent=names[key];
      q('state').textContent=`${fmt(o.rpm,0)} rpm · 记录采样 ${fmt(o.fs,0)} Hz · 矩形窗 ${N} 点 · Δf = ${fmt(o.fs/N)} Hz`;
      q('prediction').innerHTML=[
        ['电气 6×',o.drive?fmt(o.e6)+' Hz':'驱动侧通道未记录'],
        ['齿槽基阶',fmt(o.cog)+' Hz（转矩）'],
        ['载波折叠',o.drive?fmt(o.alias)+' Hz':'驱动未运行']
      ].map(([name,row])=>`<div><small>${name}</small><strong>${row}</strong></div>`).join('');
      const maxF=3200;
      const colors=['#08717b','#744b9d'];
      function buildChart(){
        const left=73,right=563, spans=[0,800,1600,2400,3200], x=(f)=>left+(right-left)*f/maxF;
        let out='<title id="he-svg-title">本次合成记录的计算单边幅值谱</title>';
        const text=(xp,yp,value,css='')=>`<text x="${xp}" y="${yp}" ${css}>${value}</text>`;
        const line=(x1,y1,x2,y2,cls)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}"/>`;
        for(let i=0;i<2;i++){
          const top=26+i*115,bottom=top+74;
          const ix=o.drive?i:i-1, data=ix>=0?spectra[ix]:null, name=series[ix];
          if(!data){
            out+=text(left,top+29,'dq 电流：断驱，不造一个零电流通道','class="he-muted"');
            continue;
          }
          const scale=i===0?.52:.32;
          const visibleMax=Math.min(maxF,o.fs/2);
          out+=text(left,top-7,title(name)+' · '+unit(name),'class="he-chart-label"');
          out+=line(left,top,left,bottom,'he-line')+line(left,bottom,x(visibleMax),bottom,'he-line');
          for (const f of spans) if(f<=visibleMax) {out+=line(x(f),top,x(f),bottom,'he-grid');out+=text(x(f),bottom+17,fmt(f),'class="he-tick" text-anchor="middle"');}
          out+=text(left-8,top+4,fmt(scale),'text-anchor="end" class="he-tick"')+text(left-8,bottom+3,'0','text-anchor="end" class="he-tick"');
          if(visibleMax<maxF)out+=`<rect x="${x(visibleMax)}" y="${top}" width="${right-x(visibleMax)}" height="74" fill="#e9eff6"/>`+text((x(visibleMax)+right)/2,top+40,'超奈奎斯特','class="he-muted" text-anchor="middle"');
          for(const peak of data.peaks){
            if(peak.frequency>visibleMax+1e-8 || peak.amplitude<1e-6)continue;
            const xp=x(peak.frequency),yp=bottom-74*Math.min(1,peak.amplitude/scale);
            out+=`<path d="M${xp} ${bottom}V${yp}" fill="none" stroke="${colors[i]}" stroke-width="3" vector-effect="non-scaling-stroke"><title>${fmt(peak.frequency)} Hz · ${fmt(peak.amplitude,3)} ${unit(name)}</title></path>`;
            const labelNearLeft=peak.frequency<125, labelNearRight=peak.frequency>2800;
            out+=text(xp+(labelNearLeft?6:(labelNearRight?-6:0)),Math.max(top+13,yp-6),fmt(peak.frequency),`class="he-peak-label" text-anchor="${labelNearLeft?'start':(labelNearRight?'end':'middle')}"`);
          }
        }
        return out+text(573,235,'Hz','class="he-tick"');
      }
      q('plot').innerHTML=buildChart();
      q('observed').innerHTML=spectra.map((data,i)=>`<li><strong>${title(series[i])}</strong>：${data.peaks.filter(k=>k.amplitude>1e-6).map(k=>fmt(k.frequency)+' Hz / '+fmt(k.amplitude,3)+' '+unit(series[i])).join('；')}</li>`).join('');
      q('result').textContent=activeText[key];
    }
    buttons.forEach(btn=>btn.addEventListener('click',()=>render(btn.dataset.heCase)));
    q('export').addEventListener('click',()=>{
      const b=new Blob([csv(current)],{type:'text/csv;charset=utf-8'}), url=URL.createObjectURL(b);
      const a=doc.createElement('a');a.href=url;a.download='toolbox-harmonic-collision-'+current+'.csv';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
    });
    render('base');
  }
  return {configs,alias,setup,record,compute,csv,mount};
});
