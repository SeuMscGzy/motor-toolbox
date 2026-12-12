'use strict';
(function(){
const $=id=>document.getElementById(id),m=CurrentDesign,names={R:'电阻 R / Ω',L:'电感 L / mH',fc:'目标带宽 fc / Hz',ts:'采样周期 / μs',U:'电压上限 / V',I:'指令电流 / A'};
let saved;
function preset(extra){for(const [k,v] of Object.entries({...m.defaults,...extra}))$(k).value=v;$('compare').checked=true;run();}
function plotGeometry(p,a,d){
const arr=d?[a,d]:[a],n=a.rows.length-1,T=a.rows[n].t;let lo=0,hi=p.I;for(const s of arr)for(const r of s.rows){lo=Math.min(lo,r.i);hi=Math.max(hi,r.i);}
hi+=.08*(hi-lo);const x=k=>56+642*k/n,y=i=>258-229*(i-lo)/(hi-lo),str=v=>v.toFixed(2);let body='<g fill="#b7cbd7" font-family="sans-serif" font-size="13"><text x="8" y="17">电流 / A</text><text x="620" y="297">时间 / ms</text>';
for(let j=0;j<=4;j++){let v=lo+(hi-lo)*j/4,yy=y(v);body+='<path stroke="#2b4050" d="M56 '+yy+'h642"/><text x="50" text-anchor="end" y="'+(yy+4)+'">'+v.toFixed(1)+'</text><text x="'+x(n*j/4)+'" y="278" text-anchor="middle">'+(T*250*j).toFixed(1)+'</text>';}
body+='</g><path stroke="#ccc" stroke-dasharray="2 5" d="M56 '+y(p.I)+'h642"/>';
arr.forEach((s,idx)=>{let path='';// Keep extrema in each pixel bucket, including rapid oscillations.
const stride=Math.max(1,Math.ceil(n/640));for(let k=0;k<=n;k+=stride){let end=Math.min(n,k+stride-1),low=k,high=k;for(let j=k+1;j<=end;j++){if(s.rows[j].i<s.rows[low].i)low=j;if(s.rows[j].i>s.rows[high].i)high=j;}for(const j of [...new Set([k,low,high,end])].sort((a,b)=>a-b))path+=(path?'L':'M')+str(x(j))+' '+str(y(s.rows[j].i));}
body+='<path fill="none" stroke="'+(idx?'#ffa88c':'#65e4d1')+'" stroke-width="2.3" '+(idx?'stroke-dasharray="6 4"':'')+' d="'+path+'"/>';});
return {body,x,y,arr};
}
function plot({body,x,y,arr},k){
const cursor=x(k);
body+='<path data-tick-cursor d="M'+cursor+' 25V258" stroke="#f4d782" stroke-width="1.5" stroke-dasharray="3 4"/>';
arr.forEach((s,idx)=>{body+='<circle data-tick-series="'+idx+'" cx="'+cursor+'" cy="'+y(s.rows[k].i)+'" r="'+(idx?4:5.5)+'" fill="'+(idx?'#ffa88c':'#65e4d1')+'" stroke="#091523" stroke-width="1.2"/>';});
$('plot').innerHTML=body;
}
function readTick(){
 const {a,d,geometry}=saved,k=Number($('design-tick').value),r=a.rows[k],q=d?.rows[k];
 const label=s=>'电流 '+s.i.toFixed(3)+' A，命令 '+s.cmd.toFixed(3)+' V，施加 '+s.u.toFixed(3)+' V';
 $('design-tick-out').textContent='k='+k+' · '+(r.t*1000).toFixed(3)+' ms';
 $('design-tick-read').textContent='即时组：'+label(r)+(q?'；延迟组：'+label(q)+'。':'。延迟对照未启用。');
 plot(geometry,k);
}
function run(){const p={};for(const k in names)p[k]=Number($(k).value);const a=m.simulate(p,false),d=$('compare').checked?m.simulate(p,true):null;saved={p,a,d,geometry:plotGeometry(p,a,d)};$('design-tick').max=a.rows.length-2;$('design-tick').value=0;readTick();$('delaykey').hidden=!d;
$('gains').textContent='Kp = '+a.kp.toFixed(3)+' V/A　·　Ki = '+a.ki.toFixed(2)+' V/(A·s)';
const ms=x=>x===null?'未达':(x*1000).toFixed(2)+' ms';$('metrics').innerHTML=[a,d].filter(Boolean).map((s,j)=>'<tr><th scope="row">'+(j?'延迟一拍':'基准')+'</th><td>'+ms(s.rise)+'</td><td>'+ms(s.settle)+'</td><td>'+s.overshoot.toFixed(1)+'%</td><td>'+s.clip.toFixed(1)+'%</td></tr>').join('');
const tick=r=>`i=${r.i.toFixed(3)} / ${r.cmd.toFixed(3)} / ${r.u.toFixed(3)}`;
$('tick-rows').innerHTML=a.rows.slice(0,3).map((r,k)=>`<tr><th scope="row">k=${k} · ${(r.t*1000).toFixed(3)} ms</th><td>${tick(r)}</td><td>${d?tick(d.rows[k]):'未启用对照'}</td></tr>`).join('');
$('reading').textContent=p.U<p.R*p.I?'限压判读：维持目标电流需要 '+(p.R*p.I).toFixed(2)+' V，超过电压上限。仅提高 PI 增益无法消除这一差额。':d?'对照提示：比较两行的超调和观察到的调节时间，再改变采样周期；同一次对照中两条曲线的 PI 参数相同；若修改目标带宽、R 或 L，重新运行会重算增益。':'基准提示：尝试打开一拍延迟对照，观察相同增益在不同执行时序下的响应。';
$('status').textContent='已运行：'+(a.rows.length-1)+' 个控制周期。';}
$('design-tick').addEventListener('input',readTick);
$('form').onsubmit=e=>{e.preventDefault();run();};$('form').oninput=()=>{$('status').textContent='参数已修改。运行后更新曲线、指标与导出数据。';};$('stress').onclick=()=>preset({U:3});$('reset').onclick=()=>preset({});
$('csv').onclick=()=>{const {p,a,d}=saved;let rows=['R_ohm,L_mH,fc_Hz,Ts_us,Umax_V,Iref_A,Kp_V_per_A,Ki_V_per_A_s,t_s,i_A,cmd_V,applied_V,clipped'+(d?',delay_i_A,delay_cmd_V,delay_applied_V,delay_clipped':'')];a.rows.forEach((r,k)=>{let q=d&&d.rows[k];rows.push([p.R,p.L,p.fc,p.ts,p.U,p.I,a.kp,a.ki,r.t,r.i,r.cmd,r.u,Number(r.sat),...(q?[q.i,q.cmd,q.u,Number(q.sat)]:[])].join(','));});const url=URL.createObjectURL(new Blob([rows.join('\r\n')],{type:'text/csv;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download='current-loop-step.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};run();
})();
