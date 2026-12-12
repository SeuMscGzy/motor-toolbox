(function(root){
'use strict';
const limit=.92*48/Math.sqrt(3), kp=4, ki=40, ts=.001;
function replay(){
 let normal=0, conditional=0;
 const clip=v=>Math.max(-limit,Math.min(limit,v));
 return Array.from({length:241},(_,k)=>{
  const e=k<120?8:-2,p=kp*e,inc=ki*ts*e;
  const va=p+normal,vb=p+conditional;
  const freeze=(vb>=limit&&inc>0)||(vb<=-limit&&inc<0);
  const row={k,e,p,normal:{i:normal,v:va,u:clip(va)},conditional:{i:conditional,v:vb,u:clip(vb)},freeze};
  normal+=inc;if(!freeze)conditional+=inc;
  return row;
 });
}
if(typeof module==='object'&&module.exports){module.exports={replay,limit};return;}
const host=root.document.querySelector('[data-pi-replay]');
if(!host)return;
const [range,svg,read,rows]=['input','svg','output','.pi-replay-rows'].map(s=>host.querySelector(s));
const series=replay(),x=k=>54+344*k/240,yI=v=>104-v*1.48,yU=v=>166-v*1.46;
const num=v=>(v>1e-10?'+':'')+(Math.abs(v)<1e-10?0:v).toFixed(2).replace('-','−');
const line=(x,y,a,b,stroke,w=1,dash='')=>`<path d="M${x} ${y}L${a} ${b}" fill="none" stroke="${stroke}" stroke-width="${w}"${dash?' stroke-dasharray="'+dash+'"':''}/>`;
const label=(x,y,t,align='start')=>`<text x="${x}" y="${y}" text-anchor="${align}">${t}</text>`;
function curve(key,field,y,color,dash=''){
 const d=series.map((r,k)=>(k?'H'+x(k)+'V':'M'+x(k)+' ')+y(r[key][field]).toFixed(2)).join(' ');
 return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.25"${dash?' stroke-dasharray="'+dash+'"':''}/>`;
}
const blue='#204fa4',green='#0a7357',grid='#c9d9e0',muted='#784526';
const base=label(14,22,'积分 / V')+label(14,132,'输出 / V')+
 line(54,yI(0),398,yI(0),grid)+line(54,yU(0),398,yU(0),grid)+
 line(54,yU(limit),398,yU(limit),'#b07142',1,'3 3')+
 line(54,yU(-limit),398,yU(-limit),'#b07142',1,'3 3')+
 [0,60,120,180,240].map(k=>line(x(k),26,x(k),205,grid)+label(x(k),222,k,'middle')).join('')+label(418,232,'ms','end')+
 curve('normal','i',yI,blue)+curve('conditional','i',yI,green,'4 2')+
 curve('normal','u',yU,blue)+curve('conditional','u',yU,green,'4 2');
function render(){
 const k=Number(range.value),r=series[k];
 const area=(name,color)=>{
  const path=series.slice(0,k+1).map((z,t)=>(t?'H'+x(t)+'V':'M'+x(t)+' ')+yI(z[name].i).toFixed(2)).join(' ');
  return '<path d="'+path+'V'+yI(0)+'H'+x(0)+'Z" fill="'+color+'" opacity=".13"/>';
 };
 svg.innerHTML=area('normal',blue)+area('conditional',green)+base+line(x(k),22,x(k),206,muted,1.5)+
 [r.normal,r.conditional].map((p,i)=>[[p.i,yI],[p.u,yU]].map(([a,y])=>`<circle cx="${x(k)}" cy="${y(a)}" r="${i?3.2:4.4}" fill="${i?green:blue}" stroke="white"/>`).join('')).join('');
 read.textContent=k+' ms · e = '+num(r.e)+' A · 比例项 = '+num(r.p)+' V';
 rows.innerHTML=[['普通积分',r.normal,false],['条件积分',r.conditional,r.freeze]].map(([name,a,freeze])=>'<p><b>'+name+'</b>　积分 '+num(a.i)+' V → 请求 '+num(a.v)+' V → 输出 '+num(a.u)+' V'+(freeze?' · 本拍冻结积分':'')+'</p>').join('');
 host.querySelectorAll('[data-pi-k]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.piK)===k)));
}
host.querySelectorAll('[data-pi-k]').forEach(b=>b.addEventListener('click',()=>{range.value=b.dataset.piK;render();}));
range.addEventListener('input',render);render();
})(globalThis);
