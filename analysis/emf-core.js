/* Offline reduction of a captured open-circuit line voltage.
   The fit is in electrical turns; no voltage peaks are taken from the FFT.
   Do not infer winding connection or absence of current from a file name. */
(function(root,factory){
  const local=typeof module==='object'&&module.exports;
  if(local)module.exports=factory(require('./drive-core.js'),require('./motor-results-core.js'),require('./harmonic-fit.js'));
  else root.MotorEmf=factory(root.DriveCore,root.MotorResults,root.MotorHarmonics);
})(globalThis,function(drive,results,harmonics){
  'use strict';
  const tau=2*Math.PI;
  const fail=t=>{throw Error(t);};
  // Count rising crossings independently of p. Hysteresis is for arming;
  // the crossing itself is linearly interpolated at the midrange voltage.
  function crossingOrder(values,turns,min,max){
    const center=min+(max-min)/2,arm=center-.15*(max-min);
    let ready=values[0]<arm,start=null,end=null,count=0;
    for(let i=1;i<values.length;i++){
      if(values[i]<arm)ready=true;
      if(ready&&values[i-1]<=center&&values[i]>center){
        const t=(center-values[i-1])/(values[i]-values[i-1]);
        end=turns[i-1]+t*(turns[i]-turns[i-1]);
        if(start===null)start=end;
        count++;ready=false;
      }
    }
    return count>=2?(count-1)/(end-start):null;
  }
  // Inspect one electrical revolution at a time, not instantaneous
  // encoder differences which can be dominated by quantization.
  function speedSpread(rows,cycles){
    let j=1,worst=0;
    function at(c){
      while(j<rows.length-1&&cycles[j]<c)j++;
      const w=(c-cycles[j-1])/(cycles[j]-cycles[j-1]);
      return rows[j-1][0]*(1-w)+rows[j][0]*w;
    }
    const n=Math.floor(cycles.at(-1)+1e-9);
    const span=cycles.at(-1)/n;
    let last=rows[0][0];
    for(let i=1;i<=n;i++){
      const end=i===n?rows.at(-1)[0]:at(i*span);
      worst=Math.max(worst,Math.abs((rows.at(-1)[0]-rows[0][0])/n/(end-last)-1));
      last=end;
    }
    return worst*100;
  }
  function inspect(data,options){
    const {poles,confirmed,signal,shaft}=options;
    if(!confirmed)fail('请先确认记录来自星形绕组、开路匀速工况，且所选电压是两相端子间的线电压。');
    if(!(Number.isInteger(poles)&&poles>=1&&poles<=256))fail('极对数应为 1 至 256 的整数，不能填磁极总数。');
    const voltage=drive.readColumn(data,signal,'开路线电压','V');
    const name=drive.describe(data.names[signal]).id,axis=drive.describe(data.names[shaft]||'').id;
    if(/bus|vdc|dcv|udc|dcu|母线|直流|相电压|phase|(?:^|line)(?:ua|ub|uc|va|vb|vc|ea|eb|ec|vd|vq|ud|uq)$|cmd|ref|目标|指令|给定/.test(name))
      fail('请选择开路线电压，不能用相电压、母线电压或控制器的给定值。');
    if(/ref|cmd|target|setpoint|指令|目标|给定|电角|电气|electr|erpm|the?tae|anglee|omegae/.test(axis))
      fail('请用实际机械转速或已展开的机械轴角，不能用给定或电角度。');
    const motion=results.motion(data,{start:data.rows[0]?.[0],end:data.rows.at(-1)?.[0],...options});
    const {rows,turns,span,direction,largestGap}=motion;
    if(poles*largestGap>1/16+1e-10)
      fail('相邻样点跨过了 1/16 个电周期，无法分开基波和高次分量。请核对极对数、时间间隔和采样率。');
    const n=rows.length,start=rows[0][0],end=rows.at(-1)[0],duration=end-start;
    const cycles=new Float64Array(n),values=new Float64Array(n),meanRpm=60*span/duration;
    const frequency=poles*span/duration;
    let min=Infinity,max=-Infinity,mean=0;
    for(let i=0;i<n;i++){
      const v=voltage(rows[i]);
      if(!(Number.isFinite(v)&&(!i||rows[i][0]>rows[i-1][0])))fail('检查时间戳及线电压数值。');
      values[i]=v;cycles[i]=turns[i]*poles;
      mean+=(v-mean)/(i+1);min=Math.min(min,v);max=Math.max(max,v);
    }
    if(!(max>min&&Number.isFinite(mean)&&frequency>0&&Number.isFinite(frequency)))
      fail('没有可用的交流变化，请检查电压与轴数据。');
    const spread=speedSpread(rows,cycles);
    if(!(spread<=2+1e-9))fail('分段转速偏离均速超过 2%。请截取匀速段，分别计算不同转速下的磁链。');
    const measured=crossingOrder(values,turns,min,max);
    if(measured!==null&&Math.abs(measured/poles-1)>.10)
      fail('电压上穿幅值中线的间隔约对应每机械圈 '+Number(measured.toPrecision(4))+' 个周期，与所填极对数不符。请检查极对数、噪声和轴数据单位。');
    // One cycle per unit of the independent coordinate. fitPhase uses
    // actual abscissae, so a fractional last revolution need not be cut.
    const fit=harmonics.fitPhase({n,values,times:cycles,fs:(n-1)/cycles[n-1],mean},1,7);
    const {rms:lineRms,peak:linePeak,re,im}=fit.items[0];
    if(!(lineRms>0&&lineRms>=.5*fit.acRms&&Number.isFinite(fit.thd)))
      fail('对应极对数的基波太弱。核对速度标度、极对数与电压波形，暂不换算磁链。');
    const phasePeak=linePeak/Math.sqrt(3),flux=phasePeak/(tau*frequency);
    const kt=1.5*poles*flux,ke=linePeak*1000/meanRpm;
    if(![flux,kt,ke,fit.dc,meanRpm].every(Number.isFinite)||flux<=0)fail('数值超出范围，请检查时间和电压单位。');
    const fundamental=new Float64Array(n);
    let peakIndex=0,flat=false,same=0;
    for(let i=0;i<n;i++){
      const a=tau*cycles[i];
      fundamental[i]=re*Math.cos(a)+im*Math.sin(a);
      if(fundamental[i]>fundamental[peakIndex])peakIndex=i;
      if(i===0||values[i]!==values[i-1])same=i;
      if((values[i]===min||values[i]===max)&&i-same>=3&&cycles[i]-cycles[same]>.035)flat=true;
    }
    const warnings=[];
    if(!voltage.unit)warnings.push('电压列未标单位，按 V 计算');
    if(measured===null)warnings.push('上穿点不足，未独立核对极对数');
    if(flat)warnings.push('极值处有平台，请复查削顶或量化');
    if(fit.residualRms>.05*lineRms)warnings.push('七次拟合后的残差超过基波有效值的 5%，请检查转速同步性和波形');
    return {rows,cycles,values,fundamental,n,start,end,peakIndex,poles,measured,speed:direction*meanRpm,spread,
      frequency,lineRms,linePeak,phasePeak,flux,kt,ke,warnings,dc:fit.dc,residual:fit.residualRms,thd:fit.thd*100,
      harmonics:fit.items.map(h=>h.rms)};
  }
  function table(z){
    const fields={pole_pairs:z.poles,observed_order:z.measured??'',mechanical_rpm:z.speed,speed_spread_pct:z.spread,
      electrical_Hz:z.frequency,line_rms_1_V:z.lineRms,line_peak_1_V:z.linePeak,phase_peak_1_V:z.phasePeak,
      flux_Wb:z.flux,kt_Nm_per_A_peak:z.kt,ke_Vpk_LL_per_krpm:z.ke,dc_V:z.dc,thd_2_7_pct:z.thd,
      fit_residual_rms_V:z.residual,open_circuit_wye_confirmed:1,notes:z.warnings.join('、')};
    z.harmonics.forEach((rms,i)=>{if(i>0)fields['line_rms_'+(i+1)+'_V']=rms;});
    const blank=Array(Object.keys(fields).length).fill('');
    return [['time_s','elapsed_electrical_cycles','line_V','line_fundamental_V','remainder_after_dc_and_fundamental_V',
      ...Object.keys(fields)],...z.rows.map((r,i)=>[r[0],z.cycles[i],z.values[i],z.fundamental[i],
        z.values[i]-z.dc-z.fundamental[i],...(i===0?Object.values(fields):blank)])];
  }
  return {inspect,table};
});
