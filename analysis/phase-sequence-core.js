/* Per-order three-phase decomposition in a constant-frequency interval.
   Angles use cosines referenced to the first selected sample. No resampling,
   unmeasured C phase or rotor zero is inferred from the currents. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(
    require('./motor-results-core.js'),require('./harmonic-fit.js'));
  else root.MotorSequences=factory(root.MotorResults,root.MotorHarmonics);
})(globalThis,function(core,harmonics){
  'use strict';

  const fail=message=>{throw Error(message);};
  const entries=[['positive',1],['negative',-1],['zero',0]];

  function measure(data,{a,b,c,start,end,frequency,order=13,direction=1}){
    if(![1,-1].includes(direction))fail('请选择同步坐标系的旋向。');
    if(!data?.names||!data?.rows?.length)fail('请先选择同步记录的三相电流。');
    const indices=core.columns(data,[a,b,c]);
    const {first,rows}=core.windowRows(data,start,end,64);
    const n=rows.length,t0=rows[0][0],last=rows[n-1][0],dt=(last-t0)/(n-1),fs=1/dt;
    if(n>250000||!Number.isFinite(fs)||!(dt>0))fail('请检查时间列，并将选区限制在 25 万点以内。');
    const times=new Float64Array(n);
    let jitter=0;
    for(let j=0;j<n;j++){
      times[j]=rows[j][0]-t0;
      if(j)jitter=Math.max(jitter,Math.abs((times[j]-times[j-1])/dt-1));
    }
    // Same admission criterion as the FFT desk. Use the actual timestamps
    // in the joint fit even with sub-percent variation in interval length.
    if(!Number.isFinite(jitter)||jitter>.01+1e-12)
      fail('所选时段的最大采样间隔偏差超过 1%。请检查缺帧，或换用连续的稳态区间。');
    const axes=indices.map((index,i)=>{
      const values=new Float64Array(n),origin=rows[0][index];
      let meanDelta=0;
      for(let j=0;j<n;j++){
        const v=rows[j][index];
        if(!Number.isFinite(v))fail('ABC'[i]+' 相在第 '+(first+j+1)+' 个样本处缺少有效读数。');
        values[j]=v;
        meanDelta+=(v-origin)/n;
      }
      return harmonics.fitPhase({n,fs,values,times,mean:origin+meanDelta},frequency,order);
    });
    const {used,periods,ceiling}=axes[0];
    const scale=Math.max(...axes.map(axis=>axis.acRms));
    if(!(scale>0))fail('三相都没有交流变化。要检查静态读数，请切换到零点与采样标定。');
    // A display floor, not a detection threshold. CSV retains the raw RMS.
    const floor=scale*1e-9;
    const rowsByOrder=[];
    for(let h=1;h<=used;h++){
      // Re(c exp(jωt)) = re cos(ωt) − im sin(ωt). The fitted sine
      // coefficient has the opposite sign to the phasor's imaginary part.
      const phasors=axes.map(axis=>{
        const {re,im}=axis.items[h-1];
        return {re:re/Math.SQRT2,im:-im/Math.SQRT2};
      });
      const parts=entries.map(([key,sign])=>{
        const {re,im,rms}=core.sequencePhasor(phasors,sign);
        const phase=rms>floor?Math.atan2(im,re)*180/Math.PI:null;
        const statorOrder=sign?h*sign:null;
        // Zero-sequence currents do not produce a rotating alpha-beta term.
        const dqOrder=sign?statorOrder-direction:null;
        return {key,sign,h,re,im,rms,phase,statorOrder,dqOrder,
          statorHz:sign?frequency*statorOrder:null,dqHz:sign?frequency*dqOrder:null};
      });
      const largest=parts.reduce((p,q)=>q.rms>p.rms?q:p);
      rowsByOrder.push({h,hz:h*frequency,parts,lead:largest.rms>floor?largest:null,
        abc:axes.map(axis=>axis.items[h-1].rms)});
    }
    const maxOf=items=>items.reduce((p,q)=>q&&(!p||q.rms>p.rms)?q:p,null);
    const peak=maxOf(rowsByOrder.slice(1).map(r=>r.lead));
    const fundamental=rowsByOrder[0];
    const residual=Math.max(...axes.map(v=>v.residualRms));
    const quiet=axes.map((axis,i)=>axis.acRms<=floor?'ABC'[i]:'').join('');
    return {start:t0,end:last,n,first,fs,periods,frequency,order,used,direction,jitter,ceiling,
            axes,rows:rowsByOrder,floor,peak,fundamental,residual,quiet};
  }

  // Opposite rotation at the same absolute dq frequency. The counterpart
  // need not be present, and a clipped upper order never means zero current.
  function counterpart(result,part){
    if(!part||!part.sign||!part.dqOrder)return null;
    const order=result.direction-part.dqOrder;
    if(!order)return null; // would require a stationary, non-oscillating term
    const h=Math.abs(order),sign=Math.sign(order);
    const other=result.rows[h-1]?.parts.find(p=>p.sign===sign);
    return {h,sign,dqOrder:-part.dqOrder,dqHz:-part.dqHz,part:other??null};
  }

  function table(result,unit){
    const r=result;
    const data=[['start_s','end_s','points','sample_hz','f1_hz','sync_direction','max_requested','max_fitted',
      'order','frequency_hz','sequence','unit','rms','a_phase_deg_cos','stator_order','stator_hz','dq_order','dq_hz',
      'a_rms','b_rms','c_rms','residual_a_rms','residual_b_rms','residual_c_rms']];
    const residual=r.axes.map(v=>v.residualRms);
    for(const item of r.rows)for(const p of item.parts){
      data.push([r.start,r.end,r.n,r.fs,r.frequency,r.direction,r.order,r.used,item.h,item.hz,p.key,unit||'unspecified',
                 p.rms,p.phase,p.statorOrder,p.statorHz,p.dqOrder,p.dqHz,...item.abc,...residual]);
    }
    return data;
  }
  return {measure,counterpart,table};
});
