/* Synthetic positive-speed teaching experiment; does not accept bench data. */
(function(root){
  'use strict';
  const fft=typeof module==='object'&&module.exports ? require('./record-spectrum-core.js'):root.RecordSpectrum;
  const fs=4096,N=4096,T=N/fs,tau=2*Math.PI,p=4;
  const cases={
    crossing:{order:24, fixed:600, label:'6 倍电频与 600 Hz 固定频率相交', a:.72, b:.64},
    mechanical:{order:2, fixed:50, label:'2 倍机械阶次与 50 Hz 固定频率相交', a:.82, b:.52},
    fractional:{order:6, fixed:150, label:'1.5 倍电频与 150 Hz 固定频率相交', a:.78, b:.55}
  };
  function run(mode='crossing',ramp=true){
    if(!Object.hasOwn(cases,mode))throw new RangeError('Unknown exercise');
    const c=cases[mode], f0=ramp?15:25, f1=ramp?35:25, slope=(f1-f0)/T;
    const cycles=t=>f0*t+.5*slope*t*t, speed=t=>f0+slope*t;
    const span=cycles(T), dq=span/N;
    if(c.fixed>=fs/2||c.order*f1>=fs/2||c.order>=(1/dq)/2||c.fixed/f0>=(1/dq)/2)throw new RangeError('Signal crosses a Nyquist limit');
    const byTime=Array.from({length:N+1},(_,i)=>{
      const t=i/fs, q=cycles(t);
      return [t,c.a*Math.sin(tau*c.order*q),c.b*Math.sin(tau*c.fixed*t+.61),q];
    });
    let j=0;
    const byAngle=Array.from({length:N},(_,i)=>{
      const q=i*dq;
      while(j+1<N&&byTime[j+1][3]<q)j++;
      const a=byTime[j],b=byTime[j+1],k=(q-a[3])/(b[3]-a[3]);
      return [q,a[1]+k*(b[1]-a[1]),a[2]+k*(b[2]-a[2])];
    });
    const spectra=rows=>[0,1].map(ch=>fft.calculate(rows,ch,0,N,'hann',true));
    const mix=rows=>rows.slice(0,N).map(([x,a,b])=>[x,a+b]);
    return {c,fs,N,T,p,span,byTime,byAngle, time:spectra(byTime),angle:spectra(byAngle), mixedTime:fft.calculate(mix(byTime),0,0,N,'hann',true), mixedAngle:fft.calculate(mix(byAngle),0,0,N,'hann',true), at(t){
      if(!Number.isFinite(t)||t<0||t>T)throw new RangeError('Cursor outside record');
      const m=speed(t);return {rpm:m*60,hzRot:c.order*m,hzFixed:c.fixed,orderRot:c.order,orderFixed:c.fixed/m};
    }};
  }
  const api={run};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.OrderRamp=api;
})(globalThis);
