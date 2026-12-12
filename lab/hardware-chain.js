/* Synthetic educational chain, not a circuit design or live device interface. */
(function(root){
'use strict';
const C={period:50,dt:.05,hold:.5,rs:.01,vref:3.3,bits:12,tau:.6};
const scenarios={clean:{gain:20,offset:0,spike:0},edge:{gain:20,offset:0,spike:4},clip:{gain:80,offset:0,spike:0},offset:{gain:20,offset:.12,spike:0}};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function simulate(name='clean',start=20){
 if(!scenarios[name]||!Number.isFinite(start)||start<0||start>49)throw RangeError('Invalid scenario or sample start');
 const s=scenarios[name],steps=Math.round(C.period/C.dt),rows=[];let amp=1.65;
 // Three warm-up periods establish the periodic response; final period is displayed.
 for(let k=0;k<4*steps;k++){
  const t=(k%steps)*C.dt,high=t<25,current=7+(high?-.4+.8*t/25:.4-.8*(t-25)/25);
  const since=t%25,artifact=s.spike*Math.exp(-since/1.2);
  const input=1.65+s.offset+s.gain*C.rs*(current+artifact);
  // Store v(t) before advancing with the input held over [t, t + dt).
  if(k>=3*steps)rows.push({t,high,current,input,amp:clamp(amp,0,C.vref),clipped:amp<0||amp>C.vref});
  amp=input+(amp-input)*Math.exp(-C.dt/C.tau);
 }
 const index=Math.round(start/C.dt),count=Math.round(C.hold/C.dt),window=rows.slice(index,index+count);
 const voltage=window.reduce((a,r)=>a+r.amp,0)/window.length;
 const reference=window.reduce((a,r)=>a+r.current,0)/window.length;
 const code=Math.round(clamp(voltage/C.vref,0,1)*4095);
 const reconstructed=(code*C.vref/4095-1.65)/(s.gain*C.rs);
 return {rows,start:index*C.dt,voltage,reference,code,reconstructed,error:reconstructed-reference,gain:s.gain,offset:s.offset,clipped:window.some(r=>r.clipped),clippedCount:window.filter(r=>r.clipped).length,windowCount:window.length,lsb:C.vref/4095/(s.gain*C.rs)};
}
const api={C,scenarios,simulate};if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id);let mode='clean',running=false,previous=0,position=20,frameId;
const copy={clean:'基准：无切换扰动、无额外偏置。剩余误差来自放大器动态、保持窗口与量化。',edge:'边沿扰动：每次切换叠加同极性的指数衰减扰动，幅值按等效 4 A 设置；它不是真实相电流。',clip:'量程不足：增益提高到 80 V/V，放大器输出被限制在 0–3.3 V。移动采样点不能恢复被截掉的信息。',offset:'零点偏移：放大器输出加 0.12 V，换算仍减 1.65 V。稳定的偏差不会因远离边沿而消失。'};
function render(){
 const r=simulate(mode,position),baseline=mode==='clean'?r:simulate('clean',position),svg=$('chain-chart');$('phase-out').textContent=r.start.toFixed(1)+' μs';$('chain-phase').value=r.start;
 $('scenario-note').textContent=copy[mode];$('gain-label').textContent='G = '+r.gain+' V/V';
 $('code-value').textContent=r.code;$('current-value').textContent=r.reconstructed.toFixed(3)+' A';$('error-value').textContent=(r.error>=0?'+':'')+r.error.toFixed(3)+' A';
 $('chain-status').textContent=r.clipped?'窗内 '+r.clippedCount+' / '+r.windowCount+' 个计算点削顶。不能用这个读数恢复真实电流。':'窗内 0 / '+r.windowCount+' 个计算点削顶。未削顶不等于无测量误差。';
 const extra=r.reconstructed-baseline.reconstructed;
 $('chain-baseline').textContent='同相位基准：码值 '+baseline.code+' / '+baseline.reconstructed.toFixed(3)+' A。当前换算读数减去该基准 = '+(extra>=0?'+':'')+extra.toFixed(3)+' A；这是场景之间的差，不是相对真实电流的总误差。';
 $('chain-reference').textContent='保持窗内真实电流均值 '+r.reference.toFixed(3)+' A · 放大器均值 '+r.voltage.toFixed(4)+' V · 1 LSB ≈ '+r.lsb.toFixed(4)+' A';
 const x=t=>58+t*12.8;let body='';const bands=[{top:26,height:45,label:'PWM 命令',unit:'0 / 1',max:1,min:0,key:'high',color:'#bba8ff'},{top:104,height:72,label:'真实相电流',unit:'6–8 A',max:8,min:6,key:'current',color:'#77ead0'},{top:211,height:81,label:'放大器输出',unit:'0–3.3 V',max:3.3,min:0,key:'amp',color:'#ffad89'}];
 for(const b of bands){const y=v=>b.top+b.height-(v-b.min)/(b.max-b.min)*b.height;body+=`<text x="58" y="${b.top-10}">${b.label} · ${b.unit}</text><rect x="58" y="${b.top}" width="640" height="${b.height}" fill="#102137"/>`;for(let t=0;t<=50;t+=10)body+=`<line x1="${x(t)}" x2="${x(t)}" y1="${b.top}" y2="${b.top+b.height}" stroke="#2b4057"/>`;body+=`<path d="${r.rows.map((v,i)=>{const px=x(v.t).toFixed(2),py=y(Number(v[b.key])).toFixed(2);return i?(b.key==='high'?'H'+px+'V'+py:'L'+px+','+py):'M'+px+','+py;}).join(' ')}" fill="none" stroke="${b.color}" stroke-width="2"/>`;body+=`<rect x="${x(r.start)}" y="${b.top}" width="${C.hold*12.8}" height="${b.height}" fill="#f4d782" opacity=".35"/>`;}
 for(let t=0;t<=50;t+=10)body+=`<text x="${x(t)}" y="320" text-anchor="middle">${t}</text>`;
 body+='<text x="698" y="343" text-anchor="end">周期内时间 / μs</text>';
 body+=`<circle cx="${x(r.start+.25)}" cy="${292-r.voltage/3.3*81}" r="5" fill="#f4d782"/>`;
 svg.querySelector('[data-traces]').innerHTML=body;
 document.querySelectorAll('[data-scenario]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scenario===mode)));
 document.querySelectorAll('[data-chain-case]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.chainCase===mode&&Math.abs(+b.dataset.chainAt-r.start)<1e-6)));
}
function pause(){$('chain-status').setAttribute('aria-live','polite');running=false;previous=0;cancelAnimationFrame(frameId);$('chain-play').textContent='扫描采样相位';$('chain-play').setAttribute('aria-pressed','false');}
function animate(now){if(!running)return;if(previous)position=(position+Math.min(now-previous,100)*.008)%49;previous=now;render();frameId=requestAnimationFrame(animate);}
document.querySelectorAll('[data-scenario]').forEach(b=>b.addEventListener('click',()=>{pause();mode=b.dataset.scenario;position=mode==='edge'?25.4:20;render();}));
document.querySelectorAll('[data-chain-case]').forEach(b=>b.addEventListener('click',()=>{pause();mode=b.dataset.chainCase;position=+b.dataset.chainAt;render();$('chain-latest').textContent=b.textContent+'。波形与读数更新在上方。';}));
$('chain-phase').addEventListener('input',e=>{pause();position=Number(e.target.value);render();});
$('chain-play').addEventListener('click',()=>{if(running)return pause();running=true;previous=0;$('chain-status').setAttribute('aria-live','off');$('chain-play').textContent='暂停扫描';$('chain-play').setAttribute('aria-pressed','true');frameId=requestAnimationFrame(animate);});
$('chain-reset').addEventListener('click',()=>{pause();position=20;mode='clean';render();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
// No autoplay, including for reduced-motion users. A scan is an explicit user action.
render();
})(this);
