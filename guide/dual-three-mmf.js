(function(root){
'use strict';
const rad=Math.PI/180;
function derive(delta,ratio,h){
 const sequence=h%6===1?1:-1, shift=(h-sequence)*delta;
 const re=1+ratio*Math.cos(shift*rad), im=-ratio*Math.sin(shift*rad);
 return {shift,sequence,amp:Math.hypot(re,im),values:angle=>{
   const a=h*angle*rad, one=Math.cos(a), two=ratio*Math.cos(a-shift*rad);
   return [one,two,one+two];
 }};
}
if(typeof module==='object'&&module.exports){module.exports={derive};return;}
const host=root.document.querySelector('[data-dual-mmf]');
if(!host)return;
const [axis,plot,live]=['[data-mmf-axes]','[data-mmf-plot]','output'].map(s=>host.querySelector(s));
const [delta,ratio,harm]=['#mmf-delta','#mmf-ratio','#mmf-order'].map(s=>host.querySelector(s));
const color=['#087c71','#a45620','#483c80'];
function draw(){
 const d=+delta.value, r=+ratio.value, h=+harm.value, result=derive(d,r,h);
 const rays=[0,120,240,d,d+120,d+240];
 axis.innerHTML='<title>两套绕组的六个正磁轴</title><circle cx="110" cy="99" r="65" fill="#f1f7f4" stroke="#95aaa5"/>'+
 rays.map((t,i)=>{
  const x=110+65*Math.cos(t*rad),y=99-65*Math.sin(t*rad),group=Math.floor(i/3);
  const a=110+83*Math.cos(t*rad),b=99-83*Math.sin(t*rad);
  return '<path d="M110 99L'+x+' '+y+'" stroke="'+color[group]+'" stroke-width="2.4"/><circle cx="'+x+'" cy="'+y+'" r="4" fill="'+color[group]+'"/><text x="'+a+'" y="'+(b+4)+'" text-anchor="middle" fill="'+color[group]+'">'+['A','B','C'][i%3]+(group+1)+'</text>';
 }).join('')+'<text x="110" y="199" text-anchor="middle">绕组位移 δ = '+d+'° 电角</text>';
 const x=a=>31+a*349/360, y=v=>109-34*v;
 plot.innerHTML='<title>固定时刻的 '+h+' 次空间磁动势切片</title><path d="M31 41V177M31 109H380" stroke="#899891" fill="none"/>'+
 [-2,-1,0,1,2].map(v=>'<text x="25" y="'+(y(v)+4)+'" text-anchor="end">'+v+'</text>').join('')+
 [0,90,180,270,360].map(a=>'<text x="'+x(a)+'" y="196" text-anchor="middle">'+a+'°</text>').join('')+
 [0,1,2].map(i=>'<path d="'+Array.from({length:361},(_,a)=>(a?'L':'M')+x(a).toFixed(2)+' '+y(result.values(a)[i]).toFixed(2)).join(' ')+'" fill="none" stroke="'+color[i]+'" '+(i===1?'stroke-dasharray="5 3"':'')+' stroke-width="'+(i===2?'2.4':'1.2')+'"/>').join('');
 live.textContent=h+' 次：两组谐波相对位移 '+result.shift+'°（计整周期）；合成幅值 '+result.amp.toFixed(2)+'（第 1 组为 1.00，第 2 组为 '+r.toFixed(2)+'）。';
}
for(const input of [delta,ratio,harm])input.addEventListener('input',draw);
draw();
})(globalThis);
