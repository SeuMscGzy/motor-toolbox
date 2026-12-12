(function(){
  'use strict';
  const bench = document.getElementById('learning-tick');
  if (!bench) return;
  const get = (s) => bench.querySelector(s);
  const set = (id,text) => {get('#tick-study-'+id).textContent=text;};
  const steps = Array.from(bench.querySelectorAll('[data-tick-study-step]'));
  const panes = Array.from(bench.querySelectorAll('[data-tick-study-pane]'));
  const state = {step:0};
  const fixed = (x,n=2) => (Math.abs(x)<0.5*10**(-n)?0:x).toFixed(n);
  const triplet = (values,n) => values.map(x=>fixed(x,n)).join(' / ');
  function render(){
    const stale = get('#tick-study-stale').checked;
    const invalid = get('#tick-study-invalid').checked;
    const late = get('#tick-study-late').checked;
    const codes = [2304,1920,1920];
    const amps = codes.map(k=>(k-2048)*.01);
    const alpha = (2*amps[0]-amps[1]-amps[2])/3;
    const beta = (amps[1]-amps[2])/Math.sqrt(3);
    const angle = stale ? 75 : 90;
    const theta = angle*Math.PI/180;
    const c=Math.cos(theta); const s=Math.sin(theta);
    const d = alpha*c+beta*s; const q = -alpha*s+beta*c;
    const vq = 2*(0-q);
    const va = -vq*s; const vb = vq*c;
    const phase = [va,-va/2+Math.sqrt(3)*vb/2,-va/2-Math.sqrt(3)*vb/2];
    const shift = -(Math.min(...phase)+Math.max(...phase))/2;
    const duties = phase.map(v=>0.5+(v+shift)/48);
    const counts = duties.map(v=>Math.round(2500*(1-v)));
    const write = late ? 52 : 45;
    set('codes',triplet(codes,0)+' counts');
    set('amps',invalid?'作废；原码只留档':triplet(amps,2)+' A');
    set('angle',angle+'° 电角');
    set('write',invalid?'未提交':write+' μs 相对本周期 ZERO');
    set('park',invalid?'跳过运算':fixed(d)+' / '+fixed(q)+' A');
    set('voltage',invalid?'无新命令':fixed(vq)+' V');
    set('duty',invalid?'无新占空比':triplet(duties.map(x=>x*100),1)+' %');
    set('cmp',invalid?'无新影子值':triplet(counts,0)+' counts');
    set('target',invalid?'无新装载':late?'100 μs（错过 50 μs）':'50 μs');
    const why=invalid?'本拍样本无效，演示不提交新比较值；不是说实机一定保持或安全停机。':
      (stale?'旧角让本应为零的 d 轴出现分量，vq 也随之改变。':'同拍角下 d 轴约为 0 A。')+
      (late?' 写入发生在 50 μs 之后，该次 ZERO 不能装入新值。':' 写入早于 50 μs，按本模型在该次 ZERO 装载。');
    set('status',why);
    steps.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===state.step)));
    panes.forEach((pane,i)=>pane.hidden=i!==state.step);
    const markerNames=['sample','angle-marker','calc-marker','load-marker'];
    markerNames.forEach((key,i)=>{
      const marker=get('#tick-study-'+key); marker.classList.toggle('is-current',i===state.step);
    });
    const wMarker=get('#tick-study-write-marker');
    wMarker.classList.toggle('is-current',state.step===3);
    const lMarker=get('#tick-study-load-marker');
    wMarker.style.setProperty('--tick-x', (write)+'%');
    lMarker.style.setProperty('--tick-x', (late?100:50)+'%');
    get('#tick-study-calc-marker').hidden=invalid;
    wMarker.hidden=lMarker.hidden=invalid;
  }
  steps.forEach((button,i)=>button.addEventListener('click',()=>{state.step=i;render();}));
  bench.querySelectorAll('input').forEach(input=>input.addEventListener('change',render));
  render();
  bench.querySelector('[data-tick-study-ui]').hidden=false;
})();
