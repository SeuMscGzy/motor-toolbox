"use strict";
const $=id=>document.getElementById(id);
const C=["#79e9d1","#ffac80","#a5a9ff","#f8d078","#88b6ff","#f099c8","#95dba6","#eea892"];
const svg=$("scope-plot"), cursor=$("cursor");
const W=850,H=340, L=87,R=817,T=30,B=287;
let data, index=0, active=[];
const format=v=> Math.abs(v)<1e-12?"0":(Math.abs(v)>=1e5||Math.abs(v)<.001)?v.toExponential(2):Number(v.toPrecision(5)).toString();
const twice=Math.PI*2;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
function parse(text){
 const record = RecordSpectrum.parse(text, 2);
 return {...record, note:record.rows.length+" 个样本 · 共用纵轴，请勾选单位相同的通道。", origin:"本机 CSV"};
}
function examples(kind){
 if(kind==="deadtime")return DeadtimeRecord.example();
 if(kind==="speed"){
  let a=0,b=0;
  return {names:["给定 [rpm]","快速响应 [rpm]","慢速响应 [rpm]"],rows:Array.from({length:601},(_,i)=>{
   const t=i*.01,r=t<.45?0:t<3.75?800:350;const row=[t,r,a,b];a+=(r-a)*.01/.22;b+=(r-b)*.01/.48; return row;
  }),note:"两条合成一阶响应，单位 rpm。游标拖到 3.75 s，观察相同给定下降时的不同响应。",origin:"合成样例 · 转速"};
 }
 if(kind==="wrap")return {names:["取模角 [rad]","展开角 [rad]"],rows:Array.from({length:360},(_,i)=>{
  const t=i*.002, angle=2+38*t;return [t,angle%twice,angle];
 }),note:"转子匀速旋转，单圈角度每经过 2π 就回到零。相邻采样间的位移小于半圈时，可按最短角差恢复连续角度。",origin:"合成样例 · 角度"};
 return {names:["A 相 [A]","B 相 [A]","C 相 [A]"],rows:Array.from({length:721},(_,i)=>{
  const t=i*.00025;
  const samples=[0,-twice/3,twice/3].map((ph,k)=>7*Math.sin(twice*50*t+ph)+.7*Math.sin(twice*250*t+5*ph)+(k===0?3.2*Math.exp(-((t-.106)**2)/.0000009):0));
  return [t,...samples];
 }),note:"合成 50 Hz 基波与 250 Hz 分量，A 相另含一个瞬态尖峰。可定位到 0.106 s 读出尖峰，再取稳态区间计算频谱。",origin:"合成样例 · 电流"};
}
const checkpoints={
 deadtime:{intro:"两种电流方向下，高电平各持续多久？在下方核对整周期均值。",points:[[.000025,"正向平台"],[.000175,"过零周期"],[.000325,"负向平台"]]},
 current:{intro:"三点相隔 20 ms，分别落在连续三个周期的同一相位。比较 A 相的变化，再看 B、C 两相是否也有尖峰。",points:[[.086,"正常参照"],[.106,"尖峰中心"],[.126,"瞬态之后"]]},
 speed:{intro:"以 3.75 s 为起点，比较两路反馈接近 350 rpm 所用的时间。",points:[[3.74,"给定下降前"],[3.75,"下降沿"],[4.5,"下降后 0.75 s"]]},
 wrap:{intro:"找出首次跨零的位置，比较取模角的跳变与展开角的连续性。",points:[[.112,"跨零前"],[.114,"首次跨零"],[.134,"跨零之后"]]},
};
function nearestSample(rows,t){
 let lo=0,hi=rows.length-1;
 while(lo<hi){const mid=(lo+hi)>>>1;if(rows[mid][0]<t)lo=mid+1;else hi=mid;}
 return lo>0 && Math.abs(rows[lo-1][0]-t)<=Math.abs(rows[lo][0]-t)?lo-1:lo;
}
function goToSample(i){index=i;render();}
function drawCheckpoints(kind){
 const lesson=checkpoints[kind], rows=data.rows;
 const points=lesson?lesson.points:[[rows[0][0],"起点"],[(rows[0][0]+rows.at(-1)[0])/2,"时间中点"],[rows.at(-1)[0],"终点"]];
 $("observe-note").textContent=lesson?lesson.intro:"记录已载入。先检查起止读数与单位，再定位到你关心的时刻。";
 $("observe-buttons").replaceChildren(...points.map(([t,title])=>{
  const i=nearestSample(rows,t), b=document.createElement("button"), label=document.createElement("b"), time=document.createElement("span");
  b.type="button"; b.className="quiet"; b.dataset.sample=String(i); label.textContent=title; time.textContent=format(rows[i][0])+" s";
  b.append(label,time); b.addEventListener("click",()=>goToSample(i)); return b;
 }));
}
function load(d,kind,selected=null,sample=d.rows.length-1){
 if(kind==="deadtime"&&selected===null)selected=0;
 if(!kind&&selected===null&&$('deadtime-check')?.open){
  const voltage=d.names.map((name,i)=>/(?:_V|\[V\]|\(V\))$/i.test(name.trim())?i:-1).filter(i=>i>=0);
  if(voltage.length===1)selected=voltage[0];
 }
 data=d;index=Math.max(0,Math.min(sample,d.rows.length-1));active=d.names.map((_,i)=>selected===null||i===selected);cursor.max=d.rows.length-1;
 $("origin").textContent=d.origin;$("source-note").textContent=d.note;$("source-note").classList.remove("error");
 const time=$("seek-time");time.min=d.rows[0][0];time.max=d.rows.at(-1)[0];time.value=d.rows[index][0];
 $("channels").replaceChildren(...d.names.map((s,i)=>{
  const label=document.createElement("label"),check=document.createElement("input"),dot=document.createElement("i");
  check.type="checkbox";check.checked=active[i];dot.style.background=C[i];dot.setAttribute("aria-hidden","true");
  check.addEventListener("change",()=>{active[i]=check.checked;rebuildGraph();render()});label.append(check,dot,document.createTextNode(s));return label;
 }));drawCheckpoints(kind);rebuildGraph();render();DeadtimeRecord.setRecord(d,kind);}
