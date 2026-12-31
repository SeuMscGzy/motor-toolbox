/* Clocked examples beside their worked calculations. Inputs are synthetic.
 * Keep SI conversion at each model boundary. Speed is displayed in r/min,
 * position in mechanical turns, and Hall time in timer microseconds. */
(function(root,factory){
  const local=typeof module==='object'&&module.exports;
  const api=factory(local?require('../analysis/drive-traces.js'):root.DriveTraces);
  if(local)module.exports=api;
  else root.AxisModels=api;
})(globalThis,function(traces){
  'use strict';
  function duty(view){
    const windows={cross:[80,100,120],positive:[30,50,70],negative:[130,150,170],inverted:[0,4,200]};
    if(!Object.hasOwn(windows,view))throw new RangeError('duty view');
    const [first,focus,last]=windows[view],reverse=view==='inverted';
    const r=traces.duty(reverse?'--inverted':'--compensate');
    const rows=r.rows.slice(first,last+1).map(v=>({
      ms:v[0]*1000,current:v[1],base:100*v[2],request:100*v[3],written:100*v[4],
      hard:(reverse?-1:1)*(v[5]-v[2])*50,ask:v[6],actual:v[7],lost:v[8],limited:!!v[9]
    }));
    return {rows,initial:focus-first,reverse};
  }
  function speed(hz){
    const design=traces.speedDesign(hz),log=traces.cascade('--csv',hz);
    const k=3200,stop=5600,band=6,holdTicks=100;
    let peak=k,lastOutside=k-1,maxIq=0;
    // Recovery uses the entire fixed-reference plateau, not only the visible
    // 80 ms. The first point of the next load belongs to another event.
    for(let i=k;i<stop;i++){
      const r=log.rows[i];
      if(Math.abs(r[3]-r[2])>Math.abs(log.rows[peak][3]-r[2]))peak=i;
      if(Math.abs(r[3]-r[2])>band)lastOutside=i;
      maxIq=Math.max(maxIq,r[5]);
    }
    const firstInside=lastOutside+1;
    const recovery=firstInside+holdTicks<stop?firstInside-k:null;
    const lead=log.rows.slice(k-50,k).map((r,i)=>({ms:(i-50)/10,rpm:r[3],drive:r[7],drag:r[6]+design.b*r[3]*Math.PI/30}));
    const rows=log.rows.slice(k,k+801).map((r,i)=>{
      const drag=r[6]+design.b*r[3]*Math.PI/30;
      return {ms:i/10,rpm:r[3],iq:r[5],drive:r[7],drag,net:r[7]-drag};
    });
    return {design,rows,lead,maxIq,peak:peak-k,recovery,band};
  }

  // motion_profile --csv, the positive four-turn trapezoid, includes the
  // first deceleration sample at 875 ms and a 225 ms final dwell.
  function path(ms){
    const t=ms/1000;
    if(ms<250)return [8*t*t,16*t];
    if(ms<875)return [.5+4*(t-.25),4];
    if(ms<1375)return [4-4*(1.375-t)**2,8*(1.375-t)];
    return [4,0];
  }
  function position(percent){
    if(!Number.isFinite(percent)||percent<0||percent>100)throw RangeError('前馈比例应在 0% 至 100% 之间');
    const kp=20,T=.02,ts=.001,gain=percent/100;
    const step=-Math.expm1(-ts/T),rows=[];
    let pos=0,v=0;
    for(let ms=0;ms<=1600;ms++){
      const [target,rate]=path(ms),error=target-pos;
      const cmd=kp*error+gain*rate;
      rows.push({ms,target,rate,pos,v,cmd,error});
      // u is held for one cycle. Integrate v(t)=u+(v0-u) exp(-t/T)
      // exactly so speed feedback and position describe the same interval.
      pos+=cmd*ts+(v-cmd)*T*step;
      v+=(cmd-v)*step;
    }
    return {gain,kp,T,rows};
  }

  // Bit order and positive direction follow hall_speed.c, not a universal
  // connection rule. The reversal fixture matches its five-edge self-test.
  const codes=[1,5,4,6,2,3];
  function hall(mode){
    const normal=[1,5,4,6,2,3,1,5,4];
    const inputs={
      forward:normal,reverse:[1,5,4,5,1,3,2,6,4],invalid:[1,5,4,7,2,3,1,5,4],
      skipped:[1,5,4,2,3,1,5,4,6]
    };
    if(!Object.hasOwn(inputs,mode))throw RangeError('无此霍尔工况');
    let sector=-1,direction=0,last=0,held=null,t=0;
    const rows=inputs[mode].map((code,j)=>{
      if(j)t+=mode==='reverse'&&j===3?236:mode==='skipped'&&j===3?4000:2000;
      const now=codes.indexOf(code),tick=(63000+t)%65536;
      const prev=sector,prevTick=last;
      const diff=(now-prev+6)%6;
      const dt=(tick-prevTick+65536)%65536;
      let valid=false,sign=0,interval=null,reason;
      if(now<0){
        reason='无效码，清空扇区';
        sector=-1;
      }else{
        if(prev<0)reason='记录起点';
        else if(dt<50||dt>=30000||![1,5].includes(diff))reason='跨扇区，舍弃间隔';
        else{
          interval=dt;
          sign=diff===1?1:-1;
          valid=sign===direction;
          if(valid){held=sign*60e6/(6*4*dt);reason=sign>0?'正向，速度有效':'反向，速度有效';}
          else reason=direction?'换向，等待下一沿':'确认方向，再等一沿';
        }
        sector=now;
        last=tick;
      }
      direction=sign;
      return {code,sector,prev,sign,valid,us:t,tick,interval,reason,held,prevTick};
    });
    return {mode,rows};
  }
  // With constant speed the armature equation is affine in i. Use its
  // analytical solution, including the interval with regenerative current.
  function bridge(volts){
    if(![-48,0,48].includes(volts))throw new RangeError('bridge voltage');
    const R=.5,L=.002,E=12,i0=4,tau=L/R*1e6,inf=(volts-E)/R;
    const cross=inf<0?tau*Math.log1p(-i0/inf):Infinity;
    function at(us){
      const i=us===cross?0:i0+(inf-i0)*(-Math.expm1(-us/tau));
      const area=inf*us+(i0-inf)*tau*(-Math.expm1(-us/tau));
      return {us,i,area,slope:(volts-E-R*i)/L/1000,power:i*volts};
    }
    return {at,cross,rows:Array.from({length:201},(_,j)=>at(j))};
  }

  // Star-connected open-circuit machine. t=0 at the positive peak of Vab.
  // Project the rotating phase vectors onto the real axis before subtracting.
  function emf(rpm){
    if(!(rpm>=500&&rpm<=2250))throw new RangeError('emf speed');
    const freq=4*rpm/60,omega=2*Math.PI*freq,phase=.030*omega;
    const peak=Math.sqrt(3)*phase,rms=peak/Math.SQRT2;
    const flux=rms*Math.sqrt(2/3)/omega;
    function at(ms){
      const theta=omega*ms/1e3;
      const a=theta-Math.PI/6,b=a-2*Math.PI/3;
      const va=phase*Math.cos(a),vb=phase*Math.cos(b);
      return {ms,a,b,va,vb,vab:va-vb};
    }
    return {freq,omega,phase,peak,rms,flux,at,rows:Array.from({length:401},(_,j)=>at(j/20))};
  }

  // Steady sinusoidal response of y[k]=a*x[k]+(1-a)*y[k-1].
  function lowpass(hz){
    if(!(hz>=1&&hz<=20))throw new RangeError('filter frequency');
    const a=1/11,b=1-a,period=.01;
    function response(f){
      const w=2*Math.PI*f*period,x=1-b*Math.cos(w),y=b*Math.sin(w);
      return {f,w,gain:a/Math.hypot(x,y),phase:-Math.atan2(y,x)};
    }
    const fc=Math.acos(1-a*a/(2*b))/(2*Math.PI*period);
    const {w,gain,phase}=response(hz);
    const rows=Array.from({length:101},(_,k)=>({
      ms:10*k,x:20*Math.sin(k*w),y:20*gain*Math.sin(k*w+phase)
    }));
    return {a,b,gain,phase,fc,response,rows};
  }
  return {duty,speed,position,hall,bridge,emf,lowpass};
});
