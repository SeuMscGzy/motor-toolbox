(function(root){
  'use strict';
  const fmt=(x,d=1)=>Number((Math.abs(x)<1e-10?0:x).toFixed(d)).toString();
  const tau=360, wrap=x=>((x%tau)+tau)%tau;
  const signed=x=>wrap(x+180)-180;
  function evaluate(rpm,delay,bias,now=1,p=4){
    if(![rpm,delay,bias,now,p].every(Number.isFinite)||delay<0||p<1)throw new RangeError('Invalid teaching parameters');
    const lag=p*6*rpm*delay*1e-6;
    return {lag,now:wrap(now),sample:wrap(now-lag),shown:wrap(now-lag+bias),error:signed(bias-lag)};
  }
  if(typeof module==='object'&&module.exports){module.exports={evaluate};return;}
  const $=name=>root.document.getElementById('pt-'+name),controls=['speed','delay','bias'];
  if(!$('diagram'))return;
  const svg=$('diagram'), live=$('live');
  const x0=52,x1=408;
  function render(){
    const speed=+$('speed').value,delay=+$('delay').value,bias=+$('bias').value;
    const a=evaluate(speed,delay,bias);
    const pos=x1-(x1-x0)*delay/200;
    const center=[229,236], polar=(theta,r)=>[center[0]+Math.sin(theta*Math.PI/180)*r,center[1]-Math.cos(theta*Math.PI/180)*r];
    const [sx,sy]=polar(a.sample,74), [tx,ty]=polar(a.now,89), [dx,dy]=polar(a.shown,60);
    const zoom=[[-a.lag,'#745293'],[a.error,'#9a4f13']].map(([err,col],i)=>{const x=229+err*8,y=394+i*21;return '<line x1="229" x2="'+x+'" y1="'+y+'" y2="'+y+'" stroke="'+col+'" stroke-width="3"/><circle cx="'+x+'" cy="'+y+'" r="4" fill="'+col+'"/>';}).join('');
    const label=(x,y,s,extra='')=>'<text x="'+x+'" y="'+y+'" '+extra+'>'+s+'</text>';
    svg.innerHTML='<title>记录时刻与电角对照。机械转速 '+speed+' rpm；带零偏旧角 '+fmt(a.shown)+' 度。</title>'+
      '<line x1="'+x0+'" y1="55" x2="'+x1+'" y2="55" stroke="#657489" stroke-width="2"/>'+
      '<line x1="'+pos+'" y1="37" x2="'+pos+'" y2="75" stroke="#745293" stroke-width="3"/>'+
      '<circle cx="'+x1+'" cy="55" r="6" fill="#17675e"/>'+
      label(x0,91,'−200 μs')+label(x1,91,'现在', 'text-anchor="end"')+
      label(229,25,'旧样本时刻：−'+delay+' μs','text-anchor="middle"')+
      '<circle cx="229" cy="236" r="92" fill="#eaf3f0" stroke="#849b96"/>'+
      '<path d="M229 144V328 M137 236H321" stroke="#b2c6c0" fill="none"/>'+
      '<path d="M229 236L'+tx+' '+ty+'" stroke="#17675e" stroke-width="5"/>'+
      '<path d="M229 236L'+sx+' '+sy+'" stroke="#745293" stroke-width="3" stroke-dasharray="4 3"/>'+
      '<path d="M229 236L'+dx+' '+dy+'" stroke="#9a4f13" stroke-width="2"/>'+
      '<circle cx="'+dx+'" cy="'+dy+'" r="4.5" fill="#9a4f13"/>'+
      label(229,126,'0° / 360°','text-anchor="middle"')+
      label(19,350,'青：当前角　紫虚线：采样角　橙：带零偏旧角')+
      label(19,380,'电角差放大（°）')+
      '<line x1="229" x2="229" y1="382" y2="426" stroke="#17675e" stroke-width="1.5"/>'+zoom+
      label(229,447,'0','text-anchor="middle"')+label(69,447,'−20','text-anchor="middle"')+label(389,447,'+20','text-anchor="middle"');
    $('delay-value').textContent=delay+' μs';
    $('bias-value').textContent=(bias>0?'+':'')+bias+'° 电角';
    live.textContent='当前 '+fmt(a.now)+'° ｜ 理想旧样本 '+fmt(a.sample)+'° ｜ 带偏置读数 '+fmt(a.shown)+'° ｜ 有符号误差 '+(a.error>0?'+':'')+fmt(a.error)+'°。';
    $('derivative').textContent='这时电角速度为 '+fmt(24*speed,0)+' °/s。延迟项（旧值减当前）为 '+fmt(-a.lag)+'°，再加电气零偏 '+fmt(bias)+'°。';
  }
  for(const id of controls)$(id).addEventListener('input',render);
  for(const b of root.document.querySelectorAll('[data-pt-speed]'))b.addEventListener('click',()=>{
    $('speed').value=b.dataset.ptSpeed;$('delay').value='100';$('bias').value='2';render();
  });
  render();
})(globalThis);
