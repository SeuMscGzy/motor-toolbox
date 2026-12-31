/* Suggest only a suitable measurement. The file stays in the current tab
   until an explicit click. A label alone is never treated as a diagnosis. */
(function(root,factory){
  const local=typeof module==='object'&&module.exports;
  const api=local?factory(require('./record-data.js'),require('./drive-core.js'),require('./motor-results-core.js')):
    factory(root.MotorData,root.DriveCore,root.MotorResults);
  if(local)module.exports=api;
  else root.SignalMatch=api;
})(globalThis,(io,drive,tools)=>{
  'use strict';
  const tau=Math.PI*2;
  const short=s=>s.length>29?s.slice(0,16)+'…'+s.slice(-10):s;
  function shaftTurns(rows,column,mode){
    let turns=0,sign=0;
    for(let j=1;j<rows.length;j++){
      const a=rows[j-1],b=rows[j];
      const velocity=['rpm','rps','omega','dps'].includes(mode);
      const delta=velocity?(b[column]+a[column])*(b[0]-a[0])/(mode==='omega'?2*tau:mode==='rps'?2:mode==='dps'?720:120):
        (b[column]-a[column])/(mode==='rad'?tau:mode==='deg'?360:1);
      if(!Number.isFinite(delta)||!delta||sign&&Math.sign(delta)!==sign)return 0;
      if(velocity&&a[column]*b[column]<=0)return 0;
      sign=Math.sign(delta);turns+=Math.abs(delta);
    }
    return turns;
  }
  function inspect(record){
    const {names,rows}=record;
    const {n,jitter,at:gap}=record.meta?.stats||io.stats(rows);
    const labels=names.map(drive.describe),c=drive.detect(names);
    const recognized={},candidates=[];
    const explicit=(rule,unit='')=>labels.findIndex(({id,unit:u})=>rule.test(id)&&(!unit||!u||unit===u));
    const state=drive.wordColumn(names);
    const valid=(index,unit)=>index>=0&&(!labels[index].unit||labels[index].unit===unit);
    const currents=(...indices)=>indices.every(index=>valid(index,'A'));
    const analog=explicit(/^(?:vibration|vib|accel|acceleration|vibrationvelocity|振动|振动速度|加速度|torque|转矩|振动加速度)(?:[xyz]|[0-9])?$/);
    const residual=explicit(/^(?:residual|error|delta|偏差|误差|跟踪误差|角度误差|转速误差|跟踪偏差|equivalent|等效时间|转角误差|thetaerror)$/);
    const measured=explicit(/^(?:速度反馈|速度|rpmheld|rpmpll|speed|速度估计|位移|angle|角度|current|voltage|位置|position)$/);
    const useful=[c.ia,c.iq,c.id,analog,measured,residual,c.fb,c.bus,...labels.map((_,k)=>k)];
    const primary=useful.find(i=>i>=0&&rows.some(r=>r[i+1]!==rows[0][i+1]))??0;
    const named=i=>'“'+short(names[i])+'”';
    const add=(key,score,reason,channel=primary,sample=0,operation='')=>{
      const entry={key,score,reason,channel,sample,operation};
      if(!recognized[key]||recognized[key].score<score)recognized[key]=entry;
    };
    const branch=drive.windingSignals(names);
    if(n>=32&&branch.found){
      add('step',104,'已识别绕组端电压与支路电流。若转子静止且区间包含一次电压阶跃，可估算支路电阻和电感。',branch.current,0,'rl');
    }
    if(n>=8&&valid(c.gateH,'V')&&valid(c.gateL,'V')){
      add('pwm',112,'已识别互补 PWM 两路信号。核对极性和门限后可比较两个方向的边沿间隔。',c.gateH,0,'edges');
    }
    const timing=(...keys)=>keys.every(k=>valid(c[k],'μs'));
    const sample=timing('edge','trigger','nextEdge'),load=timing('write','target');
    if(sample||load){
      let message=sample?'已识别触发时刻和两侧开关沿，核对采集区间是否落在稳定窗口内。':'';
      if(load)message+=valid(c.loaded,'μs')?'写入、目标与实测装载均有记录，可查实际延后。':'可查写入余量。实际生效时刻还需实测装载列。';
      add('pwm',108,message,sample?c.trigger:c.write);
    }
    if(state>=0&&rows.every(r=>Number.isSafeInteger(r[state+1])&&r[state+1]>=0&&r[state+1]<4294967296)){
      const type=drive.wordType(names[state]);
      const first=rows[0][state+1];
      const change=rows.findIndex((r,i)=>i>0&&r[state+1]!==rows[i-1][state+1]);
      const k=type.mode==='code'?change:rows.findIndex((r,i)=>i>0&&(r[state+1]&~rows[i-1][state+1])!==0);
      const id=k<0?Math.max(0,change):k;
      const stamp=Number(rows[id][0].toPrecision(9))+' s';
      const message=(first?'首点已非零，需更早的记录确认其开始时刻。':'')+(k>0?
        (type.mode==='code'?'首次编号变化出现在 ':'首次新置位出现在 ')+stamp+'。在故障时序中可对照前后读数。':
        change>0?'本段只看到清零变化，首处为 '+stamp+'。':'本段没有变化，可检查记录范围。');
      add('scope',change>0||first?110:38,named(state)+message,state,first?0:id,'fault');
    }
    const angles=drive.angleSignals(names);
    if([angles.speed,angles.sensor,angles.reference].every(i=>i>=0)){
      const j=angles.speed+1;
      const forward=rows.some(r=>r[j]>0),reverse=rows.some(r=>r[j]<0);
      if(forward&&reverse)add('loop',98,'检测到正反转、参考角和待测角。请确认时基、参考来源和极对数，再分离固定角差与相对时延。',angles.sensor,0,'angles');
    }
    const dead=drive.deadtimeSignals(names);
    const dc=drive.powerSignals(names);
    if(dc.found)add('scope',99,'检测到直流电压和电流。确认测点和电流正方向后，可分别积分取电量和回馈量。',dc.i,0,'power');
    const duty=drive.dutySignals(names);
    if(duty.found)add('scope',108,'包含判向电流与补偿前、请求、装载三列占空比。核对更新拍后，可比较正负方向的修正量。',duty.written,0,'duty');
    if(dead.means)add('scope',104,'这份记录含载波频率和两向电压均值。输入母线电压和占空比，分离时间项与固定压降。',dead.positive,0,'levels');
    else if(dead.pole&&n>=41)add('scope',93,'已识别电压与同相电流。若电压是桥臂中点对负母线的实测值，可按完整载波周期测算等效死区。',dead.voltage,0,'deadtime');
    const raw=drive.rawPhases(names).filter(i=>i>=0);
    const phases=currents(c.ia,c.ib,c.ic);
    if(raw.length&&!phases&&n>=16)
      add('phase',96,'含 '+raw.length+' 路原始采样。选取已知无电流的区间，可检查均值、首尾变化和量程端点。',raw[0],0,'zero');
    const have=[c.ia,c.ib].every(i=>valid(i,'A'))&&c.angle>=0&&['','rad','deg'].includes(labels[c.angle].unit);
    const phaseUnits=new Set([c.ia,c.ib,c.ic].map(i=>io.signalLabel(names[i]||'').unit));
    if(phases&&phaseUnits.size===1&&n>=8){
      if(n>=64&&c.id>=0&&c.iq>=0)add('phase',84,'同时记录了三相电流和 dq。可按实测相序区分同步轴上同频反转的谐波。',c.ia,0,'sequence');
      else add('phase',84,'已识别三相电流。填写电气基波，可检查基波负序比。'+(n>=64?'也可分解各次谐波的相序。':''),c.ia);
    }
    if(have){
      const reason=phases?'相电流和位置角在同一时间轴上。核对角度方向与零点后，可还原 d、q 轴电流。':
        '已识别 A、B 相电流与位置角。满足三相电流和为零的条件时，可用两相重建第三相。';
      add('loop',phases?78:91,reason,c.ia,0,'dq');
    }
    const pair=[[c.iqRef,c.iq],[c.idRef,c.id]].find(([r,y])=>currents(r,y));
    if(pair){
      const [ref,fb]=pair;
      const voltage=['ud','uq','bus'].every(k=>valid(c[k],'V'));
      add('loop',101,'比较 '+named(ref)+' 和 '+named(fb)+' 的偏差。'+
          (voltage?'同时有轴电压和母线电压，可核对调制余量。':'核对指令变化和反馈偏差的时刻。'),fb);
    }
    const cascade=drive.loadSignals(names);
    const switched=cascade.found&&drive.loadEvents(rows,cascade.load).length>0;
    if(switched)add('step',107,'检测到 '+named(cascade.load)+' 的切换。确认转速给定保持不变后，可测量最大转速偏差和回稳时间。',cascade.signal,0,'load');
    const generic=tools.suggestedColumns(names,'step',-1,rows);
    const trials=[pair,[c.ref,c.fb],[generic.reference,generic.signal]].filter(Boolean);
    for(const [ref,fb] of trials){
      if(n<4||ref==null||fb==null||ref<0||fb<0||ref===fb)continue;
      if(!/ref|reference|cmd|target|setpoint|command|给定|指令|目标/.test(labels[ref].id))continue;
      if(!/fb|meas|actual|sense|反馈|实测|实际/.test(labels[fb].id)&&fb!==pair?.[1]&&fb!==c.fb&&fb!==cascade.signal)continue;
      if(labels[ref].unit!==labels[fb].unit)continue;
      if(valid(c.tone,'Hz') && ![ref,fb].includes(c.tone) && n>=24){
        let run=0,prev=null,tones=0;
        for(let k=0;k<n;k++){
          const f=rows[k][c.tone+1];
          if(f!==prev){run=0;prev=f;if(f>0)tones++;}
          if(f>0&&++run===24)break;
        }
        if(run>=24&&tones<=256)add('sweep',106,
          '已识别分段频率 '+named(c.tone)+' 以及给定和反馈。确认给定为正弦后，按频点检查增益与相位。',fb);
      }
      if(labels[ref].factor!==labels[fb].factor)continue;
      const windows=tools.stepWindows(rows,ref+1);
      if(tools.stepRank(rows,ref+1,null,windows)<2)continue;
      add('step',pair?80:97,named(ref)+' 有 '+windows.length+' 处变化后保持稳定。确认 '+named(fb)+' 是同一物理量的反馈后，分段量取响应时间。',fb);
      break;
    }
    const shaft=labels.findIndex(({id,unit,factor})=>{
      if(factor!==1&&unit!=='rpm')return false;
      if(/ref|cmd|target|给定|指令|目标|diff|error|偏差|误差/.test(id))return false;
      return id==='rpm'&&(!unit||unit==='rpm')||['rpm','rad/s','deg/s'].includes(unit)&&/^(?:rpm|speed|shaftspeed|velocity|shaftvelocity|omega|motor|转速|机械转速|机械角速度|实际转速|电机转速)$/.test(id)
        ||/^(?:shaft|theta(?:m|mech)|shaftangle|机械角|轴角)/.test(id)&&['rev','deg','rad'].includes(unit);
    });
    if(shaft>=0&&n>=64){
      const mode=tools.shaftKind(names[shaft])||'rpm',turns=shaftTurns(rows,shaft+1,mode);
      const emf=explicit(/^(?:(?:back)?emf|[euv](?=ab|bc|ca|ba|ac|cb|uv|vw|wu|ll)|开路(?:线电压)?|反电动势|线电压|linevoltage)(?:ab|bc|ca|ba|ac|cb|uv|vw|wu|ll|line)?$/,'V');
      if(emf>=0&&emf!==shaft&&turns>=2&&Number.isFinite(turns)&&labels[emf].unit==='V'&&
         rows.some(r=>r[emf+1]!==rows[0][emf+1]))
        add('order',100,'同步记录了 '+named(emf)+' 和 '+named(shaft)+'。若为星形绕组的开路线电压，可估算永磁磁链。',emf,0,'emf');
      const signal=[analog,c.ia,c.iq,c.id].find(i=>i>=0&&i!==shaft);
      if(signal!==undefined&&turns>=2&&Number.isFinite(turns)){
        add('order',analog>=0?98:58,named(shaft)+' 在这段记录内对应约 '+Number(turns.toPrecision(5))+
          ' 圈。可用 '+named(signal)+' 查每转重复的分量。'+(turns>=5?'切换到分段阶次图，还可以回看不同转速段的波形。':''),signal);
      }
    }
    const nonuniform=jitter>.01+1e-12;
    const note='最大间隔位于 '+Number(rows[gap-1][0].toPrecision(8))+' 到 '+Number(rows[gap][0].toPrecision(8))+' s。';
    const warning=nonuniform?note+'全段采样间隔偏差超过 1%。做 FFT 前请先检查缺帧或选取等间隔片段。':
      n<64?'不足 64 点，暂时无法计算频谱。':'';
    const transient=state>=0||dc.found||duty.found||dead.means||dead.pole||branch.found||switched||
      raw.length&&!phases||labels[primary].unit==='rev'||/^(?:angle|position|turns|转角|角度|位置)$/.test(labels[primary].id);
    if(!transient&&!warning&&!sample&&!load&&rows.some(r=>r[primary+1]!==rows[0][primary+1])){
      const harmonic=phases&&c.id>=0&&c.iq>=0;
      add('fft',harmonic?88:analog>=0?66:54,'可选取稳态区间，查看 '+named(primary)+' 的频谱。转速变化较大时，先核对同步转速或轴角。',primary);
    }
    if(!recognized.scope)add('scope',nonuniform?90:60,nonuniform?'游标会移到最长时间间隔的末端。请先核对采集方式和时间戳。':'先核对时基和通道。可用两个游标量取事件间隔，再将需要的时段转到其他工具。',primary,nonuniform?gap:n-1);
    for(const entry of Object.values(recognized))candidates.push(entry);
    candidates.sort((a,b)=>b.score-a.score);
    return {recommended:candidates.slice(0,2),recognized,primary,warning};
  }
  return {inspect};
});
