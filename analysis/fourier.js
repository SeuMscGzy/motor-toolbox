/* Standard, direct DFT. Browser-only synthetic signal, no network calls. */
(function () {
  'use strict';
  function spectrum(samples, fs, kind) {
    const n = samples.length;
    if (n < 4 || n % 2 || !Number.isFinite(fs) || fs <= 0 || !samples.every(Number.isFinite)) throw new Error('Even finite record and positive sampling frequency required');
    if (kind !== 'rect' && kind !== 'hann') throw new Error('Unsupported window');
    // Periodic Hann is intentional: suited to DFT analysis, denominator N not N-1.
    const weights = samples.map((_, i) => kind === 'hann' ? .5 - .5 * Math.cos(2 * Math.PI * i / n) : 1);
    const sum = weights.reduce((a, b) => a + b, 0);
    const windowed = samples.map((v, i) => v * weights[i]);
    const bins = [];
    for (let k = 0; k <= n / 2; k++) {
      let re = 0, im = 0;
      for (let i = 0; i < n; i++) {
        const phase = 2 * Math.PI * k * i / n;
        re += windowed[i] * Math.cos(phase);
        im -= windowed[i] * Math.sin(phase);
      }
      bins.push({frequency: k * fs / n, amplitude: Math.hypot(re, im) / sum * (k === 0 || k === n / 2 ? 1 : 2)});
    }
    return {bins, windowed, gain: sum / n};
  }
  function signal(n, fs, frequency, third, fifth, dc) {
    return Array.from({length: n}, (_, i) => {
      const phase = 2 * Math.PI * frequency * i / fs;
      return Math.sin(phase) + third * Math.sin(3 * phase + .45) + fifth * Math.cos(5 * phase) + dc;
    });
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = {spectrum, signal};
  if (typeof document === 'undefined') return;
  const $ = id => document.getElementById(id);
  const controls = ['frequency', 'third', 'fifth', 'window', 'samples', 'dc'].map($);
  const fs = 1024;
  const storyCases = [...document.querySelectorAll('[data-fft-case]')];
  let state, progress = 1, playing = false, lastFrame = 0, animationId = 0, binIndex = 0;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  function rebuild() {
    const n = Number($('samples').value), f = Number($('frequency').value), a3 = Number($('third').value), a5 = Number($('fifth').value), kind = $('window').value;
    const values = signal(n, fs, f, a3, a5, $('dc').checked ? .2 : 0);
    const result = spectrum(values, fs, kind);
    state = {n, f, a3, a5, kind, values, ...result};
    $('story-input').textContent = f + ' Hz';
    storyCases.forEach((button,i)=>{
      const matches = n === 256 && a3 === 0 && a5 === 0 && !$('dc').checked &&
        f === (i === 0 ? 64 : 66.5) && kind === (i === 2 ? 'hann' : 'rect');
      button.setAttribute('aria-pressed', String(matches));
    });
    // A cursor value belongs to one record; never retain it after recomputing.
    $('timeReadout').textContent = '点按或移动指针查看采样点';
    $('spectrum-bin').max=n/2;
    selectBin(Math.round(f/(fs/n)),false);
    $('componentOne').textContent = f + ' Hz / 1.00 V';
    $('componentThree').textContent = (3*f) + ' Hz / ' + a3.toFixed(2) + ' V';
    $('componentFive').textContent = (5*f) + ' Hz / ' + a5.toFixed(2) + ' V';
    $('frequencyOut').textContent = f.toFixed(f % 1 ? 1 : 0) + ' Hz';
    $('thirdOut').textContent = a3.toFixed(2) + ' V';
    $('fifthOut').textContent = a5.toFixed(2) + ' V';
    $('duration').innerHTML = (n / fs * 1000).toFixed(0) + ' <small>ms</small>';
    $('resolution').innerHTML = (fs / n) + ' <small>Hz</small>';
    $('windowTag').textContent = kind === 'hann' ? 'PERIODIC HANN · CG 0.5' : 'RECTANGULAR · CG 1.0';
    const aligned = Math.abs(f / (fs/n) - Math.round(f / (fs/n))) < 1e-8;
    $('observation').textContent = (aligned ? '基频落在 DFT 频点上。' : '基频不在 DFT 频点上，能量会泄漏至相邻频点。') + (kind === 'hann' ? ' 同长度下，周期 Hann 窗的主瓣比矩形窗宽；对非整点分量通常压低远旁瓣。相干增益补偿不会消掉非整点幅值偏差。' : ' 当前使用矩形窗。非整周期时，高旁瓣与峰值偏低都可能出现。') + ' 下列为排除直流的局部峰值，仅报告频点位置，不做插值估频。';
    const peaks = result.bins.filter((b, i, arr) => i > 0 && i < arr.length - 1 && b.amplitude > .001 && b.amplitude >= arr[i-1].amplitude && b.amplitude > arr[i+1].amplitude).sort((a,b)=>b.amplitude-a.amplitude).slice(0, 4);
    $('peakList').replaceChildren(...peaks.map(p => {
      const el = document.createElement('div'); el.className = 'peak';
      const strong = document.createElement('strong'); strong.textContent = p.frequency.toFixed(0) + ' Hz';
      const small = document.createElement('span'); small.textContent = p.amplitude.toFixed(3) + ' V peak';
      el.append(strong,small); return el;
    }));
    const readout=$('fft-bins');
    readout.replaceChildren(...[52,60,64,66,68,72,76].flatMap(hz=>{
      const dt=document.createElement('dt'), dd=document.createElement('dd'), bin=result.bins.find(v=>v.frequency===hz);
      dt.textContent=hz+' Hz';dd.textContent=bin?bin.amplitude.toFixed(4)+' V':'无该频点';return [dt,dd];
    }));
    draw();
  }
  function setup(canvas) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {canvas.width = Math.round(w*dpr);canvas.height = Math.round(h*dpr);}
    const ctx = canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    return {ctx,w,h,left:44,right:w-15,top:17,bottom:h-28};
  }
  function axes(p, ymax, xmin, xmax, symmetric, xunit) {
    const {ctx:c,left:l,right:r,top:t,bottom:b} = p;
    c.font = '10px monospace'; c.lineWidth=1;
    for(let j=0;j<=4;j++) {
      const y=t+(b-t)*j/4, value=symmetric ? ymax*(1-j/2) : ymax*(1-j/4);
      c.strokeStyle='#203346';c.beginPath();c.moveTo(l,y);c.lineTo(r,y);c.stroke();
      c.fillStyle='#8299ac';c.textAlign='right';c.fillText(value.toFixed(1),l-8,y+3);
    }
    for(let j=0;j<=4;j++) {
      const x=l+(r-l)*j/4;
      c.strokeStyle='#142a3b';c.beginPath();c.moveTo(x,t);c.lineTo(x,b);c.stroke();
      c.fillStyle='#8299ac';c.textAlign='center';c.fillText((xmin+(xmax-xmin)*j/4).toFixed(xunit==='ms'?1:0),x,b+17);
    }
    c.fillStyle='#68869a';c.textAlign='right';c.fillText(xunit,r,t-5);
  }
  function drawTime() {
    const p=setup($('timeCanvas')), {ctx:c,left:l,right:r,top:t,bottom:b}=p;
    const ymax=Math.max(1.5, Math.ceil((1+state.a3+state.a5+($('dc').checked?.2:0))*2)/2);
    axes(p,ymax,0,state.n/fs*1000,true,'ms');
    const end=Math.floor(progress*(state.n-1));
    function trace(values,color,alpha) {
      c.globalAlpha=alpha;c.strokeStyle=color;c.lineWidth=1.65;c.beginPath();
      for(let i=0;i<=end;i++){const x=l+(r-l)*i/state.n,y=(t+b)/2-values[i]/ymax*(b-t)/2;i?c.lineTo(x,y):c.moveTo(x,y);}
      c.stroke();c.globalAlpha=1;
    }
    if ($('showComponents').checked) {
      // Known generating components, not estimates inferred from spectral peaks.
      c.setLineDash([4, 4]);
      const phase = i => 2 * Math.PI * state.f * i / fs;
      trace(state.values.map((_,i)=>Math.sin(phase(i))), '#a9baff', .72);
      if(state.a3 > 0) trace(state.values.map((_,i)=>state.a3*Math.sin(3*phase(i)+.45)), '#f4d782', .8);
      if(state.a5 > 0) trace(state.values.map((_,i)=>state.a5*Math.cos(5*phase(i))), '#e9a9db', .8);
      c.setLineDash([]);
    }
    if(state.kind==='hann') trace(state.windowed,'#ff927b',.85);
    trace(state.values,'#54e3da',.95);
    if(progress<1){const x=l+(r-l)*end/state.n,y=(t+b)/2-state.values[end]/ymax*(b-t)/2;c.strokeStyle='#54e3da50';c.beginPath();c.moveTo(x,t);c.lineTo(x,b);c.stroke();c.fillStyle='#bafff7';c.shadowColor='#54e3da';c.shadowBlur=15;c.beginPath();c.arc(x,y,3,0,Math.PI*2);c.fill();c.shadowBlur=0;}
  }
  function drawSpectrum() {
    const p=setup($('spectrumCanvas')), {ctx:c,left:l,right:r,top:t,bottom:b}=p;
    const ymax=Math.max(1.2,Math.ceil(Math.max(...state.bins.map(v=>v.amplitude))*5)/5);
    axes(p,ymax,0,fs/2,false,'Hz');
    const gradient=c.createLinearGradient(0,t,0,b);gradient.addColorStop(0,'#ffb09b');gradient.addColorStop(.5,'#ff927b');gradient.addColorStop(1,'#ff927b18');
    state.bins.forEach(v=>{const x=l+(r-l)*v.frequency/(fs/2),y=b-v.amplitude/ymax*(b-t);c.strokeStyle=gradient;c.lineWidth=Math.max(1,Math.min(3,(r-l)/state.bins.length*.65));c.beginPath();c.moveTo(x,b);c.lineTo(x,y);c.stroke();if(v.amplitude>.04){c.fillStyle='#ffc5b7';c.beginPath();c.arc(x,y,1.7,0,Math.PI*2);c.fill();}});
    const selected=state.bins[binIndex],x=l+(r-l)*selected.frequency/(fs/2),y=b-selected.amplitude/ymax*(b-t);
    c.strokeStyle='#f4d782';c.lineWidth=1;c.setLineDash([4,3]);c.beginPath();c.moveTo(x,t);c.lineTo(x,b);c.stroke();c.setLineDash([]);
    c.fillStyle='#f4d782';c.beginPath();c.arc(x,y,3.2,0,Math.PI*2);c.fill();
  }
  function drawBinMagnifier(selected){
    const viz=$('bin-magnifier-svg'), card=$('bin-magnifier'), caption=$('bin-magnifier-copy');
    if(!viz||!card||!caption)return;
    const delta=fs/state.n, nearest=Math.round(state.f/delta);
    const first=nearest-2, last=nearest+2, x=f=>30+65*(f/delta-first), xf=x(state.f);
    const show=selected.k>=first&&selected.k<=last;
    const different=Math.abs(state.f-selected.frequency)>1e-8;
    const axis='<path d="M30 40H290" stroke="#6e859a" stroke-width="1.2"/>';
    const ticks=Array.from({length:5},(_,i)=>{
      const f=(first+i)*delta, at=x(f);
      return `<path d="M${at} 37v7" stroke="#9ab0c3"/><text x="${at}" y="65" fill="#c6d6e3" font-size="13" text-anchor="middle">${f}</text>`;
    }).join('');
    const input=`<path data-magnifier-input="${state.f}" d="M${xf} 40l-5 -9h10z" fill="#85eee4"/><path d="M${xf} 30V14" stroke="#85eee4" stroke-width="1.25"/>`;
    const cursor=show?`<circle data-magnifier-cursor="${selected.frequency}" cx="${x(selected.frequency)}" cy="40" r="7" stroke="#f8dd8f" stroke-width="2" fill="none"/>`:'';
    viz.innerHTML=axis+ticks+input+cursor+'<text x="301" y="80" fill="#9ab0c3" font-size="10" text-anchor="end">Hz</text>';
    viz.setAttribute('aria-label','输入 '+state.f+' Hz；已选 '+selected.frequency+' Hz'+(show?'':'，在局部图之外'));
    caption.textContent='青三角：输入 '+state.f+' Hz。金圈：所选频点 '+selected.frequency+' Hz'+
      (show?(different?'，两个位置不同。':'，两种标记重合。'):'，在这张局部图之外。')+' 幅值请读下方频谱。';
    card.hidden=false;
  }
  function selectBin(i,redraw=true){
    binIndex=Math.max(0,Math.min(state.n/2,i));
    const v=state.bins[binIndex], slider=$('spectrum-bin');
    slider.value=String(binIndex);
    const text='k='+binIndex+' · '+v.frequency.toFixed(1)+' Hz · '+v.amplitude.toFixed(4)+' V peak';
    slider.setAttribute('aria-valuetext',text);
    $('spectrumReadout').textContent=text;
    $('story-cursor').textContent = v.frequency + ' Hz';
    drawBinMagnifier({...v,k:binIndex});
    if(redraw)drawSpectrum();
  }
  function draw(){if(!state)return;drawTime();drawSpectrum();$('drawingStatus').textContent=progress===1?'完整记录 · 动画只改变绘制进度':'绘制 '+Math.round(progress*100)+'% · 非实时采集';}
  function frame(now){if(!playing)return;if(lastFrame)progress=Math.min(1,progress+(now-lastFrame)/4200);lastFrame=now;drawTime();$('drawingStatus').textContent='绘制 '+Math.round(progress*100)+'% · 非实时采集';if(progress>=1){pause();draw();}else animationId=requestAnimationFrame(frame);}
  function pause(){playing=false;lastFrame=0;cancelAnimationFrame(animationId);$('play').textContent='▶ 播放';$('play').setAttribute('aria-pressed','false');}
  function play(){if(progress>=1)progress=0;playing=true;lastFrame=0;$('play').textContent='Ⅱ 暂停';$('play').setAttribute('aria-pressed','true');animationId=requestAnimationFrame(frame);}
  $('play').addEventListener('click',()=>playing?pause():play());
  $('reset').addEventListener('click',()=>{pause();progress=reduced.matches?1:0;draw();if(!reduced.matches)play();});
  if(reduced.addEventListener)reduced.addEventListener('change',()=>{if(reduced.matches){pause();progress=1;draw();}});
  controls.forEach(el=>el.addEventListener('input',()=>{pause();progress=1;rebuild();}));
  $('coherent').addEventListener('click',()=>{$('frequency').value=64;$('window').value='rect';pause();progress=1;rebuild();});
  $('leaky').addEventListener('click',()=>{$('frequency').value=66.5;$('window').value='rect';pause();progress=1;rebuild();});
  for(const eventType of ['pointerdown','pointermove']) $('timeCanvas').addEventListener(eventType,ev=>{const box=ev.currentTarget.getBoundingClientRect(),fraction=Math.max(0,Math.min(1,(ev.clientX-box.left-44)/(box.width-59)));const i=Math.min(state.n-1,Math.round(fraction*state.n));$('timeReadout').textContent='n='+i+' · '+(i/fs*1000).toFixed(2)+' ms · '+state.values[i].toFixed(3)+' V';});
  $('spectrum-bin').addEventListener('input',e=>selectBin(Number(e.target.value)));
  $('spectrumCanvas').addEventListener('pointerdown',ev=>{const box=ev.currentTarget.getBoundingClientRect(),fraction=Math.max(0,Math.min(1,(ev.clientX-box.left-44)/(box.width-59)));selectBin(Math.round(fraction*(state.n/2)));});
  $('showComponents').addEventListener('change', draw);
  window.addEventListener('resize',draw);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  storyCases.forEach((button,i) => button.addEventListener('click', () => {
    const walk = document.querySelectorAll('#walk-fourier [data-walk-step]');
    walk[i]?.click();
  }));
  $('bin-story-cases').hidden = false;
  $('bin-story-values').hidden = false;
  rebuild();
})();
