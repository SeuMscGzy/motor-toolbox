/* Current tracking, voltage envelope and angle-consistency measurements. */
(function(root,factory) {
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./drive-core.js'):root.DriveCore);
  if(server)module.exports=api;
  else root.MotorLoop=api;
})(globalThis,function(core){
  'use strict';
  const {number,positive,fail,span,channels,describeTrace,stretches}=core;
  const have=v=>Number.isInteger(v)&&v>=0;
  function table(keys){
    const names=keys.slice();
    const map=Object.fromEntries(names.map((s,i)=>[s,i+1]));
    const rows=[];
    return {names,rows,map};
  }
  function differences(rows,m,label,axis){
    const errors=describeTrace(rows,r=>r[m[label]]);
    return {...errors,axis,at:rows[errors.absAt][0]};
  }
  function tracking(data,c,opt={}){
    const range=span(data,opt);
    const pairs=[
      ['id','idRef','d'],['iq','iqRef','q']
    ].filter(([fb,ref])=>have(c[fb])||have(c[ref]));
    if(!pairs.length)fail('至少选择一组同轴的给定和反馈。');
    const spec=[],labels=[];
    for(const [fb,ref,axis] of pairs){
      spec.push([ref,axis+' 轴给定','A'],[fb,axis+' 轴反馈','A']);
      labels.push(fb+'_ref_A',fb+'_A','e'+axis+'_A');
    }
    const requested=['ud','uq','bus'].some(t=>have(c[t]));
    const flag=have(c.limited);
    let ratio=null,threshold=null;
    if(requested){
      spec.push(['ud','d 轴电压','V'],['uq','q 轴电压','V'],['bus','直流母线电压','V']);
      labels.push('ud_V','uq_V','udc_V','u_mag_V','u_limit_V','margin_V','usage_pct');
      if(!['svpwm','spwm'].includes(opt.pwm??'svpwm'))fail('请选择正确的调制方式。');
      const cap=positive(opt.available??100,'可用电压比例');
      if(cap>100)fail('可用电压比例不能超过 100%。');
      ratio=cap/100*(opt.pwm==='spwm'?.5:1/Math.sqrt(3));
      threshold=number(opt.warning??95,'关注阈值',1,100);
    }
    if(flag){
      spec.push(['limited','限幅标志']);
      labels.push('limited');
    }
    const reads=channels(data,c,spec),series=table(labels);
    const {rows,map:m}=series;
    for(let k=range.first;k<=range.last;k++){
      const r=data.rows[k],row=[r[0]];
      for(const [fb,ref] of pairs){
        const target=reads[ref](r),actual=reads[fb](r);
        row.push(target,actual,target-actual);
      }
      if(requested){
        const bus=reads.bus(r);
        if(!(bus>0))fail('第 '+(k+1)+' 个样本的母线电压不大于零，无法计算利用率。请核对量程或缩小选区。');
        const d=reads.ud(r),q=reads.uq(r),mag=Math.hypot(d,q),limit=ratio*bus,usage=mag/limit*100;
        if(!Number.isFinite(usage))fail('第 '+(k+1)+' 个样本的电压读数超出可计算范围。');
        row.push(d,q,bus,mag,limit,limit-mag,usage);
      }
      if(flag){
        const bit=reads.limited(r);
        if(bit!==0&&bit!==1)fail('限幅标志须为独立的 0 或 1。请核对第 '+(k+1)+' 个样本或取消选择该列。');
        row.push(bit);
      }
      rows.push(row);
    }
    const axes=pairs.map(([fb,ref,axis])=>differences(rows,m,'e'+axis+'_A',axis));
    const voltage=requested?{
      pwm:opt.pwm??'svpwm',ratio,threshold,
      usage:describeTrace(rows,r=>r[m.usage_pct]),
      margin:describeTrace(rows,r=>r[m.margin_V]),
      bus:describeTrace(rows,r=>r[m.udc_V]),
      high:stretches(rows,r=>r[m.usage_pct]>=threshold-1e-8),
      above:stretches(rows,r=>r[m.usage_pct]>100+1e-8)
    }:null;
    const limits=flag?stretches(rows,r=>r[m.limited]===1):null;
    return {series,range,axes,voltage,limits,reads};
  }

  function project(a,b,c,theta) {
    const alpha=(2*a-b-c)/3,beta=(b-c)/Math.sqrt(3);
    const co=Math.cos(theta),si=Math.sin(theta);
    return [alpha*co+beta*si,beta*co-alpha*si];
  }
  function transform(data,c,opt={}){
    const range=span(data,opt);
    const reconstruct=opt.reconstruct===true;
    if(!reconstruct&&!have(c.ic))fail('请选择 C 相，或明确勾选按两相重建。');
    const spec=[['ia','A 相电流','A'],['ib','B 相电流','A'],['angle','位置角','angle']];
    if(!reconstruct)spec.push(['ic','C 相电流','A']);
    const axes=['d','q'].filter(axis=>have(c['i'+axis]));
    for(const axis of axes)spec.push(['i'+axis,axis+' 轴已记录电流','A']);
    const reads=channels(data,c,spec);
    const {kind='electrical',angleUnit='rad',direction=1,offset=0}=opt;
    if(!['electrical','mechanical'].includes(kind))fail('请注明角度类型。');
    const p=kind==='mechanical'?opt.poles:1;
    if(!Number.isSafeInteger(p)||p<1)fail('机械角换算须填写正整数极对数。');
    if(!['deg','rad'].includes(angleUnit)||![1,-1].includes(direction))fail('请检查位置角单位和角度方向。');
    if(reads.angle.unit && reads.angle.unit!==angleUnit)fail('位置角列名与所选角度单位不符。请核对单位。');
    number(offset,'电角度补偿值（°）');
    const factor=(angleUnit==='deg'?Math.PI/180:1)*p*direction;
    const keys=['ia_A','ib_A','ic_A','theta_e_rad','id_calc_A','iq_calc_A'];
    if(!reconstruct)keys.push('i_sum_A');
    for(const axis of axes)keys.push('i'+axis+'_log_A','delta_i'+axis+'_A');
    const series=table(keys);
    const {rows,map:m}=series;
    for(let k=range.first;k<=range.last;k++){
      const r=data.rows[k],a=reads.ia(r),b=reads.ib(r),z=reconstruct?-a-b:reads.ic(r);
      const angle=reads.angle(r)*factor+offset*(Math.PI/180);
      if(!Number.isFinite(angle)||Math.abs(angle)>1e12)fail('角度范围过大，请核对单位和原点。');
      const [d,q]=project(a,b,z,angle);
      const row=[r[0],a,b,z,angle,d,q];
      if(!reconstruct)row.push(a+b+z);
      for(const axis of axes){
        const logged=reads['i'+axis](r);
        row.push(logged,(axis==='d'?d:q)-logged);
      }
      rows.push(row);
    }
    const discrepancy=axes.map(axis=>differences(rows,m,'delta_i'+axis+'_A',axis));
    const current=['d','q'].map(axis=>({axis,...describeTrace(rows,r=>r[m['i'+axis+'_calc_A']])}));
    const sum=!reconstruct?describeTrace(rows,r=>r[m.i_sum_A]):null;
    return {series,range,discrepancy,current,sum,reconstruct,reads,kind,angleUnit,direction,offset,p};
  }
  return {tracking,project,transform};
});