let graph;
// Choose readable grid values without changing the bounds of the measured trace.
function marks(lo,hi,desired){
 const raw=(hi-lo)/desired;
 const base=10**Math.floor(Math.log10(raw));
 if (!Number.isFinite(raw)||!(base>0)) return [];
 const step=base*([1,2,2.5,5,10].find(v=>v*base>=raw)||10);
 const first=Math.ceil(lo/step-1e-10),last=Math.floor(hi/step+1e-10);
 return Array.from({length:Math.min(12,Math.max(0,last-first+1))},(_,i)=>(first+i)*step);
}
function rebuildGraph(){
 const {rows}=data, last=rows.length-1, x0=rows[0][0], x1=rows[last][0];
 const live=active.flatMap((on,i)=>on?[i]:[]);
 const x=t=>L+(t-x0)/(x1-x0)*(R-L);
 let low=Infinity,high=-Infinity;
 for(const row of rows)for(const i of live){low=Math.min(low,row[i+1]);high=Math.max(high,row[i+1]);}
 if(!live.length){low=-1;high=1;}
 if(low===high){const pad=Math.max(1,.1*Math.abs(low));low-=pad;high+=pad;}
 const margin=(high-low)*.09;low-=margin;high+=margin;
 const y=v=>B-(v-low)/(high-low)*(B-T);
 const timeOffset=Math.abs(x0)>1000*(x1-x0)?x0:0;
 const levelOffset=Math.abs(low)>1000*(high-low)?rows[0][live[0]+1]:0;
 let layers='<rect width="850" height="340" fill="#102c35"/><g font-family="Consolas,monospace" font-size="15" fill="#cce0df">';
 for(const value of marks(low-levelOffset,high-levelOffset,6)){
  const g=y(value+levelOffset),zero=value===0&&!levelOffset;
  layers+='<path d="M'+L+' '+g+'H'+R+'" stroke="'+(zero?'#74969b':'#36545c')+'"'
       +(zero?' stroke-dasharray="5 4"':'')+'/><text x="'+(L-10)+'" y="'+(g+5)+'" text-anchor="end">'+esc(format(value))+'</text>';
 }
 for(const value of marks(x0-timeOffset,x1-timeOffset,7)){
  const g=x(value+timeOffset),end=g>R-30;
  layers+='<path d="M'+g+' '+T+'V'+B+'" stroke="#36545c"/><text x="'+(end?R+6:g)+'" y="309" text-anchor="'+(end?'end':'middle')+'">'+esc(format(value))+'</text>';
 }
 const axis=timeOffset?'t − ('+String(timeOffset)+') / s':'t / s';
 const level=levelOffset?'y − ('+String(levelOffset)+')':'';
 layers+='<text x="'+L+'" y="330">'+level+'</text><text x="'+R+'" y="330" text-anchor="end">'+axis+'</text>'
  +'<text id="trace-time" y="19" font-size="15" font-weight="600" fill="#ffcb8a"></text></g>'
  +'<defs><clipPath id="scope-prefix"><rect id="trace-clip" x="'+L+'" y="'+T+'" height="'+(B-T)+'"/></clipPath></defs>';
 const stats=new Map();
 for(const i of live){
  const ch=i+1,jump=Math.max(1,Math.floor(rows.length/950)),points=[];
  const min=new Float64Array(rows.length),max=new Float64Array(rows.length),sum=new Float64Array(rows.length);
  for(let k=0;k<rows.length;k++){
   const v=rows[k][ch];
   min[k]=k?Math.min(min[k-1],v):v;max[k]=k?Math.max(max[k-1],v):v;sum[k]=(k?sum[k-1]:0)+v*v;
  }
  stats.set(i,{min,max,sum});
  // Preserve each bucket's extremes in time order, so single-sample spikes remain visible.
  for(let k=0;k<=last;k+=jump){
   let a=k,b=k;
   for(let j=k+1;j<Math.min(rows.length,k+jump);j++){if(rows[j][ch]<rows[a][ch])a=j;if(rows[j][ch]>rows[b][ch])b=j;}
   points.push(...new Set([k,Math.min(a,b),Math.max(a,b)]));
  }
  if(points.at(-1)!==last)points.push(last);
  const line=points.map((k,j)=>(j?'L':'M')+x(rows[k][0]).toFixed(2)+' '+y(rows[k][ch]).toFixed(2)).join(' ');
  layers+='<defs><path id="scope-trace-'+i+'" d="'+line+'"/></defs><g fill="none" stroke="'+C[i]+'" stroke-width="2.05" stroke-linejoin="round"><use href="#scope-trace-'+i+'" opacity=".38"/><use href="#scope-trace-'+i+'" clip-path="url(#scope-prefix)"/></g>';
 }
 layers+='<line id="trace-line" y1="'+T+'" y2="'+B+'" stroke="#ffcc90" stroke-width="1.6" stroke-dasharray="6 5"/>';
 for(const i of live)layers+='<circle id="trace-dot-'+i+'" r="4.6" fill="'+C[i]+'" stroke="#091426"/>';
 if(!live.length)layers+='<text x="440" y="153" text-anchor="middle" fill="#d7e8ff" font-size="23">请选择至少一个通道</text>';
 svg.innerHTML=layers;
 graph={live,x,y,stats};
 if(!globalThis.MotorRecordTransfer)return;
 const button=$('to-spectrum'),note=$('handoff-note');
 button.disabled=rows.length<64||!live.length;
 note.textContent=rows.length<64?'当前记录只有 '+rows.length+' 点，计算频谱至少需要 64 点。':live.length?'传入 '+data.names[live[0]]+' 及全部原始通道，分析窗从游标处开始。若剩余样本不足一窗，起点会自动前移。':'请先勾选一个通道。';
}
function render(){
 const {rows,names}=data, {live,x,y,stats}=graph, row=rows[index], tx=x(row[0]);
 const time=$('trace-time');
 time.textContent='t = '+Number(row[0].toPrecision(12))+' s';
 time.setAttribute('x',Math.max(L+120,Math.min(R-118,tx)));
 time.setAttribute('text-anchor','middle');
 $('trace-clip').setAttribute('width',Math.max(0,tx-L));
 $('trace-line').setAttribute('x1',tx);$('trace-line').setAttribute('x2',tx);
 $('metrics').replaceChildren(...live.map(i=>{
  const dot=$('trace-dot-'+i);dot.setAttribute('cx',tx);dot.setAttribute('cy',y(row[i+1]));
  const {min,max,sum}=stats.get(i),span=document.createElement('span');
  span.textContent=names[i]+'　最小 '+format(min[index])+' · 最大 '+format(max[index])+' · 样本有效值 '+format(Math.sqrt(sum[index]/(index+1)));
  return span;
 }));
 const list=[['t',format(row[0])+' s'],...live.map(i=>[names[i],format(row[i+1])])];
 $('reading').replaceChildren(...list.map(([name,v])=>{const span=document.createElement('span');
  span.textContent=name+'  '+v;
  if(name!=='t'){
   const c=names.indexOf(name);
   if(c>=0){span.className='scope-value';span.style.setProperty('--trace-colour',C[c]);}
  }
  return span;}));
 cursor.value=index;cursor.setAttribute('aria-valuetext',format(row[0])+' 秒，第 '+(index+1)+' 个样本');
 $('cursor-value').value=format(row[0])+' s';
 if(document.activeElement!==$('seek-time'))$('seek-time').value=String(row[0]);
 $('observe-buttons').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.sample)===index)));
}
function seekPointer(event,insideOnly){
 const matrix=svg.getScreenCTM();if(!matrix)return false;
 const pt=svg.createSVGPoint();pt.x=event.clientX;pt.y=event.clientY;
 const at=pt.matrixTransform(matrix.inverse());
 if(insideOnly&&(at.x<L||at.x>R||at.y<T||at.y>B))return false;
 const rows=data.rows, fraction=Math.min(1,Math.max(0,(at.x-L)/(R-L)));
 goToSample(nearestSample(rows,rows[0][0]+fraction*(rows.at(-1)[0]-rows[0][0])));
 return true;
}
let pointer=null;
svg.addEventListener('pointerdown',event=>{
 if(event.button!==0||!event.isPrimary||!seekPointer(event,true))return;
 event.preventDefault();pointer=event.pointerId;svg.setPointerCapture(pointer);cursor.focus({preventScroll:true});
});
svg.addEventListener('pointermove',event=>{if(event.pointerId===pointer)seekPointer(event,false);});
svg.addEventListener('lostpointercapture',()=>{pointer=null;});
$('seek-form').addEventListener('submit',event=>{
 event.preventDefault();
 const input=$('seek-time'), at=input.valueAsNumber;
 if(!Number.isFinite(at))return;
 goToSample(nearestSample(data.rows,at));cursor.focus({preventScroll:true});input.value=String(data.rows[index][0]);
});
$("reset").onclick=()=>goToSample(0);
cursor.oninput=()=>goToSample(Number(cursor.value));
$("preset").onchange=()=>{ $("csv").value="";const kind=$("preset").value; if(kind)load(examples(kind),kind);};
let importRevision=0;
$("preset").addEventListener("change",()=>{importRevision++;});
async function importCsv(f){
 const rev=++importRevision;
 try{
  if(f.size>2*1024*1024)throw Error("CSV 不能超过 2 MiB。");
  const parsed=parse(await f.text());
  if(rev!==importRevision)return;
  parsed.origin="本机 CSV · "+f.name;load(parsed);$("preset").value="";
 }catch(err){
  if(rev!==importRevision)return;
  const p=$("source-note");p.classList.add("error");p.textContent="未打开新文件，已保留原记录。"+err.message;
 }
}
$("save").onclick=()=>{const copy=svg.cloneNode(true);copy.setAttribute("xmlns","http://www.w3.org/2000/svg");copy.setAttribute("width",W);copy.setAttribute("height",H);const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)],{type:"image/svg+xml"}));const a=document.createElement("a");a.href=url;a.download="motor-waveform.svg";a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);};
const requested=new URLSearchParams(location.search).get("example");
const initial=Object.prototype.hasOwnProperty.call(checkpoints,requested)?requested:
 location.hash==='#deadtime-check'?"deadtime":"current";
$("preset").value=initial;
RecordSpectrum.startCsv($("csv"),()=>load(examples(initial),initial),importCsv);
RecordSpectrum.connectTransfer({
 button:$("to-spectrum"),target:"./record-spectrum.html",section:"scope",
 snapshot:()=>globalThis.MotorRecordTransfer.pack(data,data.origin,index,active.indexOf(true)),
 receive:(csv,source,sample,selected)=>{
  const d=parse(csv);if(selected<0||selected>=d.names.length||sample<0||sample>=d.rows.length)throw Error("通道或起始样本超出范围。");
  d.origin=source;d.note="已带入频谱台的原始时序记录。当前显示所选通道和分析窗起点。";importRevision++;$("preset").value="";$("csv").value="";load(d,null,selected,sample);
 },
 status:message=>{$("source-note").textContent=message;$("source-note").classList.add("error");}
},()=>{rebuildGraph();render();});
