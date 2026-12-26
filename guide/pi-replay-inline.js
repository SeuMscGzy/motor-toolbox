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
const series=replay(),x=k=>92+656*k/240,yI=v=>122-v*1.94,yU=v=>206-v*1.76;
const num=v=>(v>1e-10?'+':'')+(Math.abs(v)<1e-10?0:v).toFixed(2).replace('-','−');
const line=(x,y,a,b,stroke,w=1,dash='')=>`<path d="M${x} ${y}L${a} ${b}" fill="none" stroke="${stroke}" stroke-width="${w}"${dash?' stroke-dasharray="'+dash+'"':''}/>`;
const label=(x,y,t,align='start')=>`<text x="${x}" y="${y}" text-anchor="${align}">${t}</text>`;
function curve(key,field,y,color,dash=''){
 const d=series.map((r,k)=>(k?'H'+x(k)+'V':'M'+x(k)+' ')+y(r[key][field]).toFixed(2)).join(' ');
 return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.25"${dash?' stroke-dasharray="'+dash+'"':''}/>`;
}
const blue='#204fa4',green='#0a7357',grid='#c9d9e0',muted='#784526';
const base=label(18,24,'积分电压 / V')+label(18,150,'输出电压 / V')+
 line(501,18,532,18,blue,2.7)+label(540,23,'普通积分')+
 line(642,18,673,18,green,2.7,'5 3')+label(681,23,'条件积分')+
 [0,20,38.4].map(v=>line(92,yI(v),748,yI(v),grid)+label(80,yI(v)+5,v,'end')).join('')+
 [limit,0,-limit].map(v=>line(92,yU(v),748,yU(v),v?'#b07645':grid,1,v?'4 4':'')+
    label(80,yU(v)+5,v?num(v):'0','end')).join('')+
 [0,60,120,180,240].map(k=>line(x(k),41,x(k),256,grid)+label(x(k),277,k,'middle')).join('')+
 label(420,299,'时间 / ms','middle')+
 '<rect x="'+x(120)+'" y="156" width="'+(x(182)-x(120))+'" height="101" fill="#ebb260" fill-opacity=".14"/>'+
 [120,182].map(t=>line(x(t),137,x(t),256,'#ad723f',1.4,'3 3')).join('')+
 line(x(120),142,x(182),142,'#ad723f',1.2)+
 '<rect x="'+(x(151)-50)+'" y="130" width="100" height="24" rx="4" fill="#fff4e3"/>'+
 label(x(151),147,'仍饱和 62 ms','middle')+
 curve('normal','i',yI,blue)+curve('conditional','i',yI,green,'5 3')+
 curve('normal','u',yU,blue)+curve('conditional','u',yU,green,'5 3');
function render(){
 const k=Number(range.value),r=series[k];
 const area=(name,color)=>{
  const path=series.slice(0,k+1).map((z,t)=>(t?'H'+x(t)+'V':'M'+x(t)+' ')+yI(z[name].i).toFixed(2)).join(' ');
  return '<path d="'+path+'V'+yI(0)+'H'+x(0)+'Z" fill="'+color+'" opacity=".13"/>';
 };
 svg.innerHTML=area('normal',blue)+area('conditional',green)+base+line(x(k),38,x(k),128,muted,1.6)+line(x(k),154,x(k),255,muted,1.6)+
 [r.normal,r.conditional].map((p,i)=>[[p.i,yI],[p.u,yU]].map(([a,y])=>`<circle cx="${x(k)}" cy="${y(a)}" r="${i?3.2:4.4}" fill="${i?green:blue}" stroke="white"/>`).join('')).join('');
 read.textContent=k+' ms · e = '+num(r.e)+' A · 比例项 = '+num(r.p)+' V';
 rows.innerHTML=[['普通积分',r.normal,false],['条件积分',r.conditional,r.freeze]].map(([name,a,freeze])=>'<p><b>'+name+'</b>　积分 '+num(a.i)+' V → 请求 '+num(a.v)+' V → 输出 '+num(a.u)+' V'+(freeze?' · 本拍冻结积分':'')+'</p>').join('');
 host.querySelectorAll('[data-pi-k]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.piK)===k)));
}
host.querySelectorAll('[data-pi-k]').forEach(b=>b.addEventListener('click',()=>{range.value=b.dataset.piK;render();}));
range.addEventListener('input',render);render();
})(globalThis);
