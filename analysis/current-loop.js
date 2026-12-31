(function(root){
  'use strict';
  const { $,read,num,set,field,display,text,el,fmt,colors,time,measure,mapping,preview,table,action,startSingle }=root.DriveDesk;
  const math=root.MotorLoop;
  function example(kind) {
    if(kind==='angles')return DriveTraces.angleFit();
    if(kind==='abc')return DriveTraces.harmonics();
    return DriveTraces.loop({loop:'--csv',stiff:'--stiff','no-aw':'--no-aw'}[kind]);
  }
  let partial=[];
  function defaults(data,kind,c){
    preview(data,'abc-');
    const phases=c.ia>=0&&c.ib>=0&&c.angle>=0;
    const tracking=c.iqRef>=0&&c.iq>=0||c.idRef>=0&&c.id>=0;
    partial=[];
    if(tracking){
      for(const axis of ['d','q']){
        const key='i'+axis;
        if((c[key]>=0)!==(c[key+'Ref']>=0)){
          set(key,-1);set(key+'Ref',-1);partial.push(axis+' 轴给定和反馈未配对');
        }
      }
      const voltage=['ud','uq','bus'];
      const total=voltage.filter(k=>c[k]>=0).length;
      if(total>0&&total<3){
        for(const k of voltage)set(k,-1);
        partial.push('d、q 轴电压和母线电压未配齐');
      }
    }
    const fit=MotorAngleDesk.defaults(data,kind);
    const requested=({dq:'abc',angles:'angle',loop:'tracking'})[data.operation];
    set('mode',requested||(fit&&!tracking?'angle':kind==='abc'||phases&&!tracking?'abc':'tracking'));
    set('available',100);set('warning',95);set('pwm','svpwm');
    set('source',kind&&kind!=='abc'?'after':'unknown');
    set('poles','');set('direction',1);set('offset',0);$('reconstruct').checked=false;
    angleSettings(data);
  }
  function angleSettings(data) {
    const i=mapping('abc-').angle;
    if(i<0)return;
    const s=DriveCore.describe(data.names[i]);
    set('angle-unit',s.unit==='deg'?'deg':'rad');
    set('angle-kind',/轴角|机械|thetam|anglemech|shaft/.test(s.id)?'mechanical':'electrical');
  }
  function sync(data,key){
    const abc=read('mode')==='abc';
    const fit=read('mode')==='angle';
    display('fit-fields',fit);display('tracking-fields',!abc&&!fit);display('abc-fields',abc);
    if(fit){MotorAngleDesk.sync(data,key);return;}
    if(key==='abc-angle')angleSettings(data);
    field('poles',read('angle-kind')==='mechanical');
    $('abc-ic').disabled=$('reconstruct').checked;
    const cols=mapping(abc?'abc-':'');
    const present=k=>cols[k]>=0;
    text('config-title',abc?'相电流与位置角设置':'电流、电压与限幅设置');
    let caption='';
    if(abc){
      const direction=Number(read('direction'))===1?'正向':'反向';
      const p=read('angle-kind')==='mechanical'?'机械角':'电角度';
      caption=[$('reconstruct').checked?'两相重建':'三相输入',p+' / '+read('angle-unit'),direction,'补偿 '+(read('offset')||'—')+'°'].join('  ·  ');
      text('conditions','A 相为 α 轴正向，ABC 为正相序。请核对角度的采样时刻、正方向和电角零点，机械角还须确认极对数。');
    }else{
      const voltage=['ud','uq','bus'].filter(present).length;
      const choices=['q','d'].filter(id=>present('i'+id)&&present('i'+id+'Ref')).map(id=>id+' 轴');
      for(const k of ['pwm','available','warning','source'])$(k).disabled=voltage===0;
      caption=[choices.length?choices.join('、'):'请选择给定和反馈',voltage===3?read('pwm').toUpperCase()+' · 可用 '+read('available')+'%':voltage?'请补全电压列':'未用电压列',present('limited')?'已选限幅标志':'无标志'].join('  ·  ');
      const unmatched=partial.filter(s=>s.includes('未配齐')?!voltage:!choices.includes(s[0]+' 轴'));
      text('conditions',(unmatched.length?'导入时'+unmatched.join('，')+'，相应选项暂留空。':'没有电压时可把三列都留空。')+
        '独立的限幅标志可单独选取。标注为 mA、mV 的列会换算到 A、V，未标注单位的列按 A、V 读取。');
    }
    text('config-note',caption);
  }
  function tracking(data,range){
    const c=mapping();
    const r=math.tracking(data,c,{...range,pwm:read('pwm'),available:num('available'),warning:num('warning')});
    const {axes,series,voltage:v,limits}=r;
    const {map:m,rows}=series;
    const main=axes.find(a=>a.axis==='q')||axes[0];
    const entries=axes.slice().reverse().map(a=>[a.axis+' 轴均方根误差',measure(a.rms,'A'),'峰值绝对值 '+measure(a.absPeak,'A')]);
    const marks=[],tracks=[];
    for(const a of axes.slice().reverse()){
      const id='i'+a.axis;
      tracks.push({name:a.axis+' 轴电流',unit:'A',lines:[
        {name:'给定',col:m[id+'_ref_A'],dash:true,digital:true,color:colors[1]},
        {name:'反馈',col:m[id+'_A'],color:colors[0]}
      ]});
      marks.push([a.axis+' 轴最大偏差',a.absAt]);
    }
    let finding=main.axis+' 轴给定与反馈的最大偏差为 '+measure(main.absPeak,'A')+'，出现在 '+time(main.at)+'。';
    if(v){
      const rule=$('source').selectedOptions[0].textContent;
      tracks.push({name:'电压幅值',unit:'V',lines:[
        {name:'线性上限',col:m.u_limit_V,dash:true,digital:true,color:colors[1]},
        {name:read('source')==='unknown'?'输入值':rule,col:m.u_mag_V,color:colors[0]}
      ]});
      entries.push(['最高电压利用率',measure(v.usage.max,'%'),'≥ '+fmt(v.threshold)+'% 共 '+v.high.total+' 点'],
        ['最小电压余量',Math.abs(v.margin.min)<v.bus.max*1e-10?'≈ 0 V':measure(v.margin.min,'V'),'母线最低 '+measure(v.bus.min,'V'),v.above.total>0]);
      marks.push(['最小余量',v.margin.minAt]);
      if(v.above.total)finding+='有 '+v.above.total+' 点超出所设电压上限，请核对调制方式和电压取值点。';
    }
    if(limits){
      const run=limits.longest;
      entries.push(['限幅标志置位',limits.total+' 点',limits.items.length+' 个连续区间',!!run]);
      if(run){
        finding+='最长置位区间为 '+time(run.start)+' 至 '+time(run.end)+'（'+run.count+' 点）。';
        marks.push(['最长置位段起点',run.first]);
        if(run.last<rows.length-1)marks.push(['解除后首点',run.last+1]);
      }else finding+='所选区间未记录到限幅标志置位。';
    }else if(v)finding+='未提供限幅标志，电压利用率仅供核对。';
    const bands=limits?.items??v?.high.items??[];
    const initial=limits?.longest?.first??v?.margin.minAt??main.absAt;
    return {
      signal:'e'+main.axis+'_A',selected:c['i'+main.axis],series,rows,tracks,entries,marks,initial,bands,
      title:'电流跟踪结果',finding,
      prefix:bands.length?(limits?'浅橙色标出记录到的限幅区间。':'浅橙色标出达到电压关注阈值的区间。'):'',
      render(){
        table('各轴误差',['通道','平均误差 / A','均方根误差 / A','最大绝对误差 / A','最大偏差时刻','绝对误差积分 / A·s'],
          axes.map(a=>[a.axis+' 轴',fmt(a.mean),fmt(a.rms),fmt(a.absPeak),action(time(a.at),a.absAt,true),fmt(a.iae)]));
        if(!bands.length)return;
        const list=bands.slice().sort((a,b)=>b.span-a.span||b.count-a.count);
        table((limits?'限幅标志置位':'电压利用率达到 '+fmt(v.threshold)+'%')+' · 按持续时间列出前 '+Math.min(8,list.length)+' 段',
          ['起始时刻','结束时刻','端点时间差','点数',...(v?['最低母线 / V']:[]),'最大跟踪偏差 / A'],
          list.slice(0,8).map(b=>{
            let bus=Infinity,error=0;
            for(let k=b.first;k<=b.last;k++){
              if(v)bus=Math.min(bus,rows[k][m.udc_V]);
              for(const a of axes)error=Math.max(error,Math.abs(rows[k][m['e'+a.axis+'_A']]));
            }
            return [action(time(b.start),b.first,true),time(b.end),time(b.span),b.count,...(v?[fmt(bus)]:[]),fmt(error)];
          }));
      },
      exportData:series,file:'motor-current-tracking'
    };
  }
  function transform(data,range){
    const c=mapping('abc-');
    const r=math.transform(data,c,{...range,reconstruct:$('reconstruct').checked,
      direction:numSelect('direction'),angleUnit:read('angle-unit'),offset:num('offset'),
      kind:read('angle-kind'),poles:num('poles')});
    const {series,discrepancy:err,current,sum}=r;
    const {rows,map:m}=series;
    const entries=current.map(a=>[a.axis+' 轴平均值',measure(a.mean,'A'),'峰峰值 '+measure(a.peakToPeak,'A')]);
    if(sum)entries.push(['三相和有效值',measure(sum.rms,'A'),'最大绝对值 '+measure(sum.absPeak,'A')]);
    for(const e of err)entries.push([e.axis+' 轴对照偏差',measure(e.rms,'A'),'均方根 · 还原减记录']);
    const marks=err.map(a=>[a.axis+' 轴最大偏差',a.absAt]);
    if(sum)marks.push(['三相和最大偏离',sum.absAt]);
    const tracks=[{name:'相电流',unit:'A',lines:[
      {name:'A 相',col:m.ia_A},{name:'B 相',col:m.ib_A},{name:r.reconstruct?'C 相重建':'C 相',col:m.ic_A}
    ]}];
    for(const a of current){
      const id='i'+a.axis;
      const lines=[{name:'还原值',col:m[id+'_calc_A']}];
      if(m[id+'_log_A'])lines.push({name:'记录值',col:m[id+'_log_A'],dash:true});
      tracks.push({name:a.axis+' 轴电流',unit:'A',lines});
    }
    let finding=r.reconstruct?'C 相由另外两相重建，无法独立核对三相和。':'采用独立三相输入，三相和按原始读数计算。';
    finding+=err.length?'同拍比较还原值和记录值。若两者偏差较大，请核对电角零点、采样延迟与变换系数。':
      '若控制器也记录了 dq 电流，可在设置中指定对应列进行比较。';
    return {title:'三相电流还原结果',finding,entries,tracks,rows,series,marks,signal:'iq_calc_A',selected:c.ia,
      initial:err[0]?.absAt??0,exportData:series,file:'motor-dq-reconstruction',
      render(){
        table('还原的 dq 电流',['通道','平均值 / A','有效值 / A','最大值 / A','最小值 / A','峰峰值 / A'],
          current.map(a=>[a.axis+' 轴',fmt(a.mean),fmt(a.rms),fmt(a.max),fmt(a.min),fmt(a.peakToPeak)]));
        if(err.length)table('与控制器记录对照',['通道','平均偏差 / A','均方根偏差 / A','最大绝对偏差 / A','出现时刻'],
          err.map(e=>[e.axis+' 轴',fmt(e.mean),fmt(e.rms),fmt(e.absPeak),action(time(e.at),e.absAt,true)]));
      }
    };
  }
  function numSelect(key){return Number(read(key));}
  function run(data,range){
    if(read('mode')==='angle')return MotorAngleDesk.run(data,range);
    return read('mode')==='abc'?transform(data,range):tracking(data,range);
  }
  if(location.hash==='#angle-fit')set('sample','angles');
  else if(new URLSearchParams(location.search).get('example')==='abc')set('sample','abc');
  startSingle({example,defaults,sync,run});
  window.addEventListener('hashchange',()=>{
    if(location.hash!=='#angle-fit'||read('mode')==='angle')return;
    if(read('sample')){
      set('sample','angles');$('sample').dispatchEvent(new Event('change',{bubbles:true}));
    }else{
      set('mode','angle');$('mode').dispatchEvent(new Event('input',{bubbles:true}));
    }
  });
})(globalThis);
