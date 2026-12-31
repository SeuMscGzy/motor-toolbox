/* Analyze one or more recorded steady tones. No loop tuning or injection. */
(function(root){
  'use strict';
  const { $,read,num,set,field,text,el,fmt,time,measure,mapping,table,action,startSingle,csv }=root.DriveDesk;
  const math=root.SweepResponse;
  const hz=v=>measure(v,'Hz',6);
  const db=v=>v!=null?(Math.abs(v)<.01?Number(v.toFixed(4)):fmt(v,5))+' dB':'—';
  const unknown=v=>Number.isFinite(v)?v:'';
  const summary=root.SweepTable;
  function example(kind){
    if(kind==='table')return DriveTraces.frequencyTable();
    return DriveTraces.sweep(kind==='clipped'?'--clipped':'--csv');
  }
  function defaults(data,kind,c){
    const auto=math.defaults(c);
    for(const [key,value] of Object.entries(auto))set(key,value);
    set('mode',auto.tone>=0?'tones':'single');
    set('skip',4);set('limit',10);set('frequency','');set('level','first');set('dc',0);
  }
  function sync(data){
    if(root.MotorFrequencyTable.isTable(data))return summary.sync(data);
    const single=read('mode')==='single',manual=read('level')==='manual';
    field('tone',!single);field('frequency',single);
    field('level',!single);field('dc',!single&&manual);
    text('config-note',[
      single?(num('frequency')>0?hz(num('frequency')):'填写激励频率'):manual?'参考 '+db(num('dc')):'以最低频点为参考',
      read('skip')?'每段先舍弃 '+read('skip')+' 周期':'检查丢弃周期数',
      Number(read('limited'))>=0?'校核限幅标志':'未选限幅标志'
    ].join(' · '));
    text('conditions','给定与反馈须使用同一时基和相同量纲。'+(single?
      '用起止时间框定一个单频片段。':'频率列每段保持不变，可用 0 标识停顿。')+
      '丢弃过渡段后至少保留 3 个周期，每周期至少 8 个采样点。');
  }
  function run(data,range){
    if(!range)return describe(summary.analyze(data),data);
    const cols=mapping(),single=read('mode')==='single';
    if(single)cols.tone=-1;
    else if(cols.tone<0)throw Error('请选择逐段激励频率列，或改用单个频点。');
    const analysis=math.analyze(data,cols,{...range,frequency:num('frequency'),skip:num('skip'),
      limit:num('limit'),reference:single||read('level')==='first'?null:num('dc')});
    return describe(analysis,data,cols);
  }
  function describe(analysis,data,cols){
    const {points,good,focus,band,peak,reads,unit}=analysis;
    const initial=points.indexOf(focus),bad=points.length-good.length;
    const cropped=!band.manual&&points.length>1&&points[0].f>analysis.originalLow;
    const reference=band.manual?'给定直流增益':(cropped?'选区起点 ':'最低频点 ')+hz(points[0].f);
    const marks=[];
    if(bad)marks.push(['首个待复测点',points.findIndex(p=>!p.valid)]);
    if(band.hz!=null){
      for(const f of [band.lo,band.hi])marks.push([hz(f),points.findIndex(p=>p.f===f)]);
    }else if(points.length>1)marks.push(['最低频点',0],['最高频点',points.length-1]);
    const entries=points.length===1&&!analysis.table?[
      ['激励频率',hz(focus.f),fmt(focus.cycles)+' 周期'],
      ['给定幅值',measure(focus.ref?.amp,unit),'拟合峰值'],
      ['反馈幅值',measure(focus.fb?.amp,unit),'拟合峰值'],
      ['幅值增益',focus.valid?db(focus.gain):'待复测',focus.valid?'相位差 '+measure(focus.phase,'°'):'未通过筛选',!focus.valid],
    ]:[
      [analysis.table?'纳入分析':'通过筛选',good.length+' / '+points.length,bad?'待复测 '+bad+' 个频点':analysis.table?'按表内数值计算':'测量段均通过',bad],
      ['参考增益',db(band.base),reference,cropped],
      ['−3 dB 交点',band.hz!=null?'约 '+measure(band.hz,'Hz',3):'未估算',band.target!=null?'目标 '+db(band.target):'参考点不可用'],
      ['最大有效增益',db(peak?.gain),peak?hz(peak.f):'无有效频点']
    ];
    const note=cropped?'原表从 '+hz(analysis.originalLow)+' 开始。当前改以所选频段的 '+hz(points[0].f)+' 为参考，比较带宽时请统一参考增益。':'';
    const finding=note+(!good.length?'本次记录没有通过筛选的频点。请查看逐频结果中的原因。':band.hz!=null?'增益首次降到 '+db(band.target)+' 的位置在 '+hz(band.lo)+' 与 '+hz(band.hi)+
      ' 之间。'+(band.manual?'以直流增益为基准。':'请确认最低频点位于低频平坦段。'):
      band.message);
    if(analysis.table)return summary.results(analysis,{entries,finding,marks,rows:points,initial,chart:{analysis,data}});
    const header=['tone_Hz','start_s','end_s','fit_start_s','fit_points','ref_peak'+(unit?' ('+unit+')':''),'feedback_peak'+(unit?' ('+unit+')':''),'gain_dB','phase_deg',
      'ref_residual_pct','feedback_residual_pct','response_change_pct','limited_samples','accepted','status',
      'skip_cycles','quality_limit_pct','reference_method','reference_gain_dB','relative_crossing_Hz'];
    function exportData(){
      const io=root.MotorFrequencyTable;
      return csv([[...header,...io.comparisonHeader(analysis)],...points.map(p=>[
        p.f,p.t0,p.t1,p.start,p.used,p.ref?.amp,p.fb?.amp,p.gain,p.phase,
        p.ref?.residual,p.fb?.residual,p.drift,p.limited,p.valid?1:0,p.status,analysis.skip,analysis.limit,
        band.manual?'manual':'first',band.base,band.hz,...io.comparisonValues(analysis,p)].map(v=>typeof v==='string'?v:unknown(v)))]);
    }
    function recordAt(j){
      const p=points[j];
      if(p.begin==null||p.used<2)return null;
      const series={names:data.names.slice(),rows:data.rows.slice(p.begin,p.last+1)};
      return {series,title:hz(p.f)+' 拟合区间',channel:cols.fb,pair:[cols.ref,cols.fb]};
    }
    let active,records,inspector;
    const render=()=>{
      inspector=el('p','','dr-footnote');
      $('inspector').append(inspector);
      const pct=v=>v==null?'—':v<.001?'<0.001%':fmt(v,3)+'%';
      const rows=points.map((p,j)=>{
        const status=el('span',p.status,p.valid?'sweep-ok':'sweep-check');
        return [action(fmt(p.f,6),j,true),p.used,fmt(p.ref?.amp),fmt(p.fb?.amp),fmt(p.gain),fmt(p.phase),
          pct(p.ref?.residual),pct(p.fb?.residual),pct(p.drift),status];
      });
      const label=unit?'（'+unit+'）':'';
      const section=table('逐频结果',['频率 / Hz','取样点','给定幅值'+label,'反馈幅值'+label,
        '增益 / dB','相位差 / °','给定残差','反馈残差','响应变化','筛选结果'],rows);
      records=section.querySelectorAll('tbody tr');
      section.append(el('p','点击频率查看对应记录。残差和前后半段的响应变化均按 '+fmt(analysis.limit)+
        '% 筛选。未通过的读数仅供复测定位，不参与带宽估算。','dr-footnote'));
    };
    const follow=j=>{
      const p=points[j];
      if(active)active.removeAttribute('aria-current');
      active=records[j];active.setAttribute('aria-current','true');
      textStatus(p);
    };
    function textStatus(p){
      const s=p.begin==null?'本段 '+time(p.t0)+' 至 '+time(p.t1):
        '拟合区间 '+time(p.start)+' 至 '+time(p.t1)+'，共 '+fmt(p.cycles,4)+' 周期';
      inspector.textContent=hz(p.f)+'　'+s+'。'+(p.valid?
        '给定幅值 '+measure(p.ref.amp,unit)+'，反馈幅值 '+measure(p.fb.amp,unit)+'。':
        p.status+'，建议复测。');
    }
    const prefix=(unit?'':'两列都未标注单位，须确认量纲与倍率相同。')+
      (reads.limited?'':'未提供限幅标志，无法排除饱和。');
    return {title:'闭环频率响应',finding,entries,chart:{analysis,data},rows:points,initial,
      marks,render,follow,file:'closed-loop-response',exportData,recordAt,prefix,selected:cols.fb};
  }
  const {fromTable,setDomain,tableDefaults,tableCsv}=summary;
  startSingle({example,defaults,sync,fromTable,setDomain,tableDefaults,tableCsv,
    run:(data,range)=>summary.overlay(run(data,range)),runTable:data=>summary.overlay(run(data,null))});
})(globalThis);
