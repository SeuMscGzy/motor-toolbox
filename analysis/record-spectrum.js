(function(){
'use strict';
const $=id=>document.getElementById('rs-'+id), core=globalThis.RecordSpectrum;
const presets=[64,128,256,512,1024,2048,4096];
const fmt=(x,d=4)=>x===0?'0':Math.abs(x)<.001||Math.abs(x)>=1e5?x.toExponential(2):Number(x.toPrecision(d)).toString();
let data,result,ticket=0,orderRecord=null,selectedHz=null,focusHz=null,toneHz=null;
// A channel label can carry an explicit unit. Unlabelled sample values keep their original scale.
function unitOf(name) {
  const bracket=/[\[［]([^\]］]+)[\]］]$/.exec(name);
  if(bracket)return ' '+bracket[1];
  const suffix=/_(mA|A|mV|V|rpm|rad|deg|Hz|W|Nm|pu)$/.exec(name);
  return suffix?' '+suffix[1]:'';
}
function option(value,label){const el=document.createElement('option');el.value=value;el.textContent=label;return el;}
function load(d,source,channel=0,start=0,tone=null){
  const comparing=tone!==null&&toneHz!==null;
  const previousSize=comparing?Number($('size').value):null;
  if(comparing){channel=Number($('channel').value);start=Number($('start').value);}
  selectedHz=null;focusHz=null;toneHz=tone;
  data=d;orderRecord=d.rpm?d:null;
  if ($('order-export')) $('order-export').disabled=!orderRecord;
  $('source').textContent=source;
  $('coherent').setAttribute?.('aria-pressed',String(source==='合成样例 · 50 Hz'));
  $('leak').setAttribute?.('aria-pressed',String(source==='合成样例 · 53 Hz'));
  $('channel').replaceChildren(...d.names.map((s,i)=>option(i,s)));
  $('size').replaceChildren(...presets.filter(n=>n<=d.rows.length).map(n=>option(n,n+' 点')));
  $('size').value=String(previousSize||[...presets].reverse().find(n=>n<=Math.min(512,d.rows.length)));
  $('channel').value=String(channel);
  $('start').max=d.rows.length-Number($('size').value);
  $('start').value=String(Math.min(start,Number($('start').max)));update();
}
function update(){
  const n=+$('size').value, channel=+$('channel').value, unit=unitOf(data.names[channel]);
  $('start').max=data.rows.length-n;
  const start=+$('start').value;
  $('start-label').value='第 '+start+' 点 · '+fmt(data.rows[start][0],7)+' 至 '+fmt(data.rows[start+n-1][0],7)+' s';
  try{
    result=core.calculate(data.rows,channel,start,n,$('window').value,$('dc').checked);
    const r=result;
    $('status').textContent='已分析 '+data.rows.length+' 点记录中的第 '+start+'–'+(start+n-1)+' 点，选用 '+data.names[channel]+'。';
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
  }catch(err){
    result=null;$('result').hidden=true;$('export').disabled=true;$('badges').replaceChildren();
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
  let low=Math.min(...values), high=Math.max(...values);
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
  values.forEach((v,i)=>{const x=tr.l+(tr.r-tr.l)*times[i]/end, y=tr.b-(tr.b-tr.t)*(v-low)/(high-low);i?tx.lineTo(x,y):tx.moveTo(x,y);});tx.stroke();
  // Magnify existing FFT bins only. Scrolling the cursor must not pan the
  // view or interpolate new data between the measured frequencies.
  const detail=$('view').value==='near';
  const center=Math.round((focusHz??result.peaks[0]?.frequency??0)/result.df);
  const first=detail?Math.min(bins.length-13,Math.max(0,center-6)):0;
  const last=detail?first+12:$('view').value==='half'?bins.length-1:result.n/8;
  const visible=bins.slice(first,last+1),xmin=bins[first].frequency,xmax=bins[last].frequency;
  const ymax=Math.max(...visible.map(v=>v.amplitude))*1.07||1;
  const fx=f=>fr.l+(fr.r-fr.l)*(f-xmin)/(xmax-xmin);
  axes(fr,0,ymax,xmax,'频率 / Hz',xmin,detail?visible.filter((_,i)=>i%3===0).map(b=>b.frequency):null);
  const cx=fr.ctx;
  if(detail&&toneHz!==null&&toneHz>=xmin&&toneHz<=xmax){
    // The reference comes from the generator only, never from an uploaded recording.
    cx.strokeStyle='#88eed9';cx.lineWidth=1.8;cx.setLineDash([5,4]);cx.beginPath();
    cx.moveTo(fx(toneHz),fr.t);cx.lineTo(fx(toneHz),fr.b);cx.stroke();cx.setLineDash([]);
  }
  cx.strokeStyle='#ffb28b';cx.lineWidth=detail?3:Math.min(2.2,Math.max(1,(fr.r-fr.l)/visible.length*.7));
  cx.beginPath();
  for(const b of visible){const pos=fx(b.frequency);cx.moveTo(pos,fr.b);cx.lineTo(pos,fr.b-(fr.b-fr.t)*b.amplitude/ymax);}
  cx.stroke();
  if(detail){
    cx.fillStyle='#ffba89';
    for(const b of visible){
      cx.beginPath();cx.arc(fx(b.frequency),fr.b-(fr.b-fr.t)*b.amplitude/ymax,3.2,0,2*Math.PI);cx.fill();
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
  $('fft').setAttribute('aria-label','频率范围 '+fmt(xmin,7)+' 至 '+fmt(xmax,7)+' Hz。谱线高度表示单边峰值。'+
    (reference?'合成基波为 '+toneHz+' Hz。':'')+'用下方游标逐点读取。');
  const y=fr.b-(fr.b-fr.t)*chosen.amplitude/ymax;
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
  cx.fillText(unit?'峰值 / '+unit:'峰值',x<(fr.l+fr.r)/2?fr.r:fr.l,fr.t-9,(fr.r-fr.l)*.32);
  const read='k='+k+' · '+fmt(chosen.frequency,7)+' Hz · 峰值 '+fmt(chosen.amplitude,6)+(unitOf(data.names[Number($('channel').value)])||'（通道原单位）');
  $('bin').min=String(first);$('bin').max=String(last);$('bin').value=String(k);$('bin').ariaValueText=read;$('bin-read').value=read;
}
function moveBin(event,insideOnly){
  if(!result)return false;
  const canvas=$('fft'), box=canvas.getBoundingClientRect(), x=event.clientX-box.left, y=event.clientY-box.top;
  const left=58,right=canvas.clientWidth-17;
  if(insideOnly&&(x<left||x>right||y<22||y>canvas.clientHeight-37))return false;
  const fraction=Math.max(0,Math.min(1,(x-left)/(right-left)));
  const min=Number($('bin').min)||0;
  selectedHz=(min+Math.round(fraction*(Number($('bin').max)-min)))*result.df;draw();return true;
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
window.addEventListener('resize',draw);
const recordingFile=$('file');
function resetSource(){
  ticket++;
  if(recordingFile)recordingFile.value='';
}
$('coherent').addEventListener('click',()=>{resetSource();load(core.sample(),'合成样例 · 50 Hz',0,0,50);});
$('leak').addEventListener('click',()=>{resetSource();load(core.sample(false),'合成样例 · 53 Hz',0,0,53);});
async function importCsv(f){
  const choice=++ticket;
  try{
    if(f.size>2*1024*1024)throw Error('CSV 不能超过 2 MiB。');
    const d=core.parse(await f.text());if(choice===ticket)load(d,'本机 CSV · '+f.name);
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
if ($('to-scope')) core.connectTransfer({
 button:$('to-scope'),target:'./index.html',section:'workbench',
 snapshot:()=>globalThis.MotorRecordTransfer.pack(data,$('source').textContent,Number($('start').value),Number($('channel').value)),
 receive:(csv,source,sample,selected)=>{
   const d=core.parse(csv);
   if(selected<0||selected>=d.names.length||sample<0||sample>=d.rows.length)throw Error('通道或起始样本超出范围。');
   resetSource();load(d,source,selected,sample);
 },
 status:message=>{$('status').textContent=message;$('status').classList.add('error');}
});
})();
