(function () {
'use strict';
const TURN=360, COUNT=4096, LIMIT=8;
const wrap=a=>((a%TURN)+TURN)%TURN;
function estimate(samples, n, maxGap=.0015, maxRpm=6000) {
  if(!Number.isInteger(n)||n<1||!(maxGap>0)||!(maxRpm>0)) throw new RangeError('invalid speed estimator parameters');
  if(maxGap*maxRpm*6>=180-TURN/COUNT) throw new RangeError('ambiguous angle step bound');
  return samples.map((end,i)=>{
    if(i<n) return null;
    let delta=0;
    for(let j=i-n+1;j<=i;j++){
      const a=samples[j-1],b=samples[j],dt=b.t-a.t;
      if(!a.valid||!b.valid||!(dt>0&&dt<=maxGap)||!Number.isFinite(a.theta)||!Number.isFinite(b.theta)) return null;
      const step=wrap(b.theta-a.theta+180)-180;
      if(Math.abs(step)>maxRpm*6*dt+TURN/COUNT+1e-9) return null;
      delta+=step;
    }
    const start=samples[i-n],dt=end.t-start.t;
    return {rpm:delta/(6*dt),delta,dt,start:start.t,mid:(end.t+start.t)/2};
  });
}
function generate() {
  let t=0;
  const intervals=[.00080,.00115,.00125,.00085,.00095];
  return Array.from({length:75},(_,i)=>{
    if(i) t+=intervals[(i-1)%intervals.length];
    const x=t-.03;
    const turns=.8*x-(x>0?0.8*Math.min(x,.018)**2/.018+1.6*Math.max(0,x-.018):0);
    const rpm=x<=0?48:x>=.018?-48:48-96*x/.018;
    return {t,theta:wrap(Math.round((359+360*turns)*COUNT/TURN)*TURN/COUNT),rpm,valid:true};
  });
}
if(typeof module!=='undefined') module.exports={estimate,generate,LIMIT};
if(typeof document==='undefined') return;
for(const host of document.querySelectorAll('[data-speed-window-inline]')){
  const data=generate(), short=estimate(data,1), long=estimate(data,LIMIT);
  host.classList.add('speed-window-native');
  host.innerHTML=`<div class="speed-probes" role="group" aria-label="选择对比时刻"><button type="button" data-probe="28">恒速段</button><button type="button" data-probe="40">反转后</button></div>
  <label>采样游标 <input type="range" min="8" max="74" value="28"></label>
  <svg viewBox="0 0 440 229" role="img" aria-label="有符号机械转速随时间变化；虚线为零速，竖线标窗末，图底两道横线标出取样窗口">
    <path class="speed-grid" d="M50 22V153H417M50 88H417"/>
    <g class="speed-axis"><text x="6" y="19">rpm</text><text x="12" y="39">+60</text><text x="25" y="92">0</text><text x="14" y="145">−60</text><text x="49" y="172">0</text><text x="187" y="172">30</text><text x="334" y="172">60</text><text x="412" y="219" text-anchor="end">时间 / ms</text></g>
    <path class="speed-truth"/><path class="speed-short"/><path class="speed-long"/><line class="speed-cursor" y1="22" y2="153"/>
    <text class="speed-axis" x="5" y="190">1 段</text><path class="speed-span-short"/>
    <text class="speed-axis" x="5" y="208">8 段</text><path class="speed-span-long"/>
  </svg><p class="speed-legend"><span>黑实线：合成真值</span><span>橙点线：1 段</span><span>蓝虚线：8 段</span></p>
  <output aria-live="polite"></output>
  <p><small>12 位机械角量化；采样间隔 0.80–1.25 ms。线画在估计可用的末时刻，不向前移动以掩盖延迟。横轴为相对时间。例中真值已知，实际记录需要独立速度基准。</small></p>`;
  const q=s=>host.querySelector(s), input=q('input'), x=t=>50+4890*t, y=v=>88-.875*v;
  const plot=(selector,series)=>q(selector).setAttribute('d',series.map((row,i)=>row?`${i&&series[i-1]?'L':'M'}${x(data[i].t).toFixed(2)},${y(row.rpm).toFixed(2)}`:'').join(' '));
  plot('.speed-truth',data);plot('.speed-short',short);plot('.speed-long',long);
  function draw(i){
    const pos=x(data[i].t), a=short[i], b=long[i];
    for(const key of ['x1','x2']) q('.speed-cursor').setAttribute(key,pos);
    function span(row, y) {
      return `M${x(row.start)} ${y-4}v8m0-4H${pos}m0-4v8`;
    }
    q('.speed-span-short').setAttribute('d',span(a,186));
    q('.speed-span-long').setAttribute('d',span(b,204));
    input.setAttribute('aria-valuetext',`${(data[i].t*1000).toFixed(2)} 毫秒`);
    q('output').textContent=`${(data[i].t*1000).toFixed(2)} ms：真值 ${data[i].rpm.toFixed(1)} rpm；1 段 ${a.rpm.toFixed(1)} rpm（起于 ${(a.start*1000).toFixed(2)} ms，跨度 ${(a.dt*1000).toFixed(2)} ms）；8 段 ${b.rpm.toFixed(1)} rpm（起于 ${(b.start*1000).toFixed(2)} ms，跨度 ${(b.dt*1000).toFixed(2)} ms）。`;
  }
  input.addEventListener('input',()=>draw(+input.value));
  for(const b of host.querySelectorAll('[data-probe]')) b.addEventListener('click',()=>{input.value=b.dataset.probe;draw(+input.value);});
  draw(+input.value);
}
})();
