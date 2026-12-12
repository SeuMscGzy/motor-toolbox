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
    $('status').textContent='已分析 '+data.rows.length+' 点记录中的第 '+start+'–'+(start+n-1)+' 点。通道：'+data.names[channel]+'。';
    $('status').classList.remove('error');
    $('badges').replaceChildren(...[
      ['窗内估算采样率',fmt(r.fs)+' Hz'],['频点间隔 Δf',fmt(r.df,6)+' Hz'],['FFT 窗长 N/fₛ',fmt(r.n/r.fs,6)+' s'],['最大间隔偏差',(100*r.jitter).toFixed(4)+'%'],['窗内均值',fmt(r.mean)+unit]
    ].map(([label,value])=>{const div=document.createElement('div'),a=document.createElement('span'),b=document.createElement('b');a.textContent=label;b.textContent=value;div.append(a,b);return div;}));
    $('peaks').replaceChildren(...r.peaks.map(({frequency,amplitude})=>{const div=document.createElement('div'),a=document.createElement('b'),b=document.createElement('span');a.textContent=fmt(frequency,7)+' Hz';b.textContent='峰值 '+fmt(amplitude)+unit;div.append(a,b);return div;}));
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
  return {ctx,l:58,r:width-17,t:26,b:height-36};
}
function axes(p,low,high,xmax,xunit){
  const {ctx:c,l,r,t,b}=p; c.font='11px system-ui';
  for(let i=0;i<=4;i++){
    const x=l+(r-l)*i/4,y=t+(b-t)*i/4;
    c.strokeStyle='#36545c';c.lineWidth=.8;c.beginPath();c.moveTo(l,y);c.lineTo(r,y);c.moveTo(x,t);c.lineTo(x,b);c.stroke();
    c.fillStyle='#c1d6da';c.textAlign='right';c.fillText(fmt(high-(high-low)*i/4,3),l-6,y+3);
    c.textAlign=i===4?'right':'center';c.fillText(fmt(xmax*i/4,3),i===4?x+9:x,b+17);
  }
  c.textAlign='center';c.fillText(xunit,(l+r)/2,b+31);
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
  axes(fr,0,ymax,xid,'Hz');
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
  const read='k='+k+' · '+fmt(chosen.frequency,7)+' Hz · 峰值 '+fmt(chosen.amplitude,6)+(unitOf(data.names[Number($('channel').value)])||'（通道原单位）');
  $('bin').max=String(last);$('bin').value=String(k);$('bin').ariaValueText=read;$('bin-read').value=read;
}
function moveBin(event,insideOnly){
  if(!result)return false;
  const canvas=$('fft'), box=canvas.getBoundingClientRect(), x=event.clientX-box.left, y=event.clientY-box.top;
  const left=58,right=canvas.clientWidth-17;
  if(insideOnly&&(x<left||x>right||y<22||y>canvas.clientHeight-30))return false;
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
