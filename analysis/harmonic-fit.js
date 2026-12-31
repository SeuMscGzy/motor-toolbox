/* Joint harmonic regression on the *unwindowed* samples in a selected FFT window.
   The FFT and the fitted sinusoids are independent readouts. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.MotorHarmonics=api;
})(globalThis, function(){
  'use strict';
  const tau=2*Math.PI;
  const fail=m=>{throw Error(m);};
  const maxOrder=50;

  // A coarse FFT peak is a candidate, not proof of the electrical fundamental.
  // Refine it on the original time base by maximizing Hann-weighted projection.
  function estimate(frame,bin){
    const k=bin??frame.peaks[0]?.i;
    if(!Number.isInteger(k)||k<1||k>=frame.bins.length-1)
      fail('没有可细化的非零峰值。请根据工况填写基波频率。');
    const {n,times,values,df,fs,mean}=frame;
    let l=Math.max(.5,k-.7)*df,r=Math.min(fs/2,(k+.7)*df);
    const y=Float64Array.from(values,(v,j)=>(v-mean)*(.5-.5*Math.cos(tau*j/n)));
    const strength=f=>{
      let c=0,s=0;
      for(let i=0;i<n;i++){
        const a=tau*f*times[i];
        c+=y[i]*Math.cos(a);s+=y[i]*Math.sin(a);
      }
      return c*c+s*s;
    };
    const g=(Math.sqrt(5)-1)/2;
    let a=r-g*(r-l),b=l+g*(r-l),x=strength(a),y2=strength(b);
    for(let j=0;j<25;j++){
      if(x<y2){
        l=a;a=b;x=y2;b=l+g*(r-l);y2=strength(b);
      }else{
        r=b;b=a;y2=x;a=r-g*(r-l);x=strength(a);
      }
    }
    if(!(Math.max(x,y2)>0))fail('未发现可用的交流分量。');
    return (l+r)/2;
  }

  // Unknowns are [constant, cos(ωt), sin(ωt), ..., cos(hωt), sin(hωt)].
  // Products of basis functions are sums of harmonics of order <= 2h.
  // Accumulate these moments once to avoid a large sample-by-order matrix.
  function leastSquares(frame,f,h) {
    const {n,times,values,mean}=frame;
    const m=2*h+1, cosine=new Float64Array(m),sine=new Float64Array(m);
    const rhs=new Float64Array(m);
    cosine[0]=n;
    for(let i=0;i<n;i++){
      const theta=tau*f*times[i],c=Math.cos(theta),s=Math.sin(theta),v=values[i]-mean;
      let co=1,si=0;
      rhs[0]+=v;
      for(let k=1;k<m;k++){
        const prev=co;
        co=c*co-s*si;si=s*prev+c*si;
        cosine[k]+=co;sine[k]+=si;
        if(k<=h){rhs[2*k-1]+=v*co;rhs[2*k]+=v*si;}
      }
    }
    function inner(i,j){
      const a=(i+1)>>1,b=(j+1)>>1;
      // Here i>=j, hence a>=b.
      const c1=i===0 || (i&1),c2=j===0 || (j&1);
      if(c1&&c2)return .5*(cosine[a-b]+cosine[a+b]);
      if(!c1&&!c2)return .5*(cosine[a-b]-cosine[a+b]);
      if(c1)return .5*(sine[a+b]-sine[a-b]);
      return .5*(sine[a+b]+sine[a-b]);
    }
    // Unpivoted Cholesky is restricted to resolved, well-separated frequencies.
    // Refuse singular or nearly collinear bases (e.g. a tone at Nyquist).
    const L=Array.from({length:m},(_,k)=>new Float64Array(k+1));
    for(let i=0;i<m;i++){
      for(let j=0;j<=i;j++){
        let v=inner(i,j);
        for(let k=0;k<j;++k)v-=L[i][k]*L[j][k];
        if(i===j){
          if(!(v/n>1e-7))fail('频率分量无法分离。请增大点数或降低最高阶次。');
          L[i][j]=Math.sqrt(v);
        }else L[i][j]=v/L[j][j];
      }
    }
    for(let i=0;i<m;i++){
      for(let j=0;j<i;j++)rhs[i]-=L[i][j]*rhs[j];
      rhs[i]/=L[i][i];
    }
    for(let i=m-1;i>=0;i--){
      for(let j=i+1;j<m;j++)rhs[i]-=L[j][i]*rhs[j];
      rhs[i]/=L[i][i];
    }
    return rhs;
  }

  // Single-channel THD requires a usable fundamental as denominator. A
  // phase in a three-channel recording may instead be constant or missing
  // that component. Keep its absolute coefficients and report no ratio.
  function solve(frame,frequency,order,threePhase){
    const limit=threePhase?250000:65536;
    if(!frame || !Number.isInteger(frame.n) || frame.n<64 || frame.n>limit ||
        !(frame.fs>0)||!Number.isFinite(frame.fs)||frame.values?.length!==frame.n ||
        frame.times?.length!==frame.n||!Number.isFinite(frame.mean))
      fail(threePhase?'选取 64 至 250000 个有效样本。':'请先选择一个有效的 FFT 窗。');
    if(!Number.isFinite(frequency)||frequency<=0)fail('请填写大于零的基波频率（Hz）。');
    if(!Number.isInteger(order)||order<2||order>maxOrder)
      fail('最高阶次须为 2 至 '+maxOrder+' 的整数。');
    const {n,times,values,fs,mean}=frame;
    const periods=n*(frequency/fs);
    if(periods<2-1e-9)fail(threePhase?'分析窗不足两个基波周期。请扩大选区，或检查电气基波频率。':'窗长不足两个基波周期。请增加 FFT 点数，或检查基波频率。');
    let gap=0,energy=0;
    for(let i=0;i<n;++i){
      if(!Number.isFinite(times[i])||!Number.isFinite(values[i])||i>0&&!(times[i]>times[i-1]))
        fail('请先检查记录中的读数及时间戳。');
      if(i)gap=Math.max(gap,times[i]-times[i-1]);
      energy+=(values[i]-mean)**2;
    }
    // Leave a strict gap to the Nyquist limit even on an exactly uniform grid.
    const ceiling=Math.min(fs/2,.5/gap);
    const used=Math.min(order,Math.floor((ceiling/frequency)*(1-1e-10)));
    if(used<2)fail('二次谐波已到达采样上限。请核对基波，或使用更高采样率的记录。');
    if(!threePhase&&!(energy>0))fail('没有交流变化，无法计算基波占比。');
    const coef=leastSquares(frame,frequency,used);
    let residual=0;
    for(let j=0;j<n;++j){
      const t=tau*frequency*times[j],c=Math.cos(t),s=Math.sin(t);
      let val=coef[0],co=1,si=0;
      for(let k=1;k<=used;k++){
        const old=co;
        co=c*co-s*si;si=s*old+c*si;
        val+=co*coef[2*k-1]+si*coef[2*k];
      }
      residual+=((values[j]-mean)-val)**2;
    }
    const acRms=Math.sqrt(energy/n),residualRms=Math.sqrt(residual/n);
    const base=Math.hypot(coef[1],coef[2]);
    const usable=base>acRms*1e-7;
    if(threePhase&&![acRms,base,residualRms].every(Number.isFinite))fail('幅值超出计算范围。请检查电流单位和读数。');
    if((!usable&&!threePhase)||!Number.isFinite(base)||!Number.isFinite(residualRms))
      fail('给定基波太弱，无法可靠地作分母。请核对基波和通道，dq 纹波可直接读取频谱。');
    const items=[];
    let squares=0;
    for(let k=1;k<=used;k++){
      const re=coef[2*k-1],im=coef[2*k],peak=Math.hypot(re,im);
      const phase=peak>acRms*1e-8?Math.atan2(-im,re)*180/Math.PI:null;
      const hz=frequency*k;
      const relative=usable?peak/base:null;
      if(k>1)squares+=relative*relative;
      items.push({order:k,hz,peak,rms:peak/Math.SQRT2,phase,relative,bin:Math.round(hz*n/fs),re,im});
    }
    return {frequency,requested:order,used,periods,ceiling,base,acRms,dc:mean+coef[0],
            residualRms,items,thd:usable?Math.sqrt(squares):null};
  }
  function fit(frame,frequency,order=13){
    return solve(frame,frequency,order,false);
  }
  function fitPhase(frame,frequency,order){
    return solve(frame,frequency,order,true);
  }
  function fromShaft(rpm,poles){
    if(!Number.isFinite(rpm)||rpm===0||!Number.isInteger(poles)||poles<1||
        !Number.isFinite(Math.abs(rpm)*poles/60))fail('请给出非零机械转速和正整数极对数。');
    return Math.abs(rpm)*poles/60;
  }
  return {fit,fitPhase,estimate,fromShaft,maxOrder};
});
