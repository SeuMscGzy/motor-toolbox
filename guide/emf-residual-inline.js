(function(root){
'use strict';
function snapshot(rpm){
 const residual=.1, e=4*(2*Math.PI*rpm/60)*.04;
 return {e,residual,estimate:Math.hypot(residual,e),angle:rpm>0?-Math.atan2(residual,e)*180/Math.PI:null};
}
if(typeof module==='object'&&module.exports){module.exports=snapshot;return;}
const el=root.document.querySelector('[data-emf-replay]');
if(!el)return;
const slider=el.querySelector('input'),svg=el.querySelector('svg'), read=el.querySelector('[data-emf-reading]'), speed=el.querySelector('[data-emf-speed]');
const buttons=[...el.querySelectorAll('button[data-emf-rpm]')];
const C={real:'#087081',res:'#a25421',hat:'#6435a6',axis:'#75869c'};
const marker=(id,color)=>`<marker id="emf-${id}" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L6 3L0 6Z" fill="${color}"/></marker>`;
const L=(x,y,v,w,c,a='')=>`<path d="M${x} ${y}L${v} ${w}" stroke="${c}" fill="none" ${a}/>`;
const T=(x,y,t,color=C.axis)=>`<text x="${x}" y="${y}" fill="${color}" font-size="12">${t}</text>`;
function draw(){
 const rpm=Number(slider.value),s=snapshot(rpm),x=120,y=186,k=86, top=y-k*s.e,hx=x+k*s.residual;
 speed.textContent=rpm+' rpm';
 for(const b of buttons)b.setAttribute('aria-pressed',String(Number(b.dataset.emfRpm)===rpm));
 const arrow=(id,w,dash='')=>`stroke-width="${w}" ${dash} marker-end="url(#emf-${id})"`;
 const guide=L(x,17,x,205,C.axis)+L(82,y,234,y,C.axis)+T(105,16,'β / V')+T(236,191,'α / V');
 const ticks=[.5,1,1.5].map(a=>L(x-4,y-k*a,x+4,y-k*a,C.axis)+T(x-33,y-k*a+4,''+a)).join('');
 const genuine=rpm>0?L(x,y,x,top,C.real,arrow('real',2.7)+' data-emf-real'):'';
 const estimate=rpm>0?L(x,y,hx,top,C.hat,arrow('hat',1.75,'stroke-dasharray="4 2"')):'';
 const tip=L(x,top,hx,top,C.res,arrow('res',1.9)+' data-emf-residual');
 // Direct extension leaves labels legible without exaggerating any vector.
 const noteY=Math.max(32,Math.min(top-9,160));
 const annotation=L(hx+2,top,174,noteY-3,C.res,'stroke-dasharray="2 3"')+T(178,noteY,'残差 0.10 V',C.res);
 svg.innerHTML='<defs>'+marker('real',C.real)+marker('res',C.res)+marker('hat',C.hat)+'</defs>'+guide+ticks+estimate+genuine+tip+annotation;
 read.textContent=rpm===0?'0 rpm：真实反电势为 0；只有残差，无法凭它获取转子角。':rpm+' rpm：真实反电势 '+s.e.toFixed(3)+' V；几何角差 −'+Math.abs(s.angle).toFixed(2)+'° 电角。';
}
slider.addEventListener('input',draw);
for(const b of buttons)b.addEventListener('click',()=>{slider.value=b.dataset.emfRpm;draw();});
draw();
})(typeof window==='object'?window:globalThis);
