/* Offline math instruments. No hardware access, network calls or dependencies. */
(function(){
'use strict';
const TAU=2*Math.PI;
const math={
 delayDegrees:(rpm,pairs,microseconds)=>rpm/60*pairs*360*microseconds/1e6,
 displayAngle:deg=>{const wrapped=(deg%360+360)%360;return ((Math.round(wrapped*10)%3600)/10).toFixed(1);},
 park:(alpha,beta,degrees)=>{const a=degrees*Math.PI/180;return {d:alpha*Math.cos(a)+beta*Math.sin(a),q:-alpha*Math.sin(a)+beta*Math.cos(a)};},
 torque:(id,iq)=>1.5*4*(.08+(.0005-.0008)*id)*iq
};
if(typeof module!=='undefined'&&module.exports)module.exports=math;
if(typeof document==='undefined')return;
let serial=0;
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const line=(x1,y1,x2,y2,color,extra='')=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" ${extra}/>`;
const label=(x,y,text,color='#a9bed1',extra='')=>`<text x="${x}" y="${y}" fill="${color}" ${extra}>${text}</text>`;
const point=(angle,r,cx=240,cy=153)=>[cx+r*Math.cos(angle),cy-r*Math.sin(angle)];
const radial=(angle,r,color,extra='')=>line(240,153,...point(angle,r),color,extra);
const arc=(a,b,r)=>{const p=point(a,r),q=point(b,r);return `M${p[0]},${p[1]} A${r},${r} 0 ${Math.abs(b-a)>Math.PI?1:0} ${b>a?0:1} ${q[0]},${q[1]}`;};
function slider(id,key,title,min,max,step,value,unit){return `<label class="math-slider" for="${id}-${key}"><span>${title}<output data-output="${key}"></output></span><input id="${id}-${key}" data-input="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${title}（${unit}）"></label>`;}
document.querySelectorAll('[data-math-lab]').forEach(host=>{
 const mode=host.dataset.mathLab,body=host.querySelector('[data-live-body]');
 if(!body||!['angle-delay','foc','motor-model'].includes(mode))return;
 const id='math-lab-'+(++serial);
 let controls='',note='',caption='';
 if(mode==='angle-delay'){
  controls=slider(id,'speed','机械转速',-6000,6000,50,1500,'rpm')+slider(id,'delay','预测间隔',0,200,1,100,'µs')+slider(id,'pairs','极对数',1,8,1,4,'对');
  note='匀速假设：Δθₑ = n / 60 × p × 360° × Δt。预测角 = 采样时电角度 + Δθₑ（模 360°）。不包含加速度、估计误差或采样时间戳偏差。';
  caption='青色为采样时电角度，珊瑚色为预测角；短弧表示带符号的预测增量。';
 }else if(mode==='foc'){
  controls=slider(id,'angle','坐标系电角度',0,360,1,30,'°');
  note='固定电流矢量：iα = 8.660 A，iβ = 5.000 A。Park 约定：id = iα cosθ + iβ sinθ；iq = −iα sinθ + iβ cosθ。q 轴比 d 轴逆时针超前 90°。';
  caption='金色电流固定在 30°。转动青色坐标轴，粉色和绿色的线段分别给出 d、q 轴上的投影。沿虚线可以把两个分量加回同一支电流。';
 }else{
  controls=slider(id,'id','d 轴电流',-30,15,1,-10,'A')+slider(id,'iq','q 轴电流',-30,30,1,15,'A');
  note='示例 IPMSM：p = 4，ψf = 0.08 Wb，Ld = 0.5 mH，Lq = 0.8 mH。Te = 1.5p[ψf + (Ld − Lq)id]iq。采用幅值不变 dq / 相电流峰值约定。';
  caption='曲线为固定 id 下的转矩与 iq 关系；实心点为当前工作点。未考虑饱和、电流限值、电压约束与损耗。';
 }
 body.innerHTML=`<div class="math-instrument"><div class="math-viewport"><svg viewBox="0 0 520 305" role="img" aria-labelledby="${id}-title ${id}-desc"><title id="${id}-title">${mode==='foc'?'旋转坐标系投影':mode==='angle-delay'?'电角度预测':'dq 电流与电磁转矩'}</title><desc id="${id}-desc">${caption}</desc><g data-scene></g></svg><p class="math-caption">${caption}</p></div><div class="math-controls">${controls}<div class="math-transport"><button type="button" data-play aria-pressed="false">播放演示</button><button type="button" data-reset>复位</button></div><p class="math-motion-note">${mode==='angle-delay'?'旋转动画慢放 50 倍；角度增量按真实参数计算。':mode==='foc'?'动画以 30°/s 扫描坐标系角度，不代表电机动态。':'动画缓慢扫描 iq，不是电流环或转速动态仿真。'}${reduced?' 已尊重减少动态效果偏好；仅手动启动。':''}</p></div></div><div class="math-readouts" data-readouts></div><p class="math-formula">${note}</p><p class="math-boundary">离线数学示意 · 不连接控制器 · 滑块可用方向键调整</p>`;
 const scene=body.querySelector('[data-scene]'),readouts=body.querySelector('[data-readouts]'),playButton=body.querySelector('[data-play]');
 const inputs=Array.from(body.querySelectorAll('[data-input]'));
 const defaults=inputs.map(el=>el.value);
 let running=false,last=0,raf=0,phase=0,sweep=0,animationAngle=30;
 const values=()=>Object.fromEntries(inputs.map(el=>[el.dataset.input,Number(el.value)]));
 function metric(name,val,unit){return `<div><span>${name}</span><strong>${val}<small> ${unit}</small></strong></div>`;}
 function draw(){
  const v=values();
  inputs.forEach(el=>{let unit=el.dataset.input==='speed'?' rpm':el.dataset.input==='delay'?' µs':el.dataset.input==='pairs'?' 对':el.dataset.input==='angle'?'°':' A';body.querySelector(`[data-output="${el.dataset.input}"]`).textContent=Number(el.value).toFixed(0)+unit;});
  let svg='';
  if(mode!=='motor-model'){
   svg='<circle cx="240" cy="153" r="112" fill="none" stroke="#2c415c"/><circle cx="240" cy="153" r="56" fill="none" stroke="#1c3049" stroke-dasharray="3 5"/>';
   svg+=line(91,153,397,153,'#3b506a')+line(240,287,240,17,'#3b506a')+label(402,158,'α')+label(247,23,'β')+label(249,170,'0');
  }
  if(mode==='angle-delay'){
   const delta=math.delayDegrees(v.speed,v.pairs,v.delay),a=phase,b=phase+delta*Math.PI/180;
   svg+=radial(a,112,'#77ead0','stroke-width="3"')+radial(b,112,'#ffad89','stroke-width="3"')+`<path d="${arc(a,b,75)}" fill="none" stroke="#ffad89" stroke-width="3"/>`;
   const pa=point(a,112),pb=point(b,112);
   svg+=`<circle cx="${pa[0]}" cy="${pa[1]}" r="4" fill="#77ead0"/><circle cx="${pb[0]}" cy="${pb[1]}" r="4" fill="#ffad89"/>`+label(18,24,'电角度 / °')+label(352,277,'Δθₑ = '+delta.toFixed(2)+'°','#ffad89');
   readouts.innerHTML=metric('电转速等效频率',(v.speed*v.pairs/60).toFixed(1),'Hz')+metric('预测增量',delta.toFixed(2),'°')+metric('预测角',math.displayAngle(b*180/Math.PI),'°');
  }else if(mode==='foc'){
   const a=v.angle*Math.PI/180,dq=math.park(5*Math.sqrt(3),5,v.angle),scale=10;
   const end=[240+5*Math.sqrt(3)*scale,103],dp=point(a,dq.d*scale),qp=point(a+Math.PI/2,dq.q*scale);
   svg+=radial(a,128,'#58d6e2','stroke-width="2"')+radial(a+Math.PI/2,128,'#58d6e2','stroke-width="2"');
   const dLabel=point(a,143),qLabel=point(a+Math.PI/2,143);
   svg+=label(...dLabel,'d','#9feff4')+label(...qLabel,'q','#9feff4');
   svg+=line(...dp,...end,'#9be3ab','stroke-dasharray="4 4"')+line(...qp,...end,'#f0aee0','stroke-dasharray="4 4"');
   svg+=line(240,153,...dp,'#f0aee0','stroke-width="6"')+line(240,153,...qp,'#9be3ab','stroke-width="6"');
   svg+=line(240,153,...end,'#ffd184','stroke-width="2.5"')+`<circle cx="${end[0]}" cy="${end[1]}" r="4" fill="#ffd184"/>`+label(353,97,'i = 10 A','#ffd184')+label(18,24,'坐标投影 / A');
   const amps=value=>(Math.abs(value)<0.0005?0:value).toFixed(3);
   readouts.innerHTML=metric('d 轴投影',amps(dq.d),'A')+metric('q 轴投影',amps(dq.q),'A')+metric('电流幅值',Math.hypot(dq.d,dq.q).toFixed(3),'A');
  }else{
   const x=q=>260+q*6,y=t=>151-t*5.5;
   for(let q=-30;q<=30;q+=10)svg+=line(x(q),30,x(q),267,'#20374e')+label(x(q),286,String(q),'#9fb4c8','text-anchor="middle"');
   for(let t=-20;t<=20;t+=10)svg+=line(68,y(t),452,y(t),'#20374e')+label(58,y(t)+4,String(t),'#9fb4c8','text-anchor="end"');
   svg+=line(68,y(0),452,y(0),'#56677c')+line(x(0),30,x(0),267,'#56677c');
   svg+=line(x(-30),y(math.torque(v.id,-30)),x(30),y(math.torque(v.id,30)),'#77ead0','stroke-width="3"');
   const te=math.torque(v.id,v.iq);
   svg+=line(x(v.iq),y(0),x(v.iq),y(te),'#ffad89','stroke-dasharray="4 4"')+`<circle cx="${x(v.iq)}" cy="${y(te)}" r="6" fill="#ffad89"/>`+label(18,20,'Te / N·m')+label(463,286,'iq / A')+label(330,22,'固定 id = '+v.id+' A','#77ead0');
   readouts.innerHTML=metric('永磁转矩',(1.5*4*.08*v.iq).toFixed(2),'N·m')+metric('磁阻转矩',(1.5*4*(.0005-.0008)*v.id*v.iq).toFixed(2),'N·m')+metric('总电磁转矩',te.toFixed(2),'N·m');
  }
  scene.innerHTML=svg;
 }
 function stop(){running=false;last=0;cancelAnimationFrame(raf);playButton.textContent='播放演示';playButton.setAttribute('aria-pressed','false');}
 function frame(now){if(!running)return;const dt=last?Math.min((now-last)/1000,.08):0;last=now;const v=values();if(mode==='angle-delay')phase=(phase+dt*v.speed/60*v.pairs*TAU/50)%TAU;else if(mode==='foc'){animationAngle=(animationAngle+dt*30)%360;inputs[0].value=animationAngle;}else {sweep+=dt*.55;inputs[1].value=30*Math.sin(sweep);}draw();raf=requestAnimationFrame(frame);}
 playButton.addEventListener('click',()=>{if(running){stop();return;}running=true;last=0;if(mode==='motor-model')sweep=Math.asin(Number(inputs[1].value)/30);if(mode==='foc')animationAngle=Number(inputs[0].value);playButton.textContent='暂停演示';playButton.setAttribute('aria-pressed','true');raf=requestAnimationFrame(frame);});
 body.querySelector('[data-reset]').addEventListener('click',()=>{stop();phase=0;sweep=0;inputs.forEach((el,i)=>el.value=defaults[i]);draw();});
 inputs.forEach(el=>el.addEventListener('input',()=>{stop();draw();}));
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
 draw();
});
})();
