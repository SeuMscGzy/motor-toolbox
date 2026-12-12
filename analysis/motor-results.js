(function () {
  'use strict';
  const core = globalThis.MotorResults;
  const tool = document.body.dataset.measurement;
  const $ = name => document.getElementById('measure-' + name);
  const form = $('form'), plot = $('plot');
  const channels = {step:['reference','signal'], phase:['a','b','c'], order:['signal','shaft']}[tool];
  const tau = 2 * Math.PI;
  const palette = ['#80e0cb', '#ffc191', '#a7bafc'];
  const ns = 'http://www.w3.org/2000/svg';
  let data, revision = 0, exported = null;

  function fmt(value) {
    if (value === null) return '—';
    if (value === 0) return '0';
    if (Math.abs(value) >= 1e6 || Math.abs(value) < .001) return value.toExponential(3);
    return String(Number(value.toPrecision(6)));
  }

  function status(message, error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('is-error', error);
  }

  function resetResult() {
    exported = null;
    $('results').hidden = true;
    $('export').disabled = true;
  }

  const headerTests = {
    reference: /(?:reference|^ref(?:_|$)|cmd|command|给定)/i,
    a: /^(?:a(?:相|$|\[|\s)|i_?a(?:_|$|\[|\s))/i,
    b: /^(?:b(?:相|$|\[|\s)|i_?b(?:_|$|\[|\s))/i,
    c: /^(?:c(?:相|$|\[|\s)|i_?c(?:_|$|\[|\s))/i,
    shaft: /(?:rpm|shaft|机械角|机械转速|speed)/i,
  };

  function defaultColumns() {
    const used = new Set();
    for (const key of tool === 'order' ? ['shaft','signal'] : channels) {
      const match = data.names.findIndex((name, i) => !used.has(i) && headerTests[key]?.test(name));
      const index = match >= 0 ? match : data.names.findIndex((_, i) => !used.has(i));
      $(key).replaceChildren(...data.names.map((name, i) => {
        const el = new Option(name, String(i));
        el.selected = i === index;
        return el;
      }));
      used.add(index);
    }
  }

  function angleUnit() {
    const name = data.names[Number($('shaft').value)];
    if (/rev(?:$|\]|_)/i.test(name)) $('kind').value = 'rev';
    else if (/deg|°/i.test(name)) $('kind').value = 'deg';
    else if (/rpm|speed|转速/i.test(name)) $('kind').value = 'rpm';
  }

  function setStepTime() {
    const ref = Number($('reference').value) + 1;
    const step = data.rows.findIndex((row, i) => i > 0 && row[ref] !== data.rows[i - 1][ref]);
    $('start').value = String(data.rows[Math.max(0, step)][0]);
  }

  function clearErrors() {
    for (const field of form.querySelectorAll('[aria-invalid]')) {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    }
  }

  function load(record, name, sample = false) {
    if (record.names.length < channels.length) throw Error('这项分析至少需要 '+channels.length+' 个不同通道。');
    if (sample) form.reset();
    clearErrors();
    data = record;
    $('origin').textContent = name;
    resetResult();
    defaultColumns();
    const first = data.rows[0][0], last = data.rows.at(-1)[0];
    $('start').min = $('end').min = String(first);
    $('start').max = $('end').max = String(last);
    $('end').value = String(last);
    $('start').value = String(first);
    if (tool === 'step') {
      setStepTime();
    } else if (tool === 'phase') {
      $('frequency').value = sample ? '50' : '';
    } else {
      $('kind').value = 'rpm';
      angleUnit();
    }
    if (sample) calculate();
    else status('已读入 '+record.rows.length+' 点。'+(tool === 'phase' ? '填写电气基波频率，确认三相通道后计算。' : '确认列与时间范围后计算。'));
  }

  function unit(name) {
    const bracket = /[\[［]([^\]］]+)[\]］]$/.exec(name);
    if (bracket) return bracket[1].trim();
    return /_(mA|A|mV|V|rpm|rad|deg|Hz|W|Nm|pu)$/.exec(name)?.[1] ?? '';
  }

  function valueWithUnit(value, unitName) {
    return value === null ? '—' : fmt(value) + (unitName ? ' ' + unitName : '');
  }

  function sharedUnit(options, names) {
    const units = names.map(name => unit(data.names[options[name]])).filter(Boolean);
    if (new Set(units).size > 1) throw Error('所选通道标注了不同单位。请先统一单位。');
    return units[0] ?? '';
  }

  function svg(tag, attributes, label) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    if (label) node.textContent = label;
    plot.append(node);
  }

  function ticks(min, max) {
    const target = (max - min) / 5;
    const decade = 10 ** Math.floor(Math.log10(target));
    if (!decade) return [min,max];
    const step = [1,2,2.5,5,10].find(value => value * decade >= target) * decade;
    const first = Math.ceil(min / step - 1e-12);
    const last = Math.floor(max / step + 1e-12);
    return Array.from({length:last-first+1}, (_, i) => (first + i) * step);
  }

  function axes(xMin, xMax, yMin, yMax, xUnit) {
    const left = 83, right = 790, top = 20, bottom = 242;
    const x = t => left + (t - xMin) * (right - left) / (xMax - xMin);
    const y = v => bottom - (v - yMin) * (bottom - top) / (yMax - yMin);
    for (const value of ticks(xMin, xMax)) {
      const px = x(value);
      svg('path', {d:'M'+px+' '+top+'V'+bottom, class:'measure-grid'});
      svg('text', {x:px, y:bottom+19, 'text-anchor':'middle'}, fmt(value));
    }
    for (const value of ticks(yMin, yMax)) {
      const py = y(value);
      svg('path', {d:'M'+left+' '+py+'H'+right, class:'measure-grid'});
      svg('text', {x:left-8, y:py+4, 'text-anchor':'end'}, fmt(value));
    }
    svg('text', {x:(left+right)/2, y:bottom+42, 'text-anchor':'middle'}, xUnit);
    return {x,y,top,bottom};
  }

  function makeTable(caption, headers, rows) {
    const table = document.createElement('table');
    table.createCaption().textContent = caption;
    const top = table.createTHead().insertRow();
    for (const header of headers) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = header;
      top.append(th);
    }
    const body = table.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      for (const value of row) tr.insertCell().textContent = value;
    }
    $('table').replaceChildren(table);
  }

  function drawStep(result, options, unitName) {
    const rows = result.rows, a = options.reference + 1, b = options.signal + 1;
    const extrema = rows.flatMap(row => [row[a],row[b]]);
    const low = Math.min(...extrema, result.target - result.bound);
    const high = Math.max(...extrema, result.target + result.bound);
    const padding = .06 * (high - low);
    const {x,y,top,bottom} = axes(rows[0][0]-result.t0, result.end-result.t0, low-padding, high+padding, '相对阶跃时刻 / s');
    svg('rect', {x:x(0), y:y(result.target+result.bound), width:x(result.end-result.t0)-x(0), height:y(result.target-result.bound)-y(result.target+result.bound), fill:'#77b3a3', opacity:.17});
    svg('line', {x1:x(0), x2:x(0), y1:top, y2:bottom, stroke:'#b1c1d1', 'stroke-dasharray':'5 4'});
    for (const [column, color] of [[a, palette[1]], [b, palette[0]]]) {
      const path = rows.map((row, i) => {
        const px = x(row[0]-result.t0).toFixed(2), py = y(row[column]).toFixed(2);
        if (!i) return 'M'+px+' '+py;
        return column === a ? 'H'+px+'V'+py : 'L'+px+' '+py;
      }).join(' ');
      svg('path', {d:path, fill:'none', stroke:color, 'stroke-width':2.1, 'stroke-linejoin':'round'});
    }
    $('legend').textContent = '橙线：给定 · 青线：反馈 · 阴影：目标允许带'+(unitName ? ' · 纵轴单位 '+unitName : '');
    makeTable('阶跃与峰值', ['初始反馈','新给定','峰值反馈','达峰时间'], [
      [result.initial,result.target,result.peakValue].map(value => valueWithUnit(value, unitName)).concat(fmt(result.peakAt)+' s'),
    ]);
  }

  function drawPhase(result, unitName) {
    const x = 410, y = 146;
    const largest = Math.max(...result.phases.map(phase => phase.fundamental));
    for (const radius of [42, 84, 125]) svg('circle', {cx:x, cy:y, r:radius, class:'measure-grid', fill:'none'});
    svg('path', {d:'M280 146H540 M410 16V276', class:'measure-grid'});
    result.phases.forEach((phase, i) => {
      if (phase.angle === null) return;
      const angle = phase.angle * tau / 360;
      const px = x + 118 * phase.fundamental / largest * Math.cos(angle);
      const py = y - 118 * phase.fundamental / largest * Math.sin(angle);
      svg('line', {x1:x,y1:y,x2:px,y2:py,stroke:palette[i],'stroke-width':3});
      svg('circle', {cx:px,cy:py,r:4.2,fill:palette[i]});
      svg('text', {x:px+11,y:py+5,style:'fill:'+palette[i]}, 'ABC'[i]);
    });
    $('legend').textContent = result.phases[0].angle === null
      ? 'A 相基波太小，无法作为相角参考。' : '青 A · 橙 B · 蓝 C · 三支相量共用有效值刻度。';
    makeTable('逐相读数', ['通道','有效值','均值','基波有效值','相对角'], result.phases.map((phase, i) => [
      'ABC'[i]+' · '+data.names[Number($(channels[i]).value)],
      valueWithUnit(phase.rms,unitName),
      valueWithUnit(Math.abs(phase.dc) < phase.rms * 1e-12 ? 0 : phase.dc,unitName),
      valueWithUnit(phase.fundamental,unitName),
      valueWithUnit(phase.angle,'°'),
    ]));
  }

  function drawOrder(result, unitName) {
    const limit = result.bins.at(-1)[0];
    const height = Math.max(...result.bins.map(bin => bin[1])) * 1.08 || 1;
    const {x,y,bottom} = axes(0,limit,0,height,'机械阶次 / 每转重复次数');
    const path = result.bins.map(([order,amplitude]) => 'M'+x(order).toFixed(2)+' '+bottom+'V'+y(amplitude).toFixed(2)).join(' ');
    svg('path',{d:path,stroke:'#80e0cb','stroke-width':1.55,fill:'none'});
    $('legend').textContent = '纵轴为单边峰值'+(unitName ? ' / '+unitName : '（原通道单位）');
    makeTable('主要局部峰', ['机械阶次','峰值幅度'], result.peaks.length
      ? result.peaks.map(([order,amp]) => [fmt(order),valueWithUnit(amp,unitName)]) : [['—','没有非零局部峰']]);
  }

  function render(result, options, unitName) {
    plot.replaceChildren();
    let metrics;
    if (tool === 'step') {
      const errorUnit = unitName ? unitName+'·s' : '通道单位·s';
      metrics = [
        ['rise_time_s','10–90% 响应时间',result.rise,'s'],
        ['overshoot_pct','超调',result.overshoot,'%'],
        ['settling_time_s','首次持续带内时间',result.settling,'s'],
        ['hold_in_band_s','截至窗末的带内时长',result.hold,'s'],
        ['final_error','窗末误差（给定 − 反馈）',result.tailError,unitName],
        ['iae','绝对误差积分',result.iae,errorUnit],
      ];
      drawStep(result, options, unitName);
    } else if (tool === 'phase') {
      metrics = [
        ['sum_rms','A+B+C 残差有效值',result.sumRms,unitName],
        ['rms_imbalance_pct','有效值最大偏差率',result.imbalance,'%'],
        ['positive_rms','基波正序有效值',result.positive,unitName],
        ['negative_rms','基波负序有效值',result.negative,unitName],
        ['negative_positive_pct','负序 / 正序',result.negativeRatio,'%'],
        ['electrical_fundamental_hz','基波频率',result.frequency,'Hz'],
      ];
      drawPhase(result, unitName);
    } else {
      metrics = [
        ['turns','分析圈数',result.span,'圈'],
        ['rpm_min','最低转速幅值',result.rpmMin,'rpm'],
        ['rpm_max','最高转速幅值',result.rpmMax,'rpm'],
        ['orders_per_bin','阶次间隔',result.step,'阶'],
        ['max_order','最高可读阶次',result.bins.at(-1)[0],'阶'],
        ['samples','等角采样点数',result.n,'点'],
      ];
      drawOrder(result, unitName);
    }
    $('metrics').replaceChildren(...metrics.map(([key,name,value,label]) => {
      const row = document.createElement('div');
      row.dataset.metric = key;
      const mark = document.createElement('dt'), reading = document.createElement('dd');
      mark.textContent = name;
      reading.textContent = valueWithUnit(value,label);
      row.append(mark,reading);
      return row;
    }));
    $('results').hidden = false;
    $('export').disabled = false;
    exported = tool === 'order'
      ? [['mechanical_order','peak_amplitude'], ...result.bins]
      : [['metric','value'], ...metrics.map(([key,,value]) => [key,value])];
    if (tool === 'step') exported.push(['initial',result.initial],['target',result.target],['peak',result.peakValue],['peak_time_s',result.peakAt],['band_half_width',result.bound]);
    if (tool === 'phase') result.phases.forEach((p,i) => {
      for (const key of ['rms','dc','fundamental','angle']) exported.push(['ABC'[i]+'_'+key,p[key]]);
    });
  }

  function calculate() {
    resetResult();
    try {
      clearErrors();
      for (const field of form.querySelectorAll('input[type=number]')) {
        if (field.validity.valid && !(field === $('frequency') && field.valueAsNumber <= 0)) continue;
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', 'measure-status');
        field.focus();
        const label = field.parentElement.textContent.trim();
        if (field === $('frequency')) throw Error('请填写大于 0 的电气基波频率（Hz）。');
        if (!field.value) throw Error('请填写'+label+'。');
        throw Error(label+'超出范围，请输入 '+field.min+' 至 '+field.max+' 之间的数值。');
      }
      const options = Object.fromEntries(new FormData(form));
      for (const key of [...channels,'start','end']) options[key] = $(key).value === '' ? NaN : Number($(key).value);
      for (const key of ['frequency','band']) if ($(key)) options[key] = Number($(key).value);
      const unitName = tool === 'order' ? unit(data.names[options.signal] ?? '') : sharedUnit(options, channels);
      const result = core[tool](data,options);
      render(result,options,unitName);
      const start = result.start ?? result.t0;
      let note = '区间 '+fmt(start)+' 至 '+fmt(result.end)+' s。';
      if (tool === 'step') {
        if (result.rise === null) note += ' 反馈未跨过 90% 目标。';
        if (result.hold === null) note += ' 记录末尾没有足够的连续带内样本。';
      }
      if (tool === 'order') note += (result.direction > 0 ? '轴量为正向，' : '轴量为反向，')+'累计 '+fmt(result.span)+' 圈。';
      status(note);
    } catch (error) {
      status(error.message,true);
    }
  }

  function download(rows, name) {
    const csv = rows.map(row => row.join(',')).join('\n')+'\n';
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),3000);
  }

  $('file').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = '';
    const chosen = ++revision;
    try {
      if (file.size > 2 * 1024 * 1024) throw Error('文件不能超过 2 MiB。');
      const record = core.parse(await file.text(),tool);
      if (chosen === revision) load(record,'本机 CSV · '+file.name);
    } catch (error) {
      if (chosen !== revision) return;
      event.target.value = '';
      status('未打开新文件，已保留原记录。'+error.message,true);
    }
  });
  form.addEventListener('submit', event => { event.preventDefault(); calculate(); });
  form.addEventListener('input', event => {
    if (event.target === $('file')) return;
    clearErrors();
    if (tool === 'step' && event.target === $('reference')) setStepTime();
    if (tool === 'order' && event.target === $('shaft')) angleUnit();
    resetResult();
    status('设置已修改。点击「计算结果」更新读数。');
  });
  $('sample').addEventListener('click', () => {
    revision++;
    $('file').value = '';
    load(core.sample(tool),'内置合成样例',true);
  });
  $('sample-export').addEventListener('click', () => {
    const sample = core.sample(tool);
    download([['time_s',...sample.names], ...sample.rows], 'motor-'+tool+'-sample.csv');
  });
  $('export').addEventListener('click', () => {
    if (exported) download(exported,'motor-'+tool+'-result.csv');
  });
  load(core.sample(tool),'内置合成样例',true);
})();
