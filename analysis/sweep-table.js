/* Import a measured response without treating frequency as sample time. */
(function(root){
  'use strict';
  const { $,form,read,num,set,field,text,el,fmt,measure,table,action,csv }=root.DriveDesk;
  const io=root.MotorFrequencyTable;
  const inputs=[['freq-unit','f'],['gain-unit','gain'],['phase-unit','phase']];
  const presetTitle=$('config-title').textContent;
  const mode=$('mode');
  const slot=new Option('频响表 · 每行一个频点','table');
  const hz=value=>measure(value,'Hz',6);
  const toolbar=mode.closest('.drive-mode');
  const settings=$('level').closest('.drive-options');
  const gainRules=settings.closest('fieldset');
  const val=(id,name)=>{
    const input=$(id);
    if(!input.validity.valid)throw Error('请检查'+name+'。');
    return input.value===''?null:num(id);
  };

  function setDomain(data){
    clearComparison();
    const active=io.isTable(data);
    if(active)mode.add(slot);
    else slot.remove();
    field('mode',!active);
    mode.disabled=active;
    gainRules.hidden=active;
    for(const key of ['level','dc']){
      const label=$(key).closest('label');
      if(active)toolbar.insertBefore(label,$('min-hz').closest('label'));
      else settings.append(label);
    }
    form.removeAttribute('data-with-reference');
    form.toggleAttribute('data-response',active);
    form.querySelector('[data-record-switch]').hidden=active;
    form.querySelector('.response-units').hidden=!active;
    $('ref').closest('fieldset').hidden=active;
    for(const k of ['start','end','skip','limit'])field(k,!active);
    for(const k of ['min-hz','max-hz'])field(k,active);
    text('config-title',active?'频响单位与参考增益':presetTitle);
    text('all',active?'全部频点':'全部时段');
    if(active)text('config-title','频响表的原始单位'+(data.hasCoherence?'与筛选条件':''));
  }
  function tableDefaults(data){
    set('mode','table');
    for(const [id,field] of inputs){
      set(id,data.units[field]);$(id).disabled=!!data.units[field];
    }
    set('level',data.reference==null?'first':'manual');
    set('dc',data.reference??0);
    set('coherence','');
    field('coherence',data.hasCoherence);
    field('level',true);
  }
  function sync(data){
    const manual=read('level')==='manual';
    form.toggleAttribute('data-with-reference',manual);
    field('dc',manual);
    const units=inputs.map(([key])=>read(key)).filter(Boolean);
    const source=units.length===3?units.map(u=>u==='ratio'?'幅值比':u==='deg'?'°':u).join(' · '):'请确认原表单位';
    text('config-note',[source,manual?'参考 '+measure(num('dc'),'dB'):'以最低频点为参考',
      data.hasCoherence&&read('coherence')?'相干度 ≥ '+read('coherence'):''].filter(Boolean).join(' · '));
    text('conditions',data.rows.length+' 个频点。频率范围按换算后的 Hz 填写。'+
      (data.hasAccepted?'保留原表中的无效标记。':'')+
      (data.hasCoherence?'按原表相干度筛选，留空时不设下限。':'')+
      '请确认数据表示闭环反馈相对于给定的响应。');
  }
  function analyze(data){
    const floor=val('min-hz','最低频率'),ceiling=val('max-hz','最高频率');
    if(ceiling!=null&&(ceiling<=0||floor!=null&&floor>ceiling))throw Error('频率范围有误，请核对最低频率与最高频率。');
    const minimum=data.hasCoherence?val('coherence','相干度下限'):null;
    const units=Object.fromEntries(inputs.map(([key,k])=>[k,read(key)]));
    const all=io.normalize(data,units,minimum);
    const points=all.filter(p=>
      (floor==null||p.f>=floor)&&(ceiling==null||p.f<=ceiling));
    return {...root.SweepResponse.summarize(points,read('level')==='manual'?num('dc'):null),
      table:true,minimum,units,originalLow:all[0].f,unit:'',reads:{},hasCoherence:data.hasCoherence,hasAccepted:data.hasAccepted};
  }
  function tableCsv(data){
    return csv([['tone_Hz','gain_dB','phase_deg'],...data.rows.map(r=>[r.x,r.gain,r.phase])]);
  }
  function results(analysis,common){
    const {points,band,minimum,hasCoherence,hasAccepted}=analysis;
    function exportData(){
      const opt=(present,v)=>present?[v??'']:[];
      return csv([['frequency_Hz','gain_dB','phase_deg','accepted','status',
        ...opt(hasCoherence,'coherence'),...opt(hasAccepted,'source_accepted'),
        'source_line','principal_phase_deg','reference_gain_dB','relative_crossing_Hz','minimum_coherence','reference_method',...io.comparisonHeader(analysis)],
        ...points.map(p=>[p.f,p.gain??'',p.rawPhase??'',+p.valid,p.status,
          ...opt(hasCoherence,p.coherence),...opt(hasAccepted,p.accepted),
          p.line,p.phase??'',band.base??'',band.hz??'',minimum??'',band.manual?'manual':'first',...io.comparisonValues(analysis,p)])]);
    }
    let rows,detail,active;
    const n=(v,digits=5)=>v===null?'—':fmt(v,digits);
    const ratio=gain=>gain==null?null:Math.pow(10,gain/20);
    const render=()=>{
      detail=el('p','','dr-footnote');
      $('inspector').append(detail);
      const data=points.map((p,j)=>[action(n(p.f,7),j,true),n(p.gain),n(ratio(p.gain)),n(p.phase),n(p.rawPhase),
        ...(hasCoherence?[n(p.coherence,4)]:[]),p.line,el('span',p.status,p.valid?'sweep-ok':'sweep-check')]);
      const section=table('逐频结果',['频率 / Hz','增益 / dB','幅值比','主相位 / °','原相位 / °',
        ...(hasCoherence?['相干度']:[]),'原表行号','状态'],data);
      rows=section.querySelectorAll('tbody tr');
      section.append(el('p','相位换算到 −180° 至 180° 范围内显示。原相位保留圈数。图中未纳入的点不参与交点估算。','dr-footnote'));
    };
    const follow=j=>{
      const p=points[j];
      active?.removeAttribute('aria-current');active=rows[j];active.setAttribute('aria-current','true');
      detail.textContent='原表第 '+p.line+' 行　'+hz(p.f)+'　'+(p.valid?
        '幅值比 '+n(ratio(p.gain))+'，反馈相对给定的相位为 '+n(p.phase)+'°。':p.status+'，未参与带宽估算。')+
        (hasCoherence?' 相干度 '+n(p.coherence,4)+'。':'');
    };
    const prefix=hz(points[0].f)+' 至 '+hz(points.at(-1).f)+'。只读频响表，无法核对原波形的限幅与拟合残差。';
    return {...common,title:'闭环频率响应 · 频响表',render,follow,exportData,
      file:'closed-loop-frequency-table',recordAt:()=>null,prefix};
  }
  // B is a frequency table, never a second time axis. It belongs to the
  // current A file only and cannot replace the waveform behind a handoff.
  const picker=el('label','叠加频响表','sweep-overlay-open');
  picker.title='叠加一份闭环频响表，表头须标明频率、增益和相位单位';
  const file=el('input');file.type='file';file.id='dr-overlay-file';
  file.accept='.csv,.tsv,.txt,text/csv,text/tab-separated-values';
  picker.append(file);
  $('export').before(picker);
  const tray=el('div','','sweep-overlay'),remove=el('button','移除对照','dr-text');
  const message=el('span'),readout=el('span'),legend=el('span'),warning=el('p','','sweep-overlay-warning');
  legend.className='sweep-overlay-legend';readout.id='dr-overlay-reading';
  warning.setAttribute('role','status');
  tray.append(legend,message,remove,readout);
  $('plot').before(warning,tray);
  let live=null,secondary=null,ticket=0;
  function clearComparison(){
    ticket++;live=secondary=null;
    tray.hidden=warning.hidden=true;
    warning.textContent=readout.textContent='';
    picker.firstChild.nodeValue='叠加频响表';
  }
  const relative=(v,unit)=>v==null?'—':(v>0?'+':'')+fmt(v,4)+unit;
  function delta(analysis,p){
    if(!analysis.comparison){readout.textContent='';return;}
    const row=analysis.comparison.matches.get(p);
    const title=hz(p.f)+'　';
    readout.textContent=title+(!row?'对照表没有唯一的同频读数。':
      row.deltaGain==null?'两组中有无效点，不计算差值。':
      'B − A　增益 '+relative(row.deltaGain,' dB')+'　相位 '+relative(row.deltaPhase,'°'));
  }
  function update({analysis},other){
    if(!other){
      delete analysis.comparison;
      tray.hidden=true;message.textContent=legend.textContent=readout.textContent='';
      picker.firstChild.nodeValue='叠加频响表';return;
    }
    const {table,name}=other;
    const min=analysis.minimum??null;
    if(min!=null&&!table.hasCoherence)throw Error('主表设置了相干度下限，对照表也需要相干度列。');
    if(Object.values(table.units).some(unit=>!unit))throw Error('请在对照表表头标注单位，例如 frequency_Hz、gain_dB、phase_deg。');
    const points=io.normalize(table,{},min);
    const matches=io.compare(analysis.points,points);
    analysis.comparison=matches;
    legend.textContent='主记录 A 实线　对照 B 虚线';
    message.textContent=name+'　·　'+matches.count+' 个同频有效点';
    message.title=name;
    tray.hidden=false;
    picker.firstChild.nodeValue='更换对照表';
  }
  function problem(msg){
    warning.hidden=!msg;warning.textContent=msg;
  }
  function paint(){
    const {result}=live;
    root.DriveDesk.plot.show({chart:result.chart,initial:root.DriveDesk.plot.index,
      rows:result.rows,onProbe:result.follow});
  }
  function overlay(result){
    const analysis=result.chart.analysis;
    const render=result.render,follow=result.follow;
    result.render=()=>{
      render();ticket++;
      picker.hidden=analysis.points.length<2;
      live={analysis,result};
      problem('');
      if(picker.hidden){update(live,null);return;}
      try{update(live,secondary);}
      catch(e){
        secondary=null;update(live,null);
        problem('本次计算未叠加对照表。'+e.message);
      }
    };
    result.follow=j=>{follow(j);delta(analysis,analysis.points[j]);};
    return result;
  }
  file.addEventListener('change',async()=>{
    const selected=file.files[0];file.value='';
    if(!selected||!live||picker.hidden)return;
    const job=++ticket;
    try{
      if(selected.size>root.MotorData.limits.bytes)throw Error('对照表不能超过 32 MiB。');
      const buffer=await selected.arrayBuffer();
      if(job!==ticket||$('results').hidden)return;
      const decoded=root.MotorImport.decode(buffer);
      const table=io.fromView(root.MotorData.inspect(decoded.text));
      if(!table)throw Error('对照文件需要频率、增益、相位三列。时域录波请先单独分析，再导出频点 CSV。');
      const candidate={table,name:selected.name};
      update(live,candidate);
      secondary=candidate;
      problem('');paint();
    }catch(e){
      if(job===ticket)problem('未载入新对照表。'+e.message+(secondary?' 图中仍保留原对照。':''));
    }
  });
  remove.addEventListener('click',()=>{
    ticket++;secondary=null;problem('');update(live,null);paint();file.focus({preventScroll:true});
  });
  root.SweepTable={fromTable:io.fromView,setDomain,tableDefaults,tableCsv,sync,analyze,results,overlay};
})(globalThis);
