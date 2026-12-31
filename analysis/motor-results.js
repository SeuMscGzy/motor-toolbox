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
  let bridge,incomingRange=null,sequence=null,exampleLoaded=false,calibration=null,orderMap=null,emf=null,rl=null,loadView=null,stepSet=null;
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
    stepSet?.reset();sequence?.reset();calibration?.reset();orderMap?.reset();
    $('results').hidden = true;
    $('export').disabled = true;
  }

  function defaultColumns(selected=-1) {
    const suggested = core.suggestedColumns(data.names,tool,selected,data.rows,incomingRange);
    for (const key of channels) {
      $(key).replaceChildren(...data.names.map((name, i) => {
        const el = new Option(name, String(i));
        el.selected = i === suggested[key];
        return el;
      }));
    }
  }

  function angleUnit() {
    const name = data.names[Number($('shaft').value)];
    const explicit=core.shaftKind(name);
    $('kind').value=explicit&&explicit!=='unsupported'?explicit:'rpm';
  }

  function stepContext(record,synthetic){
    const closed=!rl.active&&!rl.loadMode;
    stepSet.setup(record,closed);
    const pick=$('step-case');
    pick.hidden=pick.disabled=!(closed&&synthetic);
    if(!pick.hidden){
      pick.value=record.mode==='--steps'?'steps':record.source==='csv_lab'?'unit':'speed';
      if(pick.value==='unit')$('hold').value='100';
    }
    const loadPick=$('load-case');
    loadPick.hidden=loadPick.disabled=!(rl.loadMode&&synthetic);
    if(!loadPick.hidden)loadPick.value=record.mode;
    $('sample').textContent=pick.hidden&&loadPick.hidden?'载入合成样例':'重置样例';
  }

  function setStepTime(){
    const ref=Number($('reference').value)+1;
    const choices=core.stepWindows(data.rows,ref,incomingRange);
    stepSet.list(choices);
    if(!choices.length){
      $('start').value=String(data.rows[incomingRange?.first??0][0]);
      $('end').value=String(data.rows[incomingRange?.last??(data.rows.length-1)][0]);
    }
  }

  function duration(result,value){
    const {scale,unit}=StepSeries.clock(result);
    return value===null?'—':valueWithUnit(value*scale,unit);
  }

  function clearErrors() {
    for (const field of form.querySelectorAll('[aria-invalid]')) {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    }
  }

  function showPhaseSample(record,sample){
    const selector=$('phase-case');
    const visible=sample&&!calibration.active;
    selector.hidden=selector.disabled=!visible;
    if(visible){
      selector.value=record.mode||'--balance';
      const span=record.rows.at(-1)[0]-record.rows[0][0];
      $('origin').textContent='合成样例 · '+fmt((record.rows.length-1)/span/1000)+' kHz · '+record.rows.length+' 点';
    }
    $('sample').textContent=visible?'重置样例':'载入合成样例';
  }

  function load(record, name, sample = false, range=null, selected=-1, source='', forced=null, matchingConditions=false) {
    if (!calibration&&record.names.length < channels.length) throw Error('这项分析至少需要 '+channels.length+' 个不同通道。');
    // Vary only the designed frequency. Keep the exact cut, column
    // assignment, load edge and acceptance criteria for a fair comparison.
    const keep=matchingConditions?['measure-start','measure-end','measure-reference','measure-signal',
      'load-signal','load-event','load-band','load-hold'].map(id=>{
        const field=document.getElementById(id);return [field,field.value];
      }):null;
    if (sample) form.reset();
    if(data && !source)bridge?.release();
    incomingRange=range;
    clearErrors();
    reader?.show(record);
    data = record;
    exampleLoaded=sample;
    $('origin').textContent = name;
    resetResult();
    defaultColumns(selected);
    if(calibration&&record.tones){
      const guess=PhaseCalibration.recognized(record.names);
      if(record.tones.abc||(!guess.preferZero&&guess.phase.every(i=>i>=0)))forced='sequence';
    }
    calibration?.setup(record,sample,forced,selected);
    orderMap?.setup(record,sample);
    const first = data.rows[0][0], last = data.rows.at(-1)[0];
    $('start').min = $('end').min = String(first);
    $('start').max = $('end').max = String(last);
    $('end').value = String(range?data.rows[range.last][0]:last);
    $('start').value = String(range?data.rows[range.first][0]:first);
    if (tool === 'step') {
      rl?.setup(record,sample,forced);
      stepContext(record,sample);
      loadView.setup(record,sample,rl.loadMode);
      if(keep){
        for(const [field,value] of keep){
          if(field.id==='load-event')loadView.update();
          field.value=value;
        }
      }
      if(!rl.active&&!rl.loadMode)setStepTime();
    } else if (tool === 'phase') {
      showPhaseSample(record,sample);
      $('frequency').value = sample ? (record.source==='sequence_harmonics'?'100':'50') : '';
      if(sequence.active&&record.tones){
        const t=record.tones;
        $('frequency').value=String(t.frequency);$('order').value=String(t.order);
        if(t.abc){
          channels.forEach((k,i)=>{$(k).value=t.abc[i];});
          $('direction').value=t.direction;
        }
      }
    } else {
      $('kind').value = 'rpm';
      angleUnit();
    }
    if (sample) calculate();
    else if(sequence?.active&&record.tones){
      status('来自傅里叶频谱 · 已选 '+(range?range.last-range.first+1:record.rows.length)+' 点，沿用 '+
        fmt(record.tones.frequency)+' Hz 基波和 '+record.tones.order+' 次上限。核对三相列序与同步轴方向后计算。');
    }else status((source?'来自'+source+'。':'')+'已读入 '+record.rows.length+' 点。'+(range?'选区 '+(range.last-range.first+1)+' 点。':'')+(emf?.active?'请核对线电压、机械转速和极对数，确认接法与工况后再计算。':rl?.loadMode?'确认机械转速、负载标志、允许偏差和保持时间。':rl?.active?'核对电压和电流的测点，选区内请保留跳变前后的稳态。':calibration?.active?'选择静态区间与采样通道。若使用 ADC 原始码值，请核对位宽。':tool==='phase'?'填写电气基波频率，确认三相通道后计算。':'确认列与时间范围后计算。'));
  }

  function unit(name) {
    return MotorData.signalLabel(name).unit;
  }

  function valueWithUnit(value, unitName) {
    return value === null ? '—' : fmt(value) + (unitName ? ' ' + unitName : '');
  }

  function sharedUnit(options, names) {
    const units = names.map(name => unit(data.names[options[name]])).filter(Boolean);
    if (units.length&&units.length!==names.length)throw Error('部分信号没有标注单位，请先用「列与单位」补全。');
    if (new Set(units).size > 1) throw Error('所选通道标注了不同单位。请先统一单位。');
    return units[0] ?? '';
  }

  function svg(tag, attributes, label) {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    if (label) node.textContent = label;
    plot.append(node);
    return node;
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

  // The pointer and the keyboard address measured samples and FFT bins, never interpolated data.
  function pointCursor(length, point, initial, rowIndex, changed) {
    const hair=svg('path',{class:'record-cross',fill:'none',stroke:'#f7be83','stroke-dasharray':'4 5','stroke-width':1.7});
    const dot=svg('circle',{r:5.2,fill:'#ffcc8c',stroke:'#11313c','stroke-width':2.2,class:'record-sample'});
    const reading=document.createElement('span');
    reading.className='record-probe';
    const caption=plot.parentElement.querySelector('figcaption');
    caption.querySelector('.record-probe')?.remove();
    caption.append(reading);
    let index;
    function select(i) {
      i=Math.min(length-1,Math.max(0,i));
      if (i===index) return;
      index=i;
      changed?.(i);
      const {px,py,text}=point(i);
      hair.setAttribute('d','M83 '+py+'H'+px+'M'+px+' 20V242');
      dot.setAttribute('cx',px);
      dot.setAttribute('cy',py);
      reading.textContent=text;
      plot.setAttribute('aria-valuenow',i);
      plot.setAttribute('aria-valuetext',text);
      if (rowIndex) {
        Array.from($('table').querySelectorAll('tbody tr')).forEach((tr,j)=>{
          tr.classList.toggle('reading-here',rowIndex[j]===i);
        });
      }
    }
    plot.setAttribute('role','slider');
    plot.setAttribute('tabindex','0');
    plot.setAttribute('aria-valuemin','0');
    plot.setAttribute('aria-valuemax',length-1);
    plot.setAttribute('aria-describedby','measure-legend');
    const locate = event => {
      const matrix=plot.getScreenCTM();
      if (!matrix || !event.isPrimary) return;
      const x=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()).x;
      let lo=0, hi=length-1;
      while (lo<hi) {
        const mid=(lo+hi)>>1;
        if (point(mid).px<x) lo=mid+1;
        else hi=mid;
      }
      const found=lo && (x-point(lo-1).px)<(point(lo).px-x) ? lo-1 : lo;
      select(found);
    };
    plot.onpointerdown = event => {
      if (!event.isPrimary || event.button!==0) return;
      event.preventDefault();
      plot.setPointerCapture(event.pointerId);
      plot.focus({preventScroll:true});
      locate(event);
    };
    plot.onpointermove = event => { if (plot.hasPointerCapture(event.pointerId)) locate(event); };
    plot.onpointerup = event => { if (plot.hasPointerCapture(event.pointerId)) {
      locate(event);plot.releasePointerCapture(event.pointerId);
    }};
    plot.onkeydown = event => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const jump=Math.max(1,Math.round(length/20));
      const next={ArrowRight:index+1,ArrowUp:index+1,ArrowDown:index-1,ArrowLeft:index-1,Home:0,End:length-1,
        PageUp:index+jump,PageDown:index-jump}[event.key];
      if (Number.isInteger(next)) {event.preventDefault();select(next);}
    };
    select(initial);
    return select;
  }

  function describeChart(title, body) {
    const element=document.createElement('div');
    element.className='record-context';
    const h=document.createElement('strong');
    h.textContent=title;
    const p=document.createElement('p');
    p.textContent=body;
    element.append(h,p);
    $('table').append(element);
  }

  function label(x,y,color,name,anchor='start') {
    return svg('text',{x,y,'text-anchor':anchor,class:'record-callout',style:'fill:'+color},name);
  }

  // Change only the viewport. The summary, thresholds and CSV still refer to the full selection.
  function chartWindow(enabled,openText,closeText,draw) {
    const legend=$('legend'), help=document.createElement('span'), toggle=document.createElement('button');
    legend.replaceChildren(help);
    toggle.type='button';toggle.className='chart-window';toggle.setAttribute('aria-controls',plot.id);
    let zoomed=false;
    function refresh() {
      plot.replaceChildren();
      help.textContent=draw(zoomed);
      toggle.textContent=zoomed?closeText:openText;
      toggle.setAttribute('aria-pressed',String(zoomed));
    }
    if(enabled){
      legend.append(toggle);
      toggle.addEventListener('click',()=>{zoomed=!zoomed;refresh();});
    }
    refresh();
    return refresh;
  }

  function crossingReport(result,unitName) {
    const strip=document.createElement('div');
    strip.className='record-crossings';
    for(const {fraction,level,at,alreadyPast} of result.crossings) {
      const row=document.createElement('div');
      const head=document.createElement('b'),timing=document.createElement('span');
      head.textContent=(100*fraction)+'% · '+valueWithUnit(level,unitName);
      timing.textContent=at===null?'未达到':alreadyPast?'首点已越过':duration(result,at);
      row.append(head,timing);
      strip.append(row);
    }
    $('table').append(strip);
    if(result.crossings.some(p=>p.alreadyPast)){
      const note=document.createElement('p');
      note.className='crossing-note';
      note.textContent='给定变化的第一拍就已越过阈值，无法确定完整的响应时间。请核对两路时间戳，或提高记录频率。';
      strip.after(note);
    }
  }

  function drawStep(result, options, unitName) {
    const rows=result.rows, a=options.reference+1, b=options.signal+1;
    const rising=result.target>result.initial, settled=result.settling;
    const t90=result.crossings[1].at;
    const frontIndex=t90===null||t90<=0 ? -1 : rows.findIndex(row=>row[0]-result.t0>=t90*1.32);
    const front=frontIndex>0?Math.max(frontIndex+1,5):rows.length;
    const fullEnd=result.end-result.t0;
    const focus=front<rows.length && rows[front-1][0]-result.t0<fullEnd*.72;
    const peakIndex=rows.findIndex((row,i)=>i>0 && row[0]-result.t0===result.peakAt);
    makeTable('阶跃与峰值', ['初始反馈','新给定',rising?'最高反馈':'最低反馈','对应时刻'], [
      [result.initial,result.target,result.peakValue].map(v=>valueWithUnit(v,unitName)).concat(duration(result,result.peakAt)),
    ]);
    crossingReport(result,unitName);
    const minBand=valueWithUnit(result.target-result.bound,unitName), maxBand=valueWithUnit(result.target+result.bound,unitName);
    let detail='允许范围为 '+minBand+' 至 '+maxBand+'。';
    if(result.condition==='outside'){
      detail+='记录结束时反馈仍在带外，无法给出调节时间。';
    }else if(result.condition==='short'){
      detail+='末段只有 '+result.inside+' 个带内样本。'+(result.hold===null?'还需后续样本。':
        '已观察 '+duration(result,result.hold)+'，未达到 '+fmt(result.holdMs)+' ms 的保持要求。');
    }else{
      detail+='最后一次入带在 '+duration(result,settled)+'，到记录末尾共保持 '+duration(result,result.hold)+'。';
      if(result.holdMs>0)detail+='在 '+duration(result,result.confirm)+' 确认满足 '+fmt(result.holdMs)+' ms 要求。';
    }
    describeChart('稳定带与观察时间',detail);
    const context=$('table').querySelector('.record-context');
    function hint(className,s){
      const line=document.createElement('p');
      line.className=className;line.textContent=s;context.append(line);
    }
    if(result.limitedSamples!==null)hint('step-flag'+(result.limitedSamples?' active':''),
      result.limitedSamples?'限幅标志有 '+result.limitedSamples+' 个样本为 1，首次出现在 '+duration(result,result.firstLimit)+'。':'本段限幅标志始终为 0。');
    if(result.underSampled)hint('step-review','10% 至 90% 之间没有采样点，穿越时刻仅按直线估算，建议提高记录频率复测。');
    if(Math.abs(result.initial-result.before)>result.bound)
      hint('step-review','跳变前给定为 '+valueWithUnit(result.before,unitName)+'，反馈与它的差已超过稳定带半宽。请核对起始工况。');
    if(result.maxGap>1.5*result.median)
      hint('step-review','最大采样间隔为 '+duration(result,result.maxGap)+'，中位值为 '+duration(result,result.median)+'。请核对时间轴。');
    let selectedFull=peakIndex, currentView=false;
    chartWindow(focus,'放大前沿','显示全段',zoomed=>{
      const sample=zoomed?rows.slice(0,front):rows;
      const end=sample.at(-1)[0]-result.t0;
      let low=result.target-result.bound, high=result.target+result.bound;
      for(const row of sample){low=Math.min(low,row[a],row[b]);high=Math.max(high,row[a],row[b]);}
      const padding=.06*(high-low);
      const clock=StepSeries.clock(result),s=clock.scale;
      const {x:scaled,y,top,bottom}=axes((rows[0][0]-result.t0)*s,end*s,low-padding,high+padding,'相对阶跃时刻 / '+clock.unit);
      const x=t=>scaled(t*s);
      svg('rect',{x:x(0),y:y(result.target+result.bound),width:x(end)-x(0),
        height:y(result.target-result.bound)-y(result.target+result.bound),fill:'#77b3a3',opacity:.22});
      svg('line',{x1:x(0),x2:x(0),y1:top,y2:bottom,stroke:'#b1c1d1','stroke-dasharray':'5 4'});
      for(const [column,color] of [[a,palette[1]],[b,palette[0]]]) {
        const path=MotorData.envelope(sample,column,0,sample.length-1,920).map((index,i)=>{
          const row=sample[index];
          const px=x(row[0]-result.t0).toFixed(2),py=y(row[column]).toFixed(2);
          if(!i)return 'M'+px+' '+py;
          return column===a?'H'+px+'V'+py:'L'+px+' '+py;
        }).join(' ');
        svg('path',{d:path,fill:'none',stroke:color,'stroke-width':2.1,'stroke-linejoin':'round'});
      }
      if(result.limitedSamples){
        const flag=options.limited+1;
        let markers='';
        for(let i=1;i<sample.length;i++){
          if(!sample[i][flag])continue;
          const left=x(sample[i][0]-result.t0);
          while(i<sample.length-1&&sample[i+1][flag])i++;
          const right=x(sample[Math.min(i+1,sample.length-1)][0]-result.t0);
          markers+='M'+Math.min(x(end)-2,left).toFixed(2)+' 9H'+Math.min(x(end),Math.max(right,left+2)).toFixed(2);
        }
        if(markers)svg('path',{d:markers,class:'step-limits',stroke:'#ffb15e','stroke-width':5,fill:'none'});
      }
      const steadyX=settled===null||settled>end?null:x(settled);
      if(steadyX!==null){
        svg('rect',{x:steadyX,y:top,width:Math.max(0,x(end)-steadyX),height:bottom-top,fill:'#8be5d2',opacity:.046});
        svg('path',{d:'M'+steadyX+' '+top+'V'+bottom,stroke:'#a1cfbc','stroke-width':1.8,'stroke-dasharray':'3 4'});
        if(result.holdMs>0&&result.confirm<=end){
          const last=x(result.confirm);
          const py=rising?bottom-4:top+4;
          svg('path',{class:'step-confirm',d:'M'+steadyX+' '+py+'H'+last+'m0 -4v8',fill:'none',
            stroke:'#8bdfc7','stroke-width':2.2});
        }
        const nearRight=steadyX>620;
        label(steadyX+(nearRight?-11:11),rising?bottom-12:top+20,'#b3e6d8','保持在带内',nearRight?'end':'start');
      }
      const peakX=x(result.peakAt),peakY=y(result.peakValue);
      if(peakIndex>0&&peakIndex<sample.length){
        svg('circle',{cx:peakX,cy:peakY,r:5.7,fill:palette[0],stroke:'#113440','stroke-width':2});
        const shift=peakX>635?-12:12;
        label(peakX+shift,rising?Math.max(19,peakY-11):Math.min(237,peakY+19),'#def7ea',rising?'最高点':'最低点',shift<0?'end':'start');
      }
      for(const {at,level,fraction,alreadyPast} of result.crossings){
        if(at===null||alreadyPast||at>end)continue;
        const px=x(at),py=y(level), shade='#d7c2ff';
        svg('path',{d:'M83 '+py+'H'+px+'V'+bottom,stroke:shade,'stroke-dasharray':'3 5',fill:'none',opacity:.7});
        svg('path',{class:'step-crossing','data-level':fraction,d:'M'+px+' '+(py-6)+'l6 6-6 6-6-6Z',
          stroke:'#241b40','stroke-width':1.4,fill:shade});
        if(zoomed){
          const right=px>680;
          label(px+(right?-11:11),py+(rising?13:-9),shade,(100*fraction)+'%',right?'end':'start');
        }
      }
      if(zoomed && !currentView) selectedFull=Number(plot.getAttribute('aria-valuenow'));
      const initial=zoomed && selectedFull>=sample.length
        ? sample.findIndex(r=>r[0]-result.t0>=t90) : selectedFull;
      currentView=zoomed;
      pointCursor(sample.length,i=>{
        const row=sample[i],t=row[0]-result.t0;
        return {px:x(t),py:y(row[b]),text:duration(result,t)+'　反馈 '+valueWithUnit(row[b],unitName)+'　给定 '+valueWithUnit(row[a],unitName)+
          (i>0&&result.limitedSamples!==null&&row[options.limited+1]?'　限幅':'')};
      },initial<0?1:initial);
      return zoomed?'菱形标出阈值穿越点。拖动游标或按方向键，逐个查看实测样本。':
        '橙线为给定，青线为反馈，菱形标出可确定的 10% 和 90% 穿越点。拖动或按方向键读数。';
    });
  }

  function drawPhase(result, unitName) {
    const x=224, y=149, radius=121;
    const largest=Math.max(...result.phases.map(phase=>phase.fundamental));
    for (const factor of [1/3,2/3,1]) svg('circle',{cx:x,cy:y,r:radius*factor,class:'measure-grid',fill:'none'});
    svg('path',{d:'M74 149H382 M224 11V286',class:'measure-grid'});
    for(let deg=0;deg<360;deg+=30) {
      const a=deg*tau/360;
      const r=deg%90===0?111:116;
      svg('path',{d:'M'+(x+r*Math.cos(a))+' '+(y-r*Math.sin(a))+'L'+(x+radius*Math.cos(a))+' '+(y-radius*Math.sin(a)),stroke:'#7fa4a9','stroke-width':1.3});
    }
    label(388,155,'#a5bdc0','0°');
    label(229,24,'#a5bdc0','90°');
    const valid=result.phases[0].angle!==null;
    label(462,39,'#d7edea','基波有效值');
    label(796,39,'#d7edea','相对角','end');
    result.phases.forEach((phase,i)=>{
      const angle=(phase.angle||0)*tau/360;
      const size=largest?phase.fundamental/largest:0;
      const color=palette[i], top=76+77*i;
      if (phase.angle!==null) {
        const length=radius*size;
        const dx=Math.cos(angle),dy=-Math.sin(angle);
        const px=x+length*dx,py=y+length*dy;
        const head=Math.min(length*.48,12);
        const group=svg('g',{'data-phase':i,class:'record-phasor'});
        const line=svg('path',{d:'M'+x+' '+y+'L'+px+' '+py,stroke:color,'stroke-width':3.2,'stroke-linecap':'round'});
        const tip=svg('path',{d:'M'+px+' '+py+'l'+(-head*dx-head*.48*dy)+' '+(-head*dy+head*.48*dx)+'l'+(head*.96*dy)+' '+(-head*.96*dx)+'Z',fill:color});
        group.append(line,tip);
      }
      label(461,top,color,'ABC'[i]+' 相');
      label(532,top,'#f1faf4',valueWithUnit(phase.fundamental,unitName));
      label(796,top,color,phase.angle===null?'—':fmt(phase.angle)+'°','end');
      svg('rect',{x:462,y:top+16,width:334,height:6,rx:3,fill:'#385961'});
      if (size) svg('rect',{x:462,y:top+16,width:334*size,height:6,rx:3,fill:color});
    });
    if (valid) svg('circle',{cx:x,cy:y,r:4,fill:'#edf4eb'});
    else label(x,y-11,'#f8d198','缺少可靠的 A 相参考','middle');
    $('legend').textContent= valid
      ? '以 A 相为 0°，逆时针为正。外圈对应 '+valueWithUnit(largest,unitName)+'。将指针移至右表或用 Tab 键逐相查看。'
      : 'A 相基波太小，无法确定相对角。仍可读取各相的基波有效值。';
    makeTable('逐相读数', ['通道','总有效值','均值','基波有效值','相对角'], result.phases.map((phase, i) => [
      'ABC'[i]+' · '+data.names[Number($(channels[i]).value)],
      valueWithUnit(phase.rms,unitName),
      valueWithUnit(Math.abs(phase.dc) < phase.rms * 1e-12 ? 0 : phase.dc,unitName),
      valueWithUnit(phase.fundamental,unitName),
      phase.angle===null ? '—' : fmt(phase.angle)+'°',
    ]));
    for (const [i,tr] of Array.from($('table').querySelectorAll('tbody tr')).entries()){
      const up = () => {
        const active=plot.querySelector('[data-phase="'+i+'"]');
        if (!active) return;
        plot.append(active);
        active.classList.add('prominent');
      };
      const down = () => plot.querySelector('[data-phase="'+i+'"]')?.classList.remove('prominent');
      tr.tabIndex=0;
      tr.addEventListener('mouseenter',up);tr.addEventListener('mouseleave',down);
      tr.addEventListener('focus',up);tr.addEventListener('blur',down);
    }
  }

  function drawOrder(result, unitName) {
    const {bins,peaks,rpmMin,rpmMax}=result;
    const last=bins.length-1;
    const peakIndices=peaks.map(([order])=>bins.findIndex(bin=>bin[0]===order));
    const span=Math.min(160,Math.max(12,Math.ceil(last/4)));
    const amplitudeUnit=unitName||'原通道单位';
    const frequency=order=>{
      const lo=fmt(order*rpmMin/60),hi=fmt(order*rpmMax/60);
      return lo===hi?lo:lo+' – '+hi;
    };
    makeTable('主要局部峰',['机械阶次','峰值幅度','转速折算 / Hz'],peaks.length
      ? peaks.map(([order,amp])=>[fmt(order),valueWithUnit(amp,unitName),frequency(order)])
      : [['—','没有非零局部峰','—']]);
    let first=0,select,focus=peakIndices[0]??0,zoom=false;
    const refresh=chartWindow(last>span,'放大游标附近','显示全谱',zoomed=>{
      const selected=focus??(first+Number(plot.getAttribute('aria-valuenow')));
      focus=null;
      zoom=zoomed;
      first=zoom?Math.max(0,Math.min(last-span,selected-Math.floor(span/2))):0;
      const right=zoom?first+span:last;
      const visible=bins.slice(first,right+1);
      const height=Math.max(...visible.map(bin=>bin[1]))*1.08||1;
      const {x,y,bottom}=axes(bins[first][0],bins[right][0],0,height,'机械阶次 / 每转重复次数');
      const path=visible.map(([order,amp])=>'M'+x(order).toFixed(2)+' '+bottom+'V'+y(amp).toFixed(2)).join(' ');
      svg('path',{d:path,stroke:palette[0],'stroke-width':1.55,fill:'none'});
      peaks.forEach(([order,amp],i)=>{
        if(peakIndices[i]<first||peakIndices[i]>right)return;
        svg('circle',{cx:x(order),cy:y(amp),r:i?3.7:5,fill:i?palette[0]:'#ffd294',stroke:'#0f303a','stroke-width':1.2});
      });
      select=pointCursor(visible.length,i=>{
        const [order,amp]=visible[i];
        return {px:x(order),py:y(amp),text:fmt(order)+' 阶　峰值 '+valueWithUnit(amp,unitName)+'　'+frequency(order)+' Hz'};
      },selected-first,peakIndices.map(i=>i-first));
      return (zoom?'局部谱，纵轴按当前范围缩放。':'纵轴为单边峰值（'+amplitudeUnit+'）。')+
        '拖动或按方向键逐点读数，导出保留全谱。';
    });
    if(peaks.length){
      Array.from($('table').querySelectorAll('tbody tr')).forEach((tr,i)=>{
        const td=tr.cells[0],jump=document.createElement('button');
        jump.className='peak-jump';jump.type='button';
        jump.textContent=td.textContent;
        jump.setAttribute('aria-label','在图中查看 '+td.textContent+' 阶');
        td.replaceChildren(jump);
        tr.addEventListener('click',()=>{
          const target=peakIndices[i];
          if(zoom&&(target<first||target>first+span)){focus=target;refresh();}
          else select(target-first);
        });
      });
    }
  }

  function summarize(result, unitName) {
    // Keep the reported value tied to the same selected rows and units as
    // the chart. No cause or acceptance threshold is inferred from the trace.
    const heading=$('summary'), description=document.createElement('span');
    const show=(title, message)=>{
      description.className='measure-reading';
      description.textContent=message;
      heading.replaceChildren(title,description);
    };
    const value=n=>valueWithUnit(n,unitName);
    if(tool==='step'){
      const rising=result.target>result.initial;
      const peak=(rising?'最高':'最低')+'反馈为 '+value(result.peakValue);
      const at=result.peakAt===0?'阶跃当拍':'阶跃后 '+duration(result,result.peakAt);
      show('阶跃结果','新给定为 '+value(result.target)+'。'+at+'，'+peak+'。'+
        (result.condition==='outside'?'末点仍在允许范围外。':
          result.condition==='short'?'带内记录不足，未确认调节时间。':'从 '+duration(result,result.settling)+' 起保持在允许范围内。'));
      return;
    }
    if(tool==='order'){
      if(!result.peaks.length){
        show('阶次谱','本段记录在可读范围内没有非零局部峰。');
        return;
      }
      const [order,amp]=result.peaks[0];
      const lo=fmt(order*result.rpmMin/60),hi=fmt(order*result.rpmMax/60);
      const range=lo===hi?lo:lo+' 至 '+hi;
      show('最强局部峰',fmt(order)+' 阶，幅值 '+value(amp)+'。按本段转速折算，这一阶对应 '+range+' Hz。');
      return;
    }
    const rms=result.phases.map(p=>p.rms);
    const mean=rms.reduce((sum,x)=>sum+x,0)/3;
    if(!mean){
      show('三相总有效值','三相均为零，无法以平均值为基准计算偏差率。');
      return;
    }
    const deviation=rms.map(x=>Math.abs(x-mean));
    const max=Math.max(...deviation);
    if(max<=mean*1e-12){
      show('三相总有效值','三相均为 '+value(mean)+'，在显示精度内一致。');
      return;
    }
    const far=rms.map((_,i)=>i).filter(i=>max-deviation[i]<=mean*1e-12);
    const rows=$('table').querySelectorAll('tbody tr');
    for(const i of far)rows[i].classList.add('rms-extreme');
    const k=far[0];
    const lead=far.length===1?'ABC'[k]+' 相为 '+value(rms[k])+'，比平均值'+(rms[k]<mean?'低':'高')
      :far.map(i=>'ABC'[i]+' 相').join('和')+'与平均值的偏差率均为';
    show('三相总有效值','三相平均为 '+value(mean)+'。'+lead+' '+fmt(result.imbalance)+'%，偏差最大。');
  }

  function render(result, options, unitName) {
    plot.replaceChildren();
    let metrics;
    if (tool === 'step') {
      const errorUnit = unitName ? unitName+'·s' : '通道单位·s';
      metrics = [
        ['rise_time_s','10–90% 响应时间',result.rise,'s'],
        ['overshoot_pct','超调',result.overshoot,'%'],
        ['settling_time_s','调节时间',result.settling,'s'],
        ['hold_in_band_s','连续带内时长',result.hold,'s'],
        ['final_error','末端误差（给定 − 反馈）',result.tailError,unitName],
        ['iae','绝对误差积分',result.iae,errorUnit],
      ];
      drawStep(result, options, unitName);
    } else if (tool === 'phase') {
      metrics = [
        ['sum_rms','A+B+C 残差有效值',result.sumRms,unitName],
        ['rms_imbalance_pct','总有效值最大偏差率',result.imbalance,'%'],
        ['positive_rms','基波正序有效值',result.positive,unitName],
        ['negative_rms','基波负序有效值',result.negative,unitName],
        ['negative_positive_pct','负序 / 正序',result.negativeRatio,'%'],
        ['electrical_fundamental_hz','基波频率',result.frequency,'Hz'],
      ];
      drawPhase(result, unitName);
      calibration?.operatingHint(result,unitName);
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
      const tiny=tool==='phase'&&['positive_rms','negative_rms','sum_rms'].includes(key)&&value<=result.floor;
      if(tool==='step'&&key.endsWith('_s'))reading.textContent=duration(result,value);
      else reading.textContent = tiny?'≈0'+(label?' '+label:''):valueWithUnit(value,label);
      row.append(mark,reading);
      return row;
    }));
    summarize(result,unitName);
    $('results').hidden = false;
    if(tool==='step')stepSet.render(result,options,unitName);
    $('export').disabled = false;
    exported = tool === 'order'
      ? [['mechanical_order','peak_amplitude'], ...result.bins]
      : [['metric','value'], ...metrics.map(([key,,value]) => [key,value])];
    if (tool === 'step') exported.push(['initial',result.initial],['target',result.target],['peak',result.peakValue],['peak_time_s',result.peakAt],['band_half_width',result.bound],...StepSeries.details(result,options));
    if (tool === 'phase') exported.push(['start_s',result.start],['end_s',result.end],['points',result.n],
      ['weighted_periods',result.periods],['coherent_sample_weights',Number(result.coherent)],['zero_sequence_rms',result.zero]);
    if (tool === 'phase') result.phases.forEach((p,i) => {
      for (const key of ['rms','dc','fundamental','angle']) exported.push(['ABC'[i]+'_'+key,p[key]]);
    });
  }

  function calculate() {
    resetResult();
    try {
      clearErrors();
      for (const field of form.querySelectorAll('input[type=number]:enabled')) {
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
      if(tool==='step'&&!rl.active&&!rl.loadMode){
        options.holdMs=$('hold').valueAsNumber;
        options.limited=stepSet.showFlag();
      }
      if(calibration?.active){
        const z=calibration.calculate(options);
        exported=z.rows;status('区间 '+fmt(z.start)+' 至 '+fmt(z.end)+' s。');return;
      }
      if(calibration){
        if(channels.some(k=>options[k]<0))throw Error('运行相量分析需要三路电流。也可切换到零点与采样标定，单独检查一路或两路。');
        const labels=channels.map(k=>data.names[options[k]]);
        if(labels.some(s=>unit(s)&&!['A','mA','kA','μA'].includes(unit(s)))||
           DriveCore.rawPhases(labels).some(i=>i>=0))
          throw Error('运行相量分析需要同一单位的电流。ADC 原始记录请先做零点与采样标定。');
      }
      if(rl?.loadMode){
        const z=loadView.render(options);
        exported=()=>MotorLoadStep.table(z);
        status('切换 '+fmt(z.t0)+' s，读数区间 '+fmt(z.start)+' 至 '+fmt(z.end)+' s。');
        return;
      }
      if(rl?.active){
        const z=rl.render(data,options);
        exported=()=>MotorRLStep.exportTable(z);
        status('区间 '+fmt(z.start)+' 至 '+fmt(z.end)+' s，电压跳变在 '+fmt(z.tEdge)+' s。');
        return;
      }
      const unitName = tool === 'order' ? unit(data.names[options.signal] ?? '') : sharedUnit(options, channels);
      if(sequence?.active){
        const r=sequence.render(data,{...options,order:$('order').valueAsNumber,direction:Number($('direction').value)},unitName);
        exported=()=>MotorSequences.table(r,unitName);
        status(fmt(r.start)+' 至 '+fmt(r.end)+' s · '+r.n+' 点 · '+fmt(r.periods)+' 个基波周期'+
          (r.used<r.order?'。受采样间隔限制，仅拟合到第 '+r.used+' 次。':'。'));
        return;
      }
      if(emf?.active){
        const z=emf.render(data,options);
        exported=()=>MotorEmf.table(z);
        status('区间 '+fmt(z.start)+' 至 '+fmt(z.end)+' s · '+z.n+' 点 · '+fmt(z.cycles.at(-1))+' 个电周期。');
        return;
      }
      if(orderMap?.active){
        const z=orderMap.render(data,options,unitName);
        exported=z.table;
        status('区间 '+fmt(z.result.start)+' 至 '+fmt(z.result.end)+' s，'+
          (z.result.direction>0?'正向':'反向')+'累计 '+fmt(z.result.span)+' 圈。');
        return;
      }
      const result = core[tool](data,options);
      render(result,options,unitName);
      const start = result.start ?? result.t0;
      let note = '区间 '+fmt(start)+' 至 '+fmt(result.end)+' s。';
      if (tool === 'step') {
        if (result.rise===null)note+=result.crossings[0].alreadyPast?' 缺少穿越前的样本。':' 反馈未跨过 90% 目标。';
        if (result.condition==='short')note+=' 带内观察时间不足。';
      }
      if (tool === 'phase') note += ' '+result.n+' 点 · '+(result.coherent
        ? '整周期等权 · '+result.periods+' 个基波周期。' : '按实际间隔加权 · '+fmt(result.periods)+' 个基波周期。');
      if (tool === 'order') note += (result.direction > 0 ? '正向转动，' : '反向转动，')+'累计 '+fmt(result.span)+' 圈。';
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

  const reader=globalThis.MotorImport?.create($('file'),{step:4,phase:8,order:64}[tool],importCsv,
    tool==='order'?globalThis.OrderMapUI?.openArchive:null);
  async function importCsv(file,configure=false) {
    const chosen = ++revision;
    try {
      const record=await reader.read(file,()=>chosen===revision,configure);
      if(record && chosen===revision)load(record,'本机 CSV · '+file.name);
    } catch (error) {
      if (chosen !== revision) return;
      status('未打开新文件，已保留原记录。'+error.message,true);
    }
  }
  if(tool==='order'){
    emf=MotorEmfView.create({$,plot,svg,fmt,axes,chartWindow,pointCursor,makeTable,describeChart,
      select:mode=>{revision++;sample(null,mode);}});
    orderMap=OrderMapUI.create({$,plot,svg,fmt,emf,refresh:()=>{
        if(!data)return;
        ++revision;
        if(emf.active&&exampleLoaded&&data.source!=='identify'){sample();return;}
        if(emf.active&&!document.getElementById('emf-confirmed').checked){
          resetResult();clearErrors();
          status('保留上方记录与选区。请选择开路线电压和机械轴数据，再核对极对数与工况。');
          return;
        }
        calculate();
      },
      send(range,channel,shaft){
        const packet=MotorRecordTransfer.pack(data,$('origin').textContent,range.first,channel,range);
        bridge.launch('scope',{...packet,pair:[channel,shaft],detached:true});
      }
    });
  }
  const phaseMode=()=>sequence?.active?'sequence':calibration?.active;
  function demo(mode=phaseMode(),preset){
    if(emf?.active)return DriveTraces.emf(preset);
    if(rl&&preset==='steps')return DriveTraces.loop('--steps');
    if(rl&&preset==='unit')return StepSeries.unitExample();
    if(rl?.loadMode)return DriveTraces.cascade(preset||'--csv');
    if(preset==='--balance')return core.sample('phase');
    if(preset)return DriveTraces.harmonics(preset);
    if(rl?.active)return DriveTraces.winding(rl.direction);
    if(mode==='sequence')return DriveTraces.harmonics();
    return mode?DriveTraces.adc('--zero'):core.sample(tool);
  }
  function sample(mode=phaseMode(),preset,matchingConditions=false){
    const d=demo(mode,preset);
    load(d,d.origin||'内置合成样例',true,null,-1,'',calibration?mode:null,matchingConditions);
  }
  if(tool==='step'){
    stepSet=StepSeries.create({$,fmt,download,calculate});
    const selector=$('step-case');
    selector.addEventListener('change',()=>{
      if(selector.disabled||!exampleLoaded||rl.active||rl.loadMode)return;
      revision++;sample(null,selector.value==='speed'?null:selector.value);
    });
    $('load-case').addEventListener('change',()=>{
      if($('load-case').disabled||!exampleLoaded||!rl.loadMode)return;
      revision++;sample(null,$('load-case').value,true);
    });
    loadView=MotorLoadView.create({$,download,calculate,plot,svg,fmt,makeTable,axes,chartWindow,pointCursor,describeChart});
    rl=MotorRLDesk.create({$,plot,svg,fmt,makeTable,axes,chartWindow,pointCursor,label,describeChart,
      switchMode(active,synthetic){
        ++revision;
        if(synthetic){sample();return;}
        resetResult();clearErrors();defaultColumns();
        rl.setup(data,false,active);
        stepContext(data,false);
        if(active){
          $('start').value=String(data.rows[incomingRange?.first??0][0]);
          $('end').value=String(data.rows[incomingRange?.last??data.rows.length-1][0]);
        }else setStepTime();
        loadView.setup(data,false,rl.loadMode);
        status(rl.loadMode?'已保留原记录，选择负载标志与要分析的切换时刻。':active?'已保留原记录，请在电压跳变前后各留出一段稳态。':'已保留原记录，请检查给定、反馈与跳变时刻。');
      },
      send(z){
        const packet=MotorRecordTransfer.pack(z.series,$('origin').textContent+' · 支路残差',z.residual.absAt,3);
        bridge.launch('scope',{...packet,pair:[1,3],detached:true});
      }
    });
  }
  if(tool==='phase'){
    const select=$('phase-case');
    for(const [key,name] of Object.entries({'--balance':'三相幅值不等',...DriveTraces.harmonicCases}))
      select.add(new Option((key==='--balance'?'50':'100')+' Hz · '+name,key));
    select.addEventListener('change',()=>{
      // Changing an example never replaces a user file or an incoming log.
      if(select.disabled||!exampleLoaded||calibration.active)return;
      revision++;
      sample(phaseMode(),select.value);
    });
    sequence=PhaseSequenceView.create({$,plot,svg,fmt,makeTable});
    calibration=PhaseCalUI.create({$,plot,svg,fmt,makeTable,download,sequence,
      switchMode(active){
        ++revision;
        if(exampleLoaded&&(calibration.active||active===true)){sample(active);return;}
        // Both running-current views use the same three phases. A hand-picked
        // mapping, frequency and interval must survive switching between them.
        const preserve=!calibration.active&&active!==true;
        const mapping=channels.map(k=>$(k).value);
        resetResult();clearErrors();defaultColumns();
        calibration.setup(data,false,active);
        if(preserve)channels.forEach((k,i)=>{$(k).value=mapping[i];});
        if(exampleLoaded){calculate();return;}
        status(active===true?'已保留上方记录和时间区间，请选取已知状态下的测量通道。':
          '已保留当前记录和区间，请确认三相电流及电气基波。');
      },
      sendRun(record,source){
        const packet=MotorRecordTransfer.pack(record,source);
        bridge.launch('scope',{...packet,detached:true});
      }
    });
  }
  form.addEventListener('submit', event => { event.preventDefault(); calculate(); });
  form.addEventListener('input', event => {
    if (event.target === $('file') || event.target === $('phase-case') || event.target === $('step-case') || event.target === $('load-case') || event.target === $('emf-case')) return;
    clearErrors();
    if (tool === 'step' && !rl?.active && !rl?.loadMode && event.target === $('reference')) setStepTime();
    if (tool === 'order' && event.target === $('shaft')) angleUnit();
    resetResult();
    status('设置已修改。点击「计算结果」更新读数。');
  });
  $('sample').addEventListener('click', () => {
    revision++;
    $('file').value = '';
    sample();
  });
  $('sample-export').addEventListener('click', () => {
    const trace=exampleLoaded&&(calibration&&!calibration.active||rl&&!rl.active||emf)?data:demo();
    const variant=trace.source==='identify'&&trace.mode.startsWith('--emf')?'-'+trace.mode.slice(2):trace.mode==='--steps'?'-current-dq':trace.source==='csv_lab'?'-unit':['sequence_harmonics','speed_cascade'].includes(trace.source)&&trace.mode!=='--csv'?'-'+trace.mode.slice(2):'';
    download([['time_s',...trace.names], ...trace.rows],'motor-'+(rl?.loadMode?'load-step':rl?.active?(rl.direction==='--fall'?'rl-fall':'rl-step'):calibration?.active?'adc-zero':sequence?.active?'phase-sequence':tool)+variant+'-sample.csv');
  });
  $('export').addEventListener('click', () => {
    if(exported)download(typeof exported==='function'?exported():exported,
      'motor-'+(rl?.loadMode?'load-step':rl?.active?'rl-step':calibration?.active?'adc-zero':sequence?.active?'phase-sequence':emf?.active?'emf':orderMap?.active?'order-map':tool)+'-result.csv');
  });
  const phaseRoute=()=>location.hash==='#sequence-check'?'sequence':location.hash==='#zero-check';
  globalThis.RecordSpectrum.startCsv($('file'),()=>sample(tool==='phase'&&phaseRoute()),importCsv);
  if(calibration)window.addEventListener('hashchange',()=>{
    const name=location.hash.slice(1);
    if(['phase-balance','zero-check','sequence-check'].includes(name))document.getElementById(name).click();
  });
  bridge=globalThis.MotorRecordTransfer?.connect({
    section:'measure-form',here:tool,
    snapshot:()=>{
      const rows=data.rows;
      const t0=$('start').valueAsNumber,t1=$('end').valueAsNumber;
      let first=rows.findIndex(r=>r[0]>=t0),last=rows.findLastIndex(r=>r[0]<=t1);
      if(first<0||last<=first||t0<rows[0][0]||t1>rows.at(-1)[0])throw Error('请先检查起止时间。');
      const channel=calibration?channels.map(key=>Number($(key).value)).find(i=>i>=0):Number($('signal').value);
      if(channel==null)throw Error('请先选择一路有效通道。');
      const origin=exampleLoaded&&calibration&&!calibration.active
        ? '合成样例 · '+$('phase-case').selectedOptions[0].textContent : $('origin').textContent;
      const packet=globalThis.MotorRecordTransfer.pack(data,origin,first,channel,{first,last});
      if(sequence?.active&&exported)packet.tones={frequency:$('frequency').valueAsNumber,order:$('order').valueAsNumber,
        direction:Number($('direction').value),abc:channels.map(key=>Number($(key).value))};
      return packet;
    },
    receive:(d,name,sample,selected,range,from,title)=>{
      revision++;$('file').value='';
      const forced=d.operation&&tool==='phase'?(d.operation==='sequence'?'sequence':d.operation==='zero'):
        d.operation&&tool==='step'?(d.operation==='load'?'load':d.operation==='rl'):null;
      load(d,name,false,range,selected,title,forced);
    },
    status:m=>status(m,true)
  });
})();
