/* One timebase for the mechanism, waveform and selected Fourier component. */
(function(){
  'use strict';
  const lab=document.getElementById('harmonic-lab');
  if(!lab) return;
  const api=window.MotorHarmonicLab;
  const {tau,modes,at,sign,shift,carrier}=api,{PI,sin,cos,abs}=Math;
  const el=id=>document.getElementById('hx-'+id);
  const board=el('board'), scene=el('scene'),bins=el('bins'),range=el('level'),cursor=el('cursor');
  const mint='#76e7c7',gold='#ffca7b',blue='#98ceff',coral='#ff998b',white='#ecfafc',
    soft='#b6cfd8',grid='#345663',base='#0d2a38';
  const X=494,W=594, floor=1e-9;
  const fmt=(x,p=3)=>Number(x.toFixed(p)).toString().replace('-','−');
  const fixed=(x,p=3)=>(abs(x)<.5*10**-p?0:x).toFixed(p).replace('-','−');
  const signed=(x,p=3)=>(x>=.5*10**-p?'+':'')+fixed(x,p);
  const hz=f=>f>=10000?fmt(f/1000)+' kHz':f+' Hz';
  const ord=h=>h?h+' 次':'直流';
  const clamp=n=>Math.max(0,Math.min(1,n));
  const put=(id,value)=>{const node=el(id);if(node.textContent!==value)node.textContent=value;};
  // All SVG content comes from the model and fixed drawing labels.
  const txt=(x,y,s,c=soft,size=16,anchor='middle',id='',bold=500)=>
    '<text '+(id?'id="hx-'+id+'" ':'')+'x="'+x+'" y="'+y+'" fill="'+c+'" text-anchor="'+anchor+'" font-size="'+size+'" font-weight="'+bold+'">'+s+'</text>';
  const line=(d,c=grid,w=1,opts='')=>'<path d="'+d+'" stroke="'+c+'" stroke-width="'+w+'" fill="none" stroke-linejoin="round" stroke-linecap="round" '+opts+'/>';
  const dash='stroke-dasharray="5 5"';
  const dot=(x,y,r,c,opts='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" '+opts+'/>';
  const box=(x,y,w,h,c,extra='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" '+extra+'/>';
  const group=(id,content,extra='')=>'<g id="hx-'+id+'" '+extra+'>'+content+'</g>';
  const move=(id,x,y)=>el(id).setAttribute('transform','translate('+x+' '+y+')');
  const spin=(id,t,cx,cy)=>el(id).setAttribute('transform','rotate('+t+' '+cx+' '+cy+')');
  const arrow=(x1,y1,x2,y2,c,width=3)=>{
    const a=Math.atan2(y2-y1,x2-x1),u=cos(a),v=sin(a);
    return line('M'+x1+' '+y1+'L'+x2+' '+y2,c,width)+
      line('M'+(x2-9*u+4*v)+' '+(y2-9*v-4*u)+'L'+x2+' '+y2+'L'+(x2-9*u-4*v)+' '+(y2-9*v+4*u),c,width);
  };
  const curve=(steps,point)=>{
    let d='';
    for(let i=0;i<=steps;i++){
      const [x,y]=point(i/steps);
      d+=(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2);
    }
    return d;
  };
  const head=s=>txt(26,32,s,white,18,'start','source-title',620);
  const note=(id,y,c=white,size=16)=>txt(170,y,'',c,size,'middle',id,550);
  const ring=(x,y,r,c,w=1)=>dot(x,y,r,'none','stroke="'+c+'" stroke-width="'+w+'"');
  let model,h,selected,progress=.125,playing=false,inside=true,raf=0,last=0,drag=null,combine=false;
  // Separate, fixed ranges for the measured trace and bars; one bar scale per observation.
  const scales={dead:{pole:[4,5],phase:[5.5,5],dq:[3,1.8],rl:[.8,.4],currentD:[.8,.6]},
    magnet:{emf:[11,13],line:[22,23],torque:[.5,.32]},pitch:{coil:[11,13]},iron:{excite:[16,15]},
    sensor:{error:[1.2,.8],reading:[12,10]},pwm:{pole:[24,32],envelope:[32,32],line:[48,14]}};
  let topLimit,bandLimit;
  function bandScale(m){
    const {cause,view}=m;
    const j=h||1;
    let max;
    if(m.envelope)max=h===0?32:h===2?16:h===4?1:.03;
    else if(m.pwm)max=abs(h-m.n)===4?1.8:h===m.n?32:14;
    else if(cause==='magnet'||cause==='pitch')max=view==='torque'?.32*6/j:(view==='line'?23:13)/j;
    else if(cause==='dead')max=view==='dq'?10.2/j:view==='currentD'?21.6/(j*j):view==='rl'?10/(j*j):5/j;
    else if(cause==='iron')max=h===1?15:1.5;
    else max=h===1?10:h===0?.8:1.6/(j*j-1);
    // Keep the same scale through a zero crossing and phase reversal.
    if(!Number.isFinite(max))return topLimit;
    const req=Math.max(max,selected.amp),pow=10**Math.floor(Math.log10(req));
    return Math.ceil(req/pow*2)/2*pow;
  }
  function diagram(){
    const {cause,view}=model;
    if(cause==='dead'){
      if(view==='dq'||view==='currentD')return rotations();
      if(view==='rl')return impedance();
      return bridge();
    }
    if(cause==='magnet'||cause==='pitch')return rotor();
    if(model.envelope)return pulseWidth();
    if(cause==='pwm')return comparator();
    return transfer();
  }
  function bridge(){
    const leg=y=>line('M103 '+y+'v19m0 42v19m0 -19l-16 -35',soft,2.5)+
      dot(103,y+19,3,soft)+dot(103,y+61,3,soft)+
      line('M103 '+y+'h57v80h-57',soft,2)+
      '<path d="M149 '+(y+51)+'l11 -20 11 20Z" fill="'+base+'" stroke="'+soft+'" stroke-width="2"/>'+
      line('M148 '+(y+30)+'h24',soft,2.5);
    const route=(dir,d,tri,tip)=>{
      const c=dir===1?mint:coral;
      return group(dir===1?'lower':'upper',line(d,c,8,'opacity=".13"')+
        line(d,c,3.3)+line(d,white,3.2,'stroke-dasharray="2 15" id="hx-flow'+dir+'"')+
        '<path d="'+tri+'" fill="'+c+'"/>'+tip);
    };
    return head('换向时的续流路径')+line('M65 65H202M65 225H202',soft,2.3)+leg(65)+leg(145)+
      line('M160 145H216M265 145H294',soft,2.4)+
      line('M216 145q6 -20 12 0t12 0t12 0t12 0',soft,2.4)+
      txt(58,71,'48 V',soft,15,'end')+txt(58,231,'0 V',soft,15,'end')+
      txt(69,110,'关',soft,15)+txt(69,190,'关',soft,15)+txt(187,111,'Dₕ',soft,16)+txt(187,193,'Dₗ',soft,16)+
      txt(183,134,'A',white,16)+txt(255,115,'绕组',white,16)+
      route(1,'M105 225H160V145H216q6 -20 12 0t12 0t12 0t12 0H295','M150 196l10 -20 10 20Z',arrow(270,145,296,145,mint))+
      route(-1,'M295 145H264q-6 20 -12 0t-12 0t-12 0t-12 0H160V65H103','M150 116l10 -20 10 20Z',arrow(144,65,103,65,coral))+
      dot(160,145,4,white)+note('state',261,white,17)+note('instant',292,mint,17)+note('coeff',325,gold,16);
  }
  function bridgeStep(x){
    const s=sign(sin(x)),on=model.level>0;
    for(const d of [1,-1]){
      const active=s===d && on;
      el(d===1?'lower':'upper').setAttribute('opacity',active?1:0);
      if(active)el('flow'+d).setAttribute('stroke-dashoffset',-(progress*680)%17);
    }
    put('state',!on?'等效误差为零':!s?'电流过零 · 方向切换':s>0?'正电流 · 下管二极管续流':'负电流 · 上管二极管续流');
    put('instant','A 极点平均误差  '+signed(-s*api.bus*model.level/api.period,2)+' V');
    put('coeff',model.view==='phase'?'三相平均已扣除 · 零序消失':'高电平'+(!on||!s?'无净偏差':(s>0?'缩短 ':'延长 ')+fmt(model.level)+' µs'));
  }
  function rotations(){
    const k=h===12?12:6;
    const {neg,pos}=model.pair(k),r1=88,r2=neg.amp?r1*pos.amp/neg.amp:0;
    return head('同步坐标系中的相反旋向')+
      ring(170,147,r1,grid)+ring(170,147,r2,grid)+
      arrow(53,147,286,147,soft,1.3)+arrow(170,245,170,47,soft,1.3)+txt(299,153,'d')+txt(187,57,'q')+
      txt(81,79,'−'+k+' 次',blue,16)+txt(263,79,'+'+k+' 次',coral,16)+
      group('arrows',group('neg',arrow(170,147,170+r1,147,blue,3.4))+
        group('pos',arrow(170,147,170+r2,147,coral,3.4))+
        line('M0 0',blue,1.6,dash+' id="hx-dropneg"')+line('M0 0',coral,1.6,dash+' id="hx-droppos"'))+
      dot(170,147,3.2,white)+txt(170,267,(k-1)+' 次负序     ＋     '+(k+1)+' 次正序',white,17)+
      note('instant',296,mint,17)+note('coeff',325,gold);
  }
  function rotationStep(x){
    const k=h===12?12:6,{neg,pos,d}=model.pair(k);
    for(const [id,v,dir] of [['neg',neg,-1],['pos',pos,1]]){
      const angle=dir*(k*x-Math.atan2(v.b,v.a)),r=neg.amp?88*v.amp/neg.amp:0;
      spin(id,-angle*360/tau,170,147);
      el('drop'+id).setAttribute('d','M'+(170+r*cos(angle))+' '+(147-r*sin(angle))+'V147');
    }
    el('arrows').setAttribute('opacity',model.level?1:0);
    put('instant','两矢量 d 轴投影和  '+signed(at(d,x))+' '+model.unit);
    put('coeff','d 轴 '+k+' 次峰值  '+fixed(d.amp)+' '+model.unit);
  }
  function impedance(){
    const j=[5,7,11,13].includes(h)?h:5;
    return head(j+' 次电流滞后于电压')+
      ring(170,147,88,grid)+line('M61 147H279M170 48V245',grid,1.4)+
      group('arrows',group('volts',arrow(170,147,260,147,blue))+
        group('amps',arrow(170,147,249,147,gold))+
        '<path id="hx-angle" fill="'+gold+'" fill-opacity=".17"/>')+
      txt(99,267,'电压相位',blue,16)+txt(241,267,'电流相位',gold,16)+
      note('instant',296,white)+note('coeff',325,gold);
  }
  function impedanceStep(x){
    const j=[5,7,11,13].includes(h)?h:5;
    const phase=j*x+PI/2,lag=Math.atan2(tau*j*model.fe*api.L,api.R);
    spin('volts',-phase*360/tau,170,147);spin('amps',(lag-phase)*360/tau,170,147);
    el('arrows').setAttribute('opacity',model.level?1:0);
    el('angle').setAttribute('d','M170 147L'+(170+45*cos(phase))+' '+(147-45*sin(phase))+
      'A45 45 0 0 1 '+(170+45*cos(phase-lag))+' '+(147-45*sin(phase-lag))+'Z');
    put('instant','阻抗模 '+fixed(model.div(j))+' Ω  ·  滞后 '+fixed(lag*360/tau,1)+'°');
    put('coeff',fixed(abs(model.delta(j)))+' V  →  '+fixed(model.coefficient(j).amp)+' A');
  }
  function rotor(){
    const arc=model.arc*PI/4,short=model.cause==='pitch';
    function atAngle(t,r){return (170+r*sin(t))+' '+(154-r*cos(t));}
    let poles='';
    for(let j=0;j<8;j++){
      const mid=j*PI/4,c=j%2?coral:mint,l=mid-arc/2,r=mid+arc/2;
      poles+='<path d="M'+atAngle(l,88)+'A88 88 0 0 1 '+atAngle(r,88)+'L'+atAngle(r,58)+
        'A58 58 0 0 0 '+atAngle(l,58)+'Z" fill="'+c+'" stroke="'+base+'" stroke-width="1.2"/>'+
        txt(170+73*sin(mid),159-73*cos(mid),j%2?'S':'N',base,16,'middle','',700);
    }
    const side=model.shortfall/(2*api.pairs),opposite=PI/4-side;
    const ax=170+101*sin(side),ay=154-101*cos(side),bx=170+101*sin(opposite),by=154-101*cos(opposite);
    const c1=short?blue:gold;
    // A spatial order h has p*h cycles around the mechanical circumference.
    // The inner ring shows normalized shape; only the bars encode amplitude.
    if(!short&&model.view!=='torque'&&model.emf(h)){
      poles+=line(curve(720,t=>{
        const r=46+5*Math.sign(model.emf(h))*cos(h*api.pairs*tau*t);
        return [170+r*sin(tau*t),154-r*cos(tau*t)];
      }),gold,1.6,'id="hx-space-wave"');
    }
    const center=short?line('M119 154H221',soft,1.1)+dot(170,154,3,white)+
      (model.emf(h)?group('sideA',arrow(170,154,215,154,c1,4.5))+
        group('sideB',arrow(170,154,215,154,gold,2.4)):''):
      txt(170,149,'机械角',soft,14)+txt(170,171,'',white,17,'middle','theta',620);
    return head(short?'线圈两边的分量相加':'磁极扫过整距线圈')+ring(170,154,101,grid,10)+ring(170,154,89,soft,1.1)+
      group('rotor',poles+line('M170 97V102',mint,2.8)+ring(170,154,54,grid,1.5))+
      line('M'+ax+' '+ay+'A101 101 0 0 1 '+bx+' '+by,gold,3.5)+
      dot(ax,ay,8,c1)+dot(ax,ay,3,base)+dot(bx,by,8,gold)+
      line('M'+(bx-3.5)+' '+(by-3.5)+'l7 7m0 -7l-7 7',base,2)+
      txt(ax-21,ay,'A',c1,17)+txt(bx+19,by-5,'A′',gold,17)+center+
      note('state',277,mint,16)+note('instant',302,white)+note('coeff',327,gold);
  }
  function rotorStep(x){
    spin('rotor',-x*360/tau/api.pairs,170,154);
    if(model.cause==='pitch'){
      if(model.emf(h)){
        const phi=sign(model.emf(h))<0?180:0;
        spin('sideA',-h*(x+model.shortfall/2)*360/tau+phi,170,154);
        spin('sideB',-h*(x-model.shortfall/2)*360/tau+phi,170,154);
      }
      put('state','极弧 90%   ·   短距角 '+(180-model.level)+'°');
      put('instant',model.emf(h)?ord(h)+'两边相位差 '+h*(180-model.level)+'°':'整距时该分量已为零');
      put('coeff',model.emf(h)?'短距系数  '+signed(model.pitchFactor(h)):'无该阶反电势');
      return;
    }
    put('theta',fixed(x*360/tau/api.pairs,1)+'°');
    const b=api.flux(x,model.level/100);
    put('state',(abs(b)===.5?'磁极边界':!b?'极间空隙':b>0?'N 极经过 A 边':'S 极经过 A 边')+
      '  ·  '+signed(.8*b,1)+' T');
    put('instant','A 相反电势   '+signed(model.E*b)+' V');
    if(model.view==='torque'){
      const j=h===12?12:6;
      put('coeff','E'+(j-1)+' + E'+(j+1)+' = '+signed(model.emf(j-1)+model.emf(j+1))+' V');
    }else put('coeff','A 相 '+ord(h)+'余弦系数  '+signed(model.emf(h))+' V');
  }
  function transfer(){
    const iron=model.cause==='iron';
    const yp=u=>157-89*(iron?(u+model.level*u**3)/1.6:(u+model.level*abs(u)/100)/1.2);
    return head(iron?'磁通相同，需要的电流更大':'正、负半周的增益不同')+
      arrow(51,157,294,157,soft,1.4)+arrow(170,254,170,55,soft,1.4)+
      txt(36,71,iron?'励磁电流 / A':'读数 / A',soft,15,'start')+
      txt(313,181,iron?'磁通比 x':'真值 / A',soft,15,'end')+
      line('M58 '+(157+89/(iron?1.6:1.2))+'L282 '+(157-89/(iron?1.6:1.2)),blue,2.2,dash)+
      line(curve(140,t=>[58+224*t,yp(2*t-1)]),mint,3.6)+
      line('M0 0',soft,1.5,dash+' id="hx-toinput"')+
      line('M0 0',gold,4,'id="hx-gap"')+group('ideal',dot(0,0,4,blue))+
      group('actual',dot(0,0,10,mint,'opacity=".23"')+dot(0,0,5,mint,'stroke="'+base+'" stroke-width="1.4"'))+
      line('M52 268h28',blue,2.3,dash)+txt(87,273,iron?'线性关系':'理想读数',blue,15,'start')+
      line('M181 268h28',mint,3)+txt(216,273,iron?'饱和模型':'实际读数',mint,15,'start')+
      note('instant',301,white)+note('coeff',327,gold);
  }
  function transferStep(x){
    const iron=model.cause==='iron',u=sin(x),ideal=10*u;
    const diff=iron?10*model.level*u**3:model.level*abs(u)/10;
    const cx=170+112*u,ys=89/(iron?16:12),ya=157-ideal*ys,yb=ya-diff*ys;
    move('ideal',cx,ya);move('actual',cx,yb);
    el('toinput').setAttribute('d','M'+cx+' 157V'+yb);
    el('gap').setAttribute('d','M'+cx+' '+ya+'V'+yb);
    put('instant',(iron?'磁通比 '+signed(u,2):'真值 '+signed(ideal,2)+' A')+'  ·  '+(iron?'电流 ':'读数 ')+signed(ideal+diff,2)+' A');
    put('coeff',(iron?'三次方项贡献  ':'正负增益导致的误差  ')+signed(diff)+' A');
  }
  function pulseWidth(){
    return head('脉宽互补，载波幅值相同')+
      txt(36,65,'当前电角度',white,16,'start')+
      txt(36,162,'半个电周期后',white,16,'start')+
      txt(303,65,'',mint,16,'end','widthA')+txt(303,162,'',blue,16,'end','widthB')+
      line('M36 76V132M303 76V132M36 173V229M303 173V229M169.5 75V230',grid,1.5,dash)+
      line('M0 0',mint,3,'id="hx-pulseA"')+line('M0 0',blue,3,'id="hx-pulseB"')+
      line('M36 247H303',soft,1.2)+line('M36 243v8M303 243v8',soft,1.3)+
      txt(170,268,'一个开关周期 50 µs',soft,15)+note('instant',297,white)+note('coeff',326,gold);
  }
  function widthStep(x){
    for(const [id,d,y] of [['A',model.duty(x),127],['B',model.duty(x+PI),224]]){
      const half=133.5*d;
      el('pulse'+id).setAttribute('d',d<floor?'M36 '+y+'H303':
        'M36 '+y+'H'+(169.5-half)+'v-46H'+(169.5+half)+'v46H303');
      put('width'+id,fixed(d*100,1)+'%');
    }
    put('instant','两种脉宽的载波峰值相同');
    put('coeff','第一载波包络   '+fixed(model.sample(x))+' V');
  }
  function comparator(){
    const {n,from}=model;
    const t=j=>from+2*tau*j/n;
    return head('比较参考波与三角载波')+
      line('M39 128H301',grid,1.35)+
      line(curve(128,j=>[39+262*j,128-66*carrier(t(j),n)]),blue,2.2)+
      line('M0 0',mint,2.8,'id="hx-referenceA"')+line('M0 0',coral,2.6,'id="hx-referenceB"')+
      txt(25,68,'1',soft,15)+txt(25,134,'0',soft,15)+txt(25,200,'−1',soft,15)+
      group('probe',line('M0 53V201',white,1.5,dash))+
      group('refA',dot(0,0,4.2,mint))+group('refB',dot(0,0,4.2,coral))+group('tri',dot(0,0,4.2,blue))+
      txt(79,228,'A 相参考',mint,16)+txt(171,228,'B 相参考',coral,16)+txt(265,228,'载波',blue,16)+
      note('state',261,white,16)+note('instant',291,mint)+note('coeff',323,gold);
  }
  function comparatorStep(x){
    const {n,level}=model,a=level*sin(x),b=level*sin(x-shift),c=carrier(x,n);
    const left=39+262*(progress===1?1:progress*3%1);
    // Reuse two carrier periods at a time, keeping the comparison exact as the cursor moves.
    const pair=Math.min(2,Math.floor(progress*3));
    if(el('probe').dataset.pair!==String(pair)){
      updateReferences(pair);
      el('probe').dataset.pair=pair;
    }
    move('probe',left,0);move('tri',left,128-66*c);move('refA',left,128-66*a);move('refB',left,128-66*b);
    const state=r=>sign(r-c)>0?'高':sign(r-c)<0?'低':'切换';
    put('state','局部第 '+(2*pair+1)+'、'+(2*pair+2)+' 个开关周期');
    put('instant','A 极点 '+state(a)+'电平   ·   B 极点 '+state(b)+'电平');
    put('coeff','载波 20 kHz  ·  电频 '+model.fe+' Hz');
  }
  function updateReferences(pair){
    for(const [name,phi] of [['A',0],['B',-shift]]){
      el('reference'+name).setAttribute('d',curve(112,j=>[39+262*j,
        128-66*model.level*sin(model.cycle((pair+j)/3)+phi)]));
    }
  }
  function sourceStep(x){
    if(model.cause==='dead'){
      if(model.view==='dq'||model.view==='currentD')rotationStep(x);
      else if(model.view==='rl')impedanceStep(x);
      else bridgeStep(x);
    }else if(model.cause==='magnet'||model.cause==='pitch')rotorStep(x);
    else if(model.envelope)widthStep(x);
    else if(model.pwm)comparatorStep(x);
    else transferStep(x);
  }
  // Include both sides of real discontinuities. Uniform samples alone miss
  // the narrow pulses near M=1, or draw a fictitious ramp at a pole edge.
  function wavePath(){
    const {cause,view,edges,level,span,from}=model;
    let jumps=[];
    if(model.pwm)jumps=edges.map(x=>(x-from)/span);
    if(cause==='magnet'){
      for(const phase of [0,1/3,-1/3])for(const dir of [-1,1])for(const k of [0,.5])
        jumps.push((1+k+phase+dir*level/400)%1);
    }else if(cause==='pitch'){
      for(const side of [-1,1])for(const dir of [-1,1])for(const k of [0,.5])
        jumps.push((1+k+side*model.shortfall/(2*tau)+dir*model.arc/4)%1);
    }else if(cause==='dead'&&view!=='rl')jumps=[0,1/6,2/6,.5,4/6,5/6,1];
    const ts=Array.from({length:1025},(_,j)=>j/1024);
    for(const x of jumps)if(x>=0&&x<=1)ts.push(clamp(x-1e-8),clamp(x+1e-8));
    ts.sort((a,b)=>a-b);
    return curve(ts.length-1,t=>{
      const j=ts[Math.round(t*(ts.length-1))];
      return [X+j*W,101-47*model.sample(model.cycle(j))/topLimit];
    });
  }
  // y = a cos(hθ) + b sin(hθ). Rotate (b,a) in the mathematical plane
  // and flip only the SVG ordinate. This is one scalar Fourier component,
  // not a spatial motor vector; PWM views start at a nonzero electrical angle.
  const ox=388,oy=265;
  function projection(){
    const radius=37*selected.amp/bandLimit;
    let art=line('M348 265H428 M388 225V305',grid,1.2)+dot(ox,oy,2.4,soft);
    if(selected.amp){
      if(h)art+=ring(ox,oy,radius,'#9b8663',1.25);
      art+=line('M388 265',gold,2.5,'id="hx-radius"')+
        line('M388 265',gold,1.25,'id="hx-project" stroke-dasharray="4 4" opacity=".72"')+
        group('tip',dot(0,0,8,gold,'opacity=".15"')+dot(0,0,4,gold));
    }
    return group('projection',art+txt(ox,331,'',gold,14,'middle','turns'));
  }
  function updateProjection(angle,pixel,part){
    if(!selected.amp){put('turns','幅值为零');return;}
    const x=ox+(selected.b*cos(h*angle)-selected.a*sin(h*angle))*37/bandLimit;
    const y=oy-37*part/bandLimit;
    el('radius').setAttribute('d','M388 265L'+x+' '+y);
    // Break the guide at the tick labels.
    el('project').setAttribute('d','M'+x+' '+y+'H429 M'+X+' '+y+'H'+pixel);
    move('tip',x,y);
    put('turns',h?fixed(h*model.span*progress/tau,2)+' 圈':'直流');
    if(h){
      const span=model.pwm?6:h;
      move('cycle',X+W*Math.min(span-1,Math.floor(span*progress))/span,0);
      el('trail').setAttribute('width',pixel-X);
    }
  }
  function traces(){
    const {pwm,unit,name}=model;
    let g=line('M339 16V333',grid,1.5);
    const n=pwm?6:4,cycles=pwm?6:h;
    g+=projection();
    if(selected.amp && cycles){
      g+=group('cycle',box(0,207,W/cycles,97,gold,'opacity=".072"'));
      for(let j=0;j<cycles;j++){
        const left=X+W*j/cycles,width=W/cycles;
        g+=box(left,207,width,97,gold,'opacity="'+(j%2?.022:.071)+'"')+
          line('M'+left+' 207V304',gold,.95,'opacity=".29"')+
          txt(left+width*.5,222,pwm?'T'+(j+1):j+1,gold,14);
      }
    }
    for(let i=0;i<=n;i++){
      const xx=X+W*i/n;
      g+=line('M'+xx+' 49V153M'+xx+' 226V305',grid,1,dash)+
        txt(xx,331,pwm?i*50+(i===n?' µs':''):i*90+'°',soft,15);
    }
    for(const [y,r,limit] of [[101,47,topLimit],[265,37,bandLimit]]){
      g+=line('M'+X+' '+(y-r)+'h'+W+' M'+X+' '+(y+r)+'h'+W,grid,1.1)+
        line('M'+X+' '+y+'h'+W,'#5b7880',1.3);
      for(const d of [-1,0,1])g+=txt(X-12,y-d*r+5,fmt(d*limit,4),soft,15,'end');
    }
    const band=curve(840,t=>[X+W*t,265-37*at(selected,model.cycle(t))/bandLimit]);
    if(selected.amp&&h)g+='<defs><clipPath id="hx-elapsed">'+box(X,224,0,84,'#fff','id="hx-trail"')+'</clipPath></defs>';
    if(combine){
      const d=curve(840,t=>[X+W*t,101-47*model.partial(h,model.cycle(t))/topLimit]);
      g+=line(d,'#d9bcff',2.45,'id="hx-sum" stroke-dasharray="7 4"')+
        group('combined',dot(0,0,4.4,'#d9bcff','stroke="'+base+'" stroke-width="1.5"'));
    }
    g+=txt(367,32,name+' / '+unit,mint,18,'start','observed',620)+
      txt(X+W,32,'',white,16,'end','sample')+
      txt(367,189,ord(h)+'分量 / '+unit,gold,18,'start','selected',620)+
      txt(X+W,189,'',gold,16,'end','value-at')+
      line(wavePath(),mint,2.75)+line(band,gold,2.15,selected.amp&&h?'opacity=".64"':dash)+
      (selected.amp&&h?line(band,gold,2.95,'clip-path="url(#hx-elapsed)"'):'')+
      group('sweep',line('M0 46V155M0 206V305',white,1.6,'opacity=".68"')+
        '<path d="M-5 41h10L0 49Z" fill="'+white+'"/>')+
      group('up',dot(0,0,9,mint,'opacity=".19"')+dot(0,0,5,mint,'stroke="'+base+'" stroke-width="1.5"'))+
      group('down',dot(0,0,9,gold,'opacity=".19"')+dot(0,0,5,gold,'stroke="'+base+'" stroke-width="1.5"'));
    if(!selected.amp) g+=txt(X+W/2,247,model.view==='rl'&&![5,7,11,13].includes(h)?
      '本阶未计入四项模型':'在当前条件下，这一项为零',gold,16);
    else if(!h)g+=txt(X+W/2,296,'直流分量在一个电周期内保持不变',soft,15);
    return g;
  }
  function paint(){
    const angle=model.cycle(progress),value=model.sample(angle),part=at(selected,angle),x=X+progress*W;
    move('sweep',x,0);move('up',x,101-47*value/topLimit);move('down',x,265-37*part/bandLimit);
    if(combine){
      const total=model.partial(h,angle);
      move('combined',x,101-47*total/topLimit);
      el('sample').setAttribute('fill','#dec6ff');
      put('sample',(h?'合成至 '+h+' 次':'仅直流')+'   '+signed(total)+' '+model.unit+'    ·    原波形 '+signed(value)+' '+model.unit);
    }else put('sample',(model.pwm?'局部 6 个载波周期':'一个电周期')+'   ·   '+signed(value)+' '+model.unit);
    put('value-at',(model.pwm?'载波局部':!h?'平均值':h+' 周 / 电周期')+'   ·   '+signed(part)+' '+model.unit);
    const time=model.pwm?fixed(progress*300,1)+' µs':fixed(progress*1000/model.fe,2)+' ms';
    put('stamp','θ = '+fixed(angle*360/tau,1)+'°   ·   '+(model.pwm?'局部 ':'')+time);
    cursor.value=Math.round(progress*1000);
    cursor.setAttribute('aria-valuetext',el('stamp').textContent);
    updateProjection(angle,x,part);
    sourceStep(angle);
  }
  function frequency(m,j){
    if(!m.pwm)return hz(j*m.fe);
    const k=j-m.n;
    return hz(j*m.fe)+'（载波'+(k===0?'中心':(k<0?' − ':' + ')+hz(abs(k)*m.fe))+'）';
  }
  const ampLabel=v=>v===0?'0':v<.0005?'＜0.001':fixed(v);
  function spectrum(){
    const {unit,view,fe}=model;
    const full=scales[model.cause][view][1];
    if(bins.children.length!==model.bins.length){
      bins.replaceChildren(...model.bins.map(()=>{
        const b=document.createElement('button');
        b.type='button';
        b.innerHTML='<span></span><b aria-hidden="true"></b><small></small>';
        return b;
      }));
      bins.style.setProperty('--count',model.bins.length);
    }
    model.bins.forEach((v,i)=>{
      const button=bins.children[i],on=v.h===h;
      const omit=view==='rl'&&![5,7,11,13].includes(v.h);
      const value=omit?'—':ampLabel(v.amp);
      button.dataset.order=v.h;
      button.dataset.zero=!v.amp;
      button.tabIndex=on?0:-1;
      button.setAttribute('aria-pressed',on);
      button.title=ord(v.h)+' · '+hz(v.h*fe)+' · '+(omit?'未计入四项模型':value+' '+unit);
      button.setAttribute('aria-label',button.title);
      button.style.setProperty('--amount',Math.min(100,100*v.amp/full)+'%');
      button.firstElementChild.textContent=value;
      button.lastElementChild.textContent=ord(v.h);
    });
    put('scale',(model.pwm?'第一载波组':model.envelope?'包络谱':'各阶峰值')+' / '+unit);
    const orderNote=model.pwm?'':(h?' · 机械 '+h*api.pairs+' 阶':'');
    put('readout',ord(h)+' · '+frequency(model,h)+orderNote+' · '+
      (view==='rl'&&![5,7,11,13].includes(h)?'未计入':ampLabel(selected.amp)+' '+unit));
  }
  function explain(){
    const {cause,view,level,delta,emf,n,fe}=model;
    const say=(title,reason)=>{put('find',title);put('reason',reason);};
    if(combine){
      const terms=model.bins.filter(v=>v.h<=h&&v.amp).map(v=>v.h?v.h:'直流');
      const names=terms.length?'紫色虚线叠加了 '+terms.join('、')+(Number(terms.at(-1))?' 次':'')+'。':'截至所选阶次，已计入的分量全为零。';
      const hint=view==='currentD'?'本例只对相电流中的五、七、十一和十三次做坐标变换。加入十二次后，两条曲线重合。':
        view==='rl'?'这里只叠加算例列出的四项，破折号表示未计入。':
        !selected.amp?'所选阶次为零，和前一阶相比，合成波形保持不变。':
        model.envelope?'包络的平均值决定载波中心峰值。加入二次后，紫线就能描出每周期两次的起伏。':
        cause==='iron'?'加到三次，紫线就与青线重合。三次方模型中没有更高次。':
        cause==='sensor'?'比较二次和四次。每加一项，合成波形在电流过零处就更接近原来的折角。':
        '从低阶逐项往上加。高次让跳变更陡，边缘仍会有局部过冲，这就是吉布斯现象。';
      return say(h?'合成到 '+h+' 次':'平均值',names+hint);
    }
    if(cause==='dead'){
      if(level===0)return say('平均误差已消除','这里把等效伏秒误差设为零，所有由它激起的分量一同消失。实机仍须保留门极互锁时间。');
      if(view==='currentD'){
        if(h!==6&&h!==12)return say('只观察电流纹波','相电流中仅计入五、七、十一和十三次，变换后 d 轴只剩六次和十二次。左图以六次为例。');
        const {neg,pos,d,q}=model.pair(h);
        return say('同一组电流换到同步坐标系',hz(neg.h*fe)+' 和 '+hz(pos.h*fe)+' 两项都移到 '+hz(h*fe)+'。计入各自的相位滞后后，d 轴峰值 '+fixed(d.amp)+' A，q 轴峰值 '+fixed(q.amp)+' A。改变转速，看谱峰怎样移动。');
      }
      if(view==='dq'){
        const k=h===12?12:6;
        if(h!==k)return say('跟着基波一起转','基波在同步坐标系里静止。本例的基波误差沿 q 轴，d 轴只剩下 6 的整数倍。点 6 次或 12 次，比较两支矢量的投影。');
        return say('两支矢量的水平投影同相','坐标轴转过一圈，'+(k-1)+' 次负序相对它反转 '+k+' 圈，'+(k+1)+' 次正序正转 '+k+' 圈。d 轴相加得 '+
          fixed(abs(delta(k-1)))+' + '+fixed(abs(delta(k+1)))+' ≈ '+fixed(selected.amp)+' V，q 轴相减后只剩 '+fixed(abs(delta(k-1)-delta(k+1)))+' V。');
      }
      if(view==='rl'){
        if(![5,7,11,13].includes(h))return say('只合成四项响应','“—”表示未计入。点 5、7、11 或 13 次，比较同一相绕组对不同频率的衰减。左图以五次示意，箭头只表示相位。');
        return say('频率越高，感抗越大','取 R = 0.24 Ω、L = 1 mH。'+hz(h*fe)+' 的电压峰值 '+fixed(abs(delta(h)))+' V 除以 '+fixed(model.div(h))+' Ω，得到 '+fixed(selected.amp)+' A。把转速调低，观察同一阶电流如何增大。箭头只表示相位。');
      }
      if(!h||h%2===0)return say('前后半周恰好反号','把后半周平移到前半周相加，误差完全抵消，因此直流和偶次项都为零。切到“采样不对称”，看正负半周残差同号时的变化。');
      if(h%3===0)return say('三相的这一项同时升降','B 相相对 A 相的相移为 '+h+' × 120° = '+(h*120)+'°，恰好是 '+(h/3)+' 圈。'+
        (view==='pole'?'保留这个阶次，切到绕组相电压，观察三相平均值被扣除后的结果。':'在悬浮中性点的对称星形接法中，扣除三相共同的 '+fixed(abs(delta(h)))+' V 后，这一项消失。'));
      const seq=h%6===5?'负序':'正序',j=h%6===5?h+1:h-1;
      return say('换向误差形成方波','一周期内误差为 ±'+fmt(api.bus*level/api.period,3)+' V。把方波投影到 '+ord(h)+'正弦上，系数为 '+signed(delta(h))+' V。'+
        (h===1?'负号表示它与本例的电流基波反相。':'这是'+seq+'分量，切到同步 d 轴，观察它与 '+(h===j+1?j-1:j+1)+' 次怎样合成 '+j+' 次。'));
    }
    if(cause==='magnet'){
      if(view==='torque'){
        const k=h===12?12:6;
        if(h!==k)return say('三相功率相加后','平均值已扣除。三相同相的六次及其倍数才能相加，其余项抵消。点 6 次，观察极弧系数为 90% 和 80% 时转矩如何变化。');
        return say('反电势与基波电流相乘','三相相加后，'+(k-1)+' 次和 '+(k+1)+' 次共同产生 '+k+' 次脉动。两项反电势系数分别为 '+signed(emf(k-1))+' V、'+signed(emf(k+1))+' V。两项异号时会相互抵消一部分。');
      }
      if(!h||h%2===0)return say('一对磁极的形状对称','N、S 极的宽度相同、磁密相反。整距线圈的电压平移半周期后反号，因此直流和偶次均为零。');
      if(view==='line'&&h%3===0)return say('线电压扣除了零序','A、B 两相的 '+ord(h)+'相移恰好是 '+h/3+' 圈。两相相减，这一阶消失。切回 A 相反电势看同一阶。');
      if(view==='line')return say('相减时要考虑相位','两相的 '+ord(h)+'相位相差 120° 或 240°。相减所得的线电压峰值为相电压峰值的 √3 倍，即 √3 × '+fixed(abs(emf(h)))+' ≈ '+fixed(selected.amp)+' V。');
      if(h===5)return say('改变磁极宽度，五次可以反相','将极弧系数从 90% 减到 80%，再减到 75%。磁极覆盖范围内，五次余弦的积分先变为零，再变为负值。看左下角系数的符号和金色曲线的起点，幅值谱只显示大小。');
      return say('磁极边缘决定积分范围','极弧为 '+level+'% 时，'+ord(h)+'余弦的系数为 '+signed(emf(h))+' V。把极弧设为 80%，比较五次和七次。让五次正负面积抵消的宽度，对七次并不适用。');
    }
    if(cause==='pitch'){
      if(!model.emf(h))return say('这两条线圈边都没有该项','磁极仍然正负对称。选 5 次，比较跨距为 180°、150° 和 144° 时两个箭头的夹角。');
      return say('比较两条线圈边的贡献','极弧固定为 90%。蓝、金箭头的水平投影相加，得到线圈的 '+ord(h)+'分量。整距时的余弦系数 '+signed(model.emf(h))+' V 乘以 '+signed(model.pitchFactor(h))+'，得到 '+signed(selected.a)+' V。'+
        (h===5?'把跨距设为 144°，两支箭头正好相反。':'再点五次，比较同一跨距对各阶的影响。'));
    }
    if(cause==='iron'){
      if(!level)return say('恢复线性关系','电流与磁通成正比。把非线性系数调到 0.20，观察正、负峰顶怎样同时变尖，再点三次。');
      if(h!==1&&h!==3)return say('这里只保留到三次方','磁化曲线只含一次和三次方。代入正弦磁通后只产生基波和三次。更高次的非线性、磁滞等效应未计入。');
      return say('峰顶需要更多励磁电流','磁通比接近 ±1 时两条曲线相距最远。三次方项给基波增加 '+fmt(7.5*level)+' A，同时产生系数为 '+signed(-2.5*level)+' A 的三次正弦。把游标放在 90°，看两项如何叠加。');
    }
    if(cause==='sensor'){
      if(!level)return say('正负增益均为 1','测量误差归零。将增益偏差调到 6%，比较 90° 与 270° 两处的误差，再观察直流和二次。');
      if(h===1&&view==='reading')return say('读数中仍有原来的基波','附加误差在每半周重复一次。切到 A 相测量误差，扣除真实电流后，比较直流和二次。');
      return say('负半周的读数也偏大','正、负半周分别乘 '+fixed(1+level/100,3)+' 和 '+fixed(1-level/100,3)+'。在 ±10 A 处误差同为 +'+fmt(level/10)+' A，因而每个电周期隆起两次，分解后含直流与偶次。');
    }
    if(model.envelope){
      if(!h)return say('直流项对应载波中心','包络的平均值为 '+fixed(selected.amp)+' V。切到极点电压，核对 20 kHz 的谱柱。');
      if(h%2||!selected.amp)return say('包络每半周重复一次','两个互补脉冲的载波幅值相等。把调制度设为 0.8，点 2 次，再把游标依次放到 90° 和 270°，比较两个谷底。');
      return say('包络起伏决定边带间距','包络的 '+h+' 次项以 '+hz(h*fe)+' 起伏。与载波相乘后，'+hz((n-h)*fe)+' 和 '+hz((n+h)*fe)+' 各分得一半幅值，约 '+ampLabel(selected.amp/2)+' V。'+(h<=4?'切到极点电压核对。':'这两条谱线在局部显示范围以外。'));
    }
    const k=h-n;
    if(level===0)return say('脉宽固定，边带消失','调制度为零，两相输出相同的半占空比脉冲。极点保留 20 kHz 载波，线电压为零。向右拖动调制度，观察脉宽变化形成的边带。');
    if(k===0&&view==='line')return say('共用的载波相减为零','两个桥臂使用同一条三角载波，中心项相位相同。线电压中它们相消，调制产生的两条主要边带仍然存在。');
    if(k%2)return say('第一组边带的间隔','本例采用对称三角载波与自然采样，第一组主要边带与载波相差偶数倍电频。选 '+(n-2)+' 次或 '+(n+2)+' 次验证。');
    return say('脉宽变化产生边带','上图放大了 300 µs，谱柱按完整电周期计算。主边带在 20 kHz ± '+(2*fe)+' Hz。切到“A 相第一载波包络”，看每个电周期的两次起伏。');
  }
  function draw(order){
    selected=model.bins.find(v=>v.h===order)||model.bins.find(v=>v.h===model.order);
    h=selected.h;
    topLimit=scales[model.cause][model.view][0];
    if(combine)topLimit=({pole:5,phase:6,emf:13,coil:13,line:24,error:1.4})[model.view]||topLimit;
    bandLimit=bandScale(model);
    el('combine').hidden=model.pwm;
    el('combine').setAttribute('aria-pressed',combine);
    const p=model.config;
    const display=fmt(model.level,2)+(['%','°'].includes(p.unit)?p.unit:p.unit?' '+p.unit:'');
    put('value',display);range.setAttribute('aria-valuetext',display);
    scene.innerHTML=diagram()+traces();
    paint();spectrum();explain();
  }
  function setup(cause,reset=false){
    combine=false;
    const params=modes[cause];
    const rpm=reset?1500:Number(el('rpm').value);
    model=api.simulate({cause,rpm});
    for(const node of el('modes').querySelectorAll('[data-cause]'))
      node.setAttribute('aria-pressed',node.dataset.cause===cause);
    el('view').replaceChildren(...Object.entries(params.views).map(([id,[name]])=>new Option(name,id)));
    el('view').disabled=Object.keys(params.views).length===1;
    el('rpm').value=rpm;
    put('param',params.param);
    Object.assign(range,{min:params.min,max:params.max,step:params.step,value:model.level});
    if(reset){play(false);progress=.125;}
    draw(model.order);
  }
  function recalculate(){
    const old=model;
    model=api.simulate({cause:old.cause,view:el('view').value,level:Number(range.value),rpm:Number(el('rpm').value)});
    let order=h;
    if(model.view!==old.view)combine=false;
    if(model.pwm)order=old.envelope?model.n-h:order+model.n-old.n;
    if(model.envelope&&old.pwm)order=abs(h-old.n);
    if(model.view!==old.view){
      const pair=v=>v==='dq'||v==='currentD'||v==='torque';
      if(pair(model.view))order=[11,12,13].includes(h)?12:6;
      else if(pair(old.view))order=h===12?11:5;
      else if(model.view==='rl'&&![5,7,11,13].includes(h))order=5;
    }
    draw(order);
  }
  function tick(now){
    raf=0;
    if(!playing||!inside||document.hidden)return;
    if(last)progress=(progress+Math.min(80,now-last)*(Number(board.dataset.playbackRate)||1)/(model.pwm?10000:14000))%1;
    last=now;paint();raf=requestAnimationFrame(tick);
  }
  function schedule(){
    if(raf)cancelAnimationFrame(raf);
    last=0;raf=0;
    if(playing&&inside&&!document.hidden)raf=requestAnimationFrame(tick);
  }
  function play(on){
    playing=on;
    el('play').setAttribute('aria-pressed',playing);
    put('play',playing?'暂停':'播放');
    schedule();
  }
  function seek(t){
    if(playing)play(false);
    progress=clamp(t);paint();
  }
  function plotPosition(e){
    const pos=scene.createSVGPoint();
    pos.x=e.clientX;pos.y=e.clientY;
    return (pos.matrixTransform(scene.getScreenCTM().inverse()).x-X)/W;
  }
  el('modes').addEventListener('click',e=>{
    const b=e.target.closest('[data-cause]');
    if(b&&b.dataset.cause!==model.cause)setup(b.dataset.cause);
  });
  bins.addEventListener('click',e=>{
    const b=e.target.closest('button[data-order]');
    if(b)draw(Number(b.dataset.order));
  });
  bins.addEventListener('keydown',e=>{
    const dirs={ArrowLeft:-1,ArrowRight:1,Home:-Infinity,End:Infinity};
    if(!Object.hasOwn(dirs,e.key))return;
    e.preventDefault();
    const i=Math.min(model.bins.length-1,Math.max(0,h-model.bins[0].h+dirs[e.key]));
    draw(model.bins[i].h);bins.children[i].focus({preventScroll:true});
  });
  range.addEventListener('input',recalculate);
  el('view').addEventListener('change',recalculate);
  el('rpm').addEventListener('change',recalculate);
  el('reset').addEventListener('click',()=>setup(model.cause,true));
  el('play').addEventListener('click',()=>play(!playing));
  el('combine').addEventListener('click',()=>{combine=!combine;draw(h);});
  cursor.addEventListener('input',()=>seek(Number(cursor.value)/1000));
  scene.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return;
    const t=plotPosition(e);
    if(t<-.02||t>1.02)return;
    drag=e.pointerId;scene.setPointerCapture(drag);seek(t);
  });
  scene.addEventListener('pointermove',e=>{if(drag===e.pointerId)seek(plotPosition(e));});
  scene.addEventListener('lostpointercapture',()=>{drag=null;});
  document.addEventListener('visibilitychange',schedule);
  if('IntersectionObserver' in window)new IntersectionObserver(([e])=>{
    inside=e.isIntersecting;schedule();
  }).observe(scene);
  setup('dead',true);
  board.hidden=false;
})();
