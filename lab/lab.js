'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const C = { cyan: '#61e7df', coral: '#ff9c84', blue: '#7a9bff', ink: '#eef3ff', muted: '#a6b5cf', grid: '#263b58' };
  const TAU = Math.PI * 2;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const values = { frequency: 0.2, phase: 0, offset: 30, modulation: 0.75, tau: 0.6 };
  let running = false, angle = 0, scan = 0, last = null, lastRender = 0, raf = 0;
  const n = x => Number(x).toFixed(2);
  const projectionValue = value => (Math.abs(value) < 0.0005 ? 0 : value).toFixed(3);
  const point = (a, r, cx = 190, cy = 174) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  const line = (x1, y1, x2, y2, color, width = 1, dash = '') => `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  const text = (x, y, str, color = C.muted, size = 13, anchor = 'start', cls = '') => `<text x="${n(x)}" y="${n(y)}" fill="${color}" font-size="${size}" text-anchor="${anchor}" class="${cls}">${str}</text>`;
  const circle = (x, y, r, color, fill = 'none', width = 1) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" stroke="${color}" fill="${fill}" stroke-width="${width}"/>`;
  function arrow(x1, y1, x2, y2, color, width = 2) {
    const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy);
    // The arrow tip is the mathematical endpoint. No overlaid endpoint dot,
    // which would hide the direction, and no false arrow for a zero vector.
    if(len<0.02)return '';
    const ux=dx/len,uy=dy/len,h=Math.min(11,Math.max(7,width*3),len*.45),half=h*.46;
    const bx=x2-h*ux,by=y2-h*uy;
    const head=`M${n(x2)} ${n(y2)} L${n(bx-half*uy)} ${n(by+half*ux)} L${n(bx+half*uy)} ${n(by-half*ux)} Z`;
    return line(x1,y1,bx+ux,by+uy,color,width)+`<path d="${head}" fill="${color}" stroke="#102039" stroke-width=".7" stroke-linejoin="round"/>`;
  }
  function grid() {
    let s = '';
    for (let x = 40; x <= 340; x += 30) s += line(x, 24, x, 324, C.grid, 0.6);
    for (let y = 24; y <= 324; y += 30) s += line(40, y, 340, y, C.grid, 0.6);
    return s;
  }
  function signedBar(label, value, y, color) {
    const cx = 550, scale = 95, end = cx + scale * value;
    return text(425, y + 5, label, color, 17, 'start', 'math') + line(455, y, 645, y, C.grid, 5) + line(cx, y - 10, cx, y + 10, C.muted, 1) + line(cx, y, end, y, color, 5) + circle(end, y, 3, color, color) + text(690, y + 5, projectionValue(value), C.ink, 13, 'end');
  }
  function vector(theta) {
    const narrow = window.matchMedia('(max-width: 640px)').matches;
    $('vector-svg').setAttribute('viewBox', narrow ? '0 0 380 695' : '0 0 720 350');
    const delta = values.offset * Math.PI / 180, frame = theta + delta;
    const v = point(theta, 112), d = point(frame, 145), q = point(frame + Math.PI / 2, 145);
    const dneg = point(frame + Math.PI, 145), qneg = point(frame - Math.PI / 2, 145);
    const proj = point(frame, 112 * Math.cos(delta)), qproj=point(frame+Math.PI/2,-112*Math.sin(delta));
    let s = grid() + circle(190, 174, 112, C.grid);
    s += arrow(40, 174, 350, 174, C.muted, 1) + arrow(190, 324, 190, 20, C.muted, 1);
    s += text(348, 193, 'α', C.muted, 15) + text(203, 29, 'β', C.muted, 15);
    s += arrow(...dneg, ...d, C.coral, 1.6) + arrow(...qneg, ...q, C.blue, 1.6);
    s += text(d[0] + 9, d[1], 'd', C.coral, 18, 'middle', 'math') + text(q[0] + 9, q[1], 'q', C.blue, 18, 'middle', 'math');
    s += line(...v, ...proj, C.coral, 1.3, '4 4') + line(...v, ...qproj, C.blue, 1.3, '4 4');
    s += arrow(190,174,...proj,C.coral,3) + arrow(190,174,...qproj,C.blue,3);
    s += arrow(190, 174, ...v, C.cyan, 3);
    s += text(190, 343, `θ = ${Math.round((theta % TAU + TAU) % TAU * 180 / Math.PI)%360}°`, C.ink, 13, 'middle');
    s = '<g>' + s + '</g><g transform="' + (narrow ? 'translate(-385,365)' : '') + '">' + text(425, 35, '三相瞬时量 / p.u.', C.muted, 12);
    s += signedBar('a', Math.cos(theta), 75, C.coral) + signedBar('b', Math.cos(theta - TAU / 3), 115, C.cyan) + signedBar('c', Math.cos(theta + TAU / 3), 155, C.blue);
    s += text(425, 210, '旋转坐标投影 / p.u.', C.muted, 12);
    s += signedBar('d', Math.cos(delta), 250, C.coral) + signedBar('q', -Math.sin(delta), 292, C.blue);
    draw('vector-svg', s + '</g>');
    $('id-value').textContent = projectionValue(Math.cos(delta));
    $('iq-value').textContent = projectionValue(-Math.sin(delta));
  }
  function pwm(theta) {
    const narrow = window.matchMedia('(max-width: 640px)').matches;
    $('pwm-svg').setAttribute('viewBox', narrow ? '0 0 380 710' : '0 0 720 350');
    const a = (theta % TAU + TAU) % TAU, sector = Math.floor(a / (TAU / 6)), gamma = a - sector * TAU / 6;
    const r = Math.sqrt(3) / 2 * values.modulation;
    const l1 = r * Math.sin(Math.PI / 3 - gamma) / Math.sin(Math.PI / 3), l2 = r * Math.sin(gamma) / Math.sin(Math.PI / 3), l0 = Math.max(0, 1 - l1 - l2);
    const vertices = Array.from({ length: 6 }, (_, k) => point(k * TAU / 6, 130));
    const target = point(a, 130 * r), part = point(sector * TAU / 6, 130 * l1);
    let s = grid() + `<polygon points="${vertices.map(p => p.join(',')).join(' ')}" fill="#182e48" stroke="${C.muted}" stroke-width="1.2"/>`;
    s += circle(190, 174, 130 * Math.sqrt(3) / 2, C.muted, 'none', .8);
    vertices.forEach((p, k) => { s += line(190, 174, ...p, C.grid, 1) + circle(...p, 3, C.muted, C.muted); const label = point(k * TAU / 6, 147); s += text(...label, `V${k + 1}`, C.muted, 13, 'middle'); });
    s += arrow(190, 174, ...part, C.coral, 4) + arrow(...part, ...target, C.blue, 4) + arrow(190, 174, ...target, C.cyan, 2.8);
    s += circle(190,174,2,C.ink,C.ink) + text(190, 343, '理想电压空间 / 有效矢量长度 = 1', C.muted, 12, 'middle');
    s = '<g>' + s + '</g><g transform="' + (narrow ? 'translate(-365,365)' : '') + '">' + text(405, 55, '一个周期，三份时间', C.ink, 19);
    [[`λ₁ · V${sector + 1}`, l1, C.coral], [`λ₂ · V${(sector + 1) % 6 + 1}`, l2, C.blue], ['λ₀ · 零矢量', l0, C.muted]].forEach(([label, value, color], i) => {
      const y = 100 + i * 68;
      s += text(405, y, label, color, 13) + text(685, y, `${(value * 100).toFixed(1)}%`, C.ink, 15, 'end');
      s += `<rect x="405" y="${y + 14}" width="280" height="10" rx="2" fill="${C.grid}"/><rect x="405" y="${y + 14}" width="${n(280 * value)}" height="10" rx="2" fill="${color}"/>`;
    });
    s += text(405, 316, 'λ₁ + λ₂ + λ₀ = 100%', C.muted, 14);
    draw('pwm-svg', s + '</g>');
    $('sector-value').textContent = sector + 1;
    $('zero-value').textContent = `${(l0 * 100).toFixed(1)}%`;
  }
  function filter() {
    const tau = values.tau, x = t => 65 + 120 * t, y = value => 280 - value * 210;
    let s = '';
    for (let i = 0; i <= 5; i++) s += line(x(i), 40, x(i), 280, C.grid) + text(x(i), 305, `${i}`, C.muted, 13, 'middle');
    for (let i = 0; i <= 4; i++) s += line(65, y(i / 4), 665, y(i / 4), C.grid) + text(50, y(i / 4) + 5, (i / 4).toFixed(2), C.muted, 12, 'end');
    s += line(65, 280, 65, 70, C.muted, 2, '5 5') + line(65, 70, 665, 70, C.muted, 2, '5 5');
    const path = Array.from({ length: 251 }, (_, i) => `${i ? 'L' : 'M'}${n(x(i / 50))} ${n(y(1 - Math.exp(-i / 50 / tau)))}`).join(' ');
    s += `<path d="${path}" fill="none" stroke="${C.cyan}" stroke-width="3"/>`;
    s += line(x(tau), 280, x(tau), y(1 - Math.exp(-1)), C.coral, 1.5, '4 4') + circle(x(tau), y(1 - Math.exp(-1)), 5, C.coral, C.coral);
    s += text(x(tau) + 12, y(1 - Math.exp(-1)) + 5, 'τ → 63.2%', C.coral, 14);
    const t = scan % 5;
    s += circle(x(t), y(1 - Math.exp(-t / tau)), 6, C.ink, C.cyan, 2) + text(665, 35, `t = ${t.toFixed(2)} s`, C.ink, 13, 'end');
    s += text(65, 25, '输出 y / p.u.', C.muted, 12) + text(665, 337, '时间 t / s', C.muted, 12, 'end');
    draw('filter-svg', s);
    $('settling-value').textContent = `${(-Math.log(0.05) * tau).toFixed(2)} s`;
    $('cutoff-value').textContent = `${(1 / (TAU * tau)).toFixed(2)} Hz`;
  }
  function draw(id, content) {
    const svg = $(id);
    let group = svg.querySelector('g');
    if (!group) { group = document.createElementNS('http://www.w3.org/2000/svg', 'g'); group.setAttribute('aria-hidden', 'true'); svg.appendChild(group); }
    group.innerHTML = content;
  }
  function render() {
    const theta = angle + values.phase * Math.PI / 180;
    vector(theta); pwm(theta); filter();
  }
  function labels() {
    $('frequency-value').textContent = `${values.frequency.toFixed(2)} Hz`;
    $('phase-value').textContent = `${values.phase}°`;
    $('offset-value').textContent = `${values.offset}°`;
    $('modulation-value').textContent = values.modulation.toFixed(2);
    $('tau-value').textContent = `${values.tau.toFixed(2)} s`;
  }
  function setPlaying(next) {
    cancelAnimationFrame(raf);
    running = next; last = null;
    $('play').textContent = running ? '暂停动画' : '播放动画';
    $('play').setAttribute('aria-pressed', String(running));
    if (running) raf = requestAnimationFrame(tick);
  }
  function tick(timestamp) {
    if (!running) return;
    if (last !== null) { const dt = Math.min((timestamp - last) / 1000, 0.1); angle = (angle + dt * TAU * values.frequency) % TAU; scan = (scan + dt) % 5; }
    last = timestamp;
    if (timestamp - lastRender >= 32) { render(); lastRender = timestamp; }
    raf = requestAnimationFrame(tick);
  }
  Object.keys(values).forEach(key => $(key).addEventListener('input', event => { values[key] = Number(event.target.value); labels(); render(); }));
  $('play').addEventListener('click', () => setPlaying(!running));
  $('reset').addEventListener('click', () => { setPlaying(false); angle = 0; scan = 0; Object.assign(values, { frequency: 0.2, phase: 0, offset: 30, modulation: 0.75, tau: 0.6 }); Object.keys(values).forEach(key => { $(key).value = values[key]; }); labels(); render(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) setPlaying(false); });
  motion.addEventListener('change', () => { if (motion.matches) setPlaying(false); updateMotionNote(); });
  function updateMotionNote() { $('motion-note').textContent = motion.matches ? '已按减少动态效果偏好暂停；可手动播放或拖动参数。' : '动画为教学慢放，不表示电机实际运行速度。'; }
  window.addEventListener('resize', render);
  labels(); render(); updateMotionNote();
  // Start paused: readers choose when to move, including on low-power devices.
})();
