'use strict';
/* Pure periodic steady-state logic model. Units: microseconds, duty 0..1.
 * This is not a driver implementation and does not calculate device currents. */
const DeadtimeModel = (() => {
  const T = 50;
  function build(duty, delay) {
    if (!Number.isFinite(duty) || duty < 0 || duty > 1 || !Number.isFinite(delay) || delay < 0 || delay > T) throw new RangeError('Duty must be 0..1 and delay 0..50 microseconds.');
    let high, low;
    if (duty === 0) { high = []; low = [[0, T]]; }
    else if (duty === 1) { high = [[0, T]]; low = []; }
    else { high = delay < duty * T ? [[delay, duty * T]] : []; low = duty * T + delay < T ? [[duty * T + delay, T]] : []; }
    const commandHigh = duty > 0 ? [[0, duty * T]] : [];
    const commandLow = duty < 1 ? [[duty * T, T]] : [];
    const width = intervals => intervals.reduce((s, [a, b]) => s + b - a, 0);
    const highWidth = width(high), lowWidth = width(low);
    let overlap = 0;
    high.forEach(h => low.forEach(l => { overlap += Math.max(0, Math.min(h[1], l[1]) - Math.max(h[0], l[0])); }));
    const edges = [...new Set([0, T, ...high.flat(), ...low.flat()])].sort((a, b) => a - b);
    const on = (intervals, t) => intervals.some(([a, b]) => t >= a && t < b);
    const off = [];
    for (let i = 1; i < edges.length; i++) {
      const a = edges[i - 1], b = edges[i], mid = (a + b) / 2;
      if (!on(high, mid) && !on(low, mid)) off.push([a, b]);
    }
    return { T, duty, delay, high, low, commandHigh, commandLow, highWidth, lowWidth, overlap, off, offWidth: T - highWidth - lowWidth + overlap };
  }
  function state(intervals, time) {
    if (!Number.isFinite(time)) throw new RangeError('Time must be finite.');
    let t=time;
    if (t<0 || t>=T) {
      t=time%T;
      if(t<0)t+=T;
      // Period translation can move a fractional edge by a few ULPs.
      const eps=2*Number.EPSILON*Math.max(T,Math.abs(time));
      if(Math.abs(t-T)<=eps||Math.abs(t)<=eps)t=0;
      else {
        const edge=intervals.flat().find(x=>Math.abs(x-t)<=eps);
        if(edge!==undefined)t=edge;
      }
    }
    return intervals.some(([a, b]) => t >= a && t < b) ? 1 : 0;
  }
  function phaseModel(m, direction, V=48) {
    if(direction!==1 && direction!==-1) throw new RangeError('Direction must be +1 or -1.');
    const edges=[...new Set([0,T,...m.high.flat(),...m.low.flat(),...m.commandHigh.flat()])].sort((a,b)=>a-b);
    const poleHigh = t => state(m.high,t) || (!state(m.low,t) && direction<0) ? 1 : 0;
    const rows = edges.slice(1).map((b,i)=>{
      const a=edges[i],mid=(a+b)/2;
      return {a,b,actual:poleHigh(mid),ideal:state(m.commandHigh,mid)};
    });
    const integral=rows.reduce((sum,r)=>sum+(r.actual-r.ideal)*V*(r.b-r.a),0);
    return {rows,poleHigh,integral,delta:integral/T,V};
  }
  // Ideal bidirectional MOSFET channel when gated on, antiparallel diodes when both gates are off.
  function conduction(m, time, direction) {
    if (direction !== 1 && direction !== -1) throw new RangeError('Use a nonzero current sign.');
    const upper = state(m.high,time), lower = state(m.low,time);
    const device = upper ? 'QH' : lower ? 'QL' : direction > 0 ? 'DL' : 'DH';
    return {upper, lower, device, poleHigh: device === 'QH' || device === 'DH'};
  }
  function tests() {
    let count = 0;
    const failures = [];
    const check = (name, condition) => { count++; if (!condition) failures.push(name); };
    const zero = build(0.5, 0);
    const normal=build(.5,2);
    check('pole clamp sign independent of gate sign',phaseModel(normal,1).poleHigh(1)===0 && phaseModel(normal,-1).poleHigh(1)===1);
    check('one pulse edge in average',Math.abs(phaseModel(normal,1).delta+1.92)<1e-12 && Math.abs(phaseModel(normal,-1).delta-1.92)<1e-12);
    check('suppressed upper pulse clips lost high time',phaseModel(build(.1,8),1).integral===-240 && phaseModel(build(.1,8),-1).integral===384);
    check('reference and ideal phase voltage agree at rails',phaseModel(build(0,12),1).delta===0 && phaseModel(build(1,12),-1).delta===0);
    check('zero deadtime matches commands', zero.highWidth === 25 && zero.lowWidth === 25 && zero.offWidth === 0);
    check('0% steady state', build(0, 15).lowWidth === 50 && build(0, 15).highWidth === 0);
    check('100% steady state', build(1, 15).highWidth === 50 && build(1, 15).lowWidth === 0);
    check('narrow upper pulse suppressed', build(0.1, 8).highWidth === 0 && build(0.1, 8).lowWidth === 37);
    check('narrow lower pulse suppressed', build(0.9, 8).lowWidth === 0);
    check('equal delay and pulse width', build(0.2, 10).highWidth === 0);
    check('both pulses suppressed at full delay', build(0.5, 50).highWidth === 0 && build(0.5, 50).lowWidth === 0);
    check('switching edge is half-open', state(zero.high, 25) === 0 && state(zero.low, 25) === 1);
    check('period boundary wraps', state(zero.high, 50) === 1 && state(zero.low, 50) === 0);
    for (const d of [0.3, 2.3, 6.1]) {
      const {high,low}=build(0.5,d);
      for (const shift of [-50,0,50]) {
        check('fractional onset repeats at ' + (shift+d), state(high,shift+d)===1 && state(high,shift+d-1e-8)===0);
        check('fractional lower onset repeats at ' + (shift+25+d), state(low,shift+25+d)===1 && state(low,shift+25+d-1e-8)===0);
      }
    }
    for (let d = 0; d <= 100; d++) for (let td = 0; td <= 150; td++) {
      const m = build(d / 100, td / 10);
      const subset = m.high.every(([a, b]) => a >= 0 && b <= m.duty * T) && m.low.every(([a, b]) => a >= m.duty * T && b <= T);
      check(`D=${d}% td=${td / 10}`, m.overlap === 0 && subset && m.offWidth >= -1e-10 && Math.abs(m.highWidth + m.lowWidth + m.offWidth - T) < 1e-10);
    }
    return { count, failures, passed: failures.length === 0 };
  }
  return { T, build, state, tests, phaseModel, conduction };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = DeadtimeModel;
if (typeof document !== 'undefined' && document.getElementById('upper-width')) (() => {
  const $ = id => document.getElementById(id);
  const C = { cyan: '#65e4d9', coral: '#ff9f89', blue: '#8ba6ff', ink: '#eef3ff', muted: '#a7b5ca', grid: '#293a53' };
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let duty = 0.5, delay = 2, cursor = 0, direction = 1, playing = false, previous = null, raf = 0, lastPaint = 0;
  const fixed = x => Number(x).toFixed(2);
  const txt = (x, y, str, color = C.muted, size = 13, anchor = 'start') => `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}">${str}</text>`;
  const line = (x1, y1, x2, y2, color, width = 1, dash = '') => `<line x1="${fixed(x1)}" y1="${fixed(y1)}" x2="${fixed(x2)}" y2="${fixed(y2)}" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  const rect = (x, y, w, h, fill, opacity = 1) => `<rect x="${fixed(x)}" y="${fixed(y)}" width="${fixed(w)}" height="${fixed(h)}" fill="${fill}" opacity="${opacity}"/>`;
  const x = t => 140 + t * 7.4;
  function wave(intervals, base, color, command) {
    let path = `M${x(0)} ${base - 36 * DeadtimeModel.state(intervals, 0)}`;
    const edges = [...new Set([0, 100, ...intervals.flat(), ...intervals.flat().map(t => t + 50)])].filter(t => t >= 0 && t <= 100).sort((a, b) => a - b);
    let prior = DeadtimeModel.state(intervals, 0);
    edges.slice(1).forEach(t => {
      path += ` L${x(t)} ${base - 36 * prior}`;
      if (t < 100) { prior = DeadtimeModel.state(intervals, t); path += ` L${x(t)} ${base - 36 * prior}`; }
    });
    return `<path d="${path}" stroke="${color}" stroke-width="${command ? 1.8 : 2.8}" fill="none"${command ? ' stroke-dasharray="5 3" opacity="0.7"' : ''}/>`;
  }
  function drawScope(m) {
    let s = '';
    for (let t = 0; t <= 100; t += 10) s += line(x(t), 40, x(t), 410, C.grid, t % 50 === 0 ? 1.5 : 0.6) + txt(x(t), 441, String(t), C.muted, 12, 'middle');
    m.off.forEach(([a, b]) => { for (let k = 0; k < 2; k++) s += rect(x(a + k * 50), 219, (b - a) * 7.4, 191, C.blue, 0.13); });
    const rows = [[100, 'H 命令', m.commandHigh, C.cyan, true], [185, 'L 命令', m.commandLow, C.coral, true], [290, 'H 门极', m.high, C.cyan, false], [380, 'L 门极', m.low, C.coral, false]];
    rows.forEach(([base, label, intervals, color, command]) => {
      s += txt(17, base - 15, label, color, 16) + txt(122, base - 32, '1', C.muted, 10, 'end') + txt(122, base + 4, '0', C.muted, 10, 'end');
      s += line(140, base, 880, base, C.grid) + wave(intervals, base, color, command);
    });
    s += txt(140, 25, '命令 → 延后开通 → 逻辑输出', C.muted, 12) + txt(880, 25, `D = ${(duty * 100).toFixed(0)}% · t_d = ${delay.toFixed(1)} μs`, C.ink, 12, 'end');
    s += line(140, 210, 880, 210, C.grid, 1, '3 5');
    s += line(x(cursor), 40, x(cursor), 410, C.ink, 1.1, '3 4');
    rows.forEach(([base, , intervals, color]) => { s += `<circle cx="${fixed(x(cursor))}" cy="${base - 36 * DeadtimeModel.state(intervals, cursor)}" r="4" fill="${color}" stroke="${C.ink}" stroke-width="1"/>`; });
    s += txt(880, 468, '时间 / μs', C.muted, 12, 'end') + txt(140, 468, '阴影：H = 0 且 L = 0', C.blue, 12);
    const now=DeadtimeModel.state(m.high,cursor),next=DeadtimeModel.state(m.low,cursor);
    const gate='H = '+now+'　L = '+next;
    s += txt(490,25,fixed(cursor)+' μs　'+gate,now||next?C.ink:'#ffd47e',14,'middle');
    const scope=$('scope');
    scope.setAttribute('aria-valuenow',fixed(cursor));
    scope.setAttribute('aria-valuetext',fixed(cursor)+' 微秒，'+gate);
    $('scope-drawing').innerHTML = s;
  }
  function drawBridge(m) {
    const h = DeadtimeModel.state(m.high, cursor), l = DeadtimeModel.state(m.low, cursor), hc = h ? C.cyan : '#78919f', lc = l ? C.coral : '#78919f';
    let s = line(65, 28, 250, 28, C.muted, 2) + line(65, 231, 250, 231, C.muted, 2);
    s += txt(270, 33, '+ DC', C.muted, 13) + txt(270, 236, '− DC', C.muted, 13);
    s += line(165, 28, 165, 55, hc, 3) + line(165, 102, 165, 155, h ? C.cyan : l ? C.coral : C.muted, 2);
    s += line(165, 202, 165, 231, lc, 3) + line(165, 130, 270, 130, h ? C.cyan : l ? C.coral : C.muted, 2);
    [[55, h, hc, 'H'], [155, l, lc, 'L']].forEach(([top, state, color, label]) => {
      s += line(140, top + 10, 155, top + 10, color, 2) + line(140, top + 10, 140, top + 37, color, 2);
      s += line(165, top, 165, top + 7, color, 2) + line(165, top + 40, 165, top + 47, color, 2);
      s += line(165, top + 7, state ? 165 : 185, top + 40, color, 3);
      s += txt(111, top + 28, label, state ? color : C.muted, 16, 'end');
    });
    s += `<circle cx="165" cy="130" r="4" fill="${C.ink}"/>` + txt(272, 123, '相端', C.muted, 13) + txt(165, 257, '理想开关示意 · 未绘续流路径', C.muted, 10, 'middle');
    $('bridge-drawing').innerHTML = s;
    $('upper-state').textContent = h ? '1 / 开通指令' : '0 / 关断指令';
    $('lower-state').textContent = l ? '1 / 开通指令' : '0 / 关断指令';
    $('cursor-state').textContent = h ? '上管逻辑高，下管逻辑低' : l ? '下管逻辑高，上管逻辑低' : '两路逻辑输出均为低';
  }
  // Draw diode current only when both gates are off. With a gate commanded
  // on, this teaching model fixes the pole voltage but not device-level current.
  let previousPath='';
  function clampSketch(h,l,dir,gold){
    // Keep the moving dots mounted across frames while the current follows
    // the same path. They indicate direction only, never current magnitude.
    const key=[h,l,dir].join('/');
    if(key===previousPath)return;
    previousPath=key;
    const off=!h&&!l, upper=off&&dir<0, lower=off&&dir>0;
    const arrowAt=(x,y,dx,dy)=>`<path d="M${x},${y} l${-8*dx+4*dy},${-8*dy-4*dx} l${-8*dy},${8*dx} Z" fill="${gold}"/>`;
    let s=txt(160,20,'同一光标下的续流路径',C.ink,15,'middle');
    s+=line(68,45,219,45,C.muted,2)+line(68,155,219,155,C.muted,2);
    s+=txt(229,50,'DC+',C.muted,13)+txt(229,160,'DC−',C.muted,13);
    s+=line(161,100,256,100,C.muted,2)+txt(263,104,'相端',C.muted,13);
    for(const [mid,on] of [[72,h],[128,l]]){
      const c=on?C.cyan:C.muted;
      s+=line(161,mid-27,161,mid-9,c,1.8)+line(161,mid+9,161,mid+27,c,1.8)+line(161,mid+9,on?161:174,mid-9,c,2);
    }
    // Conventional current through each antiparallel diode points up.
    for(const [mid,active] of [[72,upper],[128,lower]]){
      const c=active?gold:C.muted;
      s+=`<g data-diode="${mid===72?'upper':'lower'}" data-conducting="${active}">`+
        line(103,mid-27,103,mid-9,c,active?2.7:1.3)+line(103,mid+8,103,mid+27,c,active?2.7:1.3)+
        `<path d="M96 ${mid+8} L110 ${mid+8} L103 ${mid-6} Z" fill="none" stroke="${c}" stroke-width="1.7"/>`+
        line(94,mid-9,112,mid-9,c,1.7)+'</g>';
    }
    s+=line(103,100,161,100,C.muted,1.8);
    if(off){
      const path=upper?'M256 100H103V45H70':'M70 155H103V100H256';
      s+='<path d="'+path+'" class="clamp-trail" fill="none" stroke="'+gold+'" stroke-linecap="round" stroke-width="10" opacity=".14"/>'+
         '<path d="'+path+'" class="clamp-flow" fill="none" stroke="#fff3bf" stroke-linecap="round" stroke-width="3.4"/>';
      const rail=upper?45:155, mid=upper?72:128;
      s+=line(103,100,256,100,gold,2.5)+line(70,rail,103,rail,gold,2.5)+
        arrowAt(222,100,upper?-1:1,0)+arrowAt(103,mid-14,0,-1);
    }
    s+=`<circle cx="161" cy="100" r="3" fill="${off?gold:C.ink}"/>`;
    s+=txt(160,183,off?(upper?'流入相端 → 上侧二极管':'下侧二极管 → 流出相端'):(h?'上管门极为高，未判定器件电流':'下管门极为高，未判定器件电流'),off?gold:C.muted,13,'middle');
    $('clamp-path').innerHTML=s;
    $('clamp-path').setAttribute('aria-label',off?(upper?'电流从相端流入，经上侧二极管至正母线':'电流从负母线经下侧二极管流出相端'):'有一路门极为高，未标示续流路径');
  }
  function drawClamp(m) {
    const v=DeadtimeModel.phaseModel(m,direction);
    const at=t=>62+365*t/m.T, xLocal=at(cursor % m.T), high=52,low=143, gold='#ffd47e';
    let s=txt(14,29,'相点电压',C.ink,14)+txt(11,high+4,'48 V')+txt(17,low+4,'0 V');
    for(let i=0;i<=5;i++){
      const x=at(i*10);s+=line(x,43,x,152,C.grid)+txt(x,176,String(i*10),C.muted,13,'middle');
    }
    s+=line(at(0),high,at(50),high,C.grid)+line(at(0),low,at(50),low,C.grid)+txt(443,194,'时间 / μs',C.muted,13,'end');
    for(const r of v.rows)if(r.actual!==r.ideal)s+=`<g data-error-start="${r.a}" data-error-end="${r.b}">`+rect(at(r.a),high,at(r.b)-at(r.a),low-high,gold,.34)+'</g>';
    for(const [key,color,dash] of [['actual',C.cyan,''],['ideal',C.ink,'4 4']]){
      let last=null;
      for(const r of v.rows) {
       const y=r[key]?high:low; if(last!==null && last!==y)s+=line(at(r.a),last,at(r.a),y,color,2,dash);
       s+=line(at(r.a),y,at(r.b),y,color,key==='actual'?3:1.35,dash);last=y;
      }
    }
    s+=line(xLocal,39,xLocal,156,gold,1.25,'3 4');
    const h=DeadtimeModel.state(m.high,cursor),l=DeadtimeModel.state(m.low,cursor), level=v.poleHigh(cursor)*v.V;
    const ref=DeadtimeModel.state(m.commandHigh,cursor)*v.V;
    $('clamp-instant').textContent=level===ref ? '此刻与无死区参考相同：' + level + ' V。' : '此刻钳位 ' + level + ' V，无死区参考 ' + ref + ' V。';
    const markerY=level===v.V?high:low;
    s+=`<circle data-pole-level="${level}" cx="${xLocal}" cy="${markerY}" r="4" fill="${gold}" stroke="#0c1829" stroke-width="1.5"/>`;
    clampSketch(h,l,direction,gold);
    const label=h?'上管开通指令':l?'下管开通指令':direction>0?'下侧二极管续流':'上侧二极管续流';
    const signed=n=>(n>1e-10?'+':'')+(Math.abs(n)<1e-10?0:n).toFixed(2).replace('-','−');
    const time=fixed(cursor%m.T);
    s+=txt(426,29,time+' μs　'+level+' V',gold,13,'end');
    $('clamp-svg').setAttribute('aria-valuenow',time);
    $('clamp-svg').setAttribute('aria-valuetext',time+' 微秒，'+level+' 伏，'+label);
    $('clamp-svg').innerHTML=s;
    $('clamp-svg').setAttribute('aria-label','相点电压推算，当前 '+level+' V，平均误差 '+signed(v.delta)+' V');
    $('clamp-readout').textContent='游标 '+cursor.toFixed(2)+' μs · H='+h+'，L='+l+'。'+label+'，'+level+' V。每周期面积差 '+signed(v.integral)+' V·μs；平均误差 '+signed(v.delta)+' V。';
  }
  function render() {
    const m = DeadtimeModel.build(duty, delay);
    $('duty-out').textContent = `${Math.round(duty * 100)}%`;
    $('deadtime-out').textContent = `${delay.toFixed(1)} μs`;
    $('cursor-out').textContent = `${cursor.toFixed(2)} μs`;
    $('cursor').value = cursor.toFixed(2);
    $('upper-width').innerHTML = `${m.highWidth.toFixed(1)} <small>μs</small>`;
    $('lower-width').innerHTML = `${m.lowWidth.toFixed(1)} <small>μs</small>`;
    $('off-fraction').innerHTML = `${(100 * m.offWidth / m.T).toFixed(1)} <small>%</small>`;
    $('overlap').innerHTML = `${m.overlap.toFixed(1)} <small>μs</small>`;
    let status = '两路门极脉冲均保留；仅开通沿被延后。';
    if (duty === 0 || duty === 1) status = '恒定输入稳态：没有周期切换沿，也不再重复插入死区。';
    else if (!m.highWidth || !m.lowWidth) status = `${!m.highWidth ? '上' : '下'}管命令脉冲不长于死区，已被完全抑制。`;
    else if (delay === 0) status = '零死区仅在理想逻辑中不重叠，真实器件仍可能直通，不能据此上机。';
    // Avoid live-region updates on each cursor frame when only the cursor changes.
    if ($('model-status').textContent !== status) $('model-status').textContent = status;
    drawScope(m); drawBridge(m); drawClamp(m);
  }
  function playingSet(next) {
    cancelAnimationFrame(raf); previous = null; playing = next;
    $('play').textContent = playing ? '暂停光标' : '播放光标';
    $('play').setAttribute('aria-pressed', String(playing));
    if (playing) raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    if (!playing) return;
    if (previous !== null) cursor = (cursor + Math.min((now - previous) / 1000, 0.1) * 10) % 100;
    previous = now;
    if (now - lastPaint >= 32) { render(); lastPaint = now; }
    raf = requestAnimationFrame(tick);
  }
  // Hit-testing in viewBox coordinates continues to work when an article
  // embeds the exercise or the browser changes zoom / SVG letterboxing.
  function bindTimePlot(svg,minX,pixelsPerUs,end,currentPeriod){
    if(!svg || !svg.getScreenCTM)return;
    const slider=$('cursor');
    svg.setAttribute('tabindex','0');
    svg.setAttribute('role','slider');
    svg.setAttribute('aria-orientation','horizontal');
    svg.setAttribute('aria-valuemin','0');
    svg.setAttribute('aria-valuemax',String(end));
    const seek=t=>{
      const base=currentPeriod ? Math.floor(cursor/50)*50 : 0;
      const value=base+Math.max(0,Math.min(end,t));
      slider.value=value.toFixed(2);
      slider.dispatchEvent(new Event('input',{bubbles:true}));
    };
    function pointer(ev){
      const ctm=svg.getScreenCTM();
      if(!ctm)return;
      const local=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(ctm.inverse());
      seek((local.x-minX)/pixelsPerUs);
    }
    svg.addEventListener('pointerdown',ev=>{
      if(!ev.isPrimary||ev.button!==0)return;
      ev.preventDefault();svg.focus({preventScroll:true});
      svg.setPointerCapture(ev.pointerId);pointer(ev);
    });
    svg.addEventListener('pointermove',ev=>{
      if(svg.hasPointerCapture(ev.pointerId))pointer(ev);
    });
    svg.addEventListener('keydown',ev=>{
      if(ev.altKey||ev.ctrlKey||ev.metaKey)return;
      const here=currentPeriod?cursor%50:cursor;
      const sign=['ArrowRight','ArrowUp'].includes(ev.key)?1:['ArrowLeft','ArrowDown'].includes(ev.key)?-1:0;
      if(!sign && !['Home','End'].includes(ev.key))return;
      ev.preventDefault();
      seek(ev.key==='Home'?0:ev.key==='End'?end:here+sign*(ev.shiftKey?1:.01));
    });
  }
  bindTimePlot($('scope'),140,7.4,99.99,false);
  bindTimePlot($('clamp-svg'),62,7.3,49.99,true);
  function apply(d, td) { playingSet(false); duty = d; delay = td; cursor = 0; $('duty').value = Math.round(d * 100); $('deadtime').value = td; render(); }
  $('duty').addEventListener('input', event => { duty = Number(event.target.value) / 100; render(); });
  $('deadtime').addEventListener('input', event => { delay = Number(event.target.value); render(); });
  $('cursor').addEventListener('input', event => { playingSet(false); cursor = Number(event.target.value); render(); });
  $('play').addEventListener('click', () => playingSet(!playing));
  const dirButtons=[...document.querySelectorAll('[data-current-dir]')];
  dirButtons.forEach(button=>button.addEventListener('click',()=>{
    direction=Number(button.dataset.currentDir);
    dirButtons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    render();
  }));
  function replayClamp(t){
    apply(.5,2);cursor=t;render();
    for(const id of ['duty','deadtime','cursor'])$(id).dispatchEvent(new Event('change',{bubbles:true}));
  }
  $('clamp-example').addEventListener('click',()=>replayClamp(1));
  $('clamp-second-edge').addEventListener('click',()=>replayClamp(26));
  $('clamp-tools').hidden=false;
  $('reset').addEventListener('click', () => { apply(0.5, 2); $('test-result').textContent = '检查零死区、端点、窄脉冲和非重叠边界。'; });
  document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => {
    const presets = { zero: [0.5, 0], short: [0.1, 8], constant: [1, 8] };
    apply(...presets[button.dataset.preset]);
  }));
  $('test').addEventListener('click', () => { const r = DeadtimeModel.tests(); $('test-result').textContent = r.passed ? `通过 ${r.count.toLocaleString('zh-CN')} 项逻辑断言：零死区、端点与整个滑块网格均无重叠。不是硬件安全验证。` : `模型自检未通过：${r.failures.slice(0, 3).join('；')}`; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) playingSet(false); });
  const motionNote = () => { $('motion-note').textContent = reduced.matches ? '已启用减少动态效果；可手动播放，或拖动观察时刻。' : '光标慢放：10 μs 模型时间 / 1 s 播放时间。'; };
  reduced.addEventListener('change', () => { if (reduced.matches) playingSet(false); motionNote(); });
  render(); motionNote();
})();
