'use strict';
function resolverSample(theta,gain,invert){
  if(!Number.isFinite(theta)||!Number.isFinite(gain)||gain<=0||typeof invert!=='boolean')throw new RangeError('finite angle, positive gain and boolean inversion required');
  const angle=theta*Math.PI/180, x=Math.cos(angle), y=gain*Math.sin(angle)*(invert?-1:1);
  const a=(Math.atan2(y,x)*180/Math.PI+360)%360;
  return {x,y,a,r:Math.hypot(x,y)};
}
if(typeof module!=='undefined')module.exports={resolverSample};
if(typeof document!=='undefined')for(const host of document.querySelectorAll('[data-resolver-inline]')){
  host.className='weave-mechanism';
  host.innerHTML=`<div class="mechanism-controls"><button type="button" aria-pressed="false">模拟 Sin 极性反接</button></div>
  <label>参考位置角（°，归一化模型）<input type="range" min="0" max="360" step="1" value="30" data-angle></label>
  <label>Sin 通道相对增益<input type="range" min="0.4" max="1.6" step="0.05" value="1" data-gain></label>
  <svg viewBox="0 0 320 205" role="img" aria-label="解调后的正弦和余弦归一化轨迹">
  <path class="mech-wire" d="M35 98H288M160 8V190"/><ellipse class="mech-accent" cx="160" cy="98" rx="55" ry="55"/>
  <path class="mech-path" data-point/><text x="288" y="92">Cos</text><text x="167" y="23">Sin</text></svg>
  <p><output aria-live="polite"></output></p><p><small>x=cos θ，y=s·g·sin θ；g 为增益，反接时 s=−1，否则 s=+1。解算角=wrap(atan2(y,x))，按 [0,360°) 回绕；幅值=sqrt(x²+y²)，无量纲。轨迹是理想解调包络，不是激励载波、电机电角或真实 RDC 跟踪输出。反接只改变 Sin 符号，不是固定加180°。</small></p>`;
  const b=host.querySelector('button'), t=host.querySelector('[data-angle]'), g=host.querySelector('[data-gain]');
  let invert=false;
  const draw=()=>{
    const s=resolverSample(+t.value,+g.value,invert);
    host.querySelector('ellipse').setAttribute('ry',String(55*+g.value));
    host.querySelector('[data-point]').setAttribute('d',`M160 98L${160+55*s.x} ${98-55*s.y}`);
    b.setAttribute('aria-pressed',String(invert));
    host.querySelector('output').textContent=`参考 ${t.value}° · Sin 增益 ${(+g.value).toFixed(2)} · 解算 ${s.a.toFixed(1)}° · 幅值 ${s.r.toFixed(2)}`;
  };
  b.addEventListener('click',()=>{invert=!invert;draw();});t.addEventListener('input',draw);g.addEventListener('input',draw);draw();
}
