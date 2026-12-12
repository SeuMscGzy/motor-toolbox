'use strict';
function freewheel(forward) {
  return forward
    ? {path:'M262 177V149V126V104H310H357', branch:'lower', volts:0, title:'下管二极管续流'}
    : {path:'M357 104H308H262V83V56V30', branch:'upper', volts:48, title:'上管二极管续流'};
}
if(typeof module!=='undefined')module.exports={freewheel};
if(typeof document!=='undefined')for(const host of document.querySelectorAll('[data-deadtime-inline]')){
  host.className='weave-mechanism';
  host.innerHTML=`<div class="mechanism-controls" role="group" aria-label="电流方向"><button type="button" aria-pressed="true">正电流</button><button type="button" aria-pressed="false">负电流</button></div>
  <svg class="freewheel-circuit" viewBox="0 0 412 211" role="img" aria-label="两门极固定关断时的桥臂和反并联二极管，橙色箭头表示续流方向">
  <defs><marker id="weave-diode-arrow" viewBox="0 0 10 10" markerWidth="4" markerHeight="4" refX="8" refY="5" orient="auto"><path d="M0 0 10 5 0 10z" fill="#b04511"/></marker></defs>
  <path class="mech-wire" d="M106 30H292M106 177H292M184 30V50M184 82V123m0 28v26M184 73l19-20M184 145l19-20M184 104H357"/>
  <path class="mech-wire" d="M262 30V56M250 56h24M262 83V56m0 27v43M250 126h24M262 151V126m0 25v26"/>
  <path class="diode-mark" data-branch="upper" d="M251 77h22l-11-19z"/>
  <path class="diode-mark" data-branch="lower" d="M251 147h22l-11-19z"/>
  <circle cx="184" cy="50" r="2" fill="#6d899a"/><circle cx="184" cy="123" r="2" fill="#6d899a"/>
  <circle cx="262" cy="104" r="3.8" fill="#064f68"/>
  <text x="17" y="35">+48 V</text><text x="17" y="182">0 V</text><text x="72" y="68">上管关断</text><text x="72" y="148">下管关断</text>
  <text x="309" y="88">相节点</text><text x="309" y="129">负载端</text><path class="mech-path freewheel-flow" data-diode marker-end="url(#weave-diode-arrow)"/></svg>
  <p><output aria-live="polite"></output></p><p><small>正方向约定为从桥臂流向负载。忽略二极管压降与寄生参数，假设电流连续且不接近零；电压是相节点对负母线，不是对电机中性点的读数。</small></p>`;
  const buttons=[...host.querySelectorAll('button')], path=host.querySelector('[data-diode]');
  const draw=i=>{
    const model=freewheel(i===0);
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    path.setAttribute('d',model.path);
    host.querySelectorAll('[data-branch]').forEach(diode=>diode.classList.toggle('is-active',diode.dataset.branch===model.branch));
    host.querySelector('output').textContent=`${model.title} · 相节点约 ${model.volts} V`;
  };
  buttons.forEach((b,i)=>b.addEventListener('click',()=>draw(i)));
  draw(0);
}
