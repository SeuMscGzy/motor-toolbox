'use strict';
(function(){
const $=id=>document.getElementById(id),cfg=[
['angle','夹角 θ','°',0,60,.1,30],['m','调制深度 m','',0,1,.01,.75],['f','PWM 频率',' kHz',5,40,.5,20],['b','切换后避让 B',' μs',0,6,.1,1.8],['h','采样保持 H',' μs',.1,4,.1,1]];
for(const [id] of cfg)$(id).addEventListener('input',draw);
$('sample-fraction').addEventListener('input',draw);$('sample-state').addEventListener('change',draw);
const pulseButtons=[...document.querySelectorAll('[data-pulse-angle]')];
const fmt=n=>(Math.abs(n)<.00005?0:n).toFixed(2),n=id=>Number($(id).value);
function draw(){for(const [id,,unit] of cfg)$(id+'out').textContent=$(id).value+unit;const ang=n('angle'),m=n('m'),s=sampleWindow(m,ang,n('f'),n('b'),n('h')),X=v=>16+608*v/s.T;
let vx=28+155*m*Math.sqrt(3)/2*Math.cos(ang*Math.PI/180),vy=148-155*m*Math.sqrt(3)/2*Math.sin(ang*Math.PI/180);
const shaft='<path d="M28 148L'+vx+' '+vy+'" stroke="#65e4d1" stroke-width="3" marker-end="url(#sample-arrow)"/>';
$('vector').innerHTML='<defs><marker id="sample-arrow" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L9 4.5L0 9Z" fill="#65e4d1"/></marker></defs><path d="M28 148h155l-77.5 -134.23z" fill="#193744" stroke="#5f8593"/><g font-size="12" fill="#bfd3dd"><text x="179" y="141">100</text><text x="112" y="18">110</text><text x="8" y="156">O</text></g>'+(m>0?shaft:'<circle cx="28" cy="148" r="3" fill="#65e4d1"/>');
let svg='<g font-family="sans-serif" font-size="15" fill="#c9dce5"><path stroke="#40596a" d="M16 74h608"/>';
for(const q of s.seg){let x=X(q.start),w=X(q.end)-x,c=q.state==='100'?'#316879':q.state==='110'?'#925243':'#374958';svg+='<rect x="'+x+'" y="20" width="'+w+'" height="31" fill="'+c+'"/>';if(w>32)svg+='<text x="'+(x+w/2)+'" y="41" text-anchor="middle">'+q.state+'</text>';if(q.valid)svg+='<rect x="'+X(q.lo)+'" y="69" height="10" width="'+(X(q.hi)-X(q.lo))+'" fill="#65e4d1"/>';}
const state=$('sample-state').value, selected=s.windows.find(q=>q.state===state), f=n('sample-fraction');
$('sample-fraction-out').textContent=f+'%';
if(selected?.valid){
 const begin=selected.lo+selected.margin*f/100,end=begin+n('h');
 svg+='<path d="M'+X(begin)+' 63v40" stroke="#f4d782" stroke-dasharray="2 3"/><rect data-aperture x="'+X(begin)+'" y="88" width="'+(X(end)-X(begin))+'" height="12" fill="#f4d782"/>';
 $('sample-aperture-reading').textContent=state+' 首段：'+fmt(begin)+'–'+fmt(end)+' μs 保持 '+fmt(n('h'))+' μs；距离段尾还有 '+fmt(selected.end-end)+' μs。';
}else $('sample-aperture-reading').textContent=state+' 首段无正触发余量，此时不存在可显示的保持窗。';
svg+='<text x="16" y="119">0</text><text x="320" text-anchor="middle" y="119">'+fmt(s.T/2)+'</text><text x="624" text-anchor="end" y="119">'+fmt(s.T)+' μs</text></g>';$('timeline').innerHTML=svg;
$('count').textContent=s.count+' / 2 种有效读数';$('insight').textContent=s.count===2?'两个不同有效矢量均留有正触发余量，可以组成一对读数。':s.count===0?'两种状态均没有正余量，不能从本周期取得一对独立读数。':'缺少 '+(s.windows[0].valid?'110':'100')+' 状态的独立读数。另一状态的镜像段不能补足它。';
drawPulse(s,state,f);$('budget').innerHTML=s.windows.map((q,j)=>{return '<tr><th scope="row">'+q.state+'</th><td>'+fmt(j===0?s.t1:s.t2)+'</td><td>'+fmt(q.width)+'</td><td>'+fmt(q.margin)+'</td><td>'+(q.valid?fmt(q.lo)+' ~ '+fmt(q.hi):'无正余量')+'</td></tr>';}).join('');}
function drawPulse(s,state,f){
 const q=s.windows[1],B=n('b'),H=n('h'),svg=$('pulse-zoom');
 if(!svg)return;
 const L=Math.max(10,Math.ceil(q.width),Math.ceil(B+H)),X=t=>30+291*t/L;
 const line=(a,z,y,c,extra='')=>z>a?'<path d="M'+X(a)+' '+y+'H'+X(z)+'" stroke="'+c+'" '+extra+'/>':'';
 let html='<g font-family="sans-serif" fill="#c3d3e5" font-size="11"><text x="30" y="17">110 首段</text><path d="M30 92H321" stroke="#597181"/>';
 for(let i=0;i<=5;i++){const t=L*i/5;html+='<path d="M'+X(t)+' 89v7" stroke="#70879a"/><text x="'+X(t)+'" y="110" text-anchor="middle">'+(Number(t.toFixed(1)))+'</text>';}
 html+='<text x="329" y="110">μs</text>';
 if(q.width>0)html+=line(0,q.width,33,'#b39bfa','data-pulse-track="dwell" stroke-width="14"')+'<path d="M'+X(q.width)+' 25v55" stroke="#b39bfa" stroke-dasharray="2 3"/>';
 html+=line(0,Math.min(q.width,B),52,'#eea582','stroke-width="7"');
 if(q.valid){
   html+=line(B,q.width-H,52,'#83e2db','data-pulse-track="trigger" stroke-width="7"');
   if(state==='110'){
     const a=B+q.margin*f/100;
     html+='<path d="M'+X(a)+' 53v17" stroke="#f4d782" stroke-dasharray="2 2"/>'+line(a,a+H,73,'#f4d782','data-pulse-track="hold" stroke-width="10"');
   }
 }
 svg.innerHTML=html+'</g>';
 $('pulse-live').textContent='连续宽度 '+fmt(q.width)+' μs，需预留 '+fmt(B+H)+' μs，净余量 '+(Math.abs(q.margin)<.0005?0:q.margin).toFixed(3)+' μs。'+(q.valid?(state==='110'?'青条和黄条已同时显示。':'请在下方选择 110 看黄条。'):'没有青色触发区间，也没有黄条。');
 for(const button of pulseButtons)button.setAttribute('aria-pressed',String(n('angle')===Number(button.dataset.pulseAngle)&&n('m')===.75&&n('f')===20&&B===1.8&&H===1));
}
function preset(angle){for(const [id,,,,,,v] of cfg)$(id).value=id==='angle'?angle:v;draw();}$('pulse-latest').onclick=()=>{
 $('sample-state').value='110';$('sample-fraction').value='100';preset(9);
};
for(const button of pulseButtons)button.onclick=()=>{
 $('sample-state').value='110'; $('sample-fraction').value='50'; preset(Number(button.dataset.pulseAngle));
};
$('edge').onclick=()=>preset(3);$('center').onclick=()=>preset(30);draw();
})();
