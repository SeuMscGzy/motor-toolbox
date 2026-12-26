/* Static transducers feeding the SAME one-pole test circuit. Time is in µs.
   A sampling instant is the end of tracking, never the end of conversion. */
(function () {
  'use strict';
  const V0 = 1.65, REF = 3.3, LSB = REF / 4096, TAU = .5, ACQUIRE = .8, LATENCY = .2;
  const RS = .005, GAIN = 10, SENSITIVITY = .05, TURNS = 1000, BURDEN = 50;
  const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
  function transfer(kind, amps) {
    switch (kind) {
      case 'shunt': return {delta: amps * RS * GAIN, drop: amps * RS, power: amps * amps * RS};
      case 'open': return {delta: SENSITIVITY * amps};
      case 'closed': return {delta: amps / TURNS * BURDEN, compensation: amps / TURNS};
      default: throw new RangeError('未知传感器');
    }
  }
  function sample(kind, amps, hold) {
    const input = transfer(kind, amps);
    const target = V0 + input.delta;
    const voltage = V0 - input.delta * Math.expm1(-hold / TAU);
    const error = Math.abs(input.delta) * Math.exp(-hold / TAU);
    const steps = error / LSB;
    const ready = TAU * Math.log(Math.max(1, 2 * Math.abs(input.delta) / LSB));
    const raw = clamp(Math.floor(voltage / LSB), 0, 4095);
    const start = hold - ACQUIRE;
    return {...input, kind, amps, hold, start, trigger: Math.max(0, start - LATENCY),
      ready, target, voltage, error, steps, raw, decoded: (raw * LSB - V0) / SENSITIVITY,
      within: hold >= ready, wholeWindow: start >= ready};
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {sample, transfer};
  if (typeof document === 'undefined') return;

  const $ = id => document.getElementById('cs-' + id);
  const board = $('board');
  if (!board) return;
  const types = Array.from(board.querySelectorAll('[data-sensor]'));
  const amps = $('amps'), hold = $('hold'), play = $('play');
  const signed = (n, places = 0) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(places);
  const text = (x, y, value, style = '', align = 'middle') =>
    `<text x="${x}" y="${y}" class="${style}" text-anchor="${align}">${value}</text>`;
  const path = (d, attrs = 'class="cs-grid"') => `<path d="${d}" ${attrs}/>`;
  const dot = (x, y, r, color) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
  const mint = '#91efd4', gold = '#ffd08a', blue = '#89c7ff';
  const wire = 'class="cs-wire"';
  function arrow(d, direction, reverseColor = false, flow = true) {
    if (!direction) return '';
    const ink = reverseColor ? 'gold' : 'mint';
    const stroke = reverseColor ? gold : mint;
    const base = `fill="none" stroke="${stroke}" stroke-width="2.5"`;
    const head = `marker-${direction > 0 ? 'end' : 'start'}="url(#cs-${ink}-tip)"`;
    const anim = direction < 0 ? 'cs-direction cs-reverse' : 'cs-direction';
    return path(d, `${base} ${head} stroke-opacity="${flow ? .44 : 1}"`) +
      (flow ? path(d, `${base} class="${anim}"`) : '');
  }

  // The Hall diagrams look into the conductor. Clockwise field for positive I.
  function sensor(s) {
    const dir = Math.sign(s.amps);
    let html = text(23, 33, '传感器的稳态输出', 'cs-head', 'start');
    if (s.kind === 'shunt') {
      html += text(178, 73, `${signed(s.amps)} A　·　5 mΩ　·　${Number(s.power.toFixed(3))} W`, 'cs-mint cs-head');
      html += path('M30 115H128M228 115H326M94 115V190M262 115V190', wire);
      html += `<rect x="128" y="103" width="100" height="24" rx="4" fill="#245960" stroke="${mint}" stroke-width="2"/>`;
      html += arrow('M38 115H114', dir) + arrow('M242 115H318', dir);
      html += dot(94, 115, 4.5, mint) + dot(262, 115, 4.5, mint);
      html += text(178, 154, signed(s.drop * 1000) + ' mV', 'cs-mint');
      html += text(178, 175, '开尔文取样', 'cs-note');
      html += path('M68 190H288L178 266Z', 'fill="#194651" stroke="#86c6c9" stroke-width="2"');
      html += text(107, 211, '+', 'cs-head') + text(249, 211, '−', 'cs-head');
      html += text(178, 223, '增益 ×10', 'cs-head');
      html += path('M178 266V281', wire);
      html += text(178, 305, `${signed(s.drop * 1000)} mV × 10 = ${signed(s.delta, 2)} V`, 'cs-mint');
    } else {
      const closed = s.kind === 'closed';
      const center = closed ? 145 : 178;
      html += `<g transform="translate(${center} 158)">`;
      html += path('M19 -72 A74.46 74.46 0 1 1 -19 -72', 'fill="none" stroke="url(#cs-core)" stroke-width="26"');
      html += `<rect x="-12" y="-89" width="24" height="33" rx="4" fill="#c5f2e5" stroke="#103344" stroke-width="2"/>`;
      html += text(0, -102, '霍尔元件', 'cs-note');
      html += dot(0, 0, 21, '#194854') + `<circle r="21" fill="none" stroke="${mint}" stroke-width="2.6"/>`;
      if (dir > 0) html += path('M-9 -9L9 9M9 -9L-9 9', 'fill="none" stroke="#91efd4" stroke-width="3.3"');
      if (dir < 0) html += dot(0, 0, 6, mint);
      html += text(0, 45, signed(s.amps) + ' A', 'cs-mint cs-head');
      html += arrow('M-42 61A74 74 0 0 1 -44 -60', dir);
      if (closed) {
        // Show the two magnetomotive forces separately, not the net flux.
        html += arrow('M38 -37A53 53 0 0 1 38 37', -dir, true);
        for (let k = -24; k <= 24; k += 8)
          html += path('M58 -5L91 4', `transform="rotate(${k})" stroke="#ffd08a" stroke-width="4.5" stroke-linecap="round"`);
        html += path('M12 -73H90M125 -73H137V-31H81M81 38H137V53M137 77V89M128 89H146', wire);
        html += '<rect x="131" y="53" width="12" height="24" rx="2" stroke="#ffd08a" stroke-width="1.8" fill="#214f54"/>';
        html += text(169, 70, '50 Ω', 'cs-gold') + text(164, 94, 'V₀', 'cs-note');
        html += path('M90 -91L125 -73L90 -55Z', 'fill="#164854" stroke="#ffd08a" stroke-width="1.8"');
        html += text(106, -99, '反馈驱动', 'cs-note');
        html += text(143, 8, '1000 匝', 'cs-gold');
      } else {
        html += arrow('M44 -60A74 74 0 0 1 42 61', dir);
        html += path('M12 -73H104V-40', wire);
        html += text(111, -20, '输出', 'cs-note');
      }
      html += '</g>';
      const sense = dir > 0 ? '穿入纸面' : dir < 0 ? '穿出纸面' : '无一次电流';
      html += text(178, 272, closed ? sense + (dir ? '　·　金色为补偿磁场' : '　·　无补偿电流') :
        sense + (dir ? '　·　磁场' + (dir > 0 ? '顺时针' : '逆时针') : '　·　磁场为零'), 'cs-note');
      html += text(178, 305, closed ?
        `${signed(s.compensation * 1000)} mA × 50 Ω = ${signed(s.delta, 2)} V` :
        `${signed(s.amps)} A × 50 mV/A = ${signed(s.delta, 2)} V`, closed ? 'cs-gold' : 'cs-mint');
    }
    html += path('M23 324H333');
    html += text(178, 361, `1.65 V ${s.delta < 0 ? '−' : '+'} ${Math.abs(s.delta).toFixed(2)} V = ${s.target.toFixed(2)} V`, 'cs-val');
    $('sensor').innerHTML = html;
  }
  // One common timebase. A logarithmic inset keeps a fraction of an ADC
  // interval visible after the voltage curve has visually reached the target.
  const x = t => 435 + t * 130;
  const yVoltage = (s, v) => {
    const span = Math.max(.25, Math.abs(s.delta));
    return (s.amps < 0 ? 82 : 202) - (v - V0) * 120 / span;
  };
  const yError = steps => 319 - 15 * Math.log10(steps);
  function chart(s) {
    const span = Math.max(.25, Math.abs(s.delta));
    const sign = s.amps < 0 ? -1 : 1;
    let html = text(378, 33, '滤波后的电压 / V', 'cs-head', 'start');
    html += text(1085, 33, `触发后延迟 0.2 µs　·　采集 0.8 µs`, 'cs-note', 'end');
    html += text(378, 245, '建立误差 / 格（对数刻度）', 'cs-head', 'start');
    const baseline = yVoltage(s, V0);
    for (let i = 0; i <= 5; i++) {
      html += path(`M${x(i)} 67V215M${x(i)} 264V361`);
      html += text(x(i), 381, i + (i === 5 ? ' µs' : ''), 'cs-note');
    }
    for (let i = 0; i <= 2; i++) {
      const v = V0 + sign * i * span / 2;
      const y = yVoltage(s, v);
      html += path(`M435 ${y}H1085`);
      html += text(423, y + 5, Number(v.toFixed(3)), 'cs-note', 'end');
    }
    let curve = '';
    for (let i = 0; i <= 200; i++) {
      const time = i / 40;
      const v = V0 - s.delta * Math.expm1(-time / TAU);
      curve += `${i ? 'L' : 'M'}${x(time)} ${yVoltage(s, v).toFixed(2)}`;
    }
    html += path(`${curve}V${baseline}H435Z`, 'fill="url(#cs-fill)"');
    html += path(`M435 ${yVoltage(s, s.target)}H1085`, 'stroke="#ccdde5" stroke-dasharray="6 6" fill="none"');
    html += path(curve, 'fill="none" stroke="#91efd4" stroke-width="3.2" stroke-linejoin="round"');
    if (s.amps === 0) {
      html += text(753, 316, '没有电流阶跃，建立误差始终为零。', 'cs-mint');
    } else {
      const boundary = yError(.5);
      html += `<rect x="435" y="${boundary}" width="650" height="${361-boundary}" fill="#80dabc" opacity=".105"/>`;
      for (const level of [1000, 10, .5, .01]) {
        const y = yError(level);
        html += path(`M435 ${y}H1085`, level === .5 ?
          'stroke="#bee9da" stroke-dasharray="5 5" fill="none"' : 'class="cs-grid"');
        html += text(423, y + 5, level, level === .5 ? 'cs-mint' : 'cs-note', 'end');
      }
      const first = Math.abs(s.delta) / LSB;
      html += path(`M435 ${yError(first)}L1085 ${yError(first * Math.exp(-5 / TAU))}`,
        'fill="none" stroke="#91efd4" stroke-width="2.8"');
      html += dot(x(s.ready), boundary, 4.5, mint);
    }
    $('static').innerHTML = html;
  }
  const timeLabel = n => n.toFixed(2).replace(/0$/, '');
  // The two pointers use unrounded voltages. A shared code is not proof of settling.
  function quantizer(s) {
    const goal = s.target / LSB, steady = Math.floor(goal), first = steady - 3;
    const unit = 650 / 7, left = 435, bx = x => left + (x - first) * unit;
    const live = s.voltage / LSB, pos = bx(live);
    const off = live < first || live >= first + 7;
    const measuring = off ? (live < first ? '在图左侧' : '在图右侧') :
      s.raw === steady ? '与稳态同码' : '距稳态 ' + Math.abs(steady - s.raw) + ' 码';
    let html = path('M25 394H1086');
    html += text(26, 418, '锁存 ' + s.raw + ' 码　' + measuring, 'cs-gold cs-head', 'start');
    html += text(26, 443, '稳态 ' + steady + ' 码　每格 ' + (LSB * 1000).toFixed(3) + ' mV', 'cs-mint', 'start');
    for (let i = 0; i < 7; i++) {
      const c = first + i, x = bx(c), active = c === s.raw;
      const tone = active ? gold : c === steady ? mint : '#94b5bd';
      html += `<rect x="${x+1.5}" y="411" width="${unit-3}" height="29" rx="4" fill="${tone}" fill-opacity="${active ? .16 : .066}" stroke="${tone}" stroke-opacity="${active || c === steady ? .96 : .29}"/>`;
      html += text(x + unit / 2, 431, c, active ? 'cs-gold cs-head' : c === steady ? 'cs-mint cs-head' : 'cs-note');
    }
    html += path(`M${bx(goal)} 440l-6 9h12Z`, 'fill="' + mint + '"');
    html += path(off ? (live < first ? 'M419 425l10 -6v12Z' : 'M1101 425l-10 -6v12Z') :
      `M${pos} 411l-6 -9h12Z`, 'fill="' + gold + '"');
    $('quantizer').innerHTML = html;
  }
  function probe(s) {
    const t = x(s.hold), start = x(s.start), trig = x(s.trigger), y = yVoltage(s, s.voltage);
    let html = `<rect x="${start}" y="66" width="${t-start}" height="149" fill="${blue}" opacity=".17"/>`;
    html += text(trig, 57, '触发', 'cs-note');
    html += path(`M${trig} 66V215`, 'stroke="#89c7ff" stroke-dasharray="4 4" fill="none"');
    html += path(`M${start} 66V215`, 'stroke="#89c7ff" fill="none"');
    html += text(t, 57, timeLabel(s.hold) + ' µs', 'cs-gold cs-head');
    html += path(`M${t} 66V215M${t} 264V361`, 'fill="none" stroke="#ffd08a" stroke-width="2.2"');
    html += dot(t, y, 10, '#ffd08a30') + dot(t, y, 5, gold);
    html += text(1085, 245, s.amps ? `半格界限　${s.ready.toFixed(3)} µs` : '无须等待', 'cs-mint', 'end');
    if (s.amps) {
      const initialError = Math.abs(s.delta) * Math.exp(-s.start / TAU) / LSB;
      html += `<rect x="${start}" y="264" width="${t-start}" height="97" fill="${blue}" opacity=".14"/>`;
      html += `<circle cx="${start}" cy="${yError(initialError)}" r="4.5" stroke="${blue}" stroke-width="2.5" fill="#0e2b39"/>`;
      html += dot(t, yError(s.steps), 10, '#ffd08a30') + dot(t, yError(s.steps), 5, gold);
    }
    $('sample').innerHTML = html;
  }

  let kind = 'shunt', playing = false, animation = 0, paused = false;
  const show = (id, value) => { $(id).textContent = value; };
  function render(staticChanged = false) {
    const s = sample(kind, Number(amps.value), Number(hold.value));
    if (staticChanged) {
      for (const b of types) b.setAttribute('aria-pressed', String(b.dataset.sensor === kind));
      sensor(s);
      chart(s);
      show('amps-val', signed(s.amps) + ' A');
      amps.setAttribute('aria-valuetext', signed(s.amps) + ' 安培');
    }
    probe(s);
    quantizer(s);
    show('time-val', timeLabel(s.hold) + ' µs');
    hold.setAttribute('aria-valuetext', timeLabel(s.hold) + ' 微秒');
    show('voltage', s.voltage.toFixed(6) + ' V');
    show('error', `${(s.error*1000).toFixed(3)} mV`);
    show('code', s.raw);
    show('current', signed(s.decoded, 3) + ' A');
    $('result').classList.toggle('cs-early', !s.within);
    const time = `${timeLabel(s.trigger)} µs 触发，${timeLabel(s.start)} µs 开始采集，${timeLabel(s.hold)} µs 锁存。`;
    const condition = !s.within ? '超过半格预算，电压仍偏向零点。' :
      s.wholeWindow ? '整个采集区间都在半格以内。' : '锁存时已在半格内，采集开始时尚未达标。';
    const verdict = s.amps ? `还差 ${s.steps.toFixed(3)} 格，${condition}` : '输入为零，输出保持在零点电压。';
    show('verdict', time + verdict);
    const name = types.find(b => b.dataset.sensor === kind).textContent;
    const report = `${name}，${signed(s.amps)} A，稳态 ${s.target.toFixed(2)} V。${time}${verdict}原码 ${s.raw}，回算 ${signed(s.decoded,3)} A。`;
    show('graph-desc', report);
    if (!playing) show('status', report);
  }
  function playback(active) {
    playing = active;
    play.setAttribute('aria-pressed', String(active));
    play.textContent = active ? '暂停扫描' : paused ? '继续扫描' : '扫描时刻';
    board.classList.toggle('cs-running', active);
    if (!active) cancelAnimationFrame(animation);
  }
  function stop(resume = false) {
    paused = resume;
    playback(false);
    show('status', $('graph-desc').textContent);
  }
  function scan() {
    if (playing) { stop(true); return; }
    const initial = paused ? Number(hold.value) : 1;
    playback(true);
    // Evaluate the same first-order response at each instant. The three dwell
    // points let the reader compare code equality, hold error and full-window error.
    const points = [initial, ...[2.8, 3.6, 4.4, 5].filter(t => t > initial)];
    const start = performance.now();
    let last = start, elapsed = 0;
    function tick(now) {
      if (!playing) return;
      elapsed += Math.min(100, Math.max(0, now - last)) * (Number(board.dataset.playbackRate) || 1);
      last = now;
      let dt = elapsed, t = initial;
      for (let j = 1; j < points.length; j++) {
        const duration = (points[j] - t) * 1400;
        if (dt < duration) { t += dt / 1400; break; }
        dt -= duration;
        t = points[j];
        if (dt < 980) break;
        dt -= 980;
      }
      const pos = Math.round(t * 100) / 100;
      if (Number(hold.value) !== pos) { hold.value = String(pos); render(); }
      if (pos === 5) stop();
      else animation = requestAnimationFrame(tick);
    }
    tick(start);
  }
  types.forEach(b => b.addEventListener('click', () => {
    stop(); kind = b.dataset.sensor; render(true);
  }));
  amps.addEventListener('input', () => { stop(); render(true); });
  hold.addEventListener('keydown', e => {
    if (e.shiftKey || !['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].includes(e.key)) return;
    e.preventDefault(); stop();
    const sign = ['ArrowUp','ArrowRight'].includes(e.key) ? 1 : -1;
    hold.value = (Number(hold.value) + sign * .1).toFixed(2);
    render();
  });
  hold.addEventListener('input', () => { stop(); render(); });
  $('reset').addEventListener('click', () => {
    stop(); kind = 'shunt'; amps.value = '10'; hold.value = '2.8'; render(true);
  });
  play.addEventListener('click', scan);
  const drag = $('drag');
  function scrub(e) {
    const bounds = drag.getBoundingClientRect();
    const tenth = Math.round((e.clientX - bounds.left) * 50 / bounds.width);
    hold.value = String(clamp(tenth, 10, 50) / 10);
    render();
  }
  drag.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    stop(); drag.setPointerCapture(e.pointerId); scrub(e);
  });
  drag.addEventListener('pointermove', e => { if (drag.hasPointerCapture(e.pointerId)) scrub(e); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) stop(true); });
  if ('IntersectionObserver' in window) new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting && playing) stop(true);
  }).observe(board);
  render(true);
  board.hidden = false;
})();
