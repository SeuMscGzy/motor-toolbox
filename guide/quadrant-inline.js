(function (root) {
  'use strict';
  function read(n, torque) {
    if (!Number.isFinite(n) || !Number.isFinite(torque)) return null;
    const omega = n * (2 * Math.PI / 60);
    const watts = omega * torque;
    return {omega, watts: watts === 0 ? 0 : watts, quadrant: n === 0 || torque === 0 ? null :
      (n > 0 ? (torque > 0 ? 'I' : 'IV') : (torque > 0 ? 'II' : 'III'))};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {read};
  if (!root.document) return;
  const cases = [[1200,1.5],[1200,-1.5],[-1200,-1.5],[-1200,1.5],[0,1.5]];
  function mount(el) {
    el.innerHTML = '<div class="q-case"><div class="q-controls" role="group" aria-label="切换机械轴功率工况"></div>'+
      '<svg viewBox="0 0 360 190" role="img" aria-label="四象限：横轴为转速，纵轴为转矩；当前点随工况切换。">'+
      '<path class="q-axis" d="M34 94H326m-7-5 7 5-7 5 M180 164V26m-5 7 5-7 5 7"/><path class="q-grid" d="M69 46H291M69 141H291M69 46V141M291 46V141"/>'+
      '<text x="299" y="115">n</text><text x="190" y="25">T</text><text x="85" y="38">II · 制动</text><text x="217" y="38">I · 电动</text><text x="83" y="161">III · 电动</text><text x="215" y="161">IV · 制动</text>'+
      '<circle class="q-dot" r="6" cx="0" cy="0"/></svg><div class="q-result" aria-live="polite" aria-atomic="true"></div>'+
      '<p class="q-limit">横轴 n（rpm），纵轴 T（N·m）。每次切换是独立的工作点，不是时间序列。负机械功率只确定能量从轴进电机，直流端要另查。</p></div>';
    const group=el.querySelector('.q-controls'), dot=el.querySelector('.q-dot'), output=el.querySelector('.q-result');
    const show = (i) => {
      const [n,T]=cases[i], {omega,watts,quadrant}=read(n,T);
      Array.from(group.children).forEach((b,j)=>b.setAttribute('aria-pressed',i===j?'true':'false'));
      dot.setAttribute('cx',String(180+n/1200*111)); dot.setAttribute('cy',String(94-T/1.5*47.5));
      output.textContent=(quadrant?'象限 '+quadrant:'位于轴线，不属于四个开象限')+'：'+omega.toFixed(2)+' rad/s × '+T.toFixed(2)+' N·m = '+watts.toFixed(2)+' W（'+(watts>0?'轴侧输出':watts<0?'轴侧输入':'轴侧功率为零')+'）';
    };
    ['正转 · 正转矩','正转 · 负转矩','反转 · 负转矩','反转 · 正转矩','静止 · 正转矩'].forEach((t,i)=>{
      const button=root.document.createElement('button'); button.type='button'; button.textContent=t; button.addEventListener('click',()=>show(i)); group.appendChild(button);
    });
    show(0);
  }
  root.document.querySelectorAll('[data-quadrant-inline]').forEach(mount);
})(typeof globalThis==='undefined' ? this : globalThis);
