/* Synthetic logs aligned with the runnable C99 / Python examples. No network or hardware. */
(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DriveTraces = api;
})(globalThis, function() {
  'use strict';
  const tau = 2*Math.PI;
  const rounded = (x,places=10) => Number(x.toFixed(places));
  function record(name,labels,n,make,source,mode) {
    const rows = Array.from({length:n},(_,k)=>make(k));
    return {origin:'合成样例 · '+name,names:labels.split(' '),rows,source,mode};
  }
  // Same digital speed command, 10:1 scheduling and Euler mechanics as
  // speed_cascade.py. The new load is applied after the sample at t[k].
  function speedDesign(hz){
    if(!(Number.isFinite(hz)&&hz>=8&&hz<=24))throw RangeError('设计固有频率须在 8 至 24 Hz 之间');
    const J=.0018,kt=.18,b=.0004,w0=tau*hz;
    return {hz,J,kt,b,kp:(1.8*w0*J-b)/kt,ki:w0*w0*J/kt};
  }
  function cascade(mode='--csv',hz=mode==='--fn8'?8:mode==='--fn18'?18:12){
    const {J,kt,b,kp,ki}=speedDesign(hz);
    const dt=.0001,T=.001,unit=tau/60,lim=4000*unit*T;
    let ref=0,integral=0,request=0,limited=0,r=0,i=0;
    return record('600 r/min · 负载投切'+(hz===12?'':' · '+hz+' Hz'),'rpm_cmd rpm_ref rpm iq_ref_A iq_A load_Nm torque_Nm limited',10000,k=>{
      const cmd=k<500?0:k<6500?600:-300,load=k>=3200&&k<5600 ? .45 : 0;
      if(k%10===0){
        const gap=cmd*unit-ref;
        ref+=mode==='--step'?gap:Math.max(-lim,Math.min(lim,gap));
        const error=ref-r,raw=kp*error+integral;
        request=Math.min(6,Math.max(-6,raw));limited=+(Math.abs(raw)>6);
        integral+=T*(ki*error+70*(request-raw));
      }
      const row=[rounded(dt*k,7),cmd,rounded(ref/unit,8),rounded(r/unit,8),rounded(request,9),
        rounded(i,9),load,rounded(kt*i,9),limited];
      const next=i+(1-Math.exp(-dt/.0005))*(request-i);
      r+=dt*(kt*(i+next)/2-b*r-load)/J;
      i=next;
      return row;
    },'speed_cascade',mode);
  }
  function busEnergy(mode='--csv'){
    const brake=mode==='--csv'?600:2200, pi=Math.PI;
    return record('母线回馈 · '+brake+' ms 减速','vdc_V idc_A rpm torque_Nm',1001+brake,k=>{
      let w=0,alpha=0;
      if(k>100&&k<900+brake){
        const [age,len,sign]=k<900?[k-100,600,1]:[k-900,brake,-1];
        const phase=pi*Math.min(1,age/len);
        w=30*pi*(1-sign*Math.cos(phase));
        if(age<len)alpha=sign*30000*pi*pi*Math.sin(phase)/len;
      }
      const torque=.002*alpha+.0008*w;
      const p=torque*w+(4+3*torque*torque+.00024*w*w);
      const v=.5*(48+Math.sqrt(48*48-4*.8*p));
      return [k/1000,rounded(v),rounded(p/v),rounded(w*30/pi),rounded(torque)];
    },'bus_energy',mode);
  }
  function winding(mode='--step'){
    const fall=mode==='--fall';
    const from=fall?2:1,to=fall?1:2;
    return record('静止支路 · 电压'+(fall?'下降':'上升'),'terminal_V winding_A',1401,k=>{
      const i=to+(from-to)*Math.exp(-Math.max(0,k-200)/80);
      return [k/20000,(k<200?from:to)*.5,rounded(i,9)];
    },'identify',mode);
  }
  function fault() {
    return record('触发前后','iq_A udc_V flags first_flags trigger',512,k=>{
      const d=k-384;
      const iq=d< -8?4+.25*Math.sin(.12*d):d<0?12+d:12*Math.exp(-d/18);
      const bus=48+(d>0?8*(1-Math.exp(-d/20)):0);
      return [d/20000,rounded(iq,9),rounded(bus,9),d===0?1:d>=20?2:0,+(d>=0),+(d===0)];
    }, 'fault_buffer','--csv');
  }
  function loop(mode='--csv',observe=null) {
    let d=0,q=0,xd=0,xq=0;
    const R=.12,Ld=.0009,Lq=.0012,w=1000,pm=.015,wc=400*tau,T=1/20000;
    const rate=(i,j,u,v)=>[(u-R*i+w*Lq*j)/Ld,(v-R*j-w*(Ld*i+pm))/Lq];
    const aw=mode==='--no-aw'?0:500;
    const steps=mode==='--steps'?[0,4,-4,4,0]:null;
    const caption=steps?'48 V · q 轴往返阶跃':mode==='--stiff'?'母线恒定':aw?'母线跌落，启用反算':'母线跌落，关闭反算';
    return record(caption,'id_ref_A id_A iq_ref_A iq_A ud_V uq_V udc_V limited',2048,k=>{
      const target=steps?steps[Math.min(4,Math.floor((k+200)/400))]:k<200?0:10;
      const bus=!steps&&mode!=='--stiff' && k>=760 && k<1200?30:48;
      const a=-Ld*wc*d+xd-w*Lq*q;
      const b=Lq*wc*(target-q)+xq+w*(Ld*d+pm);
      const limit=bus/Math.sqrt(3),length=Math.hypot(a,b);
      const scale=limit<length?limit/length:1,ud=a*scale,uq=b*scale;
      const result=[k/20000,0,rounded(d),target,rounded(q),rounded(ud),rounded(uq),bus,+(length>limit)];
      // Voltage requested by the controller and the simultaneously applied
      // average vector, before the integrator and plant advance to k+1.
      if(observe)observe({k,target,d,q,xd,xq,a,b,ud,uq,limit,length});
      xd+=T*(-R*wc*d+aw*(ud-a));
      xq+=T*(R*wc*(target-q)+aw*(uq-b));
      const [dd,dq]=rate(d,q,ud,uq);
      const [md,mq]=rate(d+T*dd/2,q+T*dq/2,ud,uq);
      d+=T*md;
      q+=T*mq;
      return result;
    },'current_dq',mode);
  }
  function logicPwm(mode='--edges'){
    const anomaly=mode==='--overlap';
    const pulse=(t,start,stop)=>3.3*Math.max(0,Math.min(100,Math.min(t-start,stop-t)+50))/100;
    const widths=[20000,22000,25000,27000,28000,27000,25000,22000];
    return record(anomaly?'互补 PWM · 局部交叠':'互补 PWM · 两向间隔','pwm_h_V pwm_l_V',17001,i=>{
      const t=(i%1000)*50,k=Math.floor(i/1000),off=2025+widths[k%8];
      const hl=anomaly&&k===8?-150:1200,lh=anomaly&&k===11?0:800;
      const previous=anomaly&&k===12?0:800;
      return [rounded(i*5e-8,8),rounded(pulse(t,2025,off),3),
        rounded(pulse(t,off+hl,52025-lh)+pulse(t,-10000,2025-previous),3)];
    },'sample_window',mode);
  }
  function pwm(mode='--csv') {
    const fixed=mode==='--center';
    return record(fixed?'固定在 25 μs 触发':'逐周期调整触发',
      'edge_us trigger_us hold_us next_edge_us eoc_us write_us target_us loaded_us',512,k=>{
        const angle=tau*k/128;
        const mid=25000+Math.round(2200*Math.sin(angle));
        const half=2300+Math.round(800*Math.cos(3*angle));
        const left=mid-half,right=mid+half;
        const trigger=fixed?25000:Math.round(((left+900)+(right-900))/100)*50;
        const hold=trigger+500, eoc=hold+900, late=k%97===42;
        return [k/20000,...[left,trigger,hold,right,eoc,eoc+18000+(late?8000:0),50000,late?100000:50000].map(v=>v/1000)];
      },'sample_window',mode);
  }
  const harmonicCases=Object.freeze({
    '--csv':'混合谐波','--fifth':'仅叠加五次','--seventh':'仅叠加七次',
    '--swapped':'交换 B、C 通道','--gain':'B 相增益 0.9'
  });
  function harmonics(mode='--csv') {
    if(!Object.hasOwn(harmonicCases,mode))throw new Error('未选择有效的合成工况。');
    const orders=mode==='--fifth'?[5]:mode==='--seventh'?[7]:[5,7,11,13];
    function phase(t) {
      let v=10*Math.sin(t);
      for(const h of orders){
        const x=tau*100*h*.001;
        const peak=4*1.92/(Math.PI*h)/Math.hypot(.24,x);
        v-=peak*Math.sin(h*t-Math.atan2(x,.24));
      }
      return v;
    }
    return record('三相电流与 dq 纹波'+(mode==='--csv'?'':' · '+harmonicCases[mode]),'ia_A ib_A ic_A theta_e_rad id_A iq_A rpm',4096,k=>{
      const t=tau*(k%256)/256;
      const a=phase(t);
      let b=phase(t-tau/3),c=phase(t+tau/3);
      if(mode==='--swapped')[b,c]=[c,b];
      if(mode==='--gain')b*=.9;
      const x=(2*a-b-c)/3,y=(b-c)/Math.sqrt(3);
      const d=x*Math.cos(t)+y*Math.sin(t),q=y*Math.cos(t)-x*Math.sin(t);
      return [k/25600,...[a,b,c,t,d,q].map(v=>rounded(v)),1500];
    },'sequence_harmonics',mode);
  }
  const sweepPeriods=[800,500,320,200,125,80,64,50,40,32,25,20,16,13,10,8];
  function sweep(mode='--csv') {
    const periods=sweepPeriods;
    const fs=20000,a=Math.exp(-tau*800/fs);
    let tick=0,fb=4;
    const rows=[];
    for(const p of periods){
      for(let k=0;k<p*12;++k,++tick){
        const u=4+.5*Math.sin(tau*(k%p)/p);
        const applied=mode==='--clipped'&&p===25?Math.max(3.72,Math.min(4.28,u)):u;
        rows.push([tick/fs,rounded(fs/p),rounded(u),rounded(fb),+(u!==applied)]);
        fb=a*fb+(1-a)*applied;
      }
    }
    return {origin:'合成样例 · '+(mode==='--clipped'?'800 Hz 限幅':'分段正弦'),
      names:['tone_Hz','iq_ref_A','iq_A','limited'],rows,source:'sine_sweep',mode};
  }
  // Same steady, integer-period projection as sine_sweep --response.
  // Use full precision before quantization instead of rounding each sample.
  function frequencyTable(){
    const fs=20000,pole=Math.exp(-tau*800/fs),rows=[];
    let fb=4;
    for(const period of sweepPeriods){
      let ar=0,ai=0,br=0,bi=0;
      for(let k=0;k<12*period;k++){
        const phase=tau*(k%period)/period;
        const ref=4+.5*Math.sin(phase);
        if(k>=4*period){
          const c=Math.cos(phase),s=-Math.sin(phase);
          ar+=c*ref;ai+=s*ref;br+=c*fb;bi+=s*fb;
        }
        fb=pole*fb+(1-pole)*ref;
      }
      const gain=20*Math.log10(Math.hypot(br,bi)/Math.hypot(ar,ai));
      const angle=Math.atan2(bi*ar-br*ai,br*ar+bi*ai)*360/tau;
      rows.push({x:rounded(fs/period),gain:rounded(gain),phase:rounded(angle),
        coherence:null,accepted:null,line:rows.length+2});
    }
    return {domain:'frequency',rows,reference:null,hasAccepted:false,hasCoherence:false,
      units:{f:'Hz',gain:'dB',phase:'deg'},origin:'合成样例 · 闭环频响表',source:'sine_sweep',mode:'--response'};
  }
  function duty(mode='--compensate'){
    const reversed=mode==='--inverted';
    const desc=reversed?'补偿方向反向':'过零与占空比限幅';
    const result=record(desc,'ia_used_A duty_base_pu duty_request_pu duty_loaded_pu duty_hard_pu requested_us written_us unapplied_V limited',800,k=>{
      const a=tau*(k%200)/200,s=Math.sin(a);
      const base=.5+.42*s,current=5*s+.08*Math.cos(40*a);
      const i=reversed?-current:current,pu=(.096+48*20000*2.3e-6)/48;
      const request=base+pu*Math.min(1,Math.max(-1,i/.5));
      const written=Math.min(.94,Math.max(.06,request)),hard=base+pu*Math.sign(i);
      return [k/20000,...[current,base,request,written,hard,(request-base)*50,
        (written-base)*50,(request-written)*48].map(v=>rounded(v,9)),+(request!==written)];
    },'deadtime_fit',mode);
    result.note='48 V，20 kHz。上管占空比用 0 至 1 表示。'+(reversed?'合成控制器故意反转了补偿方向，记录的电流符号保持原样。':
      '比较补偿前、补偿请求与最终装载的占空比。此例将指令限制在 6% 至 94%。');
    return result;
  }
  function deadtime(mode='--csv'){
    const result=record(mode==='--drift'?'复核点偏移':'死区多频复核',
      'pwm_Hz positive_V negative_V half_V equivalent_us edge_us drop_V residual_V',240,k=>{
        const sample=Math.floor(k/3),slot=k%3;
        const freq=10000+slot*5000;
        const common=24.048+.01*Math.sin(tau*sample/20);
        const half=j=>[1.2,1.752,2.304][j]+.006*Math.sin(tau*(sample+3*j)/16)+
          (j===1&&mode==='--drift'?.12:0);
        const odd=half(slot),slope=(half(2)-half(0))/10000;
        const edge=slope*1e6/48,drop=half(0)-slope*10000;
        return [k*.5,freq,...[common-odd,common+odd,odd,odd*1e6/(48*freq),edge,drop,odd-drop-slope*freq].map(v=>rounded(v,9))];
      },'deadtime_fit',mode);
    result.note='48 V 母线，上管指令 50%。每档 80 组正反向电压均值。用 10 和 20 kHz 拟合，留出 15 kHz 复核。';
    return result;
  }
  function adc(mode='--zero'){
    const zero=mode==='--zero';
    const gain=[91,-94,88],bias=[2051,2036,2043];
    return record(zero?'零电流 · 12 位 ADC':'三相运行码值','raw_a raw_b raw_c',zero?48:1000,k=>{
      const angle=tau*(k%200)/200;
      return [k/10000,...bias.map((mid,j)=>zero?mid+(k+j)%3-1:
        Math.floor(mid-6*gain[j]*Math.sin(angle-j*tau/3)+.5))];
    },'adc_cal',mode);
  }
  function angleFit(){
    // Same four non-contiguous speed plateaus as examples/angle_fit.c and .py.
    const wrap=x=>x-360*Math.floor((x+180)/360);
    return record('正反转 · 4 对极','rpm ref_deg encoder_deg delta_deg fit_deg residual_deg offset_deg delay_us',800,k=>{
      const group=Math.floor(k/200),j=k%200,rpm=[3000,-3000,1500,-1500][group];
      const ref=wrap(6*4*rpm*j/10000),fit=1+6*4*rpm*50e-6;
      const noise=.15*Math.sin(tau*j/20);
      return [rounded(group+j/10000,7),rpm,...[ref,wrap(ref-fit-noise),fit+noise,fit,noise].map(v=>rounded(v,8)),1,50];
    },'angle_fit','--csv');
  }
  function emf(mode='--emf'){
    const rpm=mode==='--emf750'?750:mode==='--emf-reverse'?-750:1500;
    const omega=tau*4*rpm/60,amplitude=Math.sqrt(3)*omega*.03;
    return record('开路线电压 · '+rpm+' r/min','emf_ab_V speed_rpm shaft_rev',4800,k=>{
      const t=k/20000,a=omega*t;
      const v=.35+amplitude*(Math.sin(a+.3)+.06*Math.sin(5*a-.7)+.03*Math.sin(7*a+.2));
      return [rounded(t,8),rounded(v,9),rpm,rounded(rpm*t/60,10)];
    },'identify',mode);
  }
  return {duty,emf,loop,pwm,logicPwm,fault,harmonics,harmonicCases,sweep,frequencyTable,deadtime,adc,angleFit,winding,busEnergy,cascade,speedDesign};
});
