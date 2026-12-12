/* Presentation-only enhancement. Simulation and CSV remain owned by app.js. */
(function(){
'use strict';
if(!document.body.classList.contains('showcase'))return;
const input=document.getElementById('limit');
const summary=document.querySelector('[data-result-summary]');
if(!input||!summary)return;
function update(){
 const plain=Number(document.querySelector('[data-iae="plain"]')?.textContent);
 const conditional=Number(document.querySelector('[data-iae="aw"]')?.textContent);
 if(!Number.isFinite(plain)||!Number.isFinite(conditional))return;
 summary.hidden=false;
 const limit=(Number(input.value)/100).toFixed(2);
 const sampleNote=document.getElementById('case-live-samples');
 if(sampleNote){
   const k=Math.round(4/dt);
   const speed=(points,index)=>points[index][1].toFixed(3);
   sampleNote.textContent='当前限幅 ±'+limit+'。在 4.00 s，两组转速均为 '+speed(lastResults.plain,k)+' p.u.。到 4.02 s，普通 PI 为 '+speed(lastResults.plain,k+1)+'，条件积分为 '+speed(lastResults.aw,k+1)+' p.u.。这 20 ms 的分离来自下降沿那一拍施加的输出。';
 }
 const difference=Math.abs(plain-conditional).toFixed(3);
 const comparison=conditional<plain?'条件积分的累计偏差少 '+difference:conditional>plain?'普通 PI 的累计偏差少 '+difference:'两者的累计偏差相差 0.000';
 summary.textContent='限幅 ±'+limit+' 时，'+comparison+' p.u.·s（4–6 s，按显示精度）。';
 document.getElementById('chart-desc').textContent='输出约束正负'+limit+'，给定在四秒从0.96降到0.32。阴影为四至六秒的误差积分窗口。普通PI的IAE为'+plain.toFixed(3)+'，条件积分为'+conditional.toFixed(3)+'，单位为归一化转速乘秒。';
}
input.addEventListener('input',update);
document.querySelectorAll('[data-limit-value]').forEach(button=>button.addEventListener('click',update));
update();
})();

/* Inspect the exact sample held by the active simulation; never interpolate a plotted pixel. */
(function(){
'use strict';
const probe=document.querySelector('[data-probe]'), sample=document.querySelector('#sample-time');
if(!probe||!sample||typeof lastResults==='undefined'||!lastResults)return;
const notes=[
 ['看哪里','先看前 4 秒：给定是 0.96，但执行器输出受限。能加积分，不代表还能加输出。'],
 ['如何写','先计算未限幅输出，再判断是否累加积分。若已触限、误差又把输出往同一方向推，就保持积分；误差反向时允许积分退回。'],
 ['怎样复核','在下方展开「逐点读数」，比较两条曲线在同一时刻的速度；再看整个 4–6 s 窗口的 IAE。单点差异不能代表整个窗口。']
];
document.querySelectorAll('.step').forEach((b)=>b.addEventListener('click',()=>{
 const note=notes[Number(b.dataset.step)];
 document.querySelector('[data-note-label]').textContent=note[0];
 document.querySelector('[data-note-text]').textContent=note[1];
}));
function inspect(){
 const i=Number(sample.value),[t,p]=lastResults.plain[i],a=lastResults.aw[i][1];
 const readout=t.toFixed(2)+' s';
 document.querySelector('#sample-clock').textContent=readout;
 sample.setAttribute('aria-valuetext',readout);
 document.querySelector('#sample-readout').textContent='给定 '+ref(t).toFixed(3)+'　普通 PI '+p.toFixed(3)+'　条件积分 '+a.toFixed(3)+'（p.u.）';
 const cx=x(t);
 document.querySelector('#probe-marker').innerHTML=probe.open?'<line x1="'+cx+'" x2="'+cx+'" y1="38" y2="239" stroke="#a3e9d7" stroke-dasharray="2 4"/>'+[[p,'#ffae83'],[a,'#75c8ff']].map(([v,color])=>'<circle cx="'+cx+'" cy="'+y(v)+'" r="4" fill="'+color+'" stroke="#122337"/>').join(''):'';
}
probe.hidden=false; probe.addEventListener('toggle',inspect);sample.addEventListener('input',inspect);
const chart=document.getElementById('chart');
const chartRegion=chart.parentElement;
function selectSample(index){
 const last=lastResults.plain.length-1;
 sample.value=String(Math.max(0,Math.min(last,index)));
 probe.open=true;
 inspect();
}
chart.addEventListener('click',event=>{
 const transform=chart.getScreenCTM();
 if(!transform)return;
 const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
 if(point.y<38||point.y>240||point.x<x(0)||point.x>x(horizon))return;
 // Give the two marked window boundaries a narrow target on a raster display.
 const boundary=[4,6].find(t=>Math.abs(point.x-x(t))*Math.hypot(transform.a,transform.b)<=2);
 const time=boundary??horizon*(point.x-x(0))/(x(horizon)-x(0));
 selectSample(Math.round(time/dt));
 chartRegion.focus({preventScroll:true});
});
chartRegion.addEventListener('keydown',event=>{
 if(event.altKey||event.ctrlKey||event.metaKey||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
 event.preventDefault();
 const next=event.key==='Home'?0:event.key==='End'?lastResults.plain.length-1:Number(sample.value)+(event.key==='ArrowLeft'?-1:1);
 selectSample(next);
});
document.querySelector('#limit').addEventListener('input',inspect);
document.querySelectorAll('[data-limit-value]').forEach(b=>b.addEventListener('click',inspect));inspect();
})();
