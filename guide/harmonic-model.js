/* Harmonic models, all angles in electrical radians, all spectra in peak units.
 * u_h(theta) = a_h cos(h theta) + b_h sin(h theta).  h=0 is the signed mean.
 * These idealized mechanisms are evaluated separately; the graph never infers
 * which of them produced a measured peak. No dependency on the DOM or network. */
(function(root,build){
  'use strict';
  const api=build();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.MotorHarmonicLab=api;
})(globalThis,function(){
  'use strict';
  const {PI,sin,cos,hypot,abs}=Math, tau=2*PI, shift=tau/3;
  const bus=48, period=50, fc=20000, pairs=4, R=.24, L=.001, I=10;
  const clean=x=>abs(x)<1e-10?0:x;
  const sign=x=>Math.sign(clean(x));
  const mod=(x,m)=>(x%m+m)%m;
  const at=(v,x)=>v.a*cos(v.h*x)+v.b*sin(v.h*x);
  const term=(h,a=0,b=0)=>({h,a:clean(a),b:clean(b),amp:clean(hypot(a,b))});
  const modes={
    dead:{name:'逆变器死区',param:'等效时间',unit:'µs',min:0,max:4,step:.1,init:2,views:{
      pole:['极点电压误差','V',5],phase:['绕组相电压误差','V',5],dq:['同步 d 轴电压误差','V',6],
      rl:['相电流纹波 · 四项','A',5],currentD:['d 轴电流纹波','A',6]}},
    magnet:{name:'磁极宽度',param:'极弧系数',unit:'%',min:50,max:100,step:1,init:90,views:{
      emf:['A 相反电势','V',5],line:['线反电势 A−B','V',3],torque:['转矩脉动','N·m',6]}},
    pitch:{name:'线圈跨距',param:'跨距电角度',unit:'°',min:120,max:180,step:1,init:150,views:{
      coil:['线圈反电势','V',5]}},
    iron:{name:'铁芯饱和',param:'非线性系数',unit:'',min:0,max:.6,step:.01,init:.2,views:{
      excite:['单绕组励磁电流','A',3]}},
    sensor:{name:'采样不对称',param:'正负增益偏差',unit:'%',min:0,max:12,step:.5,init:6,views:{
      error:['A 相测量误差','A',2],reading:['A 相读数','A',2]}},
    pwm:{name:'PWM 边带',param:'调制度',unit:'',min:0,max:1,step:.01,init:.8,views:{
      pole:['极点电压','V',-2],envelope:['A 相第一载波包络','V',2],line:['线电压 A−B','V',-2]}}
  };
  function flux(x,arc){
    const dist=clean(abs(cos(x))-cos(arc*PI/2));
    return sign(cos(x))*(dist>0?1:dist<0?0:.5);
  }
  function carrier(x,n){
    return 1-4*abs(mod(x*n/tau,1)-.5);
  }

  // Natural sampling of a continuous sine. Locate every triangular-carrier
  // crossing; integrate actual high intervals, not a decimated PWM trace.
  function pulses(n,m,phi){
    const edges=[];
    for(let j=0;j<2*n;j++){
      let lo=j*PI/n,hi=(j+1)*PI/n;
      for(let k=0;k<36;k++){
        const t=(lo+hi)/2;
        if((m*sin(t+phi)>carrier(t,n))===(j%2===0)) lo=t;
        else hi=t;
      }
      edges.push((lo+hi)/2);
    }
    function coefficient(h){
      // Output relative to the bus midpoint. Subtract the low intervals.
      let a=0,b=0;
      for(let j=0;j<edges.length;j+=2){
        const l=edges[j],r=edges[j+1];
        if(!h) a+=r-l;
        else {a+=sin(h*r)-sin(h*l);b+=cos(h*l)-cos(h*r);}
      }
      return h?term(h,-bus*a/(h*PI),-bus*b/(h*PI)):term(0,bus*(.5-a/tau));
    }
    return {edges,coefficient};
  }

  function simulate({cause='dead',view,level,rpm=1500}={}){
    const config=modes[cause];
    if(!config || ![1200,1500].includes(rpm))throw new RangeError('无效的工况');
    view=view??Object.keys(config.views)[0];
    level=level??config.init;
    if(!Object.hasOwn(config.views,view)||!Number.isFinite(level)||level<config.min||level>config.max)
      throw new RangeError('请检查测点和参数范围');
    const [name,unit,order]=config.views[view],fe=pairs*rpm/60,omega=rpm*tau/60,n=fc/fe;
    const dead=bus*level/period, arc=cause==='pitch'?.90:level/100;
    const shortfall=cause==='pitch'?(180-level)*PI/180:0;
    const pitchFactor=h=>clean(cos(h*shortfall/2));
    const E=2*20*.05*.04*omega*.8;
    const odd=h=>h>0 && h%2===1;
    const phaseH=h=>odd(h)&&h%3!==0;
    const delta=h=>odd(h)?-4*dead/(PI*h):0;
    const emf=h=>odd(h)?clean(4*E*sin(h*arc*PI/2)/(PI*h)):0;
    const meanTorque=cause==='magnet'?1.5*I*emf(1)/omega:0;
    const loss=x=>-dead*sign(sin(x));
    const phase=x=>(2*loss(x)-loss(x-shift)-loss(x+shift))/3;
    const field=x=>E*flux(x,arc);
    const div=h=>hypot(R,tau*h*fe*L);
    const rlOrder=h=>[5,7,11,13].includes(h);
    function currentTerm(h){
      if(!rlOrder(h))return term(h);
      const z=tau*h*fe*L,k=delta(h)/(R*R+z*z);
      return term(h,-k*z,k*R);
    }
    // In synchronous axes the negative sequence rotates backwards and the
    // positive sequence forwards. Sum signed projections, not magnitudes.
    function pair(k){
      const source=j=>view==='currentD'?currentTerm(j):term(j,0,delta(j));
      const neg=source(k-1),pos=source(k+1);
      return {neg,pos,d:term(k,neg.a+pos.a,neg.b+pos.b),q:term(k,neg.b-pos.b,pos.a-neg.a)};
    }
    const envelope=view==='envelope', pwm=cause==='pwm'&&!envelope;
    const A=pwm?pulses(n,level,0):null, B=pwm?pulses(n,level,-shift):null;
    // First carrier coefficient of a centred pulse, treating theta and
    // carrier phase as independent variables in the double Fourier series.
    const duty=x=>(1+level*sin(x))/2;
    const strength=x=>2*bus/PI*sin(PI*duty(x));
    function envelopeTerm(h){
      if(h%2)return term(h);
      const count=Math.max(256,8*(h+1));
      let a=0;
      for(let i=0;i<count;i++){
        const x=tau*i/count;
        a+=strength(x)*cos(h*x);
      }
      return term(h,a*(h?2:1)/count);
    }
    function coefficient(h){
      if(!Number.isInteger(h)||h<0)throw new RangeError('阶次须为非负整数');
      if(cause==='dead'){
        if(view==='pole')return term(h,0,delta(h));
        if(view==='phase')return term(h,0,phaseH(h)?delta(h):0);
        if(view==='rl')return currentTerm(h);
        return h>0&&h%6===0?pair(h).d:term(h);
      }
      if(cause==='magnet'){
        if(view==='emf')return term(h,emf(h));
        if(view==='line')return term(h,emf(h)*(1-cos(h*shift)),-emf(h)*sin(h*shift));
        return term(h,h>0&&h%6===0?1.5*I*(emf(h-1)+emf(h+1))/omega:0);
      }
      if(cause==='pitch')return term(h,emf(h)*pitchFactor(h));
      if(cause==='iron')return term(h,0,h===1?I*(1+.75*level):h===3?-I*level/4:0);
      if(cause==='sensor'){
        const k=I*level/100;
        return term(h,h===0?2*k/PI:h%2===0?-4*k/(PI*(h*h-1)):0,view==='reading'&&h===1?I:0);
      }
      if(envelope)return envelopeTerm(h);
      const pole=A.coefficient(h);
      if(view==='pole')return pole;
      const other=B.coefficient(h);
      return term(h,pole.a-other.a,pole.b-other.b);
    }
    const bins=Array.from({length:pwm?9:14},(_,j)=>coefficient(pwm?n-4+j:j));
    const components=['rl','currentD'].includes(view)?[5,7,11,13].map(currentTerm):[];
    const current=x=>components.reduce((s,v)=>s+at(v,x),0);
    // Synthesis is only meaningful when the displayed band starts at DC.
    // The PWM inset shows one carrier group, not the full Fourier series.
    function partial(h,x){
      if(pwm||!Number.isInteger(h)||h<0||h>=bins.length)throw new RangeError('请选择直流至 13 次');
      let value=0;
      for(let j=0;j<=h;j++)value+=at(bins[j],x);
      return value;
    }
    function sample(x){
      if(cause==='dead'){
        if(view==='pole')return loss(x);
        if(view==='phase')return phase(x);
        if(view==='dq')return phase(x)*cos(x)+(loss(x-shift)-loss(x+shift))/Math.sqrt(3)*sin(x);
        if(view==='currentD')return current(x)*cos(x)+(current(x-shift)-current(x+shift))/Math.sqrt(3)*sin(x);
        return current(x);
      }
      if(cause==='magnet'){
        if(view==='emf')return field(x);
        if(view==='line')return field(x)-field(x-shift);
        return I*(field(x)*cos(x)+field(x-shift)*cos(x-shift)+field(x+shift)*cos(x+shift))/omega-meanTorque;
      }
      // Shorten the coil symmetrically. Reversing the connection of the
      // return side absorbs the sign change of the opposite pole.
      if(cause==='pitch')return (field(x+shortfall/2)+field(x-shortfall/2))/2;
      if(cause==='iron'){const u=sin(x);return I*(u+level*u**3);}
      if(cause==='sensor')return (view==='reading'?I*sin(x):0)+I*level/100*abs(sin(x));
      if(envelope)return strength(x);
      const cmp=carrier(x,n),a=sign(level*sin(x)-cmp),b=sign(level*sin(x-shift)-cmp);
      return bus/2*(view==='line'?a-b:a);
    }
    // A fixed magnification for PWM only. Its spectrum still uses the whole electrical period.
    const span=pwm?6*tau/n:tau, from=pwm?PI/2-span/2:0;
    return {cause,view,level,rpm,config,name,unit,fe,n,omega,from,span,pwm,envelope,duty,bins,
      order:pwm?n+order:order,coefficient,sample,partial,delta,emf,meanTorque,E,div,arc,shortfall,pitchFactor,pair,
      edges:pwm?(view==='line'?[...A.edges,...B.edges].sort((a,b)=>a-b):A.edges):[],
      cycle:t=>from+span*t};
  }
  return {simulate,modes,at,tau,shift,sign,carrier,flux,bus,period,fc,pairs,R,L,I};
});
