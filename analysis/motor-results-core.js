/* Time-domain, three-phase and order measurements on existing CSV records. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./record-spectrum-core.js'),require('./record-data.js'));
  else root.MotorResults = factory(root.RecordSpectrum,root.MotorData);
})(globalThis, function (fft,io) {
  'use strict';

  const tau = 2 * Math.PI;
  const limits = {step: 4, phase: 8, order: 64};

  function parse(text, tool) {
    return fft.parse(text, limits[tool]);
  }

  const shaftKinds={rpm:'rpm','r/min':'rpm','r/s':'rps','rad/s':'omega','deg/s':'dps',rev:'rev',deg:'deg','°':'deg',rad:'rad'};
  function shaftKind(name){
    const unit=io.signalLabel(name||'').unit;
    return Object.hasOwn(shaftKinds,unit)?shaftKinds[unit]:unit?'unsupported':'';
  }
  const toRpm={rpm:1,rps:60,omega:60/tau,dps:1/6};
  // Reserve recognized columns before filling in the gaps. CSV column order is
  // arbitrary, and the two order-tracking channels can both contain shaft data.
  function suggestedColumns(names, tool, selectedChannel=-1,rows=null,range=null) {
    const labels = names.map(name => name.trim().replace(/\s*[\[［(（][^\]］)）]*[\]］)）]$/, '').trim());
    const axes = /rpm|\b(?:rad|rev|turns?|r)\/s\b|shaft|theta[_\s]?m(?:echanical)?(?:$|[\s_[(])|mech(?:anical)?[_\s]?angle|机械角|轴角|机械转速|转速|speed|(?:^|[_\s\[(])(?:rev|deg)(?:$|[\])_\s])|°/i;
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
    if(tool==='step'){
      const norm=label=>label.toLowerCase().replace(/(?:_| )(?:ma|a|v|rpm|hz|nm|pu)$/,'')
        .replace(/reference|command|setpoint|feedback|actual|measured|meas|ref|cmd|fb|给定|目标|指令|实测|反馈|实际|[_\s-]/g,'');
      const pairs=[];
      labels.forEach((name,r)=>{
        if(!tests.reference.test(name))return;
        const t=norm(name);
        const y=labels.findIndex((label,i)=>i!==r&&!tests.reference.test(label)&&norm(label)===t);
        if(y>=0){
          // A decimated inner-loop update may create hundreds of short
          // plateaus. A real, isolated command is a better default. An
          // explicit channel selection always takes precedence.
          const preferred=selectedChannel===r?40:selectedChannel===y?32:0;
          const rank=rows?stepRank(rows,r+1,range):0;
          pairs.push({reference:r,signal:y,score:preferred+rank+(t==='iq'?2:0)});
        }
      });
      if(pairs.length){
        const {reference,signal}=pairs.sort((a,b)=>b.score-a.score)[0];
        return {reference,signal};
      }
    }
    if(tool==='order'){
      const feedback=names.findIndex(name=>{
        const kind=shaftKind(name);
        if(!['rpm','rps','omega','dps'].includes(kind)||/ref|cmd|command|setpoint|target|difference|error|给定|目标|偏差|指令|电角|electrical|elec_/i.test(name))return false;
        return /speed|rpm|shaft|velocity|omega|转速|机械角速度|转频|轴速/i.test(name);
      });
      if(feedback>=0){selected.shaft=feedback;used.add(feedback);}
    }
    if(tool==='order' && selectedChannel>=0 && selectedChannel<names.length && !used.has(selectedChannel) && !axes.test(names[selectedChannel])){
      selected.signal=selectedChannel;used.add(selectedChannel);
    }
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

  // Find isolated reference changes. Never replace the actual reference by
  // a filtered or reconstructed plateau. The step analysis rechecks the data.
  function stepWindows(rows,column,range=null) {
    const first=Math.max(1,range?.first??0),last=range?.last??rows.length-1;
    const windows=[];
    let k=first;
    while(k<=last-2){
      const before=rows[k-1][column],target=rows[k][column];
      const delta=Math.abs(target-before);
      const tol=32*Number.EPSILON*Math.max(1e-100,Math.abs(target),Math.abs(before));
      if(delta<=tol){k++;continue;}
      let stop=k;
      while(stop<last&&Math.abs(rows[stop+1][column]-target)<=delta*1e-6+tol)stop++;
      if(stop-k>=2)windows.push({start:k,end:stop,before,target});
      k=stop+1;
    }
    return windows;
  }
  // Ranking affects suggestions only. All original samples and every
  // plateau remain accessible to the operator in the closed-loop selector.
  function stepRank(rows,column,range=null,windows=stepWindows(rows,column,range)){
    if(!windows.length)return 0;
    const n=range?range.last-range.first+1:rows.length;
    if(windows.length<=3)return 12;
    if(windows.length*32<=n)return 8;
    return 1;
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

  function step(data, options) {
    const {first,rows}=windowRows(data,options.start,options.end,3);
    return measureStep(data,options,first,first+rows.length-1);
  }

  // Use indices for a batch. Repeated searches from the file start would
  // otherwise make a staircase log O(rows * events).
  function measureStep(data,{reference,signal,band,holdMs=0,limited=-1},first,last) {
    const [ref,measured,flag]=columns(data,limited===-1?[reference,signal]:[reference,signal,limited]);
    if (!Number.isInteger(first)||!Number.isInteger(last)||first<1||last>=data.rows.length||last<first+2)
      throw Error('记录须包含阶跃前的一个样本，且跳变后至少有三个样本。');
    if (!(band > 0 && band <= 25)) throw Error('稳定带宽须在 0% 与 25% 之间，且大于 0%。');
    if (!(Number.isFinite(holdMs)&&holdMs>=0)) throw Error('最短保持时间须为非负数，单位为 ms。');
    const rows=data.rows.slice(first,last+1),previous=data.rows[first-1];
    const initial=previous[measured],before=previous[ref],target=rows[0][ref],jump=target-before;
    const tolerance=32*Number.EPSILON*Math.max(1e-100,Math.abs(target),Math.abs(before));
    if (Math.abs(jump)<=tolerance) throw Error('选区起点没有给定阶跃。请选择给定刚发生跳变的采样时刻。');
    const flat=Math.abs(jump)*1e-6+tolerance;
    if (first>1&&Math.abs(data.rows[first-2][ref]-before)>flat)
      throw Error('跳变前的给定仍在变化。请选取有起始平台的指令，避免把斜坡的最后一拍当作阶跃。');
    if (rows.some(row=>Math.abs(row[ref]-target)>flat))
      throw Error('选区中给定再次变化。请在下一次动作前结束分析。');
    const delta=target-initial;
    if(Math.sign(delta)!==Math.sign(jump)||Math.abs(delta)<=tolerance)
      throw Error('阶跃前反馈已达到或越过新给定。请选择从稳定起点开始的一次阶跃。');
    const t0=rows[0][0],end=rows.at(-1)[0];
    const eps=32*Number.EPSILON*Math.max(1,Math.abs(t0),Math.abs(end));
    const gaps=new Float64Array(rows.length);
    let worst=0,limitedSamples=flag?0:null,firstLimit=null;
    for(let i=0;i<rows.length;i++){
      const row=rows[i],prev=i?rows[i-1]:previous;
      const dt=row[0]-prev[0];
      if (!(Number.isFinite(dt)&&dt>0)) throw Error('时间列必须严格递增。');
      if(![row[ref],row[measured],before,initial,jump,delta].every(Number.isFinite))
        throw Error('给定与反馈必须是有限数值。请检查缺失点和单位。');
      gaps[i]=dt;
      if(dt>gaps[worst])worst=i;
      if(flag){
        if(row[flag]!==0&&row[flag]!==1)throw Error('限幅标志须为 0 或 1。请核对记录或在列选择中取消该标志。');
        if(row[flag]){limitedSamples++;if(firstLimit===null)firstLimit=row[0]-t0;}
      }
    }
    const maxGap=gaps[worst],n=gaps.length;
    gaps.sort();
    const median=(gaps[(n-1)>>1]+gaps[n>>1])/2;
    if(maxGap>4*median+eps)
      throw Error('第 '+(first+worst+1)+' 个样本前的时间间隔超过中位值 4 倍。请核对丢帧或采样率变化，保留连续的一段后重算。');

    const error=rows.map(r=>target-r[measured]);
    const progress=rows.map(r=>(r[measured]-initial)/delta);
    const crossings=[.1,.9].map(fraction=>{
      const t=firstCrossing(rows,progress,fraction);
      return {fraction,level:initial+delta*fraction,at:t===null?null:t-t0,
        alreadyPast:progress[0]>fraction+1e-12};
    });
    // A point beyond the threshold at t=0 is left-censored. No fabricated
    // 0 s rise time, even when the first point has already crossed 90%.
    const rise=crossings.every(c=>c.at!==null&&!c.alreadyPast)?crossings[1].at-crossings[0].at:null;
    const underSampled=rise!==null&&!progress.some(p=>p>.1&&p<.9);
    const bound=Math.abs(delta)*band/100;
    const hit=error.findLastIndex(v=>Math.abs(v)>bound*(1+1e-12))+1;
    const inside=n-hit;
    const candidate=inside?rows[hit][0]-t0:null;
    const observed=inside?end-rows[hit][0]:0;
    const hold=inside>=2?observed:null;
    const condition=!inside?'outside':inside<2||observed+eps<holdMs/1000?'short':'settled';
    const settling=condition==='settled'?candidate:null;
    const confirm=settling===null?null:rows.find((r,i)=>i>hit&&r[0]-rows[hit][0]+eps>=holdMs/1000)[0]-t0;
    let iae=0,peak=0;
    for(let i=1;i<n;i++){
      iae+=(Math.abs(error[i-1])+Math.abs(error[i]))*(rows[i][0]-rows[i-1][0])/2;
      if(progress[i]>progress[peak])peak=i;
    }
    const overshoot=Math.max(0,(progress[peak]-1)*100);
    if(![overshoot,iae,bound,error.at(-1),...crossings.map(p=>p.level)].every(Number.isFinite))
      throw Error('计算超出有效数值范围。请检查通道单位和给定变化幅度。');
    return {t0,end,initial,before,target,crossings,rise,underSampled,
      overshoot,peakAt:rows[peak][0]-t0,peakValue:rows[peak][measured],
      bound,settling,hold,holdMs,inside,condition,candidate,confirm,median,maxGap,limitedSamples,firstLimit,
      iae,tailError:error.at(-1),rows:[previous,...rows]};
  }

  function stepSeries(data,options,windows){
    return windows.map(w=>{
      try{
        const {rows,...metrics}=measureStep(data,options,w.start,w.end);
        return {...metrics,n:rows.length-1};
      }catch(e){
        return {error:e.message,t0:data.rows[w.start][0],end:data.rows[w.end][0],before:w.before,
          target:w.target,condition:'invalid',n:w.end-w.start+1};
      }
    });
  }

  // Fortescue components. A positive ABC cosine has B lagging A by 120°.
  // Apply the same 1/3 normalization to the fundamental and every harmonic.
  function sequencePhasor(phases,sign) {
    let x=0,y=0;
    for(let j=0;j<3;j++){
      const {re,im}=phases[j],angle=sign*tau*j/3;
      const c=Math.cos(angle),s=Math.sin(angle);
      x+=re*c-im*s;
      y+=re*s+im*c;
    }
    return {re:x/3,im:y/3,rms:Math.hypot(x/3,y/3)};
  }

  function phase(data, {a, b, c, frequency, start, end}) {
    const indices = columns(data, [a, b, c]);
    const {rows} = windowRows(data, start, end, 8);
    const t0 = rows[0][0];
    const span = rows.at(-1)[0] - t0;
    const n=rows.length,dt=span/(n-1);
    const gaps = rows.slice(1).map((row, i) => row[0] - rows[i][0]);
    if(!Number.isFinite(dt)||gaps.some(gap=>!(gap>0)))
      throw Error('时间列须严格递增，且每个采样时间都应有效。');
    // A periodic record with N samples and no repeated terminal sample
    // represents N intervals. Halving its first and last samples leaks
    // higher harmonics into what should be an empty sequence component.
    const cycles = n*dt*frequency;
    const coherent=Number.isFinite(cycles)&&cycles>=.5&&
      Math.abs(cycles-Math.round(cycles))<=1e-7&&gaps.every(gap=>Math.abs(gap/dt-1)<=1e-6);
    if (!Number.isFinite(frequency) || frequency <= 0 || (!coherent && span * frequency < 1 - 1e-10)) {
      throw Error('基波频率须为正，区间须覆盖至少一个基波周期。');
    }
    if (gaps.reduce((best,v)=>Math.max(best,v),0) * frequency > 1 / 8 * (1 + 1e-10)) {
      throw Error('所选区间有较大的时间空档。基波每周期至少要有 8 点的采样密度。');
    }
    // For nonperiodic or irregular samples, integrate only over elapsed
    // time. A repeated endpoint then carries two half weights, not two full ones.
    const w = coherent ? Array(n).fill(1/n) : rows.map((_, i) => ((gaps[i - 1] || 0) + (gaps[i] || 0)) / (2 * span));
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
    const phases = values.map((series,j) => {
      if(series.some(v=>!Number.isFinite(v)))throw Error('ABC'[j]+' 相电流含有无效样本。');
      const dc = mean(series);
      const rms = Math.sqrt(mean(series.map(value => value * value)));
      const xu = mean(series.map((value, i) => (value - dc) * u[i]));
      const xv = mean(series.map((value, i) => (value - dc) * v[i]));
      const re = (xu * vv - xv * uv) / (det * Math.SQRT2);
      const im = -(xv * uu - xu * uv) / (det * Math.SQRT2);
      return {dc, rms, fundamental: Math.hypot(re, im), re, im};
    });
    const sequence=sign=>sequencePhasor(phases,sign).rms;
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
      phases, sumRms, positive, negative, zero:sequence(0), start: t0, end: rows.at(-1)[0], frequency,
      coherent, periods:coherent?Math.round(cycles):span*frequency, n, floor:angleThreshold,
      imbalance: averageRms > 0 ? 100 * Math.max(...rmss.map(rms => Math.abs(rms - averageRms))) / averageRms : null,
      negativeRatio: positive > angleThreshold ? 100 * negative / positive : null,
    };
  }

  function motion(data,{signal,shaft,kind,start,end}) {
    const [signalIndex, shaftIndex] = columns(data, [signal, shaft]);
    const {rows,first} = windowRows(data, start, end, 64);
    const fromSpeed=Object.hasOwn(toRpm,kind);
    const factor=fromSpeed?toRpm[kind]:1;
    if (!fromSpeed && kind !== 'rev' && kind !== 'deg' && kind !== 'rad') throw Error('请选择累计轴角或转速的单位。');
    const direction = Math.sign(fromSpeed ? rows[0][shaftIndex] : rows[1][shaftIndex] - rows[0][shaftIndex]);
    if (!direction || (fromSpeed && rows.some(row => Math.sign(row[shaftIndex]) !== direction))) {
      throw Error('转轴停转或反转。请选择同向且连续旋转的区间。');
    }
    const actual=shaftKind(data.names[shaftIndex-1]);
    if(actual==='unsupported')throw Error('该列的单位不能直接用作机械转速或轴角。请按实测量换算，例如电气频率还需极对数。');
    if(actual && actual!==kind)throw Error('轴数据单位与列名不一致，请核对机械转速与累计机械轴角。');
    const origin = rows[0][shaftIndex];
    const turns = [0];
    let largestGap = 0, smallestGap = Infinity, rpmMin = Infinity, rpmMax = 0;
    for (let i = 1; i < rows.length; i++) {
      const before = rows[i - 1], now = rows[i], dt = now[0] - before[0];
      const travelled = fromSpeed
        ? turns[i - 1] + direction * factor * ((before[shaftIndex] + now[shaftIndex]) / 120) * dt
        : direction * (now[shaftIndex] - origin) / (kind === 'deg' ? 360 : kind === 'rad' ? tau : 1);
      const gap = travelled - turns[i - 1];
      const averageRpm = 60 * gap / dt;
      if (!(gap > 0) || !Number.isFinite(travelled) || !Number.isFinite(averageRpm)) {
        throw Error('轴角须连续、单调且已展开。停转、反转或跨零取模处请另选区间。');
      }
      turns.push(travelled);
      largestGap = Math.max(largestGap, gap);
      smallestGap = Math.min(smallestGap, gap);
      rpmMin = Math.min(rpmMin, fromSpeed ? Math.abs(now[shaftIndex])*factor : averageRpm);
      rpmMax = Math.max(rpmMax, fromSpeed ? Math.abs(now[shaftIndex])*factor : averageRpm);
    }
    if (fromSpeed) {
      rpmMin = Math.min(rpmMin, Math.abs(origin)*factor);
      rpmMax = Math.max(rpmMax, Math.abs(origin)*factor);
    }
    const span = turns.at(-1);
    if (span < 2) throw Error('所选区间不足两圈。请延长记录或选择另一段连续旋转。');
    return {rows,first,signalIndex,shaftIndex,turns,smallestGap,largestGap,rpmMin,rpmMax,span,direction};
  }

  function order(data, options) {
    const {rows,signalIndex,turns,smallestGap,largestGap,rpmMin,rpmMax,span,direction}=motion(data,options);
    const {window}=options;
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

  return {parse, shaftKind, suggestedColumns, stepWindows, stepRank, step, stepSeries, phase, motion, order, sample,
          windowRows, columns, sequencePhasor};
});
