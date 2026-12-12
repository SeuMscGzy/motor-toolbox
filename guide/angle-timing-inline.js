(function(root){
'use strict';
const wrap=x=>((x%360)+360)%360;
function replay(reverse,write=90){
  if(write!==90 && write!==110)throw new RangeError('example supports 90 and 110 μs');
  const n=reverse?-1500:1500, p=4, initial=reverse?1:359, omega=6*p*n;
  const load=write<100?100:200, ref=load+50;
  const events=[['角度锁存',0],['ADC 取样',50],['影子写完',write],['ZERO 装载',load],['电压参考时刻',ref]];
  const points=events.map(([name,t])=>({name,t,angle:wrap(initial+omega*t*1e-6)}));
  const sample=points[1], voltage=points[4], delta=omega*sample.t*1e-6*Math.PI/180;
  const pulses=[0,100,200].map(t=>({start:t+(t<load?35:20),end:t+(t<load?65:80),newValue:t>=load}));
  return {n,p,omega,points,load,ref,write,pulses,dStale:-10*Math.sin(delta),qStale:10*Math.cos(delta),dAligned:0,voltageAdvance:omega*(voltage.t-sample.t)*1e-6};
}
if(typeof module==='object'&&module.exports){module.exports={replay};return;}
const host=root.document.querySelector('[data-angle-timing]');
if(!host)return;
const input=host.querySelector('input'), svg=host.querySelector('svg'), output=host.querySelector('[data-timing-status]'), rows=host.querySelectorAll('[data-angle-row]');
const buttons=[...host.querySelectorAll('[data-timing-write]')];
const colors=['#096e77','#096e77','#8145a2','#875120','#226347'];
let write=90;
function draw(){
  const r=replay(input.checked,write);
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.timingWrite)===write)));
  rows.forEach((cell,i)=>{
    cell.textContent=r.points[i].angle.toFixed(1)+'°';
    const name=['影子写完','活动装载','电压参考'][i-2], tag=host.querySelector('[data-timing-event="'+i+'"]');
    if(tag)tag.textContent=r.points[i].t+' μs · '+name;
  });
  const x=t=>32+1.21*t, font=(at,y,msg,extra='')=>'<text x="'+at+'" y="'+y+'" fill="#364c60" '+extra+'>'+msg+'</text>';
  const marker=r.points.map(({t},i)=>{
    const y=[72,36,36,72,36][i], xx=x(t);
    return '<path d="M'+xx+' 101V'+y+'" stroke="'+colors[i]+'"/><circle data-timing-point="'+i+'" cx="'+xx+'" cy="'+y+'" r="9" fill="'+colors[i]+'"/><text x="'+xx+'" y="'+(y+4)+'" text-anchor="middle" class="timing-point-number" fill="#fff">'+(i+1)+'</text>';
  }).join('');
  const zeros=[0,100,200,300].map(t=>'<path d="M'+x(t)+' 102V217" stroke="#b38441" stroke-dasharray="3 4"/>'+font(x(t),234,t+' μs','text-anchor="middle"')).join('');
  const interval=(a,b,y,color,kind)=>'<path data-timing-interval="'+kind+'" d="M'+x(a)+' '+(y-4)+'v8m0 -4H'+x(b)+'m0 -4v8" stroke="'+color+'" stroke-width="2" fill="none"/>';
  const brackets=interval(0,50,108,'#096e77','sample')+interval(write,r.load,118,'#8145a2','wait');
  const pulses=r.pulses.map(({start,end,newValue})=>'<path data-timing-pulse="'+(newValue?'new':'old')+'" d="M'+x(start)+' 205V163H'+x(end)+'V205" stroke="'+(newValue?'#167a4e':'#3d6594')+'" fill="none" stroke-width="3"/>'+font((x(start)+x(end))/2,155,newValue?'新 60%':'旧 30%','text-anchor="middle"')).join('');
  const sign=(v,dp)=> (v<0?'−':'+')+Math.abs(v).toFixed(dp);
  const idArrow='<path d="M322 20H'+(322+r.dStale*135)+'" data-timing-id-arrow stroke="#9a4f13" stroke-width="2.2" marker-end="url(#timing-tip)"/>';
  svg.innerHTML='<title>同一份电流与不同 PWM 装载时刻</title><defs><marker id="timing-tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#9a4f13"/></marker></defs><g font-size="12" font-family="sans-serif">'+
    font(32,19,'事件：按编号看图下读数')+font(212,23,'旧角 i_d')+idArrow+'<path d="M'+x(0)+' 101H'+x(300)+'M'+x(0)+' 205H'+x(300)+'" stroke="#8193a4"/>'+zeros+marker+brackets+
    font(33,128,'AQ 输出：旧比较值 → 新比较值')+pulses+'</g>';
  const wait=host.querySelector('[data-timing-wait]');
  if(wait)wait.textContent='写完后再等 '+(r.load-write)+' μs，'+r.load+' μs 的 ZERO 将影子值装入活动比较寄存器。';
  output.textContent=write+' μs 写完 → '+r.load+' μs 装载 → '+r.ref+' μs 电压参考。采样角不变；用旧角投影，i_d = '+sign(r.dStale,3)+' A；本例逆 Park 相对采样角应前推 '+sign(r.voltageAdvance,1)+'°。';
}
input.addEventListener('change',draw);
for(const b of buttons)b.onclick=()=>{write=Number(b.dataset.timingWrite);draw();};
draw();
})(globalThis);
