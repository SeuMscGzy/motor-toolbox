"use strict";
const steps = [
  ["THEORY / 01","输出受限，积分是否仍在增长？","正误差把控制输出推到上限后，普通 PI 仍逐拍累加误差。给定下降时，即使比例项已变负，先前积累的积分仍可能使输出保持正饱和。"],
  ["BUILD / 02","只改积分策略。","先比较未限幅指令与实际输出。只有指令被截断，且当前误差会使饱和加深时，才保持积分状态；误差有助于退出饱和时仍更新。"],
  ["VERIFY / 03","在同一工况比较。","先固定一档限幅，在 4 至 6 秒比较两组转速相对新给定的偏差。再放宽限幅，重复同一对照；不要跨档比较两种策略。"]
];
document.querySelectorAll(".step").forEach((button) => button.addEventListener("click", () => {
  const [tag, title, copy] = steps[Number(button.dataset.step)];
  document.querySelectorAll(".step").forEach(b => b.setAttribute("aria-pressed", String(b === button)));
  const story = document.getElementById("story");
  story.querySelector(".eyebrow").textContent = tag;
  story.querySelector("h3").textContent = title;
  story.querySelector("h3 + p").textContent = copy;
}));
const input = document.getElementById("limit");
const output = document.getElementById("maxvalue");
const g = document.getElementById("plot-content");
const dt=.02, horizon=10, ref=t=>t<4?.96:.32, clamp=(v,m)=>Math.max(-m,Math.min(m,v));
function run(max, antiWindup) {
  let velocity=0, integral=0; const points=[];
  for(let k=0;k<=Math.round(horizon/dt);k++){
    const t=k*dt; points.push([t,velocity]);
    const err=ref(t)-velocity, raw=2.4*err+integral, actual=clamp(raw,max);
    if(!antiWindup||raw===actual||(raw>max&&err<0)||(raw< -max&&err>0)) integral+=1.65*err*dt;
    velocity+=dt*(actual-velocity)/.62;
  }
  return points;
}
const x=t=>56+53.5*t, y=v=>239-187*v;
const path=points=>points.map(([t,v],i)=>(i?"L":"M")+x(t).toFixed(2)+","+y(v).toFixed(2)).join(" ");
const evidence = document.querySelector("[data-show-evidence]");
const actions = document.querySelector("[data-show-actions]");
const presets = [...document.querySelectorAll("[data-limit-value]")];
const exportButton = document.querySelector("[data-export-compare]");
let lastResults;
function windowIAE(points) {
  const start = Math.round(4 / dt), stop = Math.round(6 / dt);
  let result = 0;
  for (let i = start; i < stop; i++) {
    result += .5 * dt * (Math.abs(points[i][1] - .32) + Math.abs(points[i+1][1] - .32));
  }
  return result;
}
function draw(){
  const max=Number(input.value)/100;
  const plain = run(max,false), aw = run(max,true);
  lastResults = {max, plain, aw};
  if(evidence) {
    evidence.querySelector('[data-iae="plain"]').textContent = windowIAE(plain).toFixed(3);
    evidence.querySelector('[data-iae="aw"]').textContent = windowIAE(aw).toFixed(3);
  }
  presets.forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.limitValue)===Number(input.value))));
  output.value=max.toFixed(2); input.setAttribute("aria-valuetext", max.toFixed(2));
  let grid="";
  for(let t=0;t<=10;t+=2) grid+='<line x1="'+x(t)+'" x2="'+x(t)+'" y1="38" y2="240"/><text x="'+x(t)+'" y="263" text-anchor="middle">'+t+'</text>';
  for(let j=0;j<=5;j++) {const v=j/5;grid+='<line x1="56" x2="591" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="44" y="'+(y(v)+4)+'" text-anchor="end">'+v.toFixed(1)+'</text>';}
  g.innerHTML='<style>#plot-content line{stroke:#344966;stroke-width:1}#plot-content text{fill:#bacde8;font:13px system-ui}#plot-content path{fill:none;stroke-linejoin:round;stroke-linecap:round}</style>'+grid+
    '<text x="590" y="281" text-anchor="end">时间 / s</text>'+
    '<path id="curve-reference" d="'+path([[0,.96],[4,.96],[4,.32],[10,.32]])+'" stroke="#e3e9f3" stroke-width="1.6" stroke-dasharray="7 5"/>'+
    '<path id="curve-plain" d="'+path(plain)+'" stroke="#ffae83" stroke-width="2.5"/>'+
    '<path id="curve-aw" d="'+path(aw)+'" stroke="#75c8ff" stroke-width="2.8"/>';
}
input.addEventListener("input",draw);
presets.forEach(b=>b.addEventListener("click",()=>{ input.value=b.dataset.limitValue; draw(); }));
exportButton?.addEventListener("click",()=>{
  const {max, plain, aw}=lastResults;
  const header="time_s,speed_reference_pu,speed_pi_pu,speed_conditional_integration_pu,output_limit_pu";
  const rows=plain.map(([t,v],i)=>[t.toFixed(2),ref(t).toFixed(2),v.toFixed(8),aw[i][1].toFixed(8),max.toFixed(2)].join(","));
  const url=URL.createObjectURL(new Blob([[header,...rows].join("\n")+"\n"],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url;
  link.download="pi-contrast-synthetic-limit-"+max.toFixed(2)+".csv";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
});
if(evidence) evidence.hidden=false;
if(actions) actions.hidden=false;
draw();
