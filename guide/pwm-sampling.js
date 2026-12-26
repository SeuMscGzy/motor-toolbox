// All times in µs. The model uses ideal switching commands, not measured gate voltages.
(() => {
  'use strict';
  const $ = id => document.getElementById('pwm-' + id);
  const svg = $('chart'), probe = $('probe');
  if (!svg || !probe) return;
  const period = 50, half = period / 2, settle = 2, acq = .8, guard = .5, latency = .2;
  const ink = '#e2f0f4', dim = '#accad3', mint = '#85ecd1', gold = '#ffc686', blue = '#8bc9ff';
  const X0 = 220, scale = 15.6, x = t => X0 + scale * t, left = 151, right = 1093;
  const fmt = t => String(+t.toFixed(4)).replace('-', '−');
  const wrap = t => (t + period) % period;
  const text = (x,y,s,c=ink,size=17,anchor='start',weight=500) =>
    `<text x="${x}" y="${y}" fill="${c}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${s}</text>`;
  const rect = (l,r,y,h,color,radius=0) =>
    `<rect x="${l}" y="${y}" width="${Math.max(0,r-l)}" height="${h}" rx="${radius}" fill="${color}"/>`;
  const line = (a,b,c,d,color,w=1,dash='') =>
    `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke="${color}" stroke-width="${w}" stroke-dasharray="${dash}"/>`;
  let mode = 'low', peak = true, layout, cursor = 0, saved = 0, playing = false, timer = 0;
  const idle = $('readback').textContent;

  // B stays at 50% and C = 1 − A. In this experiment the 000 and 111
  // durations match. Inverting the pulse centres reverses the order of 100/110.
  function windows(A) {
    const a = half*(1-A), b = half/2, c = half*A, dc = mode === 'dc';
    const edges = [a,b,c,period-c,period-b,period-a];
    const levels = peak ? ['000','100','110','111','110','100','000']
                        : ['111','110','100','000','100','110','111'];
    const span = dc ? b-a : 2*a;
    const {margin,centered,lo,hi} = window.MotorMeasurements.samplingWindow(span,settle,acq,guard);
    const valid = margin >= 0;
    const boundaries = [-a,...edges,period+a];
    const cells = levels.map((code,i) => {
      const l = boundaries[i], r = boundaries[i+1];
      const chosen = dc ? i===1 || i===2 : code==='000' || (mode==='line' && code==='111');
      const start = l+lo, end = l+hi;
      const hold = valid && chosen ? (centered ? (l+r)/2 : (start+end)/2) : null;
      return {code,chosen,l,r,start,end,hold};
    });
    // At both ends of the plot we show the same carrier phase on adjacent cycles.
    const samples = cells.filter((cell,i) => cell.chosen && i!==6);
    return {A,edges,cells,samples,dc,span,margin,valid,centered};
  }

  function wave(y,duty,color,fill,edge=false) {
    let strokes = 'M'+x(-80)+' '+y, area = '';
    for (const t of [-period,0,period,2*period]) {
      const start = edge ? t : peak ? t+half*(1-duty) : t-half*duty;
      const end = start+period*duty;
      area += rect(x(start),x(end),y-25,25,fill);
      strokes += ' H'+x(start)+' v-25 H'+x(end)+' v25';
    }
    return area+`<path d="${strokes} H${x(130)}" stroke="${color}" fill="none" stroke-width="2.5" stroke-linejoin="round"/>`;
  }

  function renderChart(m) {
    let s = '<defs><clipPath id="pwm-scope"><rect x="'+left+'" y="52" width="'+(right-left)+'" height="274"/></clipPath></defs>';
    s += text(25,33,'时间 / µs',dim,16)+text(1092,33,'20 kHz',dim,16,'end');
    for (const t of [0,12.5,25,37.5,50]) {
      s += text(x(t),33,String(t),ink,17,'middle',600);
      s += line(x(t),44,x(t),365,'#587882',1,t===0 || t===50 ? '6 4' : '3 5');
    }
    s += text(25,77,'计数器',ink,18,'start',620)+text(25,98,'0 → ARR → 0',dim,15);
    s += text(25,139,'边沿对齐',ink,17,'start',600)+text(25,160,'B 相　50%',gold,16);
    s += text(25,193,'中心对齐',ink,17,'start',620);
    s += text(25,221,'A 相　'+fmt(100*m.A)+'%',mint);
    s += text(25,264,'B 相　50%',blue);
    s += text(25,307,'C 相　'+fmt(100*(1-m.A))+'%',mint);
    s += line(24,174,1094,174,'#41606a');
    s += '<g clip-path="url(#pwm-scope)">';
    for (let t=-period; t<2*period; t+=period)
      s += `<path d="M${x(t)} 103 L${x(t+half)} 54 L${x(t+period)} 103" stroke="#b6d1db" stroke-width="2.2" fill="none"/>`;
    s += wave(158,.5,gold,'#544943',true)+wave(225,m.A,mint,'#1a514f')+
         wave(268,.5,blue,'#1e4860')+wave(311,1-m.A,mint,'#1a514f');
    s += rect(left,x(0)-1,53,267,'#0c243581')+rect(x(period)+1,right,53,267,'#0c243581')+'</g>';
    s += text(x(12.5),152,'0 ～ 25 µs',gold,16,'middle',600);
    if (peak) s += text(x(25),262,'12.5 ～ 37.5 µs',blue,16,'middle',600);
    else s += text(x(6.25),262,'0 ～ 12.5 µs',blue,16,'middle',600)+text(x(43.75),262,'37.5 ～ 50 µs',blue,16,'middle',600);

    s += text(25,351,'开关状态 ABC',ink,17,'start',600);
    s += text(25,388,'进入保持',ink,17,'start',600);
    s += text(25,410,'时刻 / µs',dim,15);
    for (const cell of m.cells) {
      const {l,r,chosen,code,start,end,hold} = cell;
      const L = Math.max(left,x(l)), R = Math.min(right,x(r)), size = R-L;
      const color = chosen ? (m.valid ? mint : gold) : code==='000'||code==='111' ? '#395863' : '#234754';
      s += rect(L+1,R-1,327,34,color,Math.min(4,size/5));
      if (size>=30) s += text((L+R)/2,350,code,chosen?'#0b3036':ink,Math.min(18,(size-4)/2.05),'middle',650);
      if (hold===null) continue;
      const u = x(hold);
      const trig = x(hold-acq-latency);
      s += `<g data-pwm-sample="${code}" data-hold="${fmt(hold)}">`;
      s += line(Math.max(left,x(start)),383,Math.min(right,x(end)),383,'#57cdb9',6);
      s += line(u,361,u,380,mint,1.7,'3 2');
      s += `<circle cx="${u}" cy="373" r="5" fill="${mint}" stroke="#082432" stroke-width="1.5"/>`;
      s += `<path d="M${trig} 387l-5 8h10Z" fill="${gold}"/></g>`;
      // Keep the adjacent 100/110 labels legible even when only a few µs apart.
      const align = m.dc && m.span < 6 ? (r<=12.5?'end':'start') : 'middle';
      s += text(u,413,fmt(hold),mint,17,align,650);
    }
    if (!m.valid) s += text(x(25),398,'所选区间太短，无法放下完整的采集过程',gold,18,'middle',600);
    s += '<g id="pwm-pointer" visibility="hidden">'+line(0,42,0,365,'#ffdfa3',1.8,'5 3')+
      '<path d="M-6 42H6L0 50Z" fill="#ffdfa3"/>';
    for(const color of [ink,gold,mint,blue,mint]) s+='<circle data-pwm-dot r="5.2" fill="'+color+'" stroke="#113742" stroke-width="2"/>';
    s+='</g>';
    svg.innerHTML = s;
  }

  // Expose the budget on one scale. The plotted hold time need not be the earliest legal one.
  function zoom(m) {
    const cell=m.samples[0], used=settle+acq+guard, extent=Math.max(used,m.span);
    const from=204, to=1032, at=t=>from+(to-from)*t/extent;
    const ok='#097464', off='#496b70', warn='#a94719';
    const color=m.valid?ok:warn;
    const wait='#708899', collect='#067767', tail='#b16a33';
    const boundary=at(m.span), earliest=at(used);
    let g=text(4,30,'连续 '+cell.code+' · '+fmt(m.span)+' µs',color,16,'start',640)
       +text(4,67,'最短需求 · '+fmt(used)+' µs',off,16,'start',600);
    g+=rect(from,to,15,18,'#f9fbf9',3)+rect(from,boundary,15,18,m.valid?'#9bd7c6':'#e7b687',2);
    g+=rect(from,at(settle),52,17,wait,1)+rect(at(settle),at(settle+acq),52,17,collect,1)
       +rect(at(settle+acq),earliest,52,17,tail,1);
    if(m.valid){
      const h=cell.hold-cell.l;
      g+=rect(at(h-acq),at(h),15,18,collect)
        +line(at(h),7,at(h),40,ok,2)
        +`<circle cx="${at(h)}" cy="11" r="4.6" fill="${ok}"/>`;
      if(m.margin>0){
        g+=rect(earliest,to,52,17,'#d6e9e0')+line(earliest,42,earliest,75,ok,1.4,'3 3');
      }
    } else {
      g+=rect(boundary,to,15,18,'#efcabb')+line(boundary,10,boundary,76,warn,1.8,'4 3');
      for(let px=boundary+2;px<=to-6;px+=9)g+=line(px,32,px+5,16,'#bc663a',1);
    }
    const scale=(xx,col,str)=>rect(xx,xx+13,88,11,col,2)+text(xx+20,100,str,off,16);
    g+=text(4,100,'从换向边沿计时',off,15)
      +scale(from,wait,'等待建立 2.0 µs')+scale(420,collect,'采集 0.8 µs')+scale(602,tail,'尾端预留 0.5 µs')
      +text(to,100,(m.valid?'余量 ':'缺少 ')+fmt(Math.abs(m.margin))+' µs',color,17,'end',650);
    g+='<g id="pwm-slice" visibility="hidden">'+line(0,7,0,40,'#104144',2)+'</g>';
    $('budget').innerHTML=g;
    $('budget').setAttribute('aria-label','第一个 '+cell.code+' 区间长 '+fmt(m.span)+' 微秒。从换向边沿起，建立、采集和尾端预留至少共需 3.3 微秒。'+
        (m.valid?'深绿色区段为实际采集时间。':'斜线区段表示缺少的时间。'));
    m.readZoom=time=>{
      const elapsed=wrap(time-cell.l);
      $('slice').setAttribute('visibility',elapsed<=m.span?'visible':'hidden');
      if(elapsed<=m.span) $('slice').setAttribute('transform','translate('+at(elapsed)+' 0)');
    };
  }

  function describe(m) {
    const low = mode==='low', pair = m.dc, alt = !m.centered;
    const first = m.samples[0];
    $('percent').value = fmt(100*m.A)+'%';
    $('other').textContent = 'B 相 50%　C 相 '+fmt(100*(1-m.A))+'%';
    $('outcome').classList.toggle('warning',!m.valid||alt);
    $('margin').textContent = (pair ? '每段有效矢量 ' : low ? '连续 000 ' : '每段零矢量 ')+fmt(m.span)+
      ' µs　·　'+(m.valid?'可调余量 ':'还差 ')+fmt(Math.abs(m.margin))+' µs';
    const reason = pair
      ? (peak?'100 读到 A 相电流，110 读到 C 相电流的相反数。':'先经过 110，读到 C 相电流的相反数，再经过 100，读到 A 相电流。')+'重构时按开关状态给样本编号。'
      : low ? (peak?'0 与 50 µs 对应相邻两次归零，每周期取一次。25 µs 时电流从上侧续流，低侧分流电阻测不到相电流。'
                     :'000 移到计数峰值附近。此时下侧支路能同时测到两相电流，计数归零时电流却走上侧。')
            : '相线上始终有测量通路，000 与 111 都是候选区间。每周期采一次时可任选一个，仍要核对传感器延迟。';
    const failure = pair ? '前半周期的 100 和 110 都太短，不能用这两个样本重构。把 A 相占空比调大，再检查这两个区间。'
      : low ? '000 短于所需的 3.3 µs。若 B、C 两相都能测量，可另查 100 的稳定区间。'
            : '两个零矢量都短于所需的 3.3 µs。相线仍有电流通路，可另查较长有效矢量内的稳定区间。';
    const offset = first.start-(first.l+first.r)/2;
    const range = alt && m.valid ? '相对于所选平台中点，允许的保持范围是 +'+fmt(offset)+' 至 +'+fmt(offset+m.margin)+' µs。图中取范围中点，需复核纹波偏差。' : '';
    $('target').textContent = !m.valid ? '窗口不足' : m.margin===0 ? '只有一个理论时刻' : alt ? '几何中点过早' : pair ? '前半周期各取一次'
      : low ? ('在 000 中点采样 · '+(peak?'0 µs':'25 µs')) : '可选 0 或 25 µs';
    $('why').textContent = !m.valid ? failure : m.margin===0 ?
      '采集刚好放得下，但没有额外余量。计数分辨率、触发抖动或建立时间的变化都可能使采样越界。' : range+(alt&&!pair ? '' : reason);
    $('stamps').replaceChildren();
    if (m.valid) for (const cell of m.samples) {
      const h=cell.hold, trig=h-acq-latency, start=h-acq;
      const stamp=document.createElement('span');
      stamp.textContent=cell.code+'　'+(trig<0?'上周期 ':'')+fmt(wrap(trig))+' µs 触发 → '+
        fmt(wrap(start))+' µs 开始采集 → '+(trig<0?'本周期 ':'')+fmt(h)+' µs 保持';
      $('stamps').append(stamp);
    }
  }

  function inspect(t) {
    cursor=Math.max(0,Math.min(t,period));
    const m=layout, mark=$('pointer');
    mark.setAttribute('visibility','visible');
    mark.setAttribute('transform','translate('+x(cursor)+',0)');
    const cell=m.cells.find(cell=>cursor>=cell.l && cursor<cell.r);
    const code=cell.code, near=m.edges.some(edge=>Math.abs(edge-cursor)<.01);
    const count=1-Math.abs(cursor-half)/half;
    const levels=[103-49*count,cursor<half||cursor===period?133:158,...[225,268,311].map((v,i)=>v-25*Number(code[i]))];
    mark.querySelectorAll('[data-pwm-dot]').forEach((dot,i)=>{
      const edge=i===1?(cursor===0||cursor===half||cursor===period):(i>1&&near);
      dot.setAttribute('visibility',edge?'hidden':'inherit');
      dot.setAttribute('cy',levels[i]);
    });
    m.readZoom(cursor);
    let note;
    if (near) note='正处在开关边沿，避开此处采样。';
    else {
      const leg = [...'ABC'].filter((_,i)=>code[i]==='0').join('、');
      const path = m.dc ? ({100:'母线读数为 A 相电流',110:'母线读数为 C 相电流的相反数'}[code]||'零矢量，母线净电流为零')
        : mode==='line'?'相线有电流通路':!leg?'低侧没有相电流通路':'低侧可见 '+leg+' 相';
      let timing='';
      if (cell.chosen) timing = !m.valid ? '该段过短' : cursor<cell.start ? '此时保持过早' :
          cursor>cell.end ? '已进入尾端预留' : '允许进入保持';
      note='状态 '+code+'　·　'+path+(timing?'　·　'+timing:'');
    }
    const report='t = '+cursor.toFixed(2)+' µs　·　CNT / ARR = '+(100*(1-Math.abs(cursor-half)/half)).toFixed(1)+'%　·　'+note;
    $('readback').textContent=report;
    probe.setAttribute('aria-valuenow',cursor.toFixed(3));
    probe.setAttribute('aria-valuetext',report);
  }

  function stop() {
    cancelAnimationFrame(timer);
    playing=false;
    saved=cursor;
    $('play').setAttribute('aria-pressed','false');
    $('play').textContent=cursor>0 && cursor<period ? '继续播放' : '播放一周期';
  }
  function toggle() {
    if (playing) { stop(); return; }
    cursor=saved>=period?0:saved;
    playing=true;
    $('play').textContent='暂停';
    $('play').setAttribute('aria-pressed','true');
    const from=cursor;
    let last=performance.now(),elapsed=0;
    // Give the user a short look at each actual hold, even when it straddles the reset.
    const marks=layout.samples.map(c=>c.hold).filter(t=>t!==null&&t>from&&t<period).sort((a,b)=>a-b);
    function tick(now) {
      elapsed+=Math.min(100,Math.max(0,now-last))*(Number($('board').dataset.playbackRate)||1);
      last=now;
      let t=from+period*elapsed/10000;
      for(const h of marks) if(t>h)t=Math.max(h,t-3);
      inspect(t);
      if (cursor<period) timer=requestAnimationFrame(tick);
      else stop();
    }
    timer=requestAnimationFrame(tick);
  }
  function draw() {
    cursor=0;
    stop();
    layout=windows(Number($('duty').value)/100);
    renderChart(layout);
    zoom(layout);
    describe(layout);
    $('readback').textContent=idle;
    probe.setAttribute('aria-valuenow','0');
    probe.setAttribute('aria-valuetext','0 µs。'+$('target').textContent);
    for (const [group,value] of [['senses',mode],['polarity',peak?'peak':'valley']])
      for (const button of $(group).children) button.setAttribute('aria-pressed',String(button.dataset.value===value));
  }
  for (const group of ['senses','polarity']) $(group).addEventListener('click', e=>{
    const val=e.target.dataset.value;
    if (!val) return;
    if (group==='senses') mode=val;
    else peak=val==='peak';
    draw();
  });
  $('duty').addEventListener('input',draw);
  $('reset').addEventListener('click',()=>{
    mode='low'; peak=true; $('duty').value='87.5'; draw();
  });
  $('play').addEventListener('click',toggle);
  document.addEventListener('visibilitychange',()=>{ if (document.hidden && playing) stop(); });
  probe.addEventListener('keydown',e=>{
    const step=e.shiftKey?1:.125;
    const positions={Home:0,End:period,ArrowLeft:cursor-step,ArrowRight:cursor+step,ArrowDown:cursor-step,ArrowUp:cursor+step};
    if (e.key===' ' || e.key==='Enter') { e.preventDefault(); toggle(); return; }
    if (!Object.hasOwn(positions,e.key)) return;
    e.preventDefault();
    inspect(positions[e.key]); stop();
  });
  function point(e) {
    const matrix=svg.getScreenCTM();
    if(!matrix)return;
    const local=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    inspect((local.x-X0)/scale);
  }
  svg.addEventListener('pointermove',e=>{
    if(svg.hasPointerCapture(e.pointerId)){
      point(e);saved=cursor;
    }else if(!playing && e.pointerType!=='touch')point(e);
  });
  svg.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0)return;
    svg.setPointerCapture(e.pointerId);
    probe.focus({preventScroll:true});
    point(e);stop();
  });
  svg.addEventListener('pointerup',e=>{
    if(!svg.hasPointerCapture(e.pointerId))return;
    point(e);saved=cursor;
    svg.releasePointerCapture(e.pointerId);
  });
  svg.addEventListener('pointerleave',()=>{
    if (playing) return;
    inspect(saved);
    if (!saved) {
      $('pointer').setAttribute('visibility','hidden');
      $('readback').textContent=idle;
    }
  });
  draw();
  $('board').hidden=false;
})();
