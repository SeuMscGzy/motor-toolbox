/* Shared operations on normalized recordings. Column indices exclude time.
   Row indices include both endpoints. Only the self-contained CSV leaves this layer. */
(function(root,factory){
  const server=typeof module==='object' && module.exports;
  const api=factory(server?require('./record-data.js'):root.MotorData);
  if(server)module.exports=api;
  else root.DriveCore=api;
})(globalThis,function(io){
  'use strict';
  const tau=2*Math.PI;
  const fail=text=>{throw Error(text);};
  function number(v,title,low=-Infinity,high=Infinity){
    if(!Number.isFinite(v)||v<low||v>high)fail('请检查'+title+'。');
    return v;
  }
  function positive(v,title){
    if(!(v>0&&Number.isFinite(v)))fail(title+'须大于 0。');
    return v;
  }
  function span(data,options={},minimum=2){
    const rows=data.rows;
    if(!Array.isArray(rows)||rows.length<minimum)fail('本项分析至少需要 '+minimum+' 点记录。');
    const start=options.start??rows[0][0],end=options.end??rows.at(-1)[0];
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<rows[0][0]||end>rows.at(-1)[0]||start>=end)
      fail('起止时间须在记录内，且结束晚于开始。');
    let first=io.nearest(rows,start),last=io.nearest(rows,end);
    // Include a boundary if it only differs by floating-point rounding in a unit conversion.
    const tol=t=>Math.max(1e-15,Math.abs(t))*Number.EPSILON*4;
    if(rows[first][0]<start-tol(start))first++;
    if(rows[last][0]>end+tol(end))last--;
    if(last-first+1<minimum)fail('所选时间段至少需要 '+minimum+' 个样本。');
    return {first,last,start:rows[first][0],end:rows[last][0],n:last-first+1};
  }

  const units={
    'ua':['A',1e-6], 'a':['A',1], 'ma':['A',.001], 'ka':['A',1000], '安':['A',1], '安培':['A',1], '毫安':['A',.001], '微安':['A',1e-6],
    'uv':['V',1e-6], 'v':['V',1], 'mv':['V',.001], 'kv':['V',1000], '伏':['V',1], '伏特':['V',1], '毫伏':['V',.001],
    'rev':['rev',1], 'rad':['rad',1], 'deg':['deg',1], '°':['deg',1], '度':['deg',1],
    's':['μs',1e6], 'ms':['μs',1000], 'us':['μs',1], 'ns':['μs',.001],
    '毫秒':['μs',1000], '微秒':['μs',1], '纳秒':['μs',.001], '秒':['μs',1],
    'hz':['Hz',1], 'rpm':['rpm',1], 'r/min':['rpm',1], 'r/s':['rpm',60],
    'nm':['N·m',1], 'n·m':['N·m',1], '%':['%',1], 'pu':['pu',1],
    'mw':['W',.001], 'khz':['Hz',1000], 'mhz':['Hz',1e6], 'rad/s':['rad/s',1], 'deg/s':['deg/s',1], 'w':['W',1],'kw':['W',1000],
  };
  // Single-letter phase names like i_a are not current-unit suffixes.
  function describe(label){
    const {word,base,unit:display,raw}=io.signalLabel(label);
    const key=display.toLowerCase().replace(/[μµ]/g,'u');
    const unit=Object.hasOwn(units,key)?units[key]:null;
    const id=base.toLowerCase().replace(/[\s_./()\-·]/g,'');
    return {id,name:word,unit:unit?.[0]||display,factor:unit?.[1]??1,printed:raw};
  }
  const aliases={
    idRef:/^(?:id(?:ref|reference|cmd|set|setpoint|sp|target|\*|给定|指令)|(?:ref|cmd|target)id|d轴电流(?:给定|指令|目标))$/,
    iqRef:/^(?:iq(?:ref|reference|cmd|set|setpoint|sp|target|\*|给定|指令)|(?:ref|cmd|target)iq|q轴电流(?:给定|指令|目标))$/,
    id:/^(?:id(?:fb|fdb|feedback|meas|measured|actual|sense|反馈|实测)?|d轴电流(?:实测|反馈)?|currentd)$/,
    iq:/^(?:iq(?:fb|fdb|feedback|meas|measured|actual|sense|反馈|实测)?|q轴电流(?:实测|反馈)?|currentq)$/,
    ud:/^(?:(?:u|v)d(?:ref|cmd|out|applied|sat|lim)?|d轴电压|voltaged)$/,
    uq:/^(?:(?:u|v)q(?:ref|cmd|out|applied|sat|lim)?|q轴电压|voltageq)$/,
    bus:/^(?:[uv](?:dc|bus|dcbus|link|batt)|bus|dcbus|busvoltage|vbusvoltage|dcvoltage|dc[uv]|母线(?:电压)?|直流母线(?:电压)?)$/,
    limited:/^(?:lim(?:it|ited)?|[uv]lim(?:it|ited)?|saturated|saturation|sat|satflag|voltagelimited|限幅标志|电压限幅|饱和标志)$/,
    ia:/^(?:i[au]|phasecurrenta|phasea|i?phasea|phaseacurrent|currenta|a相(?:电流)?|a|电流a)$/,
    ib:/^(?:i[bv]|phasecurrentb|phaseb|i?phaseb|phasebcurrent|currentb|b相(?:电流)?|b|电流b)$/,
    ic:/^(?:i[cw]|phasecurrentc|phasec|i?phasec|phaseccurrent|currentc|c相(?:电流)?|c|电流c)$/,
    angle:/^(?:theta(?:e|el|elec|electrical|m|mech|mechanical)?|elec(?:tric|trical)?angle|angle(?:e|el|elec|electrical|m|mech)?|shaftangle|机械角(?:度)?|电角(?:度)?|转子位置)$/,
    gateH:/^(?:pwmh|pwmhigh|hpwm|hipwm|highsidepwm|上路pwm|上管pwm|高侧pwm|互补上路)$/,
    gateL:/^(?:pwml|pwmlow|lpwm|lopwm|lowsidepwm|下路pwm|下管pwm|低侧pwm|互补下路)$/,
    edge:/^(?:edge|left|laste?dge|leftedge|rise|edge1|前沿|前开关沿)$/,
    trigger:/^(?:trigger|adctrigger|trig|soc|startacq|触发|采样开始)$/,
    hold:/^(?:hold|sampleend|acqend|capend|保持|采集结束)$/,
    nextEdge:/^(?:nextedge|rightedge|right|edge2|后沿|后开关沿)$/,
    eoc:/^(?:eoc|adcend|adceoc|conversionend|转换完成|转换结束)$/,
    write:/^(?:write|pwmwrite|shadowwrite|comparewrite|regwrite|写入|写比较值)$/,
    target:/^(?:target|loadtarget|targetload|deadline|目标装载|装载截止)$/,
    loaded:/^(?:loaded|loadactual|actualload|measuredload|实测装载|实际装载)$/,
    ref:/^(?:ref|reference|cmd|command|setpoint|desired|target|给定|目标|指令|(?:speed|rpm|velocity|w|torque|current|转速|速度|位置|电流)(?:ref|cmd|target|给定|指令))$/,
    fb:/^(?:fb|fdb|feedback|meas|measured|actual|speed|rpm|velocity|y|signal|反馈|实测|实际|转速|(?:speed|rpm|velocity|w|torque|current|转速|速度|位置|电流)(?:fb|fdb|feedback|meas|actual|实测|反馈))$/,
    tone:/^(?:tone|sinetone|freq|frequency|finj|testfreq|injfreq|excitationfreq(?:uency)?|sweepfreq(?:uency)?|stimulusfreq|激励频率|扫频频率|注入频率|测试频率|频点)$/,
    flags:/^(?:flag|flags|trigger|fault|faults|faultword|trip|故障字|故障标志|触发)$/,
  };
  function detect(names){
    const labels=names.map(describe);
    return Object.fromEntries(Object.entries(aliases).map(([role,re])=>{
      const hits=labels.flatMap((s,i)=>re.test(s.id)?[i]:[]);
      // Multiple candidates for one motor quantity need an explicit choice.
      return [role,hits.length===1?hits[0]:-1];
    }));
  }
  // This is an independent pair of position measurements. A commanded
  // angle / desired speed is not a substitute for a reference sensor.
  function angleSignals(names){
    const labels=names.map(describe);
    function unique(test){
      const ids=labels.map((s,i)=>test(s)?i:-1).filter(i=>i>=0);
      return ids.length===1?ids[0]:-1;
    }
    const position=re=>unique(s=>['deg','rad',''].includes(s.unit)&&re.test(s.id));
    const speed=unique(s=>['rpm','rad/s',''].includes(s.unit)&&
      /^(?:rpm|n|rpmmech|mechrpm|speed|speedmeas|measuredspeed|velocity|mech(?:anical)?speed|机械转速|转速|实测转速|转速反馈)$/.test(s.id));
    const reference=position(/^(?:ref|reference|(?:θ|theta|angle|elecangle)(?:e|m)?(?:ref|reference|true)|(?:ref|reference|true)(?:θ|angle|theta)(?:e|m)?|参考角|参考电角度?|参考机械角度?|基准角|参考角度|独立参考角)$/);
    const sensor=position(/^(?:encoder|resolver|(?:encoder|sensor|resolver|meas|measured)(?:angle|θ|theta)(?:e|m)?|(?:θ|theta|angle)(?:e|m)?(?:encoder|sensor|resolver|meas|measured)|编码器(?:角|电角|机械角)度?|传感器角度?|待测(?:电|机械)?角度?|实测(?:电|机械)?角度?|旋变角度?)$/);
    const steady=unique(s=>/^(?:steady|steadyflag|steadystate|plateau|stableflag|稳速标志|稳态标志|稳速段)$/.test(s.id)&&!s.unit);
    return {speed,reference,sensor,steady};
  }
  // Only unambiguous winding recordings may route to parameter estimation.
  // A bus voltage, commanded voltage or current reference is not interchangeable.
  function powerSignals(names){
    const columns=names.map(describe);
    const find=(pattern,units)=>columns.findIndex(c=>pattern.test(c.id)&&(!c.unit||units.includes(c.unit)));
    const v=find(/^(?:(?:odrv\d?)?[uv](?:bus|dc|dcbus|link)|dclinkvoltage|busvoltage|dcvoltage|supplyvoltage|(?:直流|直流母线|母线|电源)电压)$/,['V']);
    const i=find(/^(?:(?:odrv\d?)?i(?:bus|dc|dcbus|link|supply)|buscurrent|dccurrent|supplycurrent|dclinkcurrent|(?:直流|直流母线|母线|电源)电流)$/,['A']);
    const n=find(/^(?:rpm|motor(?:rpm|speed)|mechspeed|shaftspeed|speed|shaftvelocity|机械转速|转速|轴速|轴转速)$/,['rpm','rad/s','deg/s']);
    const t=find(/^(?:torque|shafttorque|torquemeas(?:ured)?|loadtorque|torqueout|(?:输出|实测|负载|轴端|轴)?(?:转矩|扭矩))$/,['N·m']);
    return {v,i,n,t,found:v>=0&&i>=0,shaft:n>=0&&t>=0};
  }
  function windingSignals(names){
    const info=names.map(describe);
    const find=(rule,unit)=>{
      const matches=info.map(({id,unit:u},k)=>(!u||u===unit)&&(rule.test(id)||u===unit&&/^(?:terminal|winding|branch)$/.test(id))?k:-1).filter(i=>i>=0);
      return matches.length===1?matches[0]:-1;
    };
    const voltage=find(/^(?:[vu](?:terminal|winding|branch)|(?:terminal|winding|branch)(?:[vu]|voltage)|端电压|支路电压|绕组(?:端)?电压)$/,'V');
    const current=find(/^(?:i(?:winding|branch|terminal)|(?:winding|branch|terminal)(?:i|current)|支路电流|绕组电流)$/,'A');
    return {voltage,current,found:voltage>=0&&current>=0&&voltage!==current};
  }
  function wordType(label) {
    const k=String(label).trim().toLowerCase().replace(/[\s/_.·-]/g,'');
    if(/^(?:axis\d+)?(?:flags?|statusflags|activeerrors|errors|faultflags?|faults|faultmask|faultword|tripflags?|tripmask|tzflg|statusword|errorflags?|errorword|protectionflags|故障字|保护字|保护标志|触发标志|故障标志|故障位|状态字)$/.test(k))return {mode:'unsigned',priority:1};
    if(/^(?:axis\d+)?(?:firstflags?|firstfaultflags?|latchedflags?|disarmreason|首故障字|首故障标志|锁存标志|锁存故障字)$/.test(k))return {mode:'unsigned',priority:3};
    if(/^(?:axis\d+)?(?:fault|trip|trigger|faultcode|errorcode|faultid|errcode|故障码|保护编号|故障编号|故障|报警码)$/.test(k))return {mode:'code',priority:2};
    if(/^(?:axis\d+)?(?:state|currentstate|status|保护状态|状态码|状态|状态编号|首故障码)$/.test(k))return {mode:'code',priority:4};
    return {mode:'code',priority:0};
  }
  function wordColumn(names){
    const scores=names.map(k=>wordType(k).priority);
    const best=Math.min(...scores.filter(Boolean));
    return scores.indexOf(best)===scores.lastIndexOf(best)?scores.indexOf(best):-1;
  }
  function rawPhases(names){
    const labels=names.map(describe);
    return ['a','b','c'].map((p,j)=>{
      const axis='['+p+'uvw'[j]+']';
      const rule=new RegExp('^(?:(?:adc|raw|adcraw|rawadc)i?'+axis+'|i?'+axis+'(?:raw|adc|adcraw)|'+axis+'相(?:原始值|码值|adc))$');
      const hits=labels.flatMap((s,k)=>rule.test(s.id)?[k]:[]);
      return hits.length===1?hits[0]:-1;
    });
  }
  // A single, time-aligned chain. Do not combine several phases by guessing.
  function dutySignals(names){
    const labels=names.map(describe);
    const field=(pattern,current=false)=>{
      const matches=labels.flatMap(({unit,id},i)=>pattern.test(id)&&
        (current?['','A']:['','pu','%']).includes(unit)?[i]:[]);
      return matches.length===1?matches[0]:-1;
    };
    const base=field(/^(?:dutybase|dutybefore|dutyraw|base(?:duty)?|补偿前占空比|基础占空比)$/);
    const request=field(/^(?:dutyrequested|dutyrequest|dutycompensated|dutyreq|补偿请求|补偿后占空比|限幅前占空比)$/);
    const written=field(/^(?:dutywritten|dutyloaded|dutyfinal|dutyafter|最终占空比|装载占空比|实写占空比)$/);
    const current=field(/^(?:iaused|icomp|iused|iacomp|补偿电流|判向电流|电流判向值)$/,true);
    const fallback=labels.some(s=>/^(?:iaused|icomp|iused|iacomp|补偿电流|判向电流|电流判向值)$/.test(s.id))
      ?current:field(/^(?:ia|iu|phasecurrent|相电流|a相电流)$/,true);
    return {base,request,written,current:fallback,found:Math.min(base,request,written,fallback)>=0};
  }
  function deadtimeSignals(names){
    const specs=names.map(describe);
    const locate=(rule,unit)=>{
      const matches=specs.flatMap((s,i)=>rule.test(s.id)&&(!s.unit||s.unit===unit)?[i]:[]);
      return matches.length===1?matches[0]:-1;
    };
    const frequency=locate(/^(?:pwm|fpwm|pwmfreq(?:uency)?|fsw|carrier(?:frequency)?|开关频率|pwm频率|载波频率)$/,'Hz');
    const positive=locate(/^(?:positive|pos|uplus|vplus|upos|vpos|正向均值|正电流均值|正电流电压均值)$/,'V');
    const negative=locate(/^(?:negative|neg|uminus|vminus|uneg|vneg|负向均值|负电流均值|负电流电压均值)$/,'V');
    const volts=specs.flatMap((s,i)=>s.unit==='V' && !/母线|bus|[vu]dc/.test(s.id)?[i]:[]);
    const amps=specs.flatMap((s,i)=>s.unit==='A'?[i]:[]);
    const voltage=locate(/^(?:[uv][au]|pole(?:a|voltage)?|[uv]pole|a相极点电压|极点电压|桥臂中点电压)$/,'V');
    const current=locate(/^(?:i[au]|phasecurrenta|a相(?:电流)?|相电流)$/,'A');
    return {frequency,positive,negative,means:Math.min(frequency,positive,negative)>=0,
      pole:Math.min(voltage,current)>=0,
      voltage:voltage>=0?voltage:volts.length===1?volts[0]:-1,
      current:current>=0?current:amps.length===1?amps[0]:-1};
  }
  function loadEvents(rows,index,first=0,last=rows.length-1){
    if(!Number.isInteger(index)||index<0||!rows.length||index>=rows[0].length-1)return [];
    const same=(a,b)=>Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
    const col=index+1,steps=[];
    let start=first;
    for(let k=first+1;k<=last;k++){
      const a=rows[k-1][col],b=rows[k][col];
      if(same(a,b))continue;
      if(k-start>=3&&k+2<=last&&same(rows[k+1][col],b)&&same(rows[k+2][col],b))
        steps.push({index:k,t:rows[k][0],before:a,after:b});
      start=k;
    }
    return steps;
  }
  function loadSignals(names){
    const cols=names.map(describe);
    const speed=t=>['','rpm','rad/s','deg/s'].includes(t.unit);
    const single=predicate=>{
      const matches=cols.flatMap((t,i)=>predicate(t)?[i]:[]);
      return matches.length===1?matches[0]:-1;
    };
    const pick=p=>single(t=>speed(t)&&p.test(t.id));
    // Prefer the controller reference after its rate limiter, not the host command.
    let reference=pick(/^(?:(?:rpm|speed|velocity|omega|转速|速度)(?:ref|reference|setpoint|sp|给定|目标)|(?:ref|给定|目标)(?:rpm|speed|转速|速度))$/);
    if(reference<0)reference=pick(/^(?:rpm|speed|转速|速度)(?:cmd|command|target|指令)$/);
    const signal=pick(/^(?:rpm|speed|velocity|omega|转速|速度|机械转速|实际转速|实测转速)(?:fb|feedback|meas|measured|actual|反馈|实际|实测)?$/);
    const load=single(t=>['','N·m','pu','%'].includes(t.unit)&&
      /^(?:load|loadstep|loadtorque|loadflag|loadstate|loadref|loadcmd|loadtorqueref|loadtorquecmd|tl|tload|负载|载荷|加载|负载指令|加载信号|加载指令|负载转矩|负载转矩给定|负载转矩指令|负载标志|负载状态)$/.test(t.id));
    return {load,reference,signal,found:Math.min(load,reference,signal)>=0};
  }
  function readColumn(data,i,title,unit=''){
    if(!Number.isInteger(i)||i<0||i>=data.names.length)fail('请选择'+title+'列。');
    const spec=describe(data.names[i]);
    const expected=unit==='angle'?['rad','deg']:unit?[unit]:[];
    if(expected.length&&spec.unit&&!expected.includes(spec.unit))
      fail('「'+spec.name+'」与'+title+'要求的 '+expected.join(' 或 ')+' 不符。请检查列名或先换算单位。');
    const get=row=>row[i+1]*spec.factor;
    return Object.assign(get,specToProps(spec,i));
  }
  function specToProps(spec,i){
    return {unit:spec.unit,printed:spec.printed,factor:spec.factor,label:spec.name,index:i};
  }
  function channels(data,cols,requirements){
    const out={},used=new Set();
    for(const [name,title,unit,optional] of requirements){
      const i=cols[name];
      if(optional&&(i==null||i===-1))continue;
      const read=readColumn(data,i,title,unit);
      if(used.has(i))fail('同一列不能用于两种测量。请检查「'+read.label+'」。');
      out[name]=read;used.add(i);
    }
    return out;
  }

  // Time-weighted trapezoidal means. RMS integrates squared samples. A single
  // point has a reading but cannot establish a duration.
  function describeTrace(rows,read) {
    let min=Infinity,max=-Infinity,minAt=-1,maxAt=-1;
    let total=0,absTotal=0,energy=0,prev;
    const duration=rows.at(-1)[0]-rows[0][0];
    if(rows.length>1&&!(duration>0))fail('请检查采样时间。');
    for(let k=0;k<rows.length;k++){
      const row=rows[k],v=read(row,k);
      if(!Number.isFinite(v))fail('区间含无效读数。');
      if(v<min){min=v;minAt=k;}
      if(v>max){max=v;maxAt=k;}
      if(k){
        const dt=row[0]-rows[k-1][0];
        if(!(dt>0))fail('采样时间须严格递增。');
        const weight=.5*(dt/duration);
        total+=weight*(v+prev);
        absTotal+=weight*(Math.abs(v)+Math.abs(prev));
        energy+=weight*(v*v+prev*prev);
      }
      prev=v;
    }
    if(rows.length===1){total=min;absTotal=Math.abs(min);energy=min*min;}
    const absPeak=Math.max(Math.abs(min),Math.abs(max)),absAt=Math.abs(min)>Math.abs(max)?minAt:
      Math.abs(min)<Math.abs(max)?maxAt:Math.min(minAt,maxAt);
    const iae=duration*absTotal;
    if(![total,absTotal,energy,iae].every(Number.isFinite))fail('单位或幅值超出计算范围。');
    return {min,max,minAt,maxAt,absAt,absPeak,mean:total,mae:absTotal,rms:Math.sqrt(energy),iae,
      peakToPeak:max-min,duration};
  }
  function stretches(rows,test){
    const out=[];let total=0,run=null,longest=null;
    for(let k=0;k<rows.length;++k){
      if(!test(rows[k],k)){run=null;continue;}
      if(!run){
        run={first:k,last:k,start:rows[k][0],end:rows[k][0],count:0,span:0};
        out.push(run);
      }
      run.last=k;run.count++;total++;
      run.end=rows[k][0];run.span=run.end-run.start;
      if(!longest||run.span>longest.span)longest=run;
    }
    return {total,longest,items:out};
  }
  return {io,tau,dutySignals,number,positive,fail,span,describe,detect,loadSignals,loadEvents,angleSignals,powerSignals,windingSignals,wordType,wordColumn,rawPhases,deadtimeSignals,readColumn,channels,describeTrace,stretches};
});
