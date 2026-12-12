(function(root){
'use strict';
const fields={R:[0.1,5],L:[0.1,20],fc:[20,800],ts:[25,500],U:[1,48],I:[0.2,12]};
const defaults={R:1,L:2,fc:200,ts:100,U:12,I:4};
function simulate(p,delay){
for(const k of Object.keys(fields)){let [lo,hi]=fields[k]; if(!Number.isFinite(p[k])||p[k]<lo||p[k]>hi)throw RangeError(k);}
const T=p.ts*1e-6,l=p.L*0.001,w=2*Math.PI*p.fc,kp=l*w,ki=p.R*w,a=Math.exp(-p.R*T/l),b=-Math.expm1(-p.R*T/l)/p.R;
const n=Math.ceil(Math.max(12/w,6*l/p.R,80*T)/T);
let i=0,z=0,prev=0,peak=0,first10=null,first90=null,lastOutside=-1,clipped=0,rows=[];
for(let k=0;k<=n;k++){
let e=p.I-i,raw=kp*e+z,cmd=Math.max(-p.U,Math.min(p.U,raw)),sat=cmd!==raw,u=delay?prev:cmd;
rows.push({t:k*T,i,cmd,u,sat});
peak=Math.max(peak,i);
if(i>=0.1*p.I&&first10===null)first10=k*T;
if(i>=0.9*p.I&&first90===null)first90=k*T;
if(Math.abs(e)>0.02*p.I)lastOutside=k;
if(k===n)break;
if(sat)clipped++;
if(!sat||Math.sign(e)!==Math.sign(raw))z+=ki*T*e;
i=a*i+b*u;prev=cmd;
}
return {rows,kp,ki,rise:first90===null?null:first90-first10,settle:lastOutside>=n-1?null:(lastOutside+1)*T,overshoot:100*(peak/p.I-1)>0?100*(peak/p.I-1):0,clip:100*clipped/n};
}
const api={fields,defaults,simulate};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CurrentDesign=api;
})(this);
