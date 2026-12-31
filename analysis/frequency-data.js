/* Frequency-response tables carry no time base. Only numeric cells, declared
   units and row numbers may travel from the catalogue to the sweep desk. */
(function(root,build){
  if(typeof module==='object'&&module.exports)module.exports=build(require('./record-data.js'));
  else root.MotorFrequencyTable=build(root.MotorData);
})(globalThis,function(io){
  'use strict';
  const limit=2048;
  const units={f:['','Hz','kHz','rad/s'],gain:['','dB','ratio'],phase:['','deg','rad']};
  const fail=message=>{throw Error(message);};
  const key=value=>String(value).normalize('NFKC').trim().replace(/[−–]/g,'-')
    .replace(/[\s()[\]{}._（）:：]/g,'').toLowerCase();
  const rules=[
    ['f',/^(?:f|freq|frequency|tone|omega|ω|angularfrequency|角频率|excitationfrequency|testfrequency|频率|频点|激励频率|扫频频率)(?:\/)?(hz|khz|rad\/s|rads-1|赫兹|千赫兹)?$/],
    ['gain',/^(?:gain|mag|magnitude|amplitude|amplituderatio|增益|幅值|幅频|幅值比|幅值增益)(?:\/)?(db|ratio|linear|abs|v\/v|a\/a|倍|比值|线性|分贝|幅值比)?$/],
    ['phase',/^(?:phase|ph|phaseangle|phasedifference|相位|相角|相位差|相位角)(?:\/)?(°|deg|degrees?|rad|radians?|度|弧度)?$/],
    ['accepted',/^(?:accepted|valid|validity|isvalid|有效|有效标记|是否有效|通过筛选)$/],
    ['coherence',/^(?:coherence|coh|相干系数|相干度|相干性|幅值平方相干度)(%)?$/],
    ['reference',/^referencegaindb$/],
    ['method',/^referencemethod$/]
  ];
  const symbols={
    hz:'Hz',赫兹:'Hz',khz:'kHz',千赫兹:'kHz','rad/s':'rad/s','rads-1':'rad/s',
    db:'dB',分贝:'dB',ratio:'ratio',linear:'ratio',abs:'ratio','v/v':'ratio','a/a':'ratio',幅值比:'ratio',倍:'ratio',比值:'ratio',线性:'ratio',
    '°':'deg',deg:'deg',degree:'deg',degrees:'deg',度:'deg',rad:'rad',radian:'rad',radians:'rad',弧度:'rad'
  };
  function schema(labels){
    // Some analysers export the plant, the loop gain and the closed-loop
    // response side by side. Never combine the gain of one with another phase.
    const close=/^(?:closed-?loop|cl|闭环)(?=mag|gain|amplitude|ph|增益|幅值|幅频|相位|相角)/;
    const open=/^(?:open-?loop|ol|gh|plant|loop|开环|环路|被控对象|对象)(?=mag|gain|amplitude|ph|增益|幅值|幅频|相位|相角)/;
    const keys=labels.map(key),withClosed=keys.some(n=>close.test(n)),withOther=keys.some(n=>open.test(n));
    const found={},duplicates=new Set();
    for(const [i,label] of labels.entries()){
      // GHz, MHz, mHz and kHz are not interchangeable.
      if(/[gm]\s*hz\s*[\])）］]?$/i.test(label))continue;
      const named=close.test(keys[i]),name=named?keys[i].replace(close,''):keys[i];
      for(const [k,pattern] of rules){
        if((k==='gain'||k==='phase')&&withClosed&&!named)continue;
        const hit=pattern.exec(name);
        if(!hit)continue;
        if(found[k])duplicates.add(k);
        found[k]={i,unit:symbols[hit[1]]||'',percent:hit[1]==='%'};
        break;
      }
    }
    if(found.f&&(withClosed||withOther)&&(!withClosed||!found.gain||!found.phase))
      fail('需要配对的闭环增益和闭环相位，例如 CL Mag_dB、CL Phase_deg。请勿混用被控对象、开环和闭环读数。');
    if(!found.f||!found.gain||!found.phase){
      if(found.gain&&found.phase&&labels.some(s=>/^(?:frequency|freq|tone|f|频率|角频率)(?:\/)?(?:[gm]hz|rpm|r\/min)$/i.test(key(s))))
        fail('请把频率列换成 Hz、kHz 或 rad/s。机械转速须先按分析目的换算为激励频率。');
      if(found.f&&found.gain&&labels.length<=4)fail('频响表还需要相位列，例如 phase_deg，不能凭增益推断相位。');
      return null;
    }
    if(duplicates.size)fail('频响表中存在多列同类读数。每次只保留一组频率、增益和相位。');
    return found;
  }
  const isTable=data=>data?.domain==='frequency';
  const optional=v=>v===null||Number.isFinite(v);
  function validate(data){
    if(!isTable(data)||!Array.isArray(data.rows)||!data.rows.length||data.rows.length>limit||
       !Object.keys(units).every(k=>units[k].includes(data.units?.[k]))||
       typeof data.hasAccepted!=='boolean'||typeof data.hasCoherence!=='boolean'||
       !optional(data.reference)||Math.abs(data.reference)>300)fail('频响表格式或单位有误。');
    const seen=new Set();
    for(const row of data.rows){
      const {x,gain,phase,accepted,coherence,line}=row||{};
      if(!Number.isInteger(line)||line<1||line>limit+502||!Number.isFinite(x)||x<=0||x>1e15||
         !optional(gain)||Math.abs(gain)>1e100||!optional(phase)||Math.abs(phase)>1e8||
         (data.hasAccepted?![0,1].includes(accepted):accepted!==null)||
         (data.hasCoherence?(!optional(coherence)||coherence<0||coherence>1):coherence!==null))
        fail('频响表含有无效频点，请检查频率、相位、有效标记及相干度。');
      if(seen.has(x))fail('第 '+line+' 行的频率重复。请按工况分开两次扫频，分别导入。');
      seen.add(x);
    }
    return data;
  }
  function fromView(view){
    if(!view?.hasHeader||view.clock.index>=0)return null;
    const columns=schema(view.names);
    if(!columns)return null;
    const {doc,delimiter,decimal,dataIndex,names}=view;
    if(names.length>io.limits.columns)fail('频响表最多支持 65 列。');
    let first=dataIndex;
    const cells=i=>io.fields(doc.rows[i],delimiter,i+1);
    // Accept an instrument's optional second row of units. Never infer dB
    // from the sign of the first amplitude or degrees from the phase range.
    if(first<doc.rows.length){
      const row=cells(first);
      const fields=['f','gain','phase'];
      const raw=fields.map(k=>key(row[columns[k].i]));
      if(raw.every(item=>!item||Object.hasOwn(symbols,item))&&raw.some(Boolean)){
        fields.forEach((k,i)=>{
          if(!raw[i])return;
          const name=symbols[raw[i]];
          if(!units[k].includes(name)||columns[k].unit&&columns[k].unit!==name)
            fail('表头与单位行不一致，请核对频响表。');
          columns[k].unit=name;
        });
        ++first;
      }
    }
    const count=doc.rows.length-first;
    if(count<1||count>limit)fail('频响表每次可读取 1 至 '+limit+' 个频点。');
    let reference=null,method=null;
    const rows=[];
    for(let i=first;i<doc.rows.length;i++){
      const line=i+1,item=cells(i);
      const error=why=>fail('频响表第 '+line+' 行'+why);
      if(item.length!==names.length)error('列数与表头不符。');
      function value(k,desc){
        if(!columns[k])return null;
        const raw=item[columns[k].i].trim();
        if(/^(?:nan|n\/a|na|--|—)?$/i.test(raw))return null;
        const n=io.numeric(raw,decimal);
        if(!Number.isFinite(n))error('的'+desc+'不是有效数字。');
        return n;
      }
      const x=value('f','频率');
      if(!(x>0))error('的频率须大于零。请把直流增益单独填在参考增益栏。');
      const gain=value('gain','增益'),phase=value('phase','相位');
      const accepted=value('accepted','有效标记');
      if(columns.accepted&&![0,1].includes(accepted))error('的有效标记应为 0 或 1。');
      let coherence=value('coherence','相干度');
      if(coherence!==null){
        if(columns.coherence.percent)coherence/=100;
        if(coherence<0||coherence>1)error('的相干度应在 0 至 1 之间。百分数须在列名中注明 %。');
      }
      if(columns.method){
        const tag=item[columns.method.i].trim().toLowerCase();
        if(!['manual','first'].includes(tag)||method&&tag!==method)error('的参考增益来源有误。');
        method=tag;
      }
      const ref=value('reference','参考增益');
      if(ref!=null){
        if(reference!=null&&ref!==reference)error('的参考增益与其他行不同，请按工况拆分记录。');
        reference=ref;
      }
      rows.push({x,gain,phase,accepted,coherence,line});
    }
    // A former low-frequency estimate is never labelled as known DC.
    if(method==='manual'&&reference==null)fail('频响表标明使用直流增益，但未填写参考值。');
    return validate({domain:'frequency',rows,reference:method==='manual'?reference:null,
      hasAccepted:!!columns.accepted,hasCoherence:!!columns.coherence,
      units:{f:columns.f.unit,gain:columns.gain.unit,phase:columns.phase.unit}});
  }

  function normalize(data,selected={},minimum=null){
    validate(data);
    const u={...data.units,...selected};
    for(const k of Object.keys(units)){
      if(!units[k].includes(u[k])||!u[k])fail('请先确认频率、增益和相位的单位。');
      if(data.units[k]&&data.units[k]!==u[k])fail('已在表头声明的单位不能重复换算。');
    }
    if(minimum!=null&&(!data.hasCoherence||!Number.isFinite(minimum)||minimum<0||minimum>1))
      fail('相干度下限应在 0 至 1 之间。留空表示不按相干度筛选。');
    const points=data.rows.map(row=>{
      const {accepted,line,coherence}=row;
      const f=row.x*(u.f==='kHz'?1000:u.f==='rad/s'?1/(2*Math.PI):1);
      if(f<1e-9||f>1e12)fail('第 '+line+' 行的频率超出可绘制范围，请核对单位。');
      const gain=row.gain==null?null:u.gain==='dB'?row.gain:
        row.gain>0?20*Math.log10(row.gain):null;
      const rawPhase=row.phase==null?null:row.phase*(u.phase==='rad'?180/Math.PI:1);
      const phase=rawPhase==null?null:((rawPhase%360+540)%360)-180;
      if(gain!=null&&Math.abs(gain)>300)fail('第 '+line+' 行的增益超出 ±300 dB，请核对量纲。');
      const problem=accepted===0?'原表标为无效':
        row.gain==null||row.phase==null?'缺少增益或相位':
        gain==null?'幅值比非正':
        minimum!=null&&coherence==null?'缺少相干度':
        minimum!=null&&coherence<minimum?'相干度低于下限':'';
      return {f,gain,phase,rawPhase,coherence,line,accepted,status:problem||'纳入',valid:!problem};
    }).sort((a,b)=>a.f-b.f);
    for(let i=1;i<points.length;i++){
      if(!(points[i].f>points[i-1].f))fail('频率重复，请按工况拆分记录。');
    }
    return points;
  }

  function toWire(data){
    validate(data);
    const values=new Float64Array(data.rows.length*7);
    data.rows.forEach((r,i)=>{
      const mask=(r.gain==null?1:0)|(r.phase==null?2:0)|(r.coherence==null?4:0);
      values.set([r.x,r.gain??0,r.phase??0,r.accepted??1,r.coherence??0,r.line,mask],i*7);
    });
    const {f,gain,phase}=data.units;
    return {values,frequency:{f,gain,phase,accepted:data.hasAccepted,coherence:data.hasCoherence,reference:data.reference}};
  }
  function fromWire({values,frequency:meta}){
    if(!(values instanceof Float64Array)||!values.length||values.length%7||values.length>7*limit||
       !meta||!values.every(Number.isFinite))fail('传入的频响表数据不完整。');
    const {f,gain,phase,accepted,coherence,reference}=meta;
    const rows=[];
    for(let j=0;j<values.length;j+=7){
      const [x,g,p,a,c,line,mask]=values.subarray(j,j+7);
      if(!Number.isInteger(mask)||mask<0||mask>7||!accepted&&a!==1||!coherence&&!(mask&4))
        fail('传入的频响表标记有误。');
      rows.push({x,gain:mask&1?null:g,phase:mask&2?null:p,accepted:accepted?a:null,
        coherence:mask&4?null:c,line});
    }
    return validate({domain:'frequency',rows,units:{f,gain,phase},hasAccepted:accepted,hasCoherence:coherence,reference});
  }
  // Only pair measurements at the same requested frequency. A tiny
  // tolerance absorbs decimal rounding on export, never interpolation.
  function compare(primary,secondary){
    if(primary.length<2||secondary.length<2)fail('对照至少需要两组各有两个频点的闭环响应。');
    const tolerance=1e-8;
    const equal=(f,g)=>Math.abs(f-g)<=Math.max(f,g)*tolerance;
    const lo=primary[0].f,hi=primary.at(-1).f;
    const shown=secondary.filter(p=>(p.f>=lo||equal(p.f,lo))&&(p.f<=hi||equal(p.f,hi)));
    if(!shown.length)fail('对照表在主记录的频率范围内没有频点。请检查两组频率的单位。');
    // Match mutual unique neighbours. Ambiguous near-duplicates are not
    // reused for two deltas even on a very dense grid.
    const matches=new Map(),candidates=new Map(),counts=new Map();
    let j=0;
    for(const p of primary){
      while(j<shown.length&&shown[j].f<p.f&&!equal(shown[j].f,p.f))j++;
      if(j>=shown.length||!equal(shown[j].f,p.f))continue;
      const q=shown[j];
      if(j+1<shown.length&&equal(shown[j+1].f,p.f)){
        for(let k=j;k<shown.length&&equal(shown[k].f,p.f);k++)counts.set(shown[k],2);
        continue;
      }
      candidates.set(p,q);counts.set(q,1+(counts.get(q)||0));
    }
    let count=0;
    for(const [p,q] of candidates){
      if(counts.get(q)!==1)continue;
      const ok=p.valid&&q.valid;
      if(ok)count++;
      matches.set(p,{point:q,deltaGain:ok?q.gain-p.gain:null,
        deltaPhase:ok?((q.phase-p.phase+540)%360)-180:null});
    }
    return {shown,matches,count,total:secondary.length};
  }
  function comparisonHeader(analysis){
    return analysis.comparison?['b_frequency_Hz','b_gain_dB','b_phase_deg','b_valid','b_coherence',
      'b_minus_a_dB','b_minus_a_deg']:[];
  }
  function comparisonValues(analysis,point){
    if(!analysis.comparison)return [];
    const match=analysis.comparison.matches.get(point);
    if(!match)return Array(comparisonHeader(analysis).length).fill('');
    const q=match.point;
    return [q.f,q.gain??'',q.phase??'',+q.valid,q.coherence??'',match.deltaGain??'',match.deltaPhase??''];
  }
  return {limit,isTable,fromView,normalize,toWire,fromWire,compare,comparisonHeader,comparisonValues};
});