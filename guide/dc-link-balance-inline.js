/* Offline teaching model: integrate fixed power segments into ideal capacitor energy. */
(function(factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else if(typeof document!=='undefined'){
    const boot=()=>document.querySelectorAll('[data-dc-link-balance-inline]').forEach(api.mount);
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
    else boot();
  }
})(function(){
  'use strict';
  const C=.002, V0=48, reference=55, duration=40, energy0=C*V0**2/2;
  const modes=Object.freeze([
    Object.freeze({id:'none',label:'无外部吸收',p:[0,0],note:'回馈在前20 ms全部进入电容，随后电压在理想模型中保持。'}),
    Object.freeze({id:'early',label:'同时吸收',p:[40,0],note:'回馈期间有40 W同时流出，电容只接收剩余20 W。'}),
    Object.freeze({id:'late',label:'延后吸收',p:[0,40],note:'前20 ms先充高，随后40 W流出；末压与同时吸收相同，但峰值更高。'}),
    Object.freeze({id:'equal',label:'回馈与吸收平衡',p:[60,0],note:'回馈与外部吸收逐段相同，母线电容净能量不变。'})
  ].map(m=>{Object.freeze(m.p);return m;}));
  const index=id=>{const m=modes.find(v=>v.id===id);if(!m)throw RangeError('Unknown case');return m;};
  function state(id,t){
    const m=index(id);
    if(!Number.isFinite(t)||t<0||t>duration)throw RangeError('Time outside model');
    const forward=60*Math.min(t,20)/1000;
    const absorbed=(m.p[0]*Math.min(t,20)+m.p[1]*Math.max(0,t-20))/1000;
    const E=forward-absorbed, V=Math.sqrt(2*(energy0+E)/C);
    const pin=t<20?60:0,pout=t<20?m.p[0]:m.p[1];
    return {forward,absorbed,E,V,pin,pout,net:pin-pout};
  }
  function metrics(id){
    const atStart=state(id,0),atSplit=state(id,20),end=state(id,duration);
    // The state is monotonic on each constant-power segment; check its boundaries.
    const [peak,peakAt]=[[atStart.V,0],[atSplit.V,20],[end.V,duration]].reduce((a,b)=>b[0]>a[0]?b:a);
    const energyThreshold=C*(reference**2-V0**2)/2;
    const crossing=atSplit.E>=energyThreshold?20*energyThreshold/atSplit.E:null;
    return {peak,peakAt,end,crossing};
  }
  const X=t=>60+t*12, Yv=v=>141-(v-46)*7.5, Yp=p=>237-p*.65;
  const d=(v,n=2)=>v.toFixed(n);
  function graph(id,t){
    const p=index(id).p;
    const voltage=Array.from({length:81},(_,i)=>`${i?'L':'M'}${X(i/2)} ${d(Yv(state(id,i/2).V))}`).join(' ');
    const step=([a,b])=>`M${X(0)} ${Yp(a)}H${X(20)}V${Yp(b)}H${X(duration)}`;
    const s=state(id,t);
    return `<svg class="dc-link-plot" viewBox="0 0 578 319" aria-hidden="true" focusable="false">
      ${[0,10,20,30,40].map(k=>`<path class="dc-link-grid" d="M${X(k)} 36V267"/><text x="${X(k)}" y="285" text-anchor="middle">${k}</text>`).join('')}
      ${[48,55,60].map(k=>`<path class="${k===55?'dc-link-ref':'dc-link-grid'}" d="M60 ${Yv(k)}H540"/><text x="52" y="${Yv(k)+4}" text-anchor="end">${k}</text>`).join('')}
      ${[-40,0,60].map(k=>`<path class="dc-link-grid" d="M60 ${Yp(k)}H540"/><text x="52" y="${Yp(k)+4}" text-anchor="end">${k}</text>`).join('')}
      <text x="60" y="23">母线电压 / V</text><text x="60" y="177">端口与净功率 / W</text>
      <path class="dc-link-voltage" d="${voltage}"/>
      <path class="dc-link-in" d="${step([60,0])}"/><path class="dc-link-out" d="${step(p)}"/><path class="dc-link-net" d="${step([60-p[0],-p[1]])}"/>
      <path class="dc-link-cursor" d="M${X(t)} 36V267"/><circle class="dc-link-dot" cx="${X(t)}" cy="${Yv(s.V)}" r="4"/>
      <text x="300" y="311" text-anchor="middle">时间 / ms</text></svg>`;
  }
  let serial=0;
  function mount(el){
    if(el.dataset.dcLinkMounted)return;
    el.dataset.dcLinkMounted='true';
    el.classList.add('dc-link-balance');
    const sliderId='dc-link-time-'+(++serial);
    el.innerHTML=`<p class="dc-link-kicker">嵌入实验 · 理想电容 · 合成记录</p>
      <h3>末端同为 52 V，为什么还要看峰值？</h3>
      <p>固定起点 48 V、电容 2 mF。逆变器在前 20 ms 向母线送入 60 W。先预测哪两组末压相同，再切换外部吸收时序，比较峰值和末压。55 V 仅为绘图参考线。</p>
      <figure class="dc-link-circuit">
        <svg viewBox="0 0 352 132" aria-hidden="true" focusable="false">
          <path class="dc-link-rails" d="M44 26H322M44 103H322M84 26V48M84 81V103M274 26V48M274 81V103"/>
          <path class="dc-link-cap" d="M177 26V57M163 57H191M163 68H191M177 68V103"/>
          <circle class="dc-link-cap-node" cx="177" cy="26" r="3"/><circle class="dc-link-cap-node" cx="177" cy="103" r="3"/>
          <rect class="dc-link-port dc-link-source" x="49" y="48" width="70" height="33" rx="5"/>
          <rect class="dc-link-port dc-link-sink" x="233" y="48" width="82" height="33" rx="5"/>
          <text x="6" y="30">DC+</text><text x="6" y="107">DC−</text>
          <text x="84" y="69" text-anchor="middle">逆变器</text>
          <text x="177" y="123" text-anchor="middle">母线电容 C</text>
          <text x="274" y="69" text-anchor="middle">外部吸收</text>
        </svg>
        <figcaption>等效示意，不是实机接线图。母线电容始终跨接 DC+ 与 DC−。切换吸收工况只改变右侧支路的功率时间表；吸收为 0 W 不等于断开电容。</figcaption>
      </figure>
      <fieldset><legend>外部吸收功率</legend><div class="dc-link-modes">${modes.map(m=>`<button type="button" data-dc-mode="${m.id}" aria-pressed="${m.id==='early'}">${m.label}</button>`).join('')}</div></fieldset>
      <label class="dc-link-time" for="${sliderId}">查看时刻（ms）<input id="${sliderId}" type="range" min="0" max="40" value="20" step="1" data-dc-time></label>
      <div class="dc-link-legend"><span>青色：母线电压</span><span>蓝色点线：回馈</span><span>橙色虚线：外部吸收</span><span>紫色实线：净功率</span></div>
      <div class="dc-link-readout" data-dc-readout aria-live="polite" role="status"></div><div class="dc-link-scroll" data-dc-chart tabindex="0" role="region" aria-label="同步电压和功率波形，窄屏可横向滚动；对应数值在上方"></div>
      <p class="dc-link-caption">窄屏可在图内横向滑动。20 ms 读切换后的功率，电容电压连续；40 ms 的功率读数取最后一段，不表示窗外的功率。若功率线重叠，以游标读数区分；不模拟开关纹波、支路响应或保护动作。</p>`;
    let id='early';
    const buttons=Array.from(el.querySelectorAll('[data-dc-mode]'));
    const slider=el.querySelector('[data-dc-time]'), read=el.querySelector('[data-dc-readout]'), chart=el.querySelector('[data-dc-chart]');
    function draw(){
      const t=Number(slider.value),s=state(id,t),m=metrics(id);
      buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.dcMode===id)));
      slider.setAttribute('aria-valuetext',`${t} ms，母线 ${d(s.V)} V`);
      read.innerHTML=`<strong>${t} ms · ${d(s.V)} V</strong> <span>回馈 / 吸收 / 净功率：${s.pin} / ${s.pout} / ${s.net} W</span>
        <span>此刻净储能变化 ${d(s.E,3)} J</span><span>首次达到峰值 ${d(m.peak)} V（${m.peakAt} ms） · 40 ms 末压 ${d(m.end.V)} V</span>
        <span>55 V 参考线：${m.crossing===null?'未达到':`约 ${d(m.crossing)} ms 首次达到`}</span><span>${index(id).note}</span>`;
      chart.innerHTML=graph(id,t);
    }
    buttons.forEach(b=>b.addEventListener('click',()=>{id=b.dataset.dcMode;draw();}));
    slider.addEventListener('input',draw);
    draw();
  }
  return {C,V0,reference,duration,modes,state,metrics,graph,mount};
});
