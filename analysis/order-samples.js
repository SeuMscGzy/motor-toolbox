/* Deterministic teaching signals; scenario-specific injections, not a coupled motor model. */
(function(root,factory){
  const api=factory();
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.MotorOrderSamples=api;
})(globalThis,function(){
  'use strict';
  const fs=6400, poles=4, carrier=1600, N=2048;
  const names=['i_a[A]','i_b[A]','i_c[A]','i_d[A]','i_q[A]','机壳振动[m/s²]','Vdc[V]','桥臂电压示意[V]'];
  const terms=[[1,4,0],[-1,.11,.17],[-5,.27,.31],[7,.17,-.42],[-11,.10,.26],[13,.06,.73]];
  function generate(rpm){
    if(rpm!==1500&&rpm!==2250) throw new RangeError('Select a defined teaching operating point.');
    const fm=rpm/60, fe=poles*fm;
    return {names:names.slice(), fs,fm,fe,carrier,poles,rpm,rows:Array.from({length:N},(_,k)=>{
      const t=k/fs, m=2*Math.PI*fm*t, theta=2*Math.PI*fe*t, w=2*Math.PI*carrier*t;
      const abc=[0,-2*Math.PI/3,2*Math.PI/3].map(phase=>terms.reduce((y,[order,amp,phi])=>y+amp*Math.cos(order*theta+phi+phase),0));
      const d=terms.reduce((y,[order,amp,phi])=>y+amp*Math.cos((order-1)*theta+phi),0);
      const q=terms.reduce((y,[order,amp,phi])=>y+amp*Math.sin((order-1)*theta+phi),0);
      const vib=.55*Math.cos(m)+.26*Math.sin(2*m+.1)+.10*Math.sin(6*theta+.2);
      const vdc=48+.6*Math.cos(2*theta)+.25*Math.cos(6*theta+.3);
      const leg=24+11*Math.cos(theta)+5*Math.cos(w)+1.4*Math.cos(w-theta)+1.1*Math.cos(w+theta);
      return [t,...abc,d,q,vib,vdc,leg];
    })};
  }
  function csv(record){
    return ['time_s,'+record.names.join(','),...record.rows.map(row=>row.map(v=>v.toFixed(10)).join(','))].join('\n')+'\n';
  }
  return {generate,csv};
});
