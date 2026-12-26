(function(){
'use strict';
const $=id=>document.getElementById('rs-'+id), core=globalThis.RecordSpectrum;
const presets=[64,128,256,512,1024,2048,4096];
const fmt=(x,d=4)=>x===0?'0':Math.abs(x)<.001||Math.abs(x)>=1e5?x.toExponential(2):Number(x.toPrecision(d)).toString();
let data,result,ticket=0,orderRecord=null,selectedHz=null;
// A channel label can carry an explicit unit. Unlabelled sample values keep their original scale.
function unitOf(name) {
  const bracket=/[\[［]([^\]］]+)[\]］]$/.exec(name);
  if(bracket)return ' '+bracket[1];
  const suffix=/_(mA|A|mV|V|rpm|rad|deg|Hz|W|Nm|pu)$/.exec(name);
  return suffix?' '+suffix[1]:'';
}
function option(value,label){const el=document.createElement('option');el.value=value;el.textContent=label;return el;}
function load(d,source,channel=0,start=0){
  selectedHz=null;
  data=d;orderRecord=d.rpm?d:null;
  if ($('order-export')) $('order-export').disabled=!orderRecord;
  $('source').textContent=source;
  $('coherent').setAttribute?.('aria-pressed',String(source==='合成样例 · 50 Hz'));
  $('leak').setAttribute?.('aria-pressed',String(source==='合成样例 · 53 Hz'));
  $('channel').replaceChildren(...d.names.map((s,i)=>option(i,s)));
  $('size').replaceChildren(...presets.filter(n=>n<=d.rows.length).map(n=>option(n,n+' 点')));
  $('size').value=String([...presets].reverse().find(n=>n<=Math.min(512,d.rows.length)));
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
        if(frequency>r.fs/8*(1+1e-14))$('view').value='half';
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
function axes(p,low,high,xmax,xunit){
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
  for(const value of values(0,xmax,6)){
    const x=l+(r-l)*value/xmax;
    c.beginPath();c.moveTo(x,t);c.lineTo(x,b);c.stroke();
    c.textAlign=x>r-27?'right':'center';c.fillText(fmt(value,4),x>r-27?x+6:x,b+18,(r-l)/6.5);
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
  const xid=$('view').value==='half'?fs/2:fs/8, visible=bins.filter(v=>v.frequency<=xid*(1+1e-14));
  const ymax=Math.max(...visible.map(v=>v.amplitude))*1.07||1;
  axes(fr,0,ymax,xid,'频率 / Hz');
  const cx=fr.ctx;cx.strokeStyle='#ffb28b';cx.lineWidth=Math.min(2.2,Math.max(1,(fr.r-fr.l)/visible.length*.7));
  cx.beginPath();
  for(const b of visible){const x=fr.l+(fr.r-fr.l)*b.frequency/xid;cx.moveTo(x,fr.b);cx.lineTo(x,fr.b-(fr.b-fr.t)*b.amplitude/ymax);}
  cx.stroke();
  const last=visible.length-1;
  const peak=result.peaks.find(entry=>entry.frequency<=xid*(1+1e-14));
  const k=selectedHz===null?(peak?.i||0):Math.min(last,Math.max(0,Math.round(selectedHz/result.df)));
  const chosen=bins[k], x=fr.l+(fr.r-fr.l)*chosen.frequency/xid;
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
  $('bin').max=String(last);$('bin').value=String(k);$('bin').ariaValueText=read;$('bin-read').value=read;
}
function moveBin(event,insideOnly){
  if(!result)return false;
  const canvas=$('fft'), box=canvas.getBoundingClientRect(), x=event.clientX-box.left, y=event.clientY-box.top;
  const left=58,right=canvas.clientWidth-17;
  if(insideOnly&&(x<left||x>right||y<22||y>canvas.clientHeight-37))return false;
  const fraction=Math.max(0,Math.min(1,(x-left)/(right-left)));
  selectedHz=Math.round(fraction*Number($('bin').max))*result.df;draw();return true;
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
$('view').addEventListener('input',draw);
window.addEventListener('resize',draw);
const recordingFile=$('file');
function resetSource(){
  ticket++;
  if(recordingFile)recordingFile.value='';
}
$('coherent').addEventListener('click',()=>{resetSource();load(core.sample(),'合成样例 · 50 Hz');});
$('leak').addEventListener('click',()=>{resetSource();load(core.sample(false),'合成样例 · 53 Hz');});
recordingFile?.addEventListener('change',async e=>{
  const f=e.target.files[0];if(!f)return;
  e.target.value="";
  const choice=++ticket;
  try{
    if(f.size>2*1024*1024)throw Error('CSV 不能超过 2 MB。');
    const d=core.parse(await f.text());if(choice===ticket)load(d,'本机 CSV · '+f.name);
  }catch(err){
    if(choice===ticket){e.target.value='';$('status').classList.add('error');$('status').textContent='未打开新文件，已保留原记录。'+err.message;}
  }
});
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
if(!openExercise())load(core.sample(),'合成样例 · 50 Hz');
if($('alias-low') || $('order-low'))window.addEventListener('hashchange',openExercise);
if ($('to-scope')) globalThis.MotorRecordTransfer?.connect({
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
