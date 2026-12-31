(function(){
'use strict';
const $=id=>document.getElementById('rs-'+id), core=globalThis.RecordSpectrum;
const presets=[64,128,256,512,1024,2048,4096,8192,16384,32768,65536];
const fmt=(x,d=4)=>x===0?'0':Math.abs(x)<.001||Math.abs(x)>=1e5?x.toExponential(2):Number(x.toPrecision(d)).toString();
let range=null,bridge,sampleURL=null;
const harmonics=globalThis.MotorHarmonicPanel?.create(f=>{
  focusHz=selectedHz=f;$('view').value='near';draw();
  $('fft').scrollIntoView({block:'center',behavior:'instant'});
  $('bin').focus({preventScroll:true});
});
function sampleLink(d,sample){
  const a=$('data-csv');if(!a)return;
  if(sampleURL){URL.revokeObjectURL(sampleURL);sampleURL=null;}
  if(!sample){
    a.href='./spectrum-sample.csv';a.download='';a.textContent='下载样例 CSV';return;
  }
  sampleURL=URL.createObjectURL(new Blob(['\ufeff'+MotorData.csv(d)],{type:'text/csv;charset=utf-8'}));
  a.href=sampleURL;a.download=(d.source||'motor-spectrum-'+toneHz+'Hz')+'.csv';a.textContent='下载本例 CSV';
}
let data,result,ticket=0,orderRecord=null,selectedHz=null,focusHz=null,toneHz=null;
// A channel label can carry an explicit unit. Unlabelled sample values keep their original scale.
function unitOf(name) {
  if(globalThis.MotorData?.signalLabel){
    const unit=MotorData.signalLabel(name).unit;
    return unit?' '+unit:'';
  }
  const bracket=/[\[［]([^\]］]+)[\]］]$/.exec(name);
  if(bracket)return ' '+bracket[1];
  const suffix=/_(mA|A|mV|V|rpm|rad|deg|Hz|W|Nm|pu)$/.exec(name);
  return suffix?' '+suffix[1]:'';
}
function option(value,label){const el=document.createElement('option');el.value=value;el.textContent=label;return el;}
function setSizes(previousSize=null){
  const count=range?range.last-range.first+1:data.rows.length;
  $('size').replaceChildren(...presets.filter(n=>n<=count).map(n=>option(n,n+' 点')));
  const cap=range?count:Math.min(512,count);
  $('size').value=String(previousSize&&previousSize<=count?previousSize:[...presets].reverse().find(n=>n<=cap));
  if($('limits'))$('limits').hidden=!range;
  $('start').min=range?range.first:0;
  $('start').max=(range?range.last+1:data.rows.length)-Number($('size').value);
}
function load(d,source,channel=0,start=0,tone=null,selection=null,transferred=false){
  if(data&&!transferred)bridge?.release();
  range=selection;
  const comparing=tone!==null&&toneHz!==null;
  const previousSize=comparing&&!data?.source?Number($('size').value):null;
  if(comparing&&!d.source){
    const old=Number($('channel').value);channel=old<d.names.length?old:0;
    start=Number($('start').value);
  }
  selectedHz=null;focusHz=null;toneHz=tone;
  harmonics?.reset(tone??d.tones?.frequency??null,d.tones?.order??null);
  sampleLink(d,tone!==null);
  reader?.show(d);
  data=d;orderRecord=d.rpm?d:null;
  if ($('order-export')) $('order-export').disabled=!orderRecord;
  $('source').textContent=source;
  $('coherent').setAttribute?.('aria-pressed',String(source==='合成样例 · 50 Hz'));
  $('leak').setAttribute?.('aria-pressed',String(source==='合成样例 · 53 Hz'));
  $('motor')?.setAttribute('aria-pressed',String(d.source==='sequence_harmonics'));
  $('channel').replaceChildren(...d.names.map((s,i)=>option(i,s)));
  setSizes(d.source==='sequence_harmonics'?4096:previousSize);
  $('channel').value=String(channel);
  $('start').value=String(range?range.first:Math.min(start,Number($('start').max)));update(true);
}
function update(initial=false){
  const n=+$('size').value, channel=+$('channel').value, unit=unitOf(data.names[channel]);
  $('start').max=(range?range.last+1:data.rows.length)-n;
  if(range && $('sel-note')){
    const size=range.last-range.first+1;
    $('sel-note').textContent='选区 '+range.first+'–'+range.last+' · 共 '+size+' 点。当前窗使用 '+n+' 点'+
     (size===n?'。':'，其余 '+(size-n)+' 点不参与计算。');
  }
  const start=+$('start').value;
  $('start-label').value='第 '+start+' 点 · '+fmt(data.rows[start][0],7)+' 至 '+fmt(data.rows[start+n-1][0],7)+' s';
  try{
    result=core.calculate(data.rows,channel,start,n,$('window').value,$('dc').checked);
    const r=result;
    $('status').textContent='已分析 '+data.rows.length+' 点记录中的第 '+start+'–'+(start+n-1)+' 点，选用 '+data.names[channel]+'。';
    if(initial===true&&data.tones)$('status').textContent+='沿用三相记录的 '+fmt(data.tones.frequency,7)+' Hz 基波与 '+data.tones.order+' 次上限。';
    if(toneHz!==null){
      const pos=toneHz/r.df,nearest=Math.round(pos);
      const base='合成基波 '+toneHz+' Hz ';
      $('status').textContent+=Math.abs(pos-nearest)<1e-9
        ?base+'正好落在 k = '+nearest+' 的频点上。'
        :base+'介于 '+fmt(Math.floor(pos)*r.df,7)+' Hz 与 '+fmt(Math.ceil(pos)*r.df,7)+' Hz 之间。';
    }
    $('status').classList.remove('error');
    $('badges').replaceChildren(...[
      ['窗内估算采样率',fmt(r.fs)+' Hz'],['频点间隔 Δf',fmt(r.df,6)+' Hz'],['FFT 窗长 N/fₛ',fmt(r.n/r.fs,6)+' s'],['最大间隔偏差',(100*r.jitter).toFixed(4)+'%'],['窗内均值',fmt(r.mean)+unit]
    ].map(([label,value])=>{const div=document.createElement('div'),a=document.createElement('span'),b=document.createElement('b');a.textContent=label;b.textContent=value;div.append(a,b);return div;}));
    $('peaks').replaceChildren(...r.peaks.map(({frequency,amplitude,i})=>{
      const div=document.createElement('div'),a=document.createElement('b'),b=document.createElement('span');
      a.textContent=fmt(frequency,7)+' Hz';
      b.textContent='峰值 '+fmt(amplitude)+unit;
      div.append(a,b);
      div.setAttribute('role','button');div.tabIndex=0;
      div.setAttribute('aria-label','定位 '+a.textContent+'，'+b.textContent);
      div.dataset.bin=i;
      const jump=()=>{
        selectedHz=frequency;
        if($('view').value==='near')focusHz=frequency;
        else if(frequency>r.fs/8*(1+1e-14))$('view').value='half';
        draw();
      };
      div.addEventListener('click',jump);
      div.addEventListener('keydown',event=>{
        if(event.key==='Enter'||event.key===' '){event.preventDefault();jump();}
      });
      return div;
    }));
    if(!r.peaks.length)$('peaks').textContent='没有非零局部峰值。';
    $('result').hidden=false;$('export').disabled=false;draw();
    harmonics?.window({frame:r,unit,name:data.names[channel],origin:data.rows[start][0],window:$('window').value,dc:$('dc').checked},initial===true&&(toneHz!==null||!!data.tones));
  }catch(err){
    harmonics?.window(null);result=null;$('result').hidden=true;$('export').disabled=true;$('badges').replaceChildren();
    $('status').classList.add('error');$('status').textContent=err.message;
  }
}
function canvas(el){
  const width=el.clientWidth,height=el.clientHeight,dpr=Math.min(window.devicePixelRatio||1,2);
  if(!width||!height)return null;
  const canvasWidth=Math.round(width*dpr),canvasHeight=Math.round(height*dpr);
  if(el.width!==canvasWidth||el.height!==canvasHeight){el.width=canvasWidth;el.height=canvasHeight;}
  const ctx=el.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  return {ctx,l:58,r:width-17,t:28,b:height-43};
}
function axes(p,low,high,xmax,xunit,xmin=0,ticks=null){
  const {ctx:c,l,r,t,b}=p;
  const values=(a,z,n)=>{
    const target=(z-a)/n, base=10**Math.floor(Math.log10(target));
    if (!(base>0)||!Number.isFinite(base)) return [];
    const step=base*([1,2,2.5,5,10].find(v=>v*base>=target)||10);
    const first=Math.ceil(a/step-1e-10), last=Math.floor(z/step+1e-10);
    return Array.from({length:Math.min(10,Math.max(0,last-first+1))},(_,i)=>(first+i)*step);
  };
  c.font='12px system-ui';
  c.fillStyle='#c9dede';c.strokeStyle='#3c5b63';c.lineWidth=.8;
  const offset=Math.abs(low)>1000*(high-low)?(high+low)/2:0;
  c.textAlign='right';
  for(const value of values(low-offset,high-offset,6)){
    const y=b-(b-t)*(value+offset-low)/(high-low);
    c.beginPath();c.moveTo(l,y);c.lineTo(r,y);c.stroke();
    c.fillText(fmt(value,5),l-6,y+4,l-9);
  }
  for(const value of (ticks||values(xmin,xmax,6))){
    const x=l+(r-l)*(value-xmin)/(xmax-xmin);
    c.beginPath();c.moveTo(x,t);c.lineTo(x,b);c.stroke();
    c.textAlign=x>r-27?'right':'center';c.fillText(fmt(value,ticks?7:4),x>r-27?x+6:x,b+18,(r-l)/6.5);
  }
  c.textAlign='center';c.fillText(xunit,(l+r)/2,b+36);
  if (offset) {
    c.textAlign='left';c.fillText('y − ('+String(offset)+')',l,b+36,(r-l)/3);
  }
}
function draw(){
  if(!result)return;
  const tr=canvas($('time')),fr=canvas($('fft')); if(!tr||!fr)return;
  const {values,bins,fs,times}=result, end=times[times.length-1];
  let low=Infinity,high=-Infinity;
  for(const v of values){low=Math.min(low,v);high=Math.max(high,v);}
  if(low===high){const m=Math.max(1,Math.abs(low)*.1);low-=m;high+=m;}
  const pad=(high-low)*.08;low-=pad;high+=pad;
  axes(tr,low,high,end,'相对窗起点 / s');
  const tx=tr.ctx;
  if (low<0 && high>0) {
    const zero=tr.b-(tr.b-tr.t)*(0-low)/(high-low);
    tx.strokeStyle='#8096a9';tx.lineWidth=1;tx.setLineDash([4,4]);tx.beginPath();
    tx.moveTo(tr.l,zero);tx.lineTo(tr.r,zero);tx.stroke();tx.setLineDash([]);
  }
  tx.strokeStyle='#79e4dc';tx.lineWidth=1.8;tx.lineJoin='round';tx.beginPath();
  const points=values.length>4*(tr.r-tr.l)?MotorData.envelope(data.rows,+$('channel').value+1,
    +$('start').value,+$('start').value+values.length-1,tr.r-tr.l).map(k=>k-(+$('start').value)):null;
  for(let j=0;j<(points?points.length:values.length);++j){
    const i=points?points[j]:j;
    const x=tr.l+(tr.r-tr.l)*times[i]/end, y=tr.b-(tr.b-tr.t)*(values[i]-low)/(high-low);
    j?tx.lineTo(x,y):tx.moveTo(x,y);
  }
  tx.stroke();
  // Magnify existing FFT bins only. Scrolling the cursor must not pan the
  // view or interpolate new data between the measured frequencies.
  const detail=$('view').value==='near';
  const center=Math.round((focusHz??result.peaks[0]?.frequency??0)/result.df);
  const first=detail?Math.min(bins.length-13,Math.max(0,center-6)):0;
  const last=detail?first+12:$('view').value==='half'?bins.length-1:
    $('view').value==='motor'?Math.min(bins.length-1,Math.max(1,Math.floor(2000/result.df))):result.n/8;
  const visible=bins.slice(first,last+1),xmin=bins[first].frequency,xmax=bins[last].frequency;
  const db=$('scale')?.value==='db';
  let maximum=0,globalPeak=0;
  for(const row of visible)maximum=Math.max(maximum,row.amplitude);
  for(const row of bins)globalPeak=Math.max(globalPeak,row.amplitude);
  const ymax=db?0:maximum*1.07||1,ymin=db?-100:0;
  const toDb=v=>v&&globalPeak?20*Math.log10(v/globalPeak):-Infinity;
  const fy=v=>fr.b-(fr.b-fr.t)*((db?Math.max(-100,toDb(v)):v)-ymin)/(ymax-ymin);
  const fx=f=>fr.l+(fr.r-fr.l)*(f-xmin)/(xmax-xmin);
  axes(fr,ymin,ymax,xmax,'频率 / Hz',xmin,detail?visible.filter((_,i)=>i%3===0).map(b=>b.frequency):null);
  const cx=fr.ctx;
  if(detail&&toneHz!==null&&toneHz>=xmin&&toneHz<=xmax){
    // The reference comes from the generator only, never from an uploaded recording.
    cx.strokeStyle='#88eed9';cx.lineWidth=1.8;cx.setLineDash([5,4]);cx.beginPath();
    cx.moveTo(fx(toneHz),fr.t);cx.lineTo(fx(toneHz),fr.b);cx.stroke();cx.setLineDash([]);
  }
  cx.strokeStyle='#ffb28b';cx.lineWidth=detail?3:Math.min(2.2,Math.max(1,(fr.r-fr.l)/visible.length*.7));
  cx.beginPath();
  // Keep the tallest line at each screen position on dense spectra.
  const stride=Math.max(1,Math.floor(visible.length/(fr.r-fr.l)));
  for(let i=0;i<visible.length;i+=stride){
    let b=visible[i];
    for(let j=i+1;j<Math.min(i+stride,visible.length);++j)if(visible[j].amplitude>b.amplitude)b=visible[j];
    const pos=fx(b.frequency);cx.moveTo(pos,fr.b);cx.lineTo(pos,fy(b.amplitude));
  }
  cx.stroke();
  if(detail){
    cx.fillStyle='#ffba89';
    for(const b of visible){
      cx.beginPath();cx.arc(fx(b.frequency),fy(b.amplitude),3.2,0,2*Math.PI);cx.fill();
    }
  }
  const peak=result.peaks.find(entry=>entry.i>=first&&entry.i<=last);
  const k=selectedHz===null?(peak?.i??first):Math.min(last,Math.max(first,Math.round(selectedHz/result.df)));
  const chosen=bins[k], x=fx(chosen.frequency);
  const reference=detail&&toneHz!==null&&toneHz>=xmin&&toneHz<=xmax;
  const note=$('fft').previousElementSibling?.querySelector('small');
  if(note){
    if(!note.dataset.normal)note.dataset.normal=note.textContent;
    note.textContent=reference?'青线为合成基波，金色游标对准 FFT 频点':detail?'局部放大，仅显示原频谱中的 13 个频点':note.dataset.normal;
  }
  $('fft').setAttribute('aria-label','频率范围 '+fmt(xmin,7)+' 至 '+fmt(xmax,7)+' Hz。'+(db?'纵轴表示相对全谱最大幅值的分贝数。':'谱线高度表示单边峰值。')+
    (reference?'合成基波为 '+toneHz+' Hz。':'')+'用下方游标逐点读取。');
  const y=fy(chosen.amplitude);
  cx.strokeStyle='#f9d493';cx.lineWidth=1;cx.setLineDash([3,3]);cx.beginPath();cx.moveTo(x,fr.t-4);cx.lineTo(x,fr.b);cx.stroke();cx.setLineDash([]);
  cx.fillStyle='#f9d493';cx.beginPath();cx.arc(x,y,3.7,0,2*Math.PI);cx.fill();
  cx.font='600 12px system-ui';cx.textAlign=x<(fr.l+fr.r)/2?'left':'right';
  cx.fillText(fmt(chosen.frequency,6)+' Hz',x,fr.t-9);
  // Shade a *duration* of 1/f on the raw trace. No phase or waveform is inferred.
  const period=chosen.frequency>0?1/chosen.frequency:null;
  const unit=unitOf(data.names[Number($('channel').value)]).trim();
  tx.font='600 12px system-ui';
  tx.fillStyle='#bcebe6';
  tx.textAlign='left';
  tx.fillText(unit?'原始值 / '+unit:'原始值',tr.l,16,(tr.r-tr.l)*.42);
  let spanText='直流分量，无周期';
  if(period!==null){
    const limit=tr.l+(tr.r-tr.l)*Math.min(1,period/end);
    tx.fillStyle='rgba(255,197,123,.15)';
    tx.fillRect(tr.l,tr.t,limit-tr.l,tr.b-tr.t);
    if (period<=end){
      tx.strokeStyle='#ffc282';tx.lineWidth=1.45;tx.setLineDash([3,3]);
      tx.beginPath();tx.moveTo(limit,tr.t);tx.lineTo(limit,tr.b);tx.stroke();tx.setLineDash([]);
    }
    const [scale,tag]=period<1e-3?[1e6,' µs']:period<1?[1000,' ms']:[1,' s'];
    spanText=fmt(chosen.frequency,6)+' Hz 的周期 '+fmt(period*scale,5)+tag;
  }
  tx.fillStyle='#ffd29b';tx.textAlign='right';
  tx.fillText(spanText,tr.r,16,(tr.r-tr.l)*.57);
  $('time').setAttribute('aria-label','所选通道的原始记录。'+spanText+(period>end?'，超过首末样本间隔。':'。'));
  $('peaks').querySelectorAll('[data-bin]').forEach(node=>{
    node.setAttribute('aria-pressed',String(Number(node.dataset.bin)===k));
  });
  cx.fillStyle='#a9c6cd';
  cx.textAlign=x<(fr.l+fr.r)/2?'right':'left';
  cx.fillText(db?'相对峰值 / dB':unit?'峰值 / '+unit:'峰值',x<(fr.l+fr.r)/2?fr.r:fr.l,fr.t-9,(fr.r-fr.l)*.32);
  const relative=db?' · '+(Number.isFinite(toDb(chosen.amplitude))?fmt(toDb(chosen.amplitude),4)+' dB':globalPeak?'−∞ dB':'无参考') : '';
  const read='k='+k+' · '+fmt(chosen.frequency,7)+' Hz · 峰值 '+fmt(chosen.amplitude,6)+(unitOf(data.names[Number($('channel').value)])||'（通道原单位）')+relative;
  $('bin').min=String(first);$('bin').max=String(last);$('bin').value=String(k);$('bin').ariaValueText=read;$('bin-read').value=read;
}
function moveBin(event,insideOnly){
  if(!result)return false;
  const canvas=$('fft'), box=canvas.getBoundingClientRect(), x=event.clientX-box.left, y=event.clientY-box.top;
  const left=58,right=canvas.clientWidth-17;
  if(insideOnly&&(x<left||x>right||y<22||y>canvas.clientHeight-37))return false;
  const fraction=Math.max(0,Math.min(1,(x-left)/(right-left)));
  const min=Number($('bin').min)||0;
  const max=Number($('bin').max),raw=min+fraction*(max-min);
  let chosen=Math.round(raw);
  if(max-min>2*(right-left)){
    const half=(max-min)/(right-left)*.75;
    for(let j=Math.max(min,Math.ceil(raw-half));j<=Math.min(max,Math.floor(raw+half));j++){
      if(result.bins[j].amplitude>result.bins[chosen].amplitude)chosen=j;
    }
  }
  selectedHz=chosen*result.df;draw();return true;
}
let drag=null;
$('fft').addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0||!moveBin(event,true))return;
  event.preventDefault();drag=event.pointerId;$('fft').setPointerCapture(drag);$('bin').focus({preventScroll:true});
});
$('fft').addEventListener('pointermove',event=>{if(event.pointerId===drag)moveBin(event,false);});
$('fft').addEventListener('lostpointercapture',()=>{drag=null;});
$('bin').addEventListener('input',()=>{if(result){selectedHz=Number($('bin').value)*result.df;draw();}});
for(const id of ['channel','size','window','dc','start'])$(id).addEventListener('input',update);
$('view').addEventListener('input',()=>{
  // Center once on the cursor the user can actually see, including after a lower-band view.
  focusHz=$('view').value==='near'&&result?Number($('bin').value)*result.df:null;
  if(focusHz!==null)selectedHz=focusHz;
  draw();
});
$('scale')?.addEventListener('input',draw);
window.addEventListener('resize',draw);
const recordingFile=$('file');
const reader=globalThis.MotorImport?.create(recordingFile,64,importCsv);
function resetSource(){
  ticket++;
  if(recordingFile)recordingFile.value='';
}
$('coherent').addEventListener('click',()=>{resetSource();load(core.sample(),'合成样例 · 50 Hz',0,0,50);});
$('leak').addEventListener('click',()=>{resetSource();load(core.sample(false),'合成样例 · 53 Hz',0,0,53);});
$('motor')?.addEventListener('click',()=>{
  resetSource();const d=DriveTraces.harmonics();
  $('view').value='motor';$('scale').value='db';
  $('window').value='hann';$('dc').checked=true;
  load(d,d.origin,0,0,100);
});
async function importCsv(f,configure=false){
  const choice=++ticket;
  try{
    const d=await reader.read(f,()=>choice===ticket,configure);
    if(d && choice===ticket)load(d,'本机 CSV · '+f.name);
  }catch(err){
    if(choice===ticket){$('status').classList.add('error');$('status').textContent='未打开新文件，已保留原记录。'+err.message;}
  }
}
$('export').addEventListener('click',()=>{
  if(!result)return;
  const csv='frequency_hz,amplitude_peak_in_channel_unit\n'+result.bins.map(b=>b.frequency.toPrecision(12)+','+b.amplitude.toPrecision(12)).join('\n')+'\n';
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='motor-spectrum-'+result.n+'pts.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3500);
});
function loadOrder(rpm){
  resetSource();
  const d=globalThis.MotorOrderSamples.generate(rpm);
  load(d,'合成阶次练习 · '+rpm+' rpm');
  $('size').value='1024';$('channel').value='3';$('window').value='rect';$('dc').checked=true;update();
}
$('order-low')?.addEventListener('click',()=>loadOrder(1500));
$('order-high')?.addEventListener('click',()=>loadOrder(2250));
$('order-export')?.addEventListener('click',()=>{
  if(!orderRecord)return;
  const url=URL.createObjectURL(new Blob([globalThis.MotorOrderSamples.csv(orderRecord)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='motor-order-synthetic-'+orderRecord.rpm+'rpm.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3500);
});
function loadAlias(fs){
  resetSource();
  $('window').value='hann';$('dc').checked=false;$('view').value='half';
  load(core.aliasSample(fs),'合成混叠对照 · 同一 720 Hz 源 · '+fs+' Hz 记录率');
}
$('alias-low')?.addEventListener('click',()=>loadAlias(800));
$('alias-high')?.addEventListener('click',()=>loadAlias(2000));
function openExercise(){
  if($('alias-low') && location.hash==='#alias-record'){
    document.getElementById('alias-record').open=true;loadAlias(800);
    return true;
  }
  if($('order-low') && location.hash==='#order-drill'){
    document.getElementById('order-drill').open=true;loadOrder(1500);
    return true;
  }
  return false;
}
core.startCsv(recordingFile,()=>{
  if(!openExercise())load(core.sample(),'合成样例 · 50 Hz',0,0,50);
},importCsv);
if($('alias-low') || $('order-low'))window.addEventListener('hashchange',openExercise);
$('full')?.addEventListener('click',()=>{range=null;setSizes(Number($('size').value));update();});
if ($('to-scope')) bridge=core.connectTransfer({
 button:$('to-scope'),target:'./index.html',section:'workbench',
 snapshot:()=>{
   const first=Number($('start').value);
   const packet=globalThis.MotorRecordTransfer.pack(data,$('source').textContent,first,Number($('channel').value),
     {first,last:first+Number($('size').value)-1});
   const fit=harmonics?.confirmed();
   if(fit)packet.tones={...data.tones,...fit};
   return packet;
 },
 receive:(d,source,sample,selected,selection)=>{
   resetSource();load(d,source,selected,sample,null,selection,true);
 },
 status:message=>{$('status').textContent=message;$('status').classList.add('error');}
});
})();
