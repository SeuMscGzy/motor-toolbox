'use strict';
(() => {
  const rad = Math.PI / 180, cyan = '#75e1e9', amber = '#ffd57d', pink = '#ffa9d5', muted = '#b2c1d7', lineColor = '#526782';
  const n = (x) => Number(x.toFixed(4)), fmt = (x, d = 2) => (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toFixed(d).replace('-', '−');
  const point = (x, y) => [n(x), n(y)];
  const offset = ([x, y], len, ang) => point(x + len * Math.cos(ang), y - len * Math.sin(ang));
  const line = ([x, y], [a, b], color, w = 1, dash = false) => `<path d="M${x},${y}L${a},${b}" stroke="${color}" stroke-width="${w}" fill="none"${dash ? ' stroke-dasharray="4 4"' : ''}/>`;
  const text = ([x, y], str, color = muted, align = 'start') => `<text x="${x}" y="${y}" fill="${color}" font-size="13" text-anchor="${align}" font-family="system-ui,sans-serif">${str}</text>`;
  const dot = ([x, y], c, r = 3.4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
  function arrow(a, b, c, w = 2.5) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1.4) return '';
    const ang = Math.atan2(a[1] - b[1], b[0] - a[0]), head = Math.min(9, len * 0.49);
    const left = offset(b, head, ang + 2.66), right = offset(b, head, ang - 2.66);
    return line(a, b, c, w) + `<path d="M${b}L${left}L${right}Z" fill="${c}"/>`;
  }
  // SVG y grows down; positive mathematical angles must still appear counterclockwise.
  function angleArc(o, radius, from, to, color, w = 1.8) {
    if (Math.abs(to - from) < 0.026) return '';
    const a = offset(o, radius, from), b = offset(o, radius, to);
    return `<path d="M${a}A${radius},${radius} 0 0,${to > from ? 0 : 1} ${b}" fill="none" stroke="${color}" stroke-width="${w}"/>` +
      arrow(offset(o, radius, to - Math.sign(to - from) * Math.min(.20, Math.abs(to - from)*.65)), b, color, w);
  }
  function park(step, v) {
    const delta = step === 2 ? -360 * 400 * v * 1e-6 : step === 1 ? v : 0;
    const a = delta * rad, id = 10 * Math.sin(a), iq = 10 * Math.cos(a);
    const o = [193, 132], i = offset(o, 87, Math.PI / 2), d = offset(o, 8.7 * id, a), q = offset(o, 8.7 * iq, a + Math.PI / 2);
    const axes = line([63, 132], [323, 132], lineColor, 1, true) + line([193, 12], [193, 252], lineColor, 1, true);
    const used = arrow(offset(o, -120, a), offset(o, 120, a), muted, 1.3) + arrow(offset(o, -104, a + Math.PI / 2), offset(o, 105, a + Math.PI / 2), muted, 1.3);
    const arc = Math.abs(delta) < 1.5 ? '' :
      `<g data-angle-arc="${delta > 0 ? 'positive' : 'negative'}">${angleArc(o, 43, 0, a, amber)}</g>`;
    const svg = axes + used + arc + line(i, d, amber, 1.15, true) + line(i, q, pink, 1.15, true) + arrow(o, d, amber, 3) + arrow(o, q, pink, 5) + arrow(o, i, cyan, Math.abs(delta) < 0.1 ? 2.5 : 3.6) + dot(o, muted, 2.2) + text(offset(o, 133, a), 'd', amber, 'middle') + text(offset(o, 118, a + Math.PI / 2), 'q', pink, 'middle') + text([213, 40], 'i = 10 A', cyan) + (step === 0 ? '' : text([12, 24], `δ = ${fmt(delta, 2)}°`));
    return {svg, value:step === 2 ? `${v} μs` : `${fmt(v, 0)}°`, reading:`<span class="amber">i<sub>d</sub> = ${fmt(id)} A</span> · <span class="pink">i<sub>q</sub> = ${fmt(iq)} A</span>`};
  }
  const orders = (step, deg) => {
    const order = [-5, -6, 6][step], phi = order * deg * rad, o = [100, 123], end = offset(o, 64, phi);
    const y = 123 - 59 * Math.cos(phi), x = 205 + 174 * deg / 360;
    const wave = (lastDeg) => {
      const segments = Math.max(1, Math.ceil(lastDeg * 2 / 3));
      return Array.from({length: segments + 1}, (_, k) => {
        const t = k * lastDeg / segments / 360;
        return `${k ? 'L' : 'M'}${point(205 + 174 * t, 123 - 59 * Math.cos(order * t * 2 * Math.PI))}`;
      }).join('');
    };
    const sense = Math.sign(order);
    const imaginaryAxis = step ? 'q' : 'β';
    const hint = `<g data-rotation="${sense < 0 ? 'cw' : 'ccw'}">${angleArc(o, 75, phi + sense * .14, phi + sense * .63, cyan, 2)}</g>`;
    const svg = '<circle cx="100" cy="123" r="64" stroke="#526782" fill="none"/>' +
      line([18, 123], [180, 123], lineColor) + line([100, 43],[100,203],lineColor) +
      text([177, 116], step ? 'd' : 'α', muted, 'end') + text([109, 52], step ? 'q' : 'β') +
      hint + line(o, [end[0], 123], amber, 4.4) + line(end, [end[0], 123], amber, 1, true) +
      line(o, [100, end[1]], pink, 4.4) + line(end, [100, end[1]], pink, 1, true) +
      arrow(o, end, cyan) + dot(end, cyan) +
      line([205, 123], [379, 123], lineColor) + line([205, 57], [205, 189], lineColor) +
      `<path d="${wave(360)}" fill="none" stroke="#637693" stroke-width="1.3"/>` +
      (deg > 0 ? `<path d="${wave(deg)}" fill="none" stroke="${cyan}" stroke-width="1.8"/>` : '') +
      line([x, 57], [x, 189], amber, 1.2, true) + dot([x, y], amber) +
      text([205, 208],'0°') + text([379, 208],'360°',muted,'end') + text([205, 50], 'Re{z}') +
      text([100, 221], sense < 0 ? '顺时针' : '逆时针',cyan,'middle') +
      text([100, 243], imaginaryAxis+' = '+fmt(Math.sin(phi)),pink,'middle');
    return {svg,value:`${deg}°`,reading:`有符号阶次 <b>${fmt(order,0)}</b> · 实部 ${fmt(Math.cos(phi))} · <span data-turns>已转 ${fmt(Math.abs(order * deg / 360))} 圈</span>`};
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = {park,orders};
  if (typeof document === 'undefined') return;
  const config = {park:{calc:park,ranges:[null,[-60,60,1,25,'所用坐标角误差 δ'],[0,200,1,50,'角度早于采样 Δt']]},orders:{calc:orders,ranges:Array(3).fill([0,360,1,0,'基波电角'])}};
  document.querySelectorAll('[data-demo]').forEach(section => {
    const c = config[section.dataset.demo];
    const slider = section.querySelector('[data-range]'), label = section.querySelector('.controls label'), name = document.createTextNode(''), output = section.querySelector('[data-value]'), drawing = section.querySelector('.drawing'), read = section.querySelector('[data-reading]'), player = section.querySelector('[data-play]');
    label.firstChild.replaceWith(name);
    let step = 0, frame = 0, start = null;
    function update() {const result = c.calc(step, Number(slider.value)); drawing.innerHTML = result.svg; output.textContent = result.value; slider.setAttribute('aria-valuetext', result.value); read.innerHTML = result.reading;}
    function pause() {if (frame) cancelAnimationFrame(frame); frame = 0; start = null; if (player) {player.textContent = '慢放'; player.setAttribute('aria-pressed','false');}}
    function select(k) {
      const previousAngle = slider.value;
      pause(); step = k;
      section.querySelectorAll('[data-step]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.step) === k)));
      section.querySelectorAll('[data-copy]').forEach((b) => { b.hidden = Number(b.dataset.copy) !== k; });
      const r = c.ranges[k]; slider.parentNode.hidden = !r;
      if(r){[slider.min,slider.max,slider.step,slider.value] = r; name.nodeValue = r[4] + ' '; slider.setAttribute('aria-label', r[4]);}
      else slider.value = '0';
      if (section.dataset.demo === 'orders') slider.value = previousAngle;
      update();
    }
    section.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => select(Number(b.dataset.step))));
    section.querySelectorAll('[data-jump-step]').forEach(b => b.addEventListener('click', () => {
      const k = Number(b.dataset.jumpStep);
      select(k);
      const target = section.querySelector('.scene');
      if (target) target.scrollIntoView({block:'nearest',behavior:'instant'});
      const next = section.querySelector(`[data-step="${k}"]`);
      if (next) next.focus({preventScroll:true});
    }));
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
    slider.addEventListener('input', () => {pause(); update();});
    if (player) player.addEventListener('click', () => {
      if (frame) {pause();return;}
      let origin = Number(slider.value);
      if (origin >= 360) origin = 0;
      function tick(t) {
        if (start === null) start = t;
        slider.value = String(Math.min(360, Math.round(origin + (t - start) / 36)));
        update();
        if (Number(slider.value) < 360) frame = requestAnimationFrame(tick);
        else pause();
      }
      player.textContent = '暂停'; player.setAttribute('aria-pressed','true'); frame = requestAnimationFrame(tick);
    });
    const axisPreset = section.dataset.demo === 'park' && new URLSearchParams(window.location.search).get('park') === 'axes';
    select(axisPreset ? 1 : 0);
  });
})();
