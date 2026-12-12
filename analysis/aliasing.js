(function(){
"use strict";
const tau=2*Math.PI;
const sample=(f,t,phase)=>Math.cos(tau*f*t+phase);
function equivalence(f,fs,deg){
 const signed=f-Math.round(f/fs)*fs, phase=deg*Math.PI/180;
 return {alt:Math.abs(signed),phase,altPhase:signed<0?-phase:phase};
}
if(typeof module==='object'&&module.exports){module.exports={equivalence,sample};return;}
const el=id=>document.getElementById(id);
const tone=el("signal"),rate=el("sample-rate"),cursor=el("alias-cursor"),chart=el("alias-plot"),play=el("alias-play");
const period=.03;
let shown=0,loop=0,previous=0,startCount=0;
function values(){const f=Number(tone.value),fs=Number(rate.value),deg=Number(el("alias-phase").value),n=Math.floor(period*fs)+1;return {f,fs,deg,n,...equivalence(f,fs,deg)};}
const x=t=>72+t/period*744,y=v=>148-100*v;
const point=sample;
function plot(){
 const {f,fs,alt,n,phase,altPhase,deg}=values();
 cursor.max=n;cursor.value=Math.min(n,shown);el("alias-count").value=Math.min(n,shown)+"/"+n;
 el("signal-l").value=f+" Hz";el("sample-rate-l").value=fs+" Hz";
 el("case").textContent=f>fs/2?"发生频率折叠":f===fs/2?"恰好奈奎斯特边界":"低于奈奎斯特频率";
 el("alias-result").textContent="原信号 "+f+" Hz · 采样率 "+fs+" Hz · 奈奎斯特 "+fs/2+" Hz · 离散样本对应频率 "+alt+" Hz";
 el("alias-phase-out").value=deg+"°";
 const errors=Array.from({length:n},(_,i)=>Math.abs(point(f,i/fs,phase)-point(alt,i/fs,altPhase)));
 const clean=x=>Math.abs(x)<1e-10?0:x;
 el("alias-proof").textContent="前四个样本："+Array.from({length:Math.min(n,4)},(_,i)=>clean(point(f,i/fs,phase)).toFixed(3)).join("，")+"；源与等效波在全部 "+n+" 个取样时刻的最大差："+clean(Math.max(...errors)).toFixed(10)+"（忽略浮点舍入）。";
 let s='<rect width="850" height="340" fill="#0b172d"/><g fill="#b8cce9" font-family="monospace" font-size="14">';
 for(let k=0;k<=6;k++){const t=period*k/6;s+='<path d="M'+x(t)+' 38V258" stroke="#2b4164"/><text x="'+x(t)+'" y="279" text-anchor="middle">'+(t*1000).toFixed(0)+'</text>';}
 for(const v of [-1,-.5,0,.5,1])s+='<path d="M72 '+y(v)+'H816" stroke="#2b4164"/><text x="55" y="'+(y(v)+4)+'" text-anchor="end">'+v+'</text>';
 s+='<text x="816" y="305" text-anchor="end">t / ms</text></g>';
 function curve(freq,phaseOfCurve){return Array.from({length:601},(_,i)=>{const t=period*i/600;return (i?"L":"M")+x(t).toFixed(2)+" "+y(point(freq,t,phaseOfCurve)).toFixed(2);}).join(" ");}
 s+='<path d="'+curve(f,phase)+'" fill="none" stroke="#82aaff" stroke-width="1.7"/>';
 if(f!==alt)s+='<path d="'+curve(alt,altPhase)+'" fill="none" stroke="#ffaf87" stroke-width="2.6" stroke-dasharray="9 5"/>';
 for(let i=0;i<Math.min(n,shown);i++){const t=i/fs;s+='<circle cx="'+x(t)+'" cy="'+y(point(f,t,phase))+'" r="4.6" fill="#7debd3" stroke="#071321" stroke-width="1.4"/>';}
 chart.innerHTML=s;
}
function stop(){cancelAnimationFrame(loop);loop=0;play.textContent="播放采样点";}
function all(){stop();shown=values().n;plot();}
function tick(t){if(!previous)previous=t;shown=Math.min(values().n,startCount+Math.floor((t-previous)*values().n/3300));plot();if(shown>=values().n)stop();else loop=requestAnimationFrame(tick);}
play.onclick=()=>{if(loop){stop();return;}if(shown>=values().n)shown=1;startCount=shown;previous=0;play.textContent="暂停";loop=requestAnimationFrame(tick);};
tone.oninput=rate.oninput=el("alias-phase").oninput=all;cursor.oninput=()=>{stop();shown=Number(cursor.value);plot();};
document.querySelectorAll("[data-case]").forEach(b=>b.onclick=()=>{const [f,fs,deg]=({fold:[720,800,0],safe:[720,2000,0],edge:[400,800,0],nullEdge:[400,800,90]})[b.dataset.case];tone.value=f;rate.value=fs;el("alias-phase").value=deg;all();});
el("alias-reset").onclick=()=>{tone.value=720;rate.value=800;el("alias-phase").value=0;all();};
document.addEventListener("visibilitychange",()=>{if(document.hidden)stop()});
all();
})();
