'use strict';
(() => {
  function response(t, split) {
    const plus = -Math.expm1(-t / (split ? 0.95 : 1));
    const minus = -Math.expm1(-t / (split ? 1.05 : 1));
    return [plus, minus, 1e3 * (plus - minus)];
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {response};
  if (typeof document === 'undefined') return;
  const section = document.querySelector('[data-cm-story]');
  if (!section) return;
  const match = section.querySelector('[data-cm-match]'), split = section.querySelector('[data-cm-split]');
  const time = section.querySelector('[data-cm-time]'), plot = section.querySelector('[data-cm-plot]');
  const read = section.querySelector('[data-cm-read]'), timeRead = section.querySelector('[data-cm-time-read]');
  let different = false;
  const x = t => +(51 + t * 65.6).toFixed(2);
  const y1 = v => +(108 - v * 75).toFixed(2);
  const y2 = v => +(196 - v * 1.35).toFixed(2);
  function path(channel, y) {
    return Array.from({length:101}, (_,j) => {
      const t = j / 20;
      return (j ? 'L' : 'M') + x(t) + ',' + y(response(t,different)[channel]);
    }).join('');
  }
  function update() {
    const t = Number(time.value), [p,m,d] = response(t,different), cx = x(t);
    const signed = (d > 0 ? '+' : '') + d.toFixed(2);
    timeRead.textContent = t.toFixed(1)+' μs';
    read.textContent = `${timeRead.textContent} · ${different ? '两路不匹配' : '两路相同'} · 差分 ${signed} mV`;
    section.querySelector('[data-cm-levels]').textContent = `同一游标：正端 ${p.toFixed(4)} V，负端 ${m.toFixed(4)} V。`;
    match.setAttribute('aria-pressed', String(!different));
    split.setAttribute('aria-pressed', String(different));
    plot.innerHTML = `<rect x="51" y="33" width="328" height="75" fill="#edf7f8"/><rect x="51" y="142" width="328" height="54" fill="#f5effa"/>
    <path d="M51 33H379 M51 108H379 M51 142H379 M51 196H379" stroke="#a5b8c8" fill="none"/>
    <path d="M${cx} 25V201" stroke="#ad6900" stroke-width="1.5" stroke-dasharray="5 4"/>
    <path data-cm-curve="plus" d="${path(0,y1)}" stroke="#115e56" stroke-width="3" fill="none"/>
    <path data-cm-curve="minus" d="${path(1,y1)}" stroke="#1769b5" stroke-dasharray="4 3" stroke-width="2" fill="none"/>
    <path d="${path(2,y2)}" stroke="#7241a2" stroke-width="2.5" fill="none"/>
    <circle cx="${cx}" cy="${y1(p)}" r="4" fill="none" stroke="#145c55" stroke-width="2"/>
    <circle cx="${cx}" cy="${y1(m)}" r="2.5" fill="#1769b5"/><circle cx="${cx}" cy="${y2(d)}" r="4" fill="#7241a2"/>
    <g fill="#244758" font-size="14" font-family="system-ui,sans-serif">
       <text x="51" y="21">节点电压（V）</text><text x="43" y="39" text-anchor="end">1</text><text x="43" y="111" text-anchor="end">0</text>
       <text x="51" y="132">正端 − 负端（mV）</text><text x="43" y="149" text-anchor="end">40</text><text x="43" y="199" text-anchor="end">0</text>
       <text x="51" y="219" text-anchor="middle">0</text><text x="215" y="219" text-anchor="middle">2.5</text><text x="379" y="219" text-anchor="end">5 μs</text>
    </g>`;
  }
  match.addEventListener('click', () => {different = false; update();});
  split.addEventListener('click', () => {different = true; update();});
  time.addEventListener('input', update);
  update();
  section.querySelector('.mechanism-controls').hidden = false;
  section.querySelector('[data-cm-control]').hidden = false;
})();
