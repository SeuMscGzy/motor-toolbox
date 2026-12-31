"use strict";
const $=id=>document.getElementById(id);
const C=["#79e9d1","#ffac80","#a5a9ff","#f8d078","#88b6ff","#f099c8","#95dba6","#eea892","#a2e4f1","#dfcaf6","#a6db8d","#ebbda0","#bcbcf2","#ffc482","#bdedcb","#ffa2af"];
const svg=$("scope-plot"), cursor=$("cursor");
const W=850,L=87,R=817,T=30;
let B=287,H=340,split=false,pair=null,view=null,measures=new Map();
let data, index=0, active=[];
const format=v=> v===0?"0":(Math.abs(v)>=1e5||Math.abs(v)<.001)?v.toExponential(2):Number(v.toPrecision(5)).toString();
const twice=Math.PI*2;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
function examples(kind){
 if(kind==='power'||kind==='gentle')return {...DriveTraces.busEnergy(kind==='power'?'--csv':'--gentle'),
   note:"0.9 s 开始减速。向下查看「母线功率与回馈能量」，比较两种减速时间下回到直流端的能量。"};
 if(kind==="dt-command"||kind==="dt-inverted")return DriveTraces.duty(kind==="dt-command"?'--compensate':'--inverted');
 if(kind==="dt-mean"||kind==="dt-drift")return DriveTraces.deadtime(kind==='dt-mean'?'--csv':'--drift');
 if(kind==="fault")return {...DriveTraces.fault(),note:"触发前保留了 384 点。flags 记录实时标志，first_flags 锁存首次故障。点右侧变化行，对照电流与母线电压。"};
 if(kind==="loop")return {...DriveTraces.loop(),note:"给定在 10 ms 跳变。母线在 38 ms 由 48 V 降至 30 V，60 ms 恢复。对照 q 轴电流和限幅标志。"};
 if(kind==="harmonics")return {...DriveTraces.harmonics(),note:"三相基波 100 Hz，基波峰值 10 A。选择 ia_A 或 id_A 传到频谱台，比较旋转坐标系下的峰位。"};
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
  // Suppress only round-off at ideal zero crossings of this analytic example.
  // No imported sample is rounded, including very small measured currents.
  return [t,...samples.map(value=>Math.abs(value)<1e-12?0:value)];
 }),note:"合成 50 Hz 基波与 250 Hz 分量，A 相另含一个瞬态尖峰。可定位到 0.106 s 读出尖峰，再取稳态区间计算频谱。",origin:"合成样例 · 电流"};
}
const checkpoints={
 power:{intro:"电压升到峰值时，直流电流的正负号有何变化？下方能量图可换用较慢的减速过程。",points:[[.9,"开始减速"],[1.118,"电压峰值"],[1.5,"停转"]]},
 gentle:{intro:"2.2 s 减速时，负功率持续更久。回到直流端的总能量是否更大？",points:[[.9,"开始减速"],[1.9,"电压峰值"],[3.1,"停转"]]},
 "dt-command":{intro:"在过零、正峰和负峰处比较请求占空比与实际装载值。",points:[[0,"过零附近"],[.0025,"正峰限幅"],[.0075,"负峰限幅"]]},
 "dt-inverted":{intro:"故意把修正量的符号反转。先核对判向电流，再看装载值相对补偿前的变化。",points:[[.0002,"首个反向点"],[.0025,"正电流"],[.0075,"负电流"]]},
 "dt-mean":{intro:"每三个样点依次为 10、15、20 kHz 的配对读数。下方用独立的 15 kHz 档检查拟合。",points:[[0,"低频端点"],[.5,"独立复核"],[1,"高频端点"]]},
 "dt-drift":{intro:"15 kHz 的电压半差比预测值高 120 mV。查看下方的多频复核结果。",points:[[0,"低频端点"],[.5,"独立复核"],[1,"高频端点"]]},
 fault:{intro:"以故障字首次置位为零时刻。第二个标志出现时，第一项故障还能从哪里读到？",points:[[-.0004,"电流开始上升"],[0,"首次触发"],[.001,"第二个标志"]]},
 loop:{intro:"比较限幅前后给定与反馈的差值。勾选 udc_V，核对母线下降与电流变化的先后。",points:[[.01,"指令上升"],[.038,"母线下降"],[.06,"母线恢复"]]},
 harmonics:{intro:"三相曲线每 10 ms 重复一次。勾选 id_A 后分轨显示，观察其中更快的起伏。",points:[[0,"起点"],[.01,"一个周期"],[.02,"两个周期"]]},
 deadtime:{intro:"两种电流方向下，高电平各持续多久？在下方核对整周期均值。",points:[[.000025,"正向平台"],[.000175,"过零周期"],[.000325,"负向平台"]]},
 current:{intro:"三点相隔 20 ms，分别落在连续三个周期的同一相位。比较 A 相的变化，再看 B、C 两相是否也有尖峰。",points:[[.086,"正常参照"],[.106,"尖峰中心"],[.126,"瞬态之后"]]},
 speed:{intro:"以 3.75 s 为起点，比较两路反馈接近 350 rpm 所用的时间。",points:[[3.74,"给定下降前"],[3.75,"下降沿"],[4.5,"下降后 0.75 s"]]},
 wrap:{intro:"找出首次跨零的位置，比较取模角的跳变与展开角的连续性。",points:[[.112,"跨零前"],[.114,"首次跨零"],[.134,"跨零之后"]]},
};
const nearestSample=MotorData.nearest;
let stampStep=0;
function timeNumber(t,scale=1){
 const raw=t*scale, rounded=Number(raw.toPrecision(12));
 // A clock offset can be orders of magnitude larger than the sample period.
 return Math.abs(raw-rounded)<=stampStep*scale*.015?rounded:raw;
}
function absoluteTime(t){
 const rows=data.rows;
 if(rows.at(-1)[0]-rows[0][0]<=.002&&Math.max(Math.abs(rows[0][0]),Math.abs(rows.at(-1)[0]))<.1)
   return timeNumber(t,1e6)+' μs';
 return timeNumber(t)+' s';
}
function goToSample(i){
 if(view && (i<view.first||i>view.last)){view=null;rebuildGraph();}
 index=i;
 if(pair)pair[pair.editing]=index;
 render();
}
function drawCheckpoints(kind){
 const lesson=checkpoints[kind], rows=data.rows;
 const points=lesson?lesson.points:[[rows[0][0],"起点"],[(rows[0][0]+rows.at(-1)[0])/2,"时间中点"],[rows.at(-1)[0],"终点"]];
 $("observe-note").textContent=lesson?lesson.intro:"记录已载入。先检查起止读数与单位，再定位到你关心的时刻。";
 $("observe-buttons").replaceChildren(...points.map(([t,title])=>{
  const i=nearestSample(rows,t), b=document.createElement("button"), label=document.createElement("b"), time=document.createElement("span");
  b.type="button"; b.className="quiet"; b.dataset.sample=String(i); label.textContent=title; time.textContent=absoluteTime(rows[i][0]);
  b.append(label,time); b.addEventListener("click",()=>goToSample(i)); return b;
 }));
}
function load(d,kind,selected=null,sample=d.rows.length-1,selection=null){
 if(kind==="deadtime"&&selected===null)selected=0;
 if((kind==="dt-mean"||kind==="dt-drift")&&selected===null)selected=3;
 const mapped=DeadtimeFit.signals(d.names),power=DriveCore.powerSignals(d.names);
 const derived=!kind&&(d.catalog||!d.transferred)&&!d.pair;
 const duties=DriveCore.dutySignals(d.names),checkDuty=duties.found&&(derived||kind==='dt-command'||kind==='dt-inverted');
 const probe=checkDuty?[duties.current,duties.base,duties.request,duties.written]:derived&&mapped.means?[mapped.positive,mapped.negative]:
   derived&&mapped.pole?[mapped.voltage,mapped.current]:null;
 if(!kind&&selected===null&&$('deadtime-check')?.open){
  if(mapped.voltage>=0)selected=mapped.voltage;
 }
 if(data && !d.transferred)bridge?.release();
 reader?.show(d);
 data=d;
 stampStep=d.meta?.stats?.min||MotorData.stats(d.rows).min;
 measures=new Map();view=null;pair=null;
 $('scope-stats').open=false;$('metrics').replaceChildren();
 index=Math.max(0,Math.min(sample,d.rows.length-1));
 if(selection && selection.first<selection.last){
  pair={a:selection.first,b:selection.last,editing:index===selection.last?'b':'a'};
  index=pair[pair.editing];
  if(d.orderWindow)view={first:selection.first,last:selection.last};
  $('scope-stats').open=true;
 }
 const group=power.found&&(!d.transferred||d.catalog)&&!d.pair?[power.v,power.i,...(power.shaft?[power.n,power.t]:[])]:
   d.calibrated&&d.names.every(n=>/^i[abc]_A$/.test(n))?d.names.map((_,i)=>i):null;
 const originSignals=group||probe||(d.catalog?Array.from(new Set([selected,...d.names.map((name,i)=>/电流|母线|转速|故障|^(?:i[_ ]?[abcdquvw]|[vu]dc|[vu]bus|rpm|speed|fault|flags)/i.test(name)?i:-1).filter(i=>i>=0)])).slice(0,4):d.pair||null);
 const firstChannels=kind==="loop"?[2,3,6,7]:kind==="fault"?[0,1,2,3]:kind==="harmonics"?[0,1,2]:null;
 active=d.names.map((_,i)=>originSignals?originSignals.includes(i):selected===null?(firstChannels?firstChannels.includes(i):d.names.length<=4||i<3):i===selected);
 const units=d.names.flatMap((n,i)=>active[i]?[MotorData.signalLabel(n).unit]:[]);
 split=!!d.orderWindow||!!d.pair&&d.names[selected]==='i_error_A'||kind==='fault'||kind==='loop'||!!(probe&&mapped.pole)||new Set(units).size>1;
 $("origin").textContent=d.origin;$("source-note").textContent=checkDuty?(kind?d.note:'已识别判向电流和三步占空比。请在下方核对过零排除带与导出分辨限。'):probe?(mapped.means?
   '已识别两向均值。到波形下方的「等效死区测算」填写母线和上管指令，复核各档偏差。':
   '若电压以负母线为参考，可在波形下方的「等效死区测算」填入实际工况，逐周期查看配对结果。'):!kind&&power.found?'已识别直流电压和电流。到波形下方的「母线功率与回馈能量」确认测点和电流正方向。':d.note;$("source-note").classList.remove("error");
 const time=$("seek-time");time.min=d.rows[0][0];time.max=d.rows.at(-1)[0];time.value=d.rows[index][0];
 $("channels").replaceChildren(...d.names.map((s,i)=>{
  const label=document.createElement("label"),check=document.createElement("input"),dot=document.createElement("i");
  check.type="checkbox";check.checked=active[i];dot.style.background=C[i];dot.setAttribute("aria-hidden","true");
  label.title=s;
  check.addEventListener("change",()=>{active[i]=check.checked;rebuildGraph();render()});label.append(check,dot,document.createTextNode(s));return label;
 }));drawCheckpoints(kind);
 const word=wordPanel.reset(d);
 const autoWord=d.operation?d.operation==='fault':kind==='fault'||(!kind&&!selection&&!d.pair&&
    (word>=0&&d.catalog&&word===selected||!d.transferred&&
      (wordPanel.open()||location.hash==='#fault-timeline'&&!probe)));
 setupEvents(kind,autoWord);
 if(autoWord)wordPanel.analyze();
 else{rebuildGraph();render();}
 PowerPanel.setRecord(d,kind,{selectedRange,download});
 DeadtimeRecord.setRecord(d,kind,{selectedRange,download,inspect(a,b,at,channels){
    active=d.names.map((_,i)=>channels.includes(i));
    document.querySelectorAll('#channels input').forEach((check,i)=>check.checked=active[i]);
    split=true;view={first:a,last:b};showMode('sample',false);
    rebuildGraph();pin(a,at,'b');svg.scrollIntoView({block:'center',behavior:'instant'});focusCursor();
  },zoom(a,b,voltage,current){
    const enabled=new Set([voltage,current]);
    active=d.names.map((_,i)=>enabled.has(i));
    document.querySelectorAll('#channels input').forEach((check,i)=>check.checked=active[i]);
    split=true;
    pin(a,b,'b',true);
    svg.scrollIntoView({block:'center',behavior:'instant'});
    focusCursor();
  }});
 if(d.operation){
   $('power-check').open=d.operation==='power';
   const mean=d.operation==='levels',duty=d.operation==='duty';
   $('deadtime-check').open=duty||mean||d.operation==='deadtime';
   if($('deadtime-check').open){
     $('dt-mode').value=duty?'duty':mean?'means':'trace';
     $('dt-mode').dispatchEvent(new Event('change'));
   }
 }
}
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
function rangeOf(i,first,last){
 if(!measures.has(i))measures.set(i,MotorScope.create(data.rows,i+1));
 return measures.get(i).range(first,last);
}
function short(s,n=20) {
 const chars=Array.from(s);return chars.length<=n?s:chars.slice(0,n-1).join('')+'…';
}
function rebuildGraph(){
 const {rows}=data, first=view?.first??0, last=view?.last??rows.length-1;
 const x0=rows[first][0],x1=rows[last][0];
 cursor.min=first;cursor.max=last;
 const live=active.flatMap((on,i)=>on?[i]:[]);
 const x=t=>L+(t-x0)/(x1-x0)*(R-L);
 const y=new Map(),groups=split&&live.length>1?live.map(i=>[i]):[live];
 const lanes=groups.length;
 const pitch=lanes===1?257:lanes===2?142:lanes>4?92:106;
 B=T+lanes*pitch;H=B+53;
 svg.setAttribute('viewBox','0 0 '+W+' '+H);
 svg.style.aspectRatio=W+'/'+H;
 $('same-axis').setAttribute('aria-pressed',String(!split));
 $('split-axis').setAttribute('aria-pressed',String(split));
 const timeOffset=Math.abs(x0)>1000*(x1-x0)?x0:0;
 const scaleT=x1-x0<=.002?1e6:x1-x0<.5?1e3:1;
 let layers='<rect width="850" height="'+H+'" fill="#102c35"/><g font-family="Consolas,monospace" font-size="14" fill="#cce0df">';
 for(const value of marks(x0-timeOffset,x1-timeOffset,7)){
  const g=x(value+timeOffset),end=g>R-30;
  layers+='<path d="M'+g+' '+T+'V'+B+'" stroke="#304e57"/><text x="'+(end?R+6:g)+'" y="'+(B+21)+'" text-anchor="'+(end?'end':'middle')+'">'+esc(format(value*scaleT))+'</text>';
 }
 const offsets=[],rasters=new Set();
 groups.forEach((ids,j)=>{
  const top=T+j*pitch, bottom=top+pitch;
  if(split&&ids.length===1&&wordPanel.raster(ids[0])){
   const i=ids[0];
   layers+=wordPanel.lanes({first,last,x,top,bottom,left:L,right:R,label:esc(short(data.names[i],39)),color:C[i]});
   rasters.add(i);
   return;
  }
  let low=Infinity, high=-Infinity;
  for(const i of ids){
   const stats=rangeOf(i,first,last);
   low=Math.min(low,stats.min);high=Math.max(high,stats.max);
  }
  if(!ids.length){low=-1;high=1;}
  if(low===high){const pad=Math.max(1,.1*Math.abs(low));low-=pad;high+=pad;}
  const base=Math.abs(low)>1000*(high-low)?rows[first][ids[0]+1]:0;
  const margin=(high-low)*.09;
  low-=margin;high+=margin;
  const yTop=top+(lanes>1?20:0);
  const scale=v=>bottom-(v-low)/(high-low)*(bottom-yTop);
  for(const i of ids)y.set(i,scale);
  for(const value of marks(low-base,high-base,lanes===1?6:lanes===2?4:3)){
   const g=scale(value+base),zero=value===0&&!base;
   const label=format(value);
   layers+='<path d="M'+L+' '+g+'H'+R+'" stroke="'+(zero?'#67868d':'#32515b')+'"'
        +(zero?' stroke-dasharray="4 5"':'')+'/><text x="'+(L-11)+'" y="'+(g+4)+'" font-size="'+(label.length>8?'12':'14')+'" text-anchor="end">'+esc(label)+'</text>';
  }
  if(lanes>1){
   const i=ids[0];
   layers+='<rect x="'+L+'" y="'+top+'" height="19" width="'+(R-L)+'" fill="#173943"/><text x="'+(L+7)+'" y="'+(top+14)+'" fill="'+C[i]+'" font-size="13" font-weight="600">'+esc(short(data.names[i],52))+(base?'  ·  y − ('+String(base)+')':'')+'</text>';
  }else if(base)offsets.push('y − ('+String(base)+')');
 });
 const tmUnit=scaleT===1?'s':scaleT===1e3?'ms':'μs';
 const axis=(timeOffset?'(t − '+String(timeOffset)+' s)':'t')+' / '+tmUnit;
 layers+='<text x="'+L+'" y="'+(H-11)+'">'+offsets.join(' ')+'</text><text x="'+R+'" y="'+(H-11)+'" text-anchor="end">'+axis+'</text>'
  +'<text id="trace-time" y="19" font-size="15" font-weight="600" fill="#ffcb8a" text-anchor="middle"></text></g>'
  +'<rect id="trace-band" y="'+T+'" height="'+(B-T)+'" fill="#80c8bc" opacity="0.10"/>'
  +'<defs><clipPath id="scope-prefix"><rect id="trace-clip" x="'+L+'" y="'+T+'" height="'+(B-T)+'"/></clipPath></defs>';
 for(const i of live){
  if(rasters.has(i))continue;
  const ch=i+1;
  const points=MotorData.envelope(rows,ch,first,last,R-L);
  const digital=wordPanel.track(i)||MotorFaultWord.identify(data.names[i]).priority>0||/(?:^|[_ -])(?:flag[s]?|limited|trip|fault|trigger|state|error[_ ]?code|故障字|故障标志)$/i.test(data.names[i]);
  const line=points.map((k,j)=>{
   const px=x(rows[k][0]).toFixed(2),py=y.get(i)(rows[k][ch]).toFixed(2);
   if(!j)return 'M'+px+' '+py;
   return digital?'H'+px+'V'+py:'L'+px+' '+py;
  }).join(' ');
  layers+='<defs><path id="scope-trace-'+i+'" d="'+line+'"/></defs><g fill="none" stroke="'+C[i]+'" stroke-width="'+(lanes>1?1.85:2.05)+'" stroke-linejoin="round"><use href="#scope-trace-'+i+'" opacity=".72"/><use href="#scope-trace-'+i+'" clip-path="url(#scope-prefix)"/></g>';
 }
 layers+='<g id="trace-event" visibility="hidden"><path d="M0 '+T+'V'+B+'" stroke="#fff2ae" stroke-width="1.25" stroke-dasharray="2 4"/><path d="M-6 '+(T-4)+'h12l-6 8Z" fill="#fff2ae"/></g>';
 for(const id of ['trace-other','trace-line']){
  const primary=id==='trace-line';
  layers+='<line id="'+id+'" y1="'+T+'" y2="'+B+'" stroke="'+(primary?'#ffcc90':'#c5eaff')+'" stroke-width="1.7" stroke-dasharray="6 4"/>';
 }
 layers+='<text id="trace-anchor" y="19" font-family="Consolas,monospace" font-size="15" fill="#c5eaff" text-anchor="middle"></text>';
 for(const i of live)layers+='<circle id="trace-dot-'+i+'" r="4.4" fill="'+C[i]+'" stroke="#091426"/>';
 if(!live.length)layers+='<text x="450" y="153" text-anchor="middle" fill="#d7e8ff" font-size="20">请选择至少一个通道</text>';
 svg.innerHTML=layers;
 graph={live,x,y,first,last,x0,x1,rasters};
}
function updateHandoff(){
 if(!globalThis.MotorRecordTransfer)return;
 const button=$('to-spectrum'),note=$('handoff-note');
 const n=pair?Math.abs(pair.b-pair.a)+1:data.rows.length;
 button.disabled=n<64||!graph.live.length;
 note.textContent=n<64?(pair?'选区':'当前记录')+'只有 '+n+' 点，计算频谱至少需要 64 点。':
  graph.live.length?'传入全部通道，先看 '+data.names[graph.live[0]]+'。'+
   (pair?'在选区内取完整的 FFT 窗。':'从游标处取一窗，末端不足时向前移。'):'请先勾选一个通道。';
}
function duration(value) {
 const a=Math.abs(value);
 return a===0?'0 s':a<.001?format(value*1e6)+' μs':a<1?format(value*1e3)+' ms':format(value)+' s';
}
function statsTable(){
 if(!$('scope-stats').open)return;
 if(!graph.live.length){$('metrics').textContent='未选择通道。';return;}
 const a=pair?pair.a:0,b=pair?pair.b:index;
 const table=document.createElement('table');
 const top=table.createTHead().insertRow();
 for(const key of ['通道',...(pair?['A','B','B − A']:['游标']),'均值','有效值','峰峰值','最小值','最大值']){
  const th=document.createElement('th');th.textContent=key;th.scope='col';top.append(th);
 }
 const body=table.createTBody();
 for(const i of graph.live){
  const z=rangeOf(i,a,b);
  const row=body.insertRow();
  const cell=document.createElement('th');cell.scope='row';cell.textContent=data.names[i];row.append(cell);
  if(wordPanel.track(i)){
   const values=pair?[wordPanel.value(i,a),wordPanel.value(i,b),'—']:[wordPanel.value(i,b)];
   for(const value of [...values,'—','—','—','—','—']){
    const td=row.insertCell();td.textContent=value;
    td.title=value==='—'?'状态量对照前后原值，不计算模拟量指标。':value;
   }
   continue;
  }
  const values=pair?[data.rows[a][i+1],data.rows[b][i+1],z.delta]:[data.rows[b][i+1]];
  for(const v of [...values,z.mean,z.rms,z.peakToPeak,z.min,z.max]){
   const td=row.insertCell();td.textContent=format(v);td.title=String(v);
  }
  row.cells[row.cells.length-2].title+=' @ '+data.rows[z.minAt][0]+' s';
  row.cells[row.cells.length-1].title+=' @ '+data.rows[z.maxAt][0]+' s';
 }
 $('metrics').replaceChildren(table);
}
function render(){
 const {rows,names}=data, {live,x,y}=graph, row=rows[index], tx=x(row[0]);
 const other=pair?pair[pair.editing==='a'?'b':'a']:null;
 const ax=pair?x(rows[other][0]):L;
 if(graph.rasters.size)wordPanel.probe(index,tx,svg);
 const eventMarker=$('trace-event'),eventIndex=wordPanel.open()?wordPanel.marker():matches[match];
 const marked=eventIndex>=graph.first&&eventIndex<=graph.last;
 eventMarker.setAttribute('visibility',marked?'visible':'hidden');
 if(marked)eventMarker.setAttribute('transform','translate('+x(rows[eventIndex][0])+',0)');
 const tp=$('trace-time'),ap=$('trace-anchor');
 const location=Math.max(L+105,Math.min(R-105,tx));
 tp.textContent=(pair?pair.editing.toUpperCase()+' · ':'t = ')+absoluteTime(row[0]);
 tp.setAttribute('x',location);
 ap.setAttribute('x',ax);
 ap.textContent=pair&&Math.abs(location-ax)>130?(pair.editing==='a'?'B':'A'):'';
 const left=Math.min(ax,tx),width=Math.abs(ax-tx);
 $('trace-clip').setAttribute('x',left);$('trace-clip').setAttribute('width',width);
 $('trace-band').setAttribute('x',left);$('trace-band').setAttribute('width',pair?width:0);
 $('trace-line').setAttribute('x1',tx);$('trace-line').setAttribute('x2',tx);
 $('trace-other').setAttribute('x1',ax);$('trace-other').setAttribute('x2',ax);
 $('trace-other').setAttribute('opacity',pair?'1':'0');
 const rtxt=pair?'A = '+absoluteTime(rows[pair.a][0])+'   B = '+absoluteTime(rows[pair.b][0]):'t  '+absoluteTime(row[0]);
 const result=document.createElement('span');result.textContent=rtxt;
 $('reading').replaceChildren(result,...live.map(i=>{
  const dot=$('trace-dot-'+i);
  if(graph.rasters.has(i))dot.setAttribute('visibility','hidden');
  else {dot.setAttribute('cx',tx);dot.setAttribute('cy',y.get(i)(row[i+1]));}
  const span=document.createElement('span');
  span.textContent=names[i]+'  '+(wordPanel.value(i,index)??format(row[i+1]));
  span.className='scope-value';span.style.setProperty('--trace-colour',C[i]);return span;
 }));
 cursor.value=index;cursor.setAttribute('aria-valuetext',timeNumber(row[0])+' 秒，第 '+(index+1)+' 个样本');
 $('cursor-value').value=absoluteTime(row[0]);
 if(document.activeElement!==$('seek-time'))$('seek-time').value=String(row[0]);
 $('observe-buttons').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.sample)===index)));
 $('pin-a').hidden=!!pair;$('pair-tools').hidden=!pair;$('pair-hint').hidden=!!pair;
 $('cursor-label').textContent=pair?'移动 '+pair.editing.toUpperCase():'游标位置';
 $('reset').textContent=view?'选区起点':'回到起点';
 const n=pair?Math.abs(pair.a-pair.b)+1:index+1;
 $('scope-stat-title').textContent=(pair?'A、B 之间':'起点至游标')+'的通道统计 · '+n+' 点';
 if(pair){
  const dt=rows[pair.b][0]-rows[pair.a][0];
  $('move-a').setAttribute('aria-pressed',String(pair.editing==='a'));
  $('move-b').setAttribute('aria-pressed',String(pair.editing==='b'));
  $('pair-delta').value=dt===0?'移动游标，选取第二个样点':
   'Δt '+duration(dt)+'   ·   1/|Δt| '+format(1/Math.abs(dt))+' Hz';
  $('pair-zoom').disabled=!view&&!dt;
  $('pair-zoom').textContent=view?'显示全程':'放大选区';
  $('pair-export').disabled=!dt;
 }
 svg.setAttribute('aria-label',(split?'分轨':'叠加')+'波形。'+rtxt+(pair?'，高亮 A、B 之间的波形。':'，亮线为起点至游标的波形。'));
 statsTable();
 DeadtimeRecord.showRange();
 PowerPanel.showRange();
 updateHandoff();
}
function switchLayout(on){split=on;rebuildGraph();render();}
$('same-axis').onclick=()=>switchLayout(false);
$('split-axis').onclick=()=>switchLayout(true);
$('scope-stats').addEventListener('toggle',()=>{if(graph)statsTable();});
function pin(a,b=a,editing='b',zoom=false) {
 pair={a,b,editing};
 index=pair[editing];
 if(zoom&&a!==b){
  view={first:Math.min(a,b),last:Math.max(a,b)};rebuildGraph();
 }
 $('scope-stats').open=true;render();
}
function focusCursor(){cursor.focus({preventScroll:true});}
$('pin-a').onclick=()=>{pin(index);focusCursor();};
for(const key of ['a','b'])$('move-'+key).onclick=()=>{
 if(pair){pair.editing=key;index=pair[key];render();focusCursor();}
};
function selectedRange(){
 return pair?{first:Math.min(pair.a,pair.b),last:Math.max(pair.a,pair.b)}:null;
}
$('pair-zoom').onclick=()=>{
 if(!pair)return;
 view=view?null:selectedRange();
 if(view?.first===view?.last)view=null;
 rebuildGraph();render();focusCursor();
};
$('pair-clear').onclick=()=>{
 pair=null;view=null;$('scope-stats').open=false;
 rebuildGraph();render();focusCursor();
};
function download(content,type,name){
 const blob=new Blob([content],{type});
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=url;a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(url),15000);
}
$('pair-export').onclick=()=>{
 const range=selectedRange();
 if(!range||range.first===range.last)return;
 download('\ufeff'+MotorData.csv(data,range.first,range.last),'text/csv;charset=utf-8','motor-segment.csv');
};
$('save').onclick=()=>{
 const copy=svg.cloneNode(true);
 const extra=graph.live.length*23+26;
 copy.setAttribute('xmlns','http://www.w3.org/2000/svg');
 copy.setAttribute('width',W);copy.setAttribute('height',H+extra);
 copy.setAttribute('viewBox','0 0 '+W+' '+(H+extra));
 copy.style.removeProperty('aspect-ratio');
 copy.querySelector('rect').setAttribute('height',H+extra);
 graph.live.forEach((i,n)=>{
  const legend=document.createElementNS('http://www.w3.org/2000/svg','text');
  legend.setAttribute('x',L);legend.setAttribute('y',H+18+n*23);
  legend.setAttribute('font-family','Consolas,monospace');legend.setAttribute('font-size','15');legend.setAttribute('fill',C[i]);
  legend.textContent=short(data.names[i],32)+'   '+(pair&&wordPanel.track(i)?'A '+wordPanel.value(i,pair.a)+'   B '+wordPanel.value(i,pair.b):pair?'A '+format(data.rows[pair.a][i+1])+'   B '+format(data.rows[pair.b][i+1])+'   Δ '+format(data.rows[pair.b][i+1]-data.rows[pair.a][i+1]):wordPanel.value(i,index)??format(data.rows[index][i+1]));
  copy.append(legend);
 });
 download(new XMLSerializer().serializeToString(copy),'image/svg+xml','motor-waveform.svg');
};
let matches=[],match=-1;
const wordPanel=MotorFaultPanel.create({
 time:absoluteTime,duration,download,index:()=>index,live:()=>graph.live,
 redraw(){rebuildGraph();render();},
 select(i,at){
  enableWord(i);
  if(view&&(at<view.first||at>view.last))view=null;
  index=at;pair=null;
  rebuildGraph();render();
 },
 zoom(i,first,last){enableWord(i);pin(first,last,'b',true);}
});
function enableWord(i){
 active[i]=true;
 $('channels').querySelectorAll('input')[i].checked=true;
 split=true;
}
function showMode(mode,refresh=true){
 const word=mode==='words',previous=wordPanel.open();
 for(const key of ['sample','events','words'])$('scope-'+key).setAttribute('aria-pressed',String(mode===key));
 $('event-form').hidden=mode!=='events';$('scope-guide').hidden=mode!=='sample';
 $('word-panel').hidden=!word;
 if(!refresh||previous===word)return;
 if(word)wordPanel.analyze();
 else {rebuildGraph();render();}
}
for(const key of ['sample','events','words'])$('scope-'+key).onclick=()=>showMode(key);
function eventMessage(text,error=false) {
 $('event-status').textContent=text;
 $('event-status').classList.toggle('error',error);
}
function eventButtons() {
 $('event-prev').disabled=match<1;
 $('event-next').disabled=match<0||match>=matches.length-1;
 $('event-clip').disabled=match<0;
}
function resetEvents(){
 matches=[];match=-1;eventButtons();
 const rule=$('event-rule').value;
 const bit=rule.startsWith('bit-');
 const threshold=bit||rule==='rise'||rule==='fall';
 $('event-level').textContent=bit?'位号（0–31）':'阈值';
 $('trace-event')?.setAttribute('visibility','hidden');
 $('event-settings').hidden=!threshold;
 $('event-hold').disabled=$('event-threshold').disabled=!threshold;
 eventMessage(bit?'按无符号整数故障字查找，位号从 0 数起。':threshold?'从整条记录查找，定位到持续满足条件的首个样点。':
  rule==='jump'?'比较相邻读数的绝对差，定位到变化后的样点。':'如有多个相同极值，取最早的样点。');
}
function setupEvents(kind,autoWord) {
 const opts=data.names.map((s,i)=>new Option(s,String(i)));
 $('event-channel').replaceChildren(...opts);
 const flagged=data.names.findIndex(s=>/^(flags|fault|trigger|fault_flags|trip|limited|故障标志)$/i.test(s.trim()));
 $('event-channel').value=String(flagged>=0?flagged:active.indexOf(true));
 $('event-rule').value=flagged<0&&kind!=='speed'?'max':'rise';
 $('event-threshold').value=flagged>=0?.5:kind==='speed'?400:0;
 $('event-hold').max=data.rows.length-1;
 $('event-hold').value=1;
 $('event-before').value=$('event-after').value=kind==='speed'?300:5;
 resetEvents();showMode(autoWord?'words':'sample',false);
}
for(const id of ['event-channel','event-rule','event-threshold','event-hold']){
 $(id).addEventListener('input',resetEvents);
}
$('event-rule').addEventListener('change',()=>{
 if($('event-rule').value.startsWith('bit-'))$('event-threshold').value='0';
});
function moveEvent(n){
 if(n<0||n>=matches.length)return;
 const i=Number($('event-channel').value),at=matches[n];
 const changed=!active[i];
 if(changed){
  $('channels').querySelectorAll('input')[i].checked=true;active[i]=true;
  split=true;
 }
 if(view||changed){view=null;rebuildGraph();}
 pair=null;index=at;match=n;
 render();eventButtons();
 const value=data.rows[at][i+1],prev=data.rows[at-1]?.[i+1];
 eventMessage((n+1)+' / '+matches.length+'　'+absoluteTime(data.rows[at][0])+' · '+(at?format(prev)+' → ':'')+format(value));
}
$('event-form').addEventListener('submit',e=>{
 e.preventDefault();resetEvents();
 try{
  const i=Number($('event-channel').value);
  matches=MotorScope.events(data.rows,i+1,$('event-rule').value,
   $('event-threshold').valueAsNumber,$('event-hold').valueAsNumber);
  if(!matches.length){eventMessage('未找到符合条件的采样点。请检查通道、阈值或持续点数。');return;}
  moveEvent(0);
 }catch(err){eventMessage(err.message,true);}
});
$('event-prev').onclick=()=>moveEvent(match-1);
$('event-next').onclick=()=>moveEvent(match+1);
$('event-clip').onclick=()=>{
 if(match<0)return;
 try {
  const at=matches[match];
  const z=MotorScope.interval(data.rows,at,$('event-before').valueAsNumber*.001,$('event-after').valueAsNumber*.001);
  pin(z.first,z.last,'b',true);
  eventMessage('事件 '+(match+1)+' / '+matches.length+' · '+absoluteTime(data.rows[at][0])+'，已框选 '+(z.last-z.first+1)+' 点。'+(z.clipped?'超出部分已截至记录边界。':''));
 }catch(err){eventMessage(err.message,true);}
};
function seekPointer(event,insideOnly){
 const matrix=svg.getScreenCTM();if(!matrix)return false;
 const pt=svg.createSVGPoint();pt.x=event.clientX;pt.y=event.clientY;
 const at=pt.matrixTransform(matrix.inverse());
 if(insideOnly&&(at.x<L||at.x>R||at.y<T||at.y>B))return false;
 const rows=data.rows, fraction=Math.min(1,Math.max(0,(at.x-L)/(R-L)));
 const sample=MotorData.nearest(rows,graph.x0+fraction*(graph.x1-graph.x0),graph.first,graph.last);
 if(insideOnly&&event.shiftKey)pin(sample);
 else{
  if(insideOnly&&pair&&pair.a!==pair.b){
   const pos=handle=>Math.abs(graph.x(rows[pair[handle]][0])-at.x);
   if(Math.min(pos('a'),pos('b'))<=10)pair.editing=pos('a')<pos('b')?'a':'b';
  }
  goToSample(sample);
 }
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
$("reset").onclick=()=>goToSample(graph.first);
cursor.oninput=()=>goToSample(Number(cursor.value));
$("preset").onchange=()=>{ $("csv").value="";const kind=$("preset").value; if(kind)load(examples(kind),kind);};
let importRevision=0,bridge;
$("preset").addEventListener("change",()=>{importRevision++;});
const reader=globalThis.MotorImport?.create($("csv"),2,importCsv,DeadtimeRecord.openTable);
async function importCsv(f,configure=false){
 const rev=++importRevision;
 try{
  const parsed=await reader.read(f,()=>rev===importRevision,configure);
  if(!parsed||rev!==importRevision)return;
  parsed.note="按记录时间选点，或在右侧按阈值查找事件。不同单位的信号请分轨查看。";
  parsed.origin="本机 CSV · "+f.name;load(parsed);$("preset").value="";
 }catch(err){
  if(rev!==importRevision)return;
  const p=$("source-note");p.classList.add("error");p.textContent="未打开新文件，已保留原记录。"+err.message;
 }
}
const panelSample={'#duty-check':'dt-command','#deadtime-check':'deadtime','#fault-timeline':'fault','#power-check':'power'};
window.addEventListener('hashchange',()=>{
 const kind=panelSample[location.hash];
 if(!kind||!data)return;
 // A new analysis anchor may replace a built-in example, never an imported file.
 if($('preset').value&&$('preset').value!==kind){
   $('preset').value=kind;
   $('preset').dispatchEvent(new Event('change',{bubbles:true}));
 }
 if(kind==='fault')showMode('words');
 else if(kind==='dt-command'){
   $('deadtime-check').open=true;
   if(!$('preset').value){$('dt-mode').value='duty';$('dt-mode').dispatchEvent(new Event('change'));}
 }else $(location.hash.slice(1)).open=true;
 requestAnimationFrame(()=>$(location.hash.slice(1))?.scrollIntoView({block:'start',behavior:'instant'}));
});
const requested=new URLSearchParams(location.search).get("example");
const initial=Object.prototype.hasOwnProperty.call(checkpoints,requested)?requested:
 panelSample[location.hash]||"current";
$("preset").value=initial;
RecordSpectrum.startCsv($("csv"),()=>load(examples(initial),initial),importCsv);
bridge=RecordSpectrum.connectTransfer({
 button:$("to-spectrum"),target:"./record-spectrum.html",section:"scope",
 snapshot:()=>globalThis.MotorRecordTransfer.pack(data,data.origin,index,active.indexOf(true),selectedRange()),
 receive:(d,source,sample,selected,range,from,title)=>{
  d.transferred=true;
  d.origin=source;
  d.catalog=from==='catalog';
  d.calibrated=from==='phase'&&/换算电流$/.test(source);
  d.orderWindow=from==='order'&&!!d.pair&&!!range;
  d.note=d.orderWindow?'已放大所选阶次窗口及两侧相邻采样点。第一轨是分析信号，第二轨是同步转速或轴角。':d.calibrated?'已按零点和带符号的灵敏度换算为安培。可比较各相的幅值、相位与瞬时和。':d.catalog?'已带入运行记录。可勾选通道、移动游标或切换到分轨显示。':"已带入"+(from==='fft'?'频谱台':title)+"的原始时序记录。"+(d.pair?"已同时显示对应的给定与反馈。":range?"A、B 标出分析区间，保留其余时段供核对。":"当前显示所选通道。");
  importRevision++;$("preset").value="";$("csv").value="";load(d,null,selected,sample,range);
 },
 status:message=>{$("source-note").textContent=message;$("source-note").classList.add("error");}
},()=>{rebuildGraph();render();});
