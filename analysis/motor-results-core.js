/* Time-domain, three-phase and order measurements on existing CSV records. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./record-spectrum-core.js'));
  else root.MotorResults = factory(root.RecordSpectrum);
})(globalThis, function (fft) {
  'use strict';

  const tau = 2 * Math.PI;
  const limits = {step: 4, phase: 8, order: 64};

  function parse(text, tool) {
    return fft.parse(text, limits[tool]);
  }

  // Reserve recognized columns before filling in the gaps. CSV column order is
  // arbitrary, and the two order-tracking channels can both contain shaft data.
  function suggestedColumns(names, tool) {
    const labels = names.map(name => name.trim().replace(/\s*[\[［(（][^\]］)）]*[\]］)）]$/, '').trim());
    const axes = /rpm|shaft|机械角|轴角|机械转速|转速|speed|(?:^|[_\s\[(])(?:rev|deg)(?:$|[\])_\s])|°/i;
    const tests = {
      step: {
        reference: /reference|(?:^|[\s_-])(?:ref|cmd|setpoint)(?:[\s_-]|$)|command|给定|目标|指令/i,
        signal: /feedback|(?:^|[\s_-])(?:fb|meas|measured|actual)(?:[\s_-]|$)|反馈|实测|实际/i,
      },
      phase: {
        a: /^(?:a(?:相|$|[_\s])|i_?a(?:相|_|$|\s))/i,
        b: /^(?:b(?:相|$|[_\s])|i_?b(?:相|_|$|\s))/i,
        c: /^(?:c(?:相|$|[_\s])|i_?c(?:相|_|$|\s))/i,
      },
      order: {shaft: axes, signal: /vibration|accel|torque|振动|转矩|加速度|signal|信号/i},
    }[tool];
    const selected = {}, used = new Set();
    for (const matchOnly of [true, false]) {
      for (const [key, test] of Object.entries(tests)) {
        if (key in selected) continue;
        const available = i => !used.has(i);
        const signal = tool === 'order' && key === 'signal';
        let index = names.findIndex((name, i) => available(i) &&
          (!signal || !axes.test(name)) && (!matchOnly || test.test(key === 'shaft' ? name : labels[i])));
        if (index < 0 && !matchOnly) index = names.findIndex((_,i) => available(i));
        if (index >= 0) {
          selected[key] = index;
          used.add(index);
        }
      }
    }
    return selected;
  }

  function windowRows(data, start, end, minimum) {
    const {rows} = data;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end ||
        start < rows[0][0] || end > rows.at(-1)[0]) {
      throw Error('开始与结束时间须在记录范围内，且结束晚于开始。');
    }
    const first = rows.findIndex(row => row[0] >= start);
    let after = first;
    while (after < rows.length && rows[after][0] <= end) after++;
    if (after - first < minimum) throw Error('所选区间至少需要 '+minimum+' 个样本。');
    return {first, rows: rows.slice(first, after)};
  }

  function columns(data, selected) {
    if (new Set(selected).size !== selected.length ||
        selected.some(index => !Number.isInteger(index) || index < 0 || index >= data.names.length)) {
      throw Error('请选择不同的有效 CSV 列。');
    }
    return selected.map(index => index + 1);
  }

  function firstCrossing(rows, progress, threshold) {
    const i = progress.findIndex(value => value >= threshold);
    if (i < 0) return null;
    if (i === 0) return rows[0][0];
    const k = (threshold - progress[i - 1]) / (progress[i] - progress[i - 1]);
    return rows[i - 1][0] + k * (rows[i][0] - rows[i - 1][0]);
  }

  function step(data, {reference, signal, start, end, band}) {
    const [ref, measured] = columns(data, [reference, signal]);
    const range = windowRows(data, start, end, 3);
    const rows = range.rows;
    if (!range.first) throw Error('记录须包含阶跃前的一个样本。');
    if (!(band > 0 && band <= 25)) throw Error('稳定带宽须在 0% 与 25% 之间，且大于 0%。');
    const previous = data.rows[range.first - 1];
    const initial = previous[measured];
    const target = rows[0][ref];
    const jump = target - previous[ref];
    const tolerance = 32 * Number.EPSILON * Math.max(1e-100, Math.abs(target), Math.abs(previous[ref]));
    if (Math.abs(jump) <= tolerance) throw Error('选区起点没有给定阶跃。请选择给定刚发生跳变的采样时刻。');
    if (rows.some(row => Math.abs(row[ref] - target) > Math.abs(jump) * 1e-6 + tolerance)) {
      throw Error('选区中给定再次变化。请在下一次动作前结束分析。');
    }
    const delta = target - initial;
    if (Math.sign(delta) !== Math.sign(jump) || Math.abs(delta) <= tolerance) {
      throw Error('阶跃前反馈已达到或越过新给定。请选择从稳定起点开始的一次阶跃。');
    }
    const error = rows.map(row => target - row[measured]);
    const progress = error.map(value => 1 - value / delta);
    const t0 = rows[0][0];
    const t10 = firstCrossing(rows, progress, .1);
    const t90 = firstCrossing(rows, progress, .9);
    // Keep the coordinates used in the reported rise time. A first sample
    // beyond a threshold gives an endpoint, not a bracket for interpolation.
    const crossings=[t10,t90].map((t,j)=>{
      const fraction=j ? .9 : .1;
      return {fraction,level:initial+delta*fraction,at:t===null?null:t-t0,
        alreadyPast:progress[0]>fraction+1e-12};
    });
    const span = rows.at(-1)[0] - t0;
    const bound = Math.abs(delta) * band / 100;
    const lastOutside = error.findLastIndex(value => Math.abs(value) > bound * (1 + 1e-12));
    const hit = lastOutside + 1;
    const reachedBand = hit < rows.length - 1;
    const settling = reachedBand ? rows[hit][0] - t0 : null;
    const hold = reachedBand ? span - settling : null;
    let iae = 0;
    for (let i = 1; i < rows.length; i++) {
      iae += (Math.abs(error[i - 1]) + Math.abs(error[i])) * (rows[i][0] - rows[i - 1][0]) / 2;
    }
    const maximum = Math.max(...progress);
    const peak = rows[progress.indexOf(maximum)];
    return {
      t0, end: rows.at(-1)[0], initial, target, crossings, rise: t90 === null || t10 === null ? null : t90 - t10,
      overshoot: Math.max(0, (maximum - 1) * 100), peakAt: peak[0] - t0, peakValue: peak[measured],
      bound, settling, hold, iae, tailError: error.at(-1), rows: [previous, ...rows],
    };
  }

  function phase(data, {a, b, c, frequency, start, end}) {
    const indices = columns(data, [a, b, c]);
    const {rows} = windowRows(data, start, end, 8);
    const t0 = rows[0][0];
    const span = rows.at(-1)[0] - t0;
    if (!Number.isFinite(frequency) || frequency <= 0 || span * frequency < 1 - 1e-10) {
      throw Error('基波频率须为正，区间须覆盖至少一个基波周期。');
    }
    const gaps = rows.slice(1).map((row, i) => row[0] - rows[i][0]);
    if (Math.max(...gaps) * frequency > 1 / 8 * (1 + 1e-10)) {
      throw Error('所选区间有较大的时间空档。基波每周期至少要有 8 点的采样密度。');
    }
    // Trapezoid weights use elapsed time, including half weights at the endpoints.
    const w = rows.map((_, i) => ((gaps[i - 1] || 0) + (gaps[i] || 0)) / (2 * span));
    const mean = values => values.reduce((sum, value, i) => sum + w[i] * value, 0);
    const angles = rows.map(row => tau * frequency * (row[0] - t0));
    const cos = angles.map(Math.cos);
    const sin = angles.map(Math.sin);
    const centerCos = mean(cos);
    const centerSin = mean(sin);
    const u = cos.map(value => value - centerCos);
    const v = sin.map(value => value - centerSin);
    const uu = mean(u.map(value => value * value));
    const vv = mean(v.map(value => value * value));
    const uv = mean(u.map((value, i) => value * v[i]));
    const det = uu * vv - uv * uv;
    if (!(det > 1e-9)) throw Error('基波拟合不能分辨相位。请检查采样时间与频率。');
    const values = indices.map(index => rows.map(row => row[index]));
    const phases = values.map(series => {
      const dc = mean(series);
      const rms = Math.sqrt(mean(series.map(value => value * value)));
      const xu = mean(series.map((value, i) => (value - dc) * u[i]));
      const xv = mean(series.map((value, i) => (value - dc) * v[i]));
      const re = (xu * vv - xv * uv) / (det * Math.SQRT2);
      const im = -(xv * uu - xu * uv) / (det * Math.SQRT2);
      return {dc, rms, fundamental: Math.hypot(re, im), re, im};
    });
    function sequence(sign) {
      const parts = phases.map(({re, im}, i) => {
        const theta = sign * tau * i / 3;
        const c = Math.cos(theta), s = Math.sin(theta);
        return [re * c - im * s, re * s + im * c];
      });
      return Math.hypot(parts[0][0] + parts[1][0] + parts[2][0], parts[0][1] + parts[1][1] + parts[2][1]) / 3;
    }
    const sumRms = Math.sqrt(mean(rows.map(row => indices.reduce((sum, index) => sum + row[index], 0) ** 2)));
    const rmss = phases.map(value => value.rms);
    const averageRms = (rmss[0] + rmss[1] + rmss[2]) / 3;
    const positive = sequence(1);
    const negative = sequence(-1);
    const angleThreshold = Math.max(...rmss) * 1e-9;
    const referencePhase = phases[0].fundamental > angleThreshold ? Math.atan2(phases[0].im, phases[0].re) : null;
    for (const reading of phases) {
      const angle = (Math.atan2(reading.im, reading.re) - (referencePhase ?? 0)) * 180 / Math.PI;
      reading.angle = referencePhase === null || reading.fundamental <= angleThreshold ? null : ((angle + 540) % 360) - 180;
    }
    return {
      phases, sumRms, positive, negative, start: t0, end: rows.at(-1)[0], frequency,
      imbalance: averageRms > 0 ? 100 * Math.max(...rmss.map(rms => Math.abs(rms - averageRms))) / averageRms : null,
      negativeRatio: positive > angleThreshold ? 100 * negative / positive : null,
    };
  }

  function order(data, {signal, shaft, kind, start, end, window}) {
    const [signalIndex, shaftIndex] = columns(data, [signal, shaft]);
    const {rows} = windowRows(data, start, end, 64);
    const fromSpeed = kind === 'rpm';
    if (!fromSpeed && kind !== 'rev' && kind !== 'deg') throw Error('请选择累计轴角或转速的单位。');
    const direction = Math.sign(fromSpeed ? rows[0][shaftIndex] : rows[1][shaftIndex] - rows[0][shaftIndex]);
    if (!direction || (fromSpeed && rows.some(row => Math.sign(row[shaftIndex]) !== direction))) {
      throw Error('转轴停转或反转。请选择同向且连续旋转的区间。');
    }
    const origin = rows[0][shaftIndex];
    const turns = [0];
    let largestGap = 0, smallestGap = Infinity, rpmMin = Infinity, rpmMax = 0;
    for (let i = 1; i < rows.length; i++) {
      const before = rows[i - 1], now = rows[i], dt = now[0] - before[0];
      const travelled = fromSpeed
        ? turns[i - 1] + direction * ((before[shaftIndex] + now[shaftIndex]) / 120) * dt
        : direction * (now[shaftIndex] - origin) / (kind === 'deg' ? 360 : 1);
      const gap = travelled - turns[i - 1];
      const averageRpm = 60 * gap / dt;
      if (!(gap > 0) || !Number.isFinite(travelled) || !Number.isFinite(averageRpm)) {
        throw Error('轴角须连续、单调且已展开。停转、反转或跨零取模处请另选区间。');
      }
      turns.push(travelled);
      largestGap = Math.max(largestGap, gap);
      smallestGap = Math.min(smallestGap, gap);
      rpmMin = Math.min(rpmMin, fromSpeed ? Math.abs(now[shaftIndex]) : averageRpm);
      rpmMax = Math.max(rpmMax, fromSpeed ? Math.abs(now[shaftIndex]) : averageRpm);
    }
    if (fromSpeed) {
      rpmMin = Math.min(rpmMin, Math.abs(origin));
      rpmMax = Math.max(rpmMax, Math.abs(origin));
    }
    const span = turns.at(-1);
    if (span < 2) throw Error('所选区间不足两圈。请延长记录或选择另一段连续旋转。');
    // Do not thin the original angular sampling grid before the FFT.
    const n = 2 ** Math.ceil(Math.log2((span / smallestGap) * (1 - 1e-10)));
    if (n > fft.maxPoints) throw Error('区间内转角间隔差异过大或跨度过长。请缩短分析区间，避开停转和时间空档后再计算。');
    const dq = span / n;
    const maxOrder = Math.min(.5 / largestGap, .5 / dq);
    let at = 0;
    const angleRows = Array.from({length:n}, (_, i) => {
      const q = i * dq;
      while (turns[at + 1] < q) at++;
      const fraction = (q - turns[at]) / (turns[at + 1] - turns[at]);
      const lower = rows[at][signalIndex], upper = rows[at + 1][signalIndex];
      return [q, lower + (upper - lower) * fraction];
    });
    const spectrum = fft.calculate(angleRows, 0, 0, n, window, true);
    const bins = spectrum.bins.filter(bin => bin.frequency <= maxOrder * (1 + 1e-12));
    if (bins.length < 3) throw Error('记录在某段转角上的采样太稀疏，无法计算有用阶次。');
    const floor = 1e-9 * Math.max(...bins.map(bin => bin.amplitude));
    const peaks = bins.filter((bin, i) => i > 0 && bin.amplitude > floor &&
      bin.amplitude >= spectrum.bins[i - 1].amplitude &&
      (i + 1 === spectrum.bins.length || bin.amplitude > spectrum.bins[i + 1].amplitude))
      .sort((a, b) => b.amplitude - a.amplitude).slice(0, 5);
    return {
      span, rpmMin, rpmMax, direction, step: spectrum.df, n,
      start: rows[0][0], end: rows.at(-1)[0],
      bins: bins.map(bin => [bin.frequency, bin.amplitude]), peaks: peaks.map(bin => [bin.frequency, bin.amplitude]),
    };
  }

  function sample(tool) {
    if (tool === 'step') {
      const rows = Array.from({length:351}, (_, i) => {
        const time = i / 100;
        const t = Math.max(0, time - .5);
        return [time, time < .5 ? 500 : 800, 500 + 300 * (1 - Math.exp(-4.8*t) * (Math.cos(9*t) + (4.8/9)*Math.sin(9*t)))];
      });
      return {names:['reference[rpm]', 'feedback[rpm]'], rows};
    }
    if (tool === 'phase') {
      const rows = Array.from({length:961}, (_, i) => {
        const time = i / 2400;
        const angle = tau * 50 * time;
        return [time, 8*Math.cos(angle) + .28, 6.8*Math.cos(angle - tau/3) - .05, 7.9*Math.cos(angle + tau/3)];
      });
      return {names:['i_a[A]', 'i_b[A]', 'i_c[A]'], rows};
    }
    const rows = Array.from({length:4097}, (_, i) => {
      const time = i / 2048;
      const rev = 10*time + 5*time*time;
      const vibration = .8*Math.cos(tau*rev) + .32*Math.cos(2*tau*rev) + .25*Math.sin(tau*160*time);
      return [time, vibration, 60*(10+10*time), rev];
    });
    return {names:['vibration[mm/s]', 'speed[rpm]', 'shaft_rev'], rows};
  }

  return {parse, suggestedColumns, step, phase, order, sample};
});
