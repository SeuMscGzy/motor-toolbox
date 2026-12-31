/* Optional, explicit column layouts. No file contents, history or preferences are
   stored across reloads. A vendor name here means a compatible field layout,
   not a connection to a controller. Only exact variable paths are matched. */
(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./record-data.js'):root.MotorData);
  if(node)module.exports=api;else root.MotorProfiles=api;
})(globalThis,function(io){
  'use strict';
  const targets=[
    ['target','未注明，不自动配对'],['iq_ref_A','q 轴电流 / A'],
    ['speed_ref_rad/s','机械角速度 / (rad/s)'],['shaft_ref_rad','机械角度 / rad'],
    ['voltage_cmd_V','q 轴电压 / V']
  ];
  const entry=(index,name,gain=1)=>({index,name,gain,offset:0});
  function simple(info,clock){
    if(info.hasHeader)return [];
    const columns=info.names.map((_,j)=>j).filter(j=>j!==clock);
    if(![4,7].includes(columns.length))return [];
    const currents=columns.length===7;
    const names=['target','uq_V',...(currents?['ud_V','iq_A','id_A']:[]),'speed_rad/s','shaft_angle_rad'];
    const order=currents?'目标、Uq、Ud、Iq、Id、轴速、轴角。Iq 和 Id 按 mA 换算为 A。':'目标、Uq、轴速、轴角。';
    return [{id:'simple',label:'SimpleFOC · '+names.length+' 列',targets,
      help:'仅适用于 monitor() 依次输出'+order+'采样率应填实际输出频率。',
      signals:names.map((name,i)=>entry(columns[i],name,(name==='iq_A'||name==='id_A') ? .001 : 1))}];
  }
  // Arduino-FOC/src/common/base_classes/FOCMotor.cpp (monitor).
  // ODrive/Firmware/odrive-interface.yaml and MotorControl/foc.cpp.
  // Vdq_setpoint may only be feed-forward. Keep it away from the final
  // limiter voltage inputs even when the bus channel is available.
  const odSignals={
    'id_setpoint':'id_ref_A','iq_setpoint':'iq_ref_A','id_measured':'id_A','iq_measured':'iq_A',
    'vd_setpoint':'vd_setpoint_V','vq_setpoint':'vq_setpoint_V',
    'controller.vel_setpoint':'speed_ref_rpm','encoder.vel_estimate':'speed_rpm',
    'vel_estimate':'speed_rpm','controller.input_vel':'input_vel_rpm',
    'encoder.pos_estimate':'shaft_rev','pos_estimate':'shaft_rev',
    'active_errors':'active_errors','disarm_reason':'disarm_reason','current_state':'current_state'
  };
  function normal(index,label,name){
    const u=label.unit;
    if(!u)return entry(index,name,name.endsWith('_rpm')?60:1);
    if(name.endsWith('_rpm')&&['rpm','r/min','r/s','rad/s'].includes(u))
      return entry(index,name,u==='r/s'?60:u==='rad/s'?30/Math.PI:1);
    if(name.endsWith('_A')&&['A','mA','μA','kA'].includes(u))
      return entry(index,name,{A:1,mA:.001,'μA':1e-6,kA:1000}[u]);
    if(name.endsWith('_V')&&['V','mV','μV','kV'].includes(u))
      return entry(index,name,{V:1,mV:.001,'μV':1e-6,kV:1000}[u]);
    if(name.endsWith('_rev')&&u==='rev')return entry(index,name);
    return null; // An explicit, conflicting unit must never be overwritten.
  }
  function groups(info,clock){
    const output=new Map(),buses=[];
    function place(id,title,signal,help,device){
      if(!signal)return;
      if(!output.has(id))output.set(id,{id,label:title,help,device,signals:[]});
      output.get(id).signals.push(signal);
    }
    info.names.forEach((name,j)=>{
      if(j===clock)return;
      const raw=name.trim().replace(/\s+/g,'').toLowerCase().replace(/->/g,'.');
      const spec=io.signalLabel(name);
      const path=spec.base.toLowerCase().replace(/\s+/g,'').replace(/->/g,'.');
      const od=path.match(/^(?:(odrv\d*)\.)?(axis\d+)\.(.+)$/);
      if(od){
        const device=od[1]||'';
        const scope=(device?device+'.':'')+od[2];
        const channel=od[3].replace(/^motor\.(?:foc|current_control)\./,'');
        if(!Object.hasOwn(odSignals,channel))return;
        place('odrive-'+scope,'ODrive · '+scope,normal(j,spec,odSignals[channel]),
          '选取同一轴。未标单位的速度按 turn/s 换算为 rpm。Vd、Vq 设定值可能只是前馈量，不自动用来估算电压余量。',device);
        return;
      }
      const supply=path.match(/^(?:(odrv\d*)\.)?vbus_voltage$/);
      if(supply){
        const col=normal(j,spec,'udc_V');
        if(col)buses.push({device:supply[1]||'',col});
        return;
      }
      // TexasInstruments/motor-control-sdk, tidm_02018 watch expressions.
      // Use the explicit SI suffixes of the SDK. Do not guess the units of
      // a board-specific ADC result, or interpret electrical Hz as shaft rpm.
      const ti=raw.match(/^motorvars_(m\d+)\.(.+)$/);
      if(!ti)return;
      const source=ti[1].toUpperCase();
      const label=ti[2].replace(/\.value(?=\[)/,'');
      const keys={
        'idqref_a[0]':'id_ref_A','idqref_a[1]':'iq_ref_A','idq_in_a[0]':'id_A','idq_in_a[1]':'iq_A',
        'idq_set_a[0]':'d_test_A','idq_set_a[1]':'q_test_A',
        'vdq_out_v[0]':'ud_V','vdq_out_v[1]':'uq_V','adcdata.vdcbus_v':'udc_V',
        'adcdata.i_a[0]':'ia_A','adcdata.i_a[1]':'ib_A','adcdata.i_a[2]':'ic_A',
        'anglefoc_rad':'theta_e_rad',
        'speedref_hz':'speed_ref_Hz','speed_hz':'speed_Hz',
        'faultmtrnow.all':'flags','faultmtruse.all':'enabled_flags','faultmtrprev.all':'prev_flags'
      };
      if(Object.hasOwn(keys,label))place('ti-'+source,'TI Motor Control · '+source,entry(j,keys[label]),
        '按 motorVars_'+source+' 的变量名读取。d 轴为分量 0，q 轴为分量 1。速度保留 Hz，核对电气频率和极对数后才能换算机械转速。');
    });
    const list=[];
    for(const group of output.values()){
      if(group.id.startsWith('odrive-')){
        const bus=buses.filter(v=>v.device===group.device);
        if(bus.length===1)group.signals.push(bus[0].col);
      }
      const unique=group.signals.filter(c=>group.signals.filter(v=>v.name===c.name).length===1);
      const signals=unique.sort((a,b)=>a.index-b.index).slice(0,io.limits.channels);
      if(signals.length>=1)list.push({...group,signals,label:group.label+'（'+signals.length+' 列）'});
    }
    return list;
  }
  const key=info=>JSON.stringify([info.hasHeader,info.headerIndex,info.delimiter,info.decimal,info.names,info.unitRow]);
  // Preserve only settings explicitly confirmed by the operator, and offer
  // them solely to files with an identical labelled column layout.
  function remember(info,opts){
    if(!info.hasHeader||!opts||new Set(info.rawNames).size!==info.rawNames.length||info.rawNames.some(n=>!n))return null;
    return {key:key(info),opts:{time:{...opts.time},zero:!!opts.zero,signals:opts.signals.map(s=>({...s}))}};
  }
  function compatible(info,saved){
    return !!saved&&info.hasHeader&&saved.key===key(info);
  }
  function plans(info,clock,saved=null){
    const list=info.hasHeader?groups(info,clock):simple(info,clock);
    if(compatible(info,saved)){
      list.unshift({id:'reuse',label:'沿用上次确认的列设置',...saved.opts,
        help:'列名、顺序、单位行和分隔符与上一份相符。应用前请核对时间基准、倍率与偏移。'});
    }
    return list;
  }
  return {plans,remember,compatible};
});