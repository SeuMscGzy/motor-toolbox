/* Educational exact steady-state IPMSM geometry. No hardware or dependencies. */
(function(root){
'use strict';
const motor=Object.freeze({r:.05,ld:.00035,lq:.00065,flux:.08,poles:4,imax:200});
function evaluate(rpm,bus,id,iq){
 if(![rpm,bus,id,iq].every(Number.isFinite)||bus<0)throw new RangeError('Finite rpm/current and nonnegative bus voltage required');
 const w=motor.poles*2*Math.PI*rpm/60,limit=bus/Math.sqrt(3);
 // Decompose the very same voltages used in the ellipse inequality.
 const terms={dR:motor.r*id,dCouple:-w*motor.lq*iq,qR:motor.r*iq,qId:w*motor.ld*id,qMag:w*motor.flux};
 const vd=terms.dR+terms.dCouple,vq=terms.qR+terms.qId+terms.qMag;
 const voltage=Math.hypot(vd,vq),current=Math.hypot(id,iq);
 return {w,limit,vd,vq,terms,voltage,current,headroom:limit-voltage,currentOK:current<=motor.imax+1e-9,voltageOK:voltage<=limit+1e-9,torque:1.5*motor.poles*(motor.flux+(motor.ld-motor.lq)*id)*iq};
}
function ellipsePoint(rpm,bus,t){
 if(!Number.isFinite(t))throw new RangeError('Finite boundary parameter required');
 const s=evaluate(rpm,bus,0,0),a=motor.r,b=-s.w*motor.lq,c=s.w*motor.ld,d=motor.r;
 const x=s.limit*Math.cos(t),y=s.limit*Math.sin(t)-s.w*motor.flux,det=a*d-b*c;
 return {id:(d*x-b*y)/det,iq:(-c*x+a*y)/det};
}
const presets={base:[3000,400,0,100],fast:[6000,400,0,100],weak:[6000,400,-150,100],over:[6000,400,-200,200]};
const spm=Object.freeze({L:0.002,flux:0.04,p:4,I:10,request:8,bus:48,limit:.92*48/Math.sqrt(3)});
function spmAt(rpm){
 if(!Number.isFinite(rpm)||rpm<1300||rpm>2200)throw new RangeError('Teaching preset spans 1300–2200 rpm.');
 const {L,flux,p,I,request,limit}=spm,w=p*2*Math.PI*rpm/60,c=flux/L,r=limit/(w*L);
 const requiredId=r>=request?Math.min(0,Math.sqrt(r*r-request*request)-c):null;
 const requiredCurrent=requiredId===null?null:Math.hypot(requiredId,request);
 let id=requiredId,iq=request,stage=id===0?0:1;
 if(requiredCurrent===null||requiredCurrent>I+1e-10){
  id=(r*r-I*I-c*c)/(2*c);
  iq=Math.sqrt(Math.max(0,I*I-id*id));
  stage=2;
 }
 const voltage=w*L*Math.hypot(id+c,iq), current=Math.hypot(id,iq);
 return {id,iq,r,c,w,stage,requiredCurrent,voltage,current,torque:1.5*p*flux*iq};
}
root.MotorLimits={motor,evaluate,ellipsePoint,presets,spm,spmAt};
if(typeof document==='undefined')return;
const $=id=>document.getElementById(id),ns='http://www.w3.org/2000/svg';
/* Equal axis scale: x spans 540 A over 540 px, y spans 500 A over 500 px. */
const sx=id=>334+id,sy=iq=>274-iq;
for(let a=-250;a<=250;a+=50){
 const h=document.createElementNS(ns,'line');h.setAttribute('x1',64);h.setAttribute('x2',604);h.setAttribute('y1',sy(a));h.setAttribute('y2',sy(a));h.setAttribute('stroke',a===0?'#9aaba5':'#e5ece8');$('grid').append(h);
 const v=document.createElementNS(ns,'line');v.setAttribute('x1',sx(a));v.setAttribute('x2',sx(a));v.setAttribute('y1',24);v.setAttribute('y2',524);v.setAttribute('stroke',a===0?'#9aaba5':'#e5ece8');$('grid').append(v);
 const tx=document.createElementNS(ns,'text');tx.setAttribute('x',sx(a));tx.setAttribute('y',545);tx.setAttribute('text-anchor','middle');tx.textContent=a;$('grid').append(tx);
 const ty=document.createElementNS(ns,'text');ty.setAttribute('x',56);ty.setAttribute('y',sy(a)+4);ty.setAttribute('text-anchor','end');ty.textContent=a;$('grid').append(ty);
}
function path(points){return points.map((p,k)=>(k?'L':'M')+sx(p.id).toFixed(3)+','+sy(p.iq).toFixed(3)).join(' ')+' Z';}
$('currentCircle').setAttribute('d',path(Array.from({length:361},(_,k)=>({id:200*Math.cos(k*Math.PI/180),iq:200*Math.sin(k*Math.PI/180)}))));
function render(){
 const [rpm,bus,id,iq]=['rpm','bus','id','iq'].map(k=>Number($(k).value)),s=evaluate(rpm,bus,id,iq);
 $('rpmOut').textContent=rpm+' rpm';$('busOut').textContent=bus+' V';$('idOut').textContent=id+' A';$('iqOut').textContent=iq+' A';
 $('voltageEllipse').setAttribute('d',path(Array.from({length:721},(_,k)=>ellipsePoint(rpm,bus,k*Math.PI/360))));
 $('point').setAttribute('cx',sx(id));$('point').setAttribute('cy',sy(iq));$('vector').setAttribute('x1',sx(0));$('vector').setAttribute('y1',sy(0));$('vector').setAttribute('x2',sx(id));$('vector').setAttribute('y2',sy(iq));
 const violations=[];if(!s.currentOK)violations.push('电流超限');if(!s.voltageOK)violations.push('电压超限');
 $('status').textContent=violations.length?'边界之外：'+violations.join(' + '):'在两条边界内 · 仅表示稳态约束可行';$('status').className=violations.length?'bad':'';
 $('voltage').textContent=s.voltage.toFixed(1)+' / '+s.limit.toFixed(1)+' V';$('headroom').textContent=(s.headroom>=0?'+':'')+s.headroom.toFixed(1)+' V';$('current').textContent=s.current.toFixed(1)+' / 200 A';$('torque').textContent=s.torque.toFixed(1)+' N·m';
 const num=v=>(Math.abs(v)<.05?0:v).toFixed(1), t=s.terms;
 $('v-term-d').textContent=`电阻压降 ${num(t.dR)} V；交叉耦合 ${num(t.dCouple)} V；合计 ${num(s.vd)} V。`;
 $('v-term-q').textContent=`电阻压降 ${num(t.qR)} V；d 轴电流项 ${num(t.qId)} V；永磁体反电势项 ${num(t.qMag)} V；合计 ${num(s.vq)} V。`;
 $('point').setAttribute('data-feasibility',s.currentOK&&s.voltageOK?'inside':'outside');
 $('explain').textContent='电角速度 '+s.w.toFixed(1)+' rad/s；vd = '+s.vd.toFixed(1)+' V，vq = '+s.vq.toFixed(1)+' V。'+(rpm===0?'零速时边界由电阻压降决定。':id<0?'负 Id 减小磁链项，但同时占用电流预算；不能据此判断真实退磁安全。':'保持电流不变升速，会增加反电动势与交叉耦合电压。');
}
function setPreset(name){['rpm','bus','id','iq'].forEach((k,i)=>{$(k).value=presets[name][i];});render();}
function renderSpm(){
 const rpm=Number($('spm-rpm').value),r=spmAt(rpm),x=a=>283+19*a,y=a=>252-19*a;
 const unit=19, from=x(-12),to=x(6), cy=y(0),cx=x(0), radius=spm.I*unit, vCx=x(-r.c),vR=r.r*unit;
 const el=$('spm-map'), dot=(a,b,c,extra='',radius=5.4)=>'<circle cx="'+x(a)+'" cy="'+y(b)+'" r="'+radius+'" fill="'+c+'" '+extra+'/>';
 let grid='';for(let n=-10;n<=5;n+=5)grid+='<path d="M'+x(n)+' 24V252" stroke="#31435b"/><text x="'+x(n)+'" y="275" text-anchor="middle">'+n+'</text>';
 for(let n=0;n<=10;n+=2)grid+='<path d="M'+from+' '+y(n)+'H'+to+'" stroke="#31435b"/><text x="43" y="'+(y(n)+4)+'" text-anchor="end">'+n+'</text>';
 el.innerHTML='<defs><clipPath id="spm-plotbox"><rect x="'+from+'" y="24" width="'+(to-from)+'" height="228"/></clipPath><clipPath id="spm-vclip"><circle cx="'+vCx+'" cy="'+cy+'" r="'+vR+'"/></clipPath></defs>'+grid+
 '<g clip-path="url(#spm-plotbox)"><circle cx="'+cx+'" cy="'+cy+'" r="'+radius+'" fill="#457e5b66" clip-path="url(#spm-vclip)"/>'+
 '<circle cx="'+cx+'" cy="'+cy+'" r="'+radius+'" fill="none" stroke="#8abffc" stroke-width="2"/><circle cx="'+vCx+'" cy="'+cy+'" r="'+vR+'" fill="none" stroke="#ffd374" stroke-width="2"/>'+
 '<path d="M'+from+' '+y(spm.request)+'H'+to+'" stroke="#e6bacd" stroke-dasharray="5 4"/>'+
 dot(0,spm.request,'none','stroke="#ffb9d4" stroke-width="2"',8)+dot(r.id,r.iq,'#a8e8b6','stroke="#1a6141" stroke-width="1.3"')+'</g>'+
 '<text x="46" y="19" text-anchor="end">i_q / A</text><text x="224" y="296" text-anchor="middle">i_d / A</text><text x="401" y="'+(y(spm.request)-7)+'" text-anchor="end">请求 8 A</text>';
 el.setAttribute('aria-label','表贴式电机，'+rpm+' rpm，实心工作点 '+r.id.toFixed(2)+' A / '+r.iq.toFixed(2)+' A');
 $('spm-rpm-out').textContent=rpm+' rpm';
 $('spm-point').textContent=['无需弱磁','弱磁且保住 8 A','必须降低 q 轴给定'][r.stage]+' · 实心点 ('+r.id.toFixed(2)+', '+r.iq.toFixed(2)+') A，转矩 '+r.torque.toFixed(2)+' N·m';
 const f=(x)=>Math.max(0,x).toFixed(2);
 $('spm-margin').textContent='电压余量 '+f(spm.limit-r.voltage)+' V，电流余量 '+f(spm.I-r.current)+' A。'+(r.stage===2?(r.requiredCurrent===null?'仅电压约束也无法维持 8 A。':'硬保 8 A 至少要 '+r.requiredCurrent.toFixed(2)+' A 总电流。'):'');
 document.querySelectorAll('[data-spm-rpm]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.spmRpm)===rpm)));
}
$('spm-rpm').addEventListener('input',renderSpm);
document.querySelectorAll('[data-spm-rpm]').forEach(b=>b.addEventListener('click',()=>{$('spm-rpm').value=b.dataset.spmRpm;renderSpm();}));
$('spm-interactive').hidden=false;renderSpm();
['rpm','bus','id','iq'].forEach(k=>$(k).addEventListener('input',render));document.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click',()=>setPreset(b.dataset.preset)));$('reset').addEventListener('click',()=>setPreset('base'));render();
})(typeof globalThis!=='undefined'?globalThis:this);
