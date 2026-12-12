'use strict';
function compareAtZero(offset){
  if(!Number.isFinite(offset))throw new RangeError("finite write offset required");
  return offset<0?52:offset>0?32:null;
}
if(typeof module!=='undefined')module.exports={compareAtZero};
if(typeof document!=='undefined')for(const host of document.querySelectorAll('[data-pwm-timing-inline]')){
  host.className='weave-mechanism';
  host.innerHTML=`<label>写入完成相对本次 ZERO 的时差 Δt（µs）<input type="range" min="-6" max="6" step="1" value="-3"></label>
  <svg viewBox="0 0 430 142" role="img" aria-label="影子比较值及活动比较值与 ZERO 装载时间轴">
  <path class="mech-wire" d="M106 113h304M254 19v97"/><path class="mech-accent" data-shadow/><path class="mech-path" data-active/>
  <text x="16" y="55">Shadow</text><text x="16" y="97">Active</text><text x="236" y="133">ZERO</text><text x="350" y="133">之后 →</text>
  <text x="218" y="14" data-pwm-label>本次装载</text></svg><p><output aria-live="polite"></output></p>
  <p><small>理想事件模型：Δt=t写完−tZERO，只按先后判断（未设置 2 µs 保护线）。假设影子模式开启、只在 ZERO 装载且写入已对外设可见，无其他写入。旧值 32、新值 52 均为比较计数，不是占空比。本次错过后需等后续合格装载，图未给出周期，不能求等待时间。建立时间、同拍先后、装载冻结及 PWM 输出动作须查目标芯片配置。</small></p>`;
  const input=host.querySelector('input'), draw=()=>{
    const offset=+input.value, write=254+offset*22, active=compareAtZero(offset);
    host.querySelector('[data-shadow]').setAttribute('d',`M106 56H${write}V38H410`);
    host.querySelector('[data-active]').setAttribute('d',active===52?'M106 99H254V81H410':active===32?'M106 99H410':'M106 99H254');
    host.querySelector('output').textContent=`写入时差 ${offset} µs · 本次装载后有效比较值：${active===null?'同拍，待查配置与硬件时序':active+' 计数'}`;
  };
  input.addEventListener('input',draw);draw();
}
