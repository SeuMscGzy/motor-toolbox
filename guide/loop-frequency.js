/* Small-signal SISO example. Pure transport delay is in the forward path.
 * No plant-specific recommendation is derived from these curves. */
(function (root) {
  'use strict';
  const fc=400;
  const radians=(hz,us)=>2*Math.PI*hz*us*1e-6;
  function gain(hz,us){
    const x=hz/fc;
    return -10*Math.log10(1+x*x-2*x*Math.sin(radians(hz,us)));
  }
  const phase=(hz,us)=>-90-360*hz*us*1e-6;
  function response(us){
    if(!Number.isFinite(us)||us<0||us>150)throw new RangeError('额外延迟应在 0 到 150 µs 之间');
    // In this range the first −3.00 dB crossing is unique (2 ωc Td < 1).
    let a=0,b=1600;
    for(let i=0;i<42;i++){
      const f=(a+b)/2;
      if(gain(f,us)>-3)a=f;
      else b=f;
    }
    return {band:(a+b)/2,margin:180+phase(fc,us),angle:phase(fc,us)};
  }
  if(typeof module==='object'&&module.exports)module.exports={gain,phase,response};
  const figure=root.document?.querySelector('#loop-comparison');
  if(!figure)return;
  const doc=root.document;
  const svg=figure.querySelector('svg'),delay=figure.querySelector('input'),readout=figure.querySelector('output');
  const a11y=doc.getElementById('loop-freq-description');
  const ink='#133c44',teal='#006d63',warm='#a3491c',slate='#45626b',grid='#dce8e6';
  function el(tag,props,text){
    const node=doc.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(props))node.setAttribute(k,v);
    if(text!==undefined)node.textContent=text;
    svg.append(node);
    return node;
  }
  const line=(x1,y1,x2,y2,stroke=grid,width=1,dash='')=>
    el('line',{x1,y1,x2,y2,stroke,'stroke-width':width,'stroke-dasharray':dash});
  const label=(x,y,t,fill=slate,anchor='middle',size=14,weight=500)=>
    el('text',{x,y,fill,'text-anchor':anchor,'font-size':size,'font-weight':weight},t);
  const fmt=(v,n=0)=>v.toFixed(n).replace('-','−');
  const fx=(origin,f)=>origin+66*Math.log2(f/50);
  const H=f=>fx(59,f),G=f=>fx(477,f);
  const A=db=>77+(2-db)*11.4, P=deg=>77+(-72-deg)*171/108;
  function panel(x,title,values,y,mark){
    label(x(50),26,title,ink,'start',17,660);
    for(const f of [50,100,200,400,800,1600]){
      line(x(f),77,x(f),248);label(x(f),270,f);
    }
    for(const val of values){
      line(x(50),y(val),x(1600),y(val),val===mark?warm:grid,val===mark?1.5:1,val===mark?'4 4':'');
      label(x(50)-10,y(val)+5,fmt(val),val===mark?warm:slate,'end');
    }
    label(x(400)-33,295,'频率 / Hz');
    return label(x(50),57,'',teal,'start',21,680);
  }
  const amp=panel(H,'闭环幅值 / dB',[0,-3,-6,-9,-12],A,-3);
  const pm=panel(G,'环路相位 / °',[-90,-120,-150,-180],P,-180);
  line(429,11,429,275,grid);
  const freqs=Array.from({length:241},(_,i)=>50*2**(i/48));
  function curve(us,x,y,read){
    return freqs.map((f,i)=>(i?'L':'M')+x(f).toFixed(2)+' '+y(read(f,us)).toFixed(2)).join('');
  }
  const trace=(d,ref=false)=>el('path',{d,stroke:ref?'#6e858d':teal,
    'stroke-width':ref?2.1:3,'stroke-linejoin':'round',fill:'none','stroke-dasharray':ref?'6 5':''});
  trace(curve(0,H,A,gain),true);
  trace(curve(0,G,P,phase),true);
  const currentH=trace(''),currentG=trace('');
  const drop=line(0,A(-3),0,248,warm,1.6,'3 4');
  const mark=(x,y)=>el('circle',{cx:x,cy:y,r:5.5,fill:warm,stroke:'white','stroke-width':2});
  const crossing=mark(0,A(-3));
  line(G(fc),77,G(fc),248,warm,1.35,'3 5');
  const span=line(G(fc),0,G(fc),P(-180),warm,2.4);
  line(G(fc)-6,P(-180),G(fc)+6,P(-180),warm,2.4);
  const marginLabel=label(G(fc)+10,193,'',warm,'start',16,650);
  const crossover=mark(G(fc),0);
  function draw(){
    const us=delay.valueAsNumber;
    const {band,margin,angle}=response(us),x=H(band),y=P(angle);
    currentH.setAttribute('d',curve(us,H,A,gain));
    currentG.setAttribute('d',curve(us,G,P,phase));
    for(const k of ['x1','x2'])drop.setAttribute(k,x);
    crossing.setAttribute('cx',x);
    span.setAttribute('y1',y);
    crossover.setAttribute('cy',y);
    marginLabel.setAttribute('y',(y+P(-180))/2+5);
    marginLabel.textContent=fmt(margin,1)+'°';
    amp.textContent='−3 dB 带宽  '+fmt(band)+' Hz';
    pm.textContent='相位裕度  '+fmt(margin,1)+'°';
    readout.value=us+' µs';
    delay.setAttribute('aria-valuetext',us+' 微秒');
    a11y.textContent='延迟 '+us+' 微秒，闭环带宽约 '+fmt(band)+' 赫兹。环路在 400 赫兹交越，'+
      '相位为 '+fmt(angle,1)+' 度，相位裕度为 '+fmt(margin,1)+' 度。';
  }
  delay.addEventListener('input',draw);
  draw();figure.hidden=false;
})(typeof window==='object'?window:globalThis);
