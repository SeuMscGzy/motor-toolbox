(function(root){
  'use strict';
  const { $,read,num,text,set,el,preview,mapping,table,action,time,measure,fmt }=root.DriveDesk;
  const fixed=v=>Math.abs(v)<1e-10?0:v;
  const deg=v=>fmt(fixed(v))+'°';
  const rate=v=>measure(v,'r/min');
  let plot;
  function guessAngle(data,key,input){
    const i=Number(read('fit-'+key));
    if(i<0)return;
    const spec=DriveCore.describe(data.names[i]);
    const mechanical=/mech|机械|shaft|(?:theta|angle|θ)m(?:$|ref|enc|sens|res|meas)/.test(spec.id);
    set('fit-'+input+'-unit',(mechanical?'mech-':'')+(spec.unit==='rad'?'rad':'deg'));
  }
  function defaults(data,kind){
    const c=DriveCore.angleSignals(data.names);
    preview(data,'fit-',c);
    set('fit-ref-unit','deg');set('fit-meas-unit','deg');
    guessAngle(data,'reference','ref');guessAngle(data,'sensor','meas');
    set('fit-poles',kind==='angles'?4:'');
    set('fit-coarse',0);set('fit-spread',50);set('fit-min',16);
    $('fit-known').checked=kind==='angles';
    return kind==='angles'||[c.speed,c.reference,c.sensor].every(x=>x>=0);
  }
  function sync(data,key){
    if(key==='fit-reference')guessAngle(data,'reference','ref');
    if(key==='fit-sensor')guessAngle(data,'sensor','meas');
    text('config-title','参考角、待测角与转速');
    text('config-note',[(read('fit-poles')||'待填')+' 对极','角差预估 '+(read('fit-coarse')||'—')+'°',
      '转速极差 ≤ '+(read('fit-spread')||'—')+' r/min','连续 ≥ '+(read('fit-min')||'—')+' 点'].join('  ·  '));
    text('conditions','取参考电角减待测电角。请使用独立、同步的正反转稳速记录，必要时另加一列，稳速写 1，其他时刻写 0。预估值从静态对齐记录读取，扣除后角差应在 ±90° 内。');
  }
  function run(data,range){
    const c=mapping('fit-');
    if(!$('fit-known').checked)throw Error('请核对两路角度的方向、时基与参考来源，并确认极对数。给定角或由同一编码器计算的角度不能作独立参考。');
    const fit=MotorAngleFit.estimate(data,c,{...range,pairs:num('fit-poles'),coarse:num('fit-coarse'),
      reference:read('fit-ref-unit'),sensor:read('fit-meas-unit'),spread:num('fit-spread'),minCount:num('fit-min')});
    const {rows,groups,offset,delay,omitted,rms,peak,worst,positive,negative}=fit;
    const lead=Math.abs(delay)<1e-7?'未显示相对时延':delay>0?'待测角滞后':'待测角超前';
    const origin=Math.abs(fit.intercept-offset)>180?'零速截距 '+deg(fit.intercept)+' 折回 ±180° 后为 '+deg(offset):'零速截距为 '+deg(offset);
    const base='参考角减待测角。白色虚线的'+origin+'，'+
      (Math.abs(delay)<1e-7?lead:'待测角相对参考角'+(delay>0?'滞后 ':'超前 ')+measure(Math.abs(delay),'μs'))+'。';
    const warning=groups.length===2?'仅有两段稳速数据，须换一档速度复核线性关系。':
      '若残差在相同转子位置反复出现，宜分方向对照两路角度。';
    const finding=base+warning;
    const entries=[
      ['固定角差',deg(offset),'电角度 · 参考减待测'],
      ['相对时延',measure(fixed(delay),'μs'),lead],
      ['有效样点',String(rows.length),'正转 '+positive+'，反转 '+negative],
      ['残差均方根',deg(rms),'按有效样点等权'],
      ['最大绝对残差',deg(peak),time(rows[worst][0])]
    ];
    const marks=[['最大残差',worst],['首段正转',rows.findIndex(r=>r[1]>0)],['首段反转',rows.findIndex(r=>r[1]<0)]];
    let currentPage=-1;
    const pageSize=25;
    const drawTable=(k=0)=>{
      const page=Math.floor(k/pageSize),first=page*pageSize;
      currentPage=page;
      const items=groups.slice(first,first+pageSize);
      const host=$('table');host.replaceChildren();
      const t=table('稳速段对照　·　'+(first+1)+'–'+(first+items.length)+' / '+groups.length+' 段',
        ['区间 / s','样点数','平均转速 / (r/min)','平均角差 / °','拟合值 / °','平均残差 / °','残差 RMS / °','最大残差时刻'],
        items.map(g=>[action(fmt(rows[g.begin][0],10)+' ～ '+fmt(rows[g.begin+g.count-1][0],10),g.begin,true),
          g.count,fmt(g.mean),fmt(fixed(g.error)),fmt(fixed(g.fit)),fmt(fixed(g.bias)),fmt(fixed(g.rms)),
          action(time(rows[g.worst][0]),g.worst,true)]));
      if(groups.length>pageSize){
        const pager=el('div','','fit-pages');
        for(const [label,pos] of [['前一页',first-pageSize],['后一页',first+pageSize]]){
          const b=el('button',label);b.disabled=pos<0||pos>=groups.length;
          b.onclick=()=>{drawTable(pos);};pager.append(b);
        }
        t.append(pager);
      }
    };
    let status;
    const render=()=>{
      status=el('p','','fit-sample');
      const counts=fit.skipped;
      const omittedText=omitted?'略过 '+omitted+' 点，其中未标记 '+counts.unmarked+' 点、零速 '+counts.stopped+
        ' 点、短段 '+counts.short+' 点、段内转速极差过大 '+counts.ramp+' 点。':'区间内各点均参与拟合。';
      $('inspector').append(status,el('p',omittedText+' 两路电角度按 0° 至 360° 显示，角差沿预估值附近展开。相对时延包含测量与数据对齐的影响，不能单独归因于编码器。','dr-footnote'));
      drawTable();
    };
    function follow(i){
      const r=rows[i],id=r[7]-1;
      if(Math.floor(id/pageSize)!==currentPage)drawTable(id);
      for(const tr of $('table').querySelectorAll('tbody tr'))tr.classList.toggle('is-reading',tr.rowIndex-1===id%pageSize);
      status.textContent='第 '+(id+1)+' 段　'+time(r[0])+'　转速 '+rate(r[1])+'　参考电角 '+deg(r[2])+'　待测电角 '+deg(r[3])+
        '　角差 '+deg(r[4])+'　残差 '+deg(r[6]);
    }
    function recordAt(i){
      const g=groups[rows[i][7]-1];
      // Never pass across an unrecorded reversal or speed change.
      return {series:{names:fit.names,rows:rows.slice(g.begin,g.begin+g.count)},title:'角差拟合 · 第 '+rows[i][7]+' 段',
        channel:5,pair:[3,5],index:i-g.begin};
    }
    function exportData(){
      const header=['time_s',...fit.names,'offset_deg','delay_us','pole_pairs','coarse_deg'];
      const lines=[header.join(',')];
      const summary=[fixed(fit.offset),fixed(fit.delay),fit.pairs,fit.coarse].join(',');
      for(const row of rows)lines.push(row.join(',')+','+summary);
      return lines.join('\n')+'\n';
    }
    plot=plot||MotorAnglePlot.create($('plot'));
    return {title:'电角度零偏与相对时延',finding,entries,chart:{fit,renderer:plot},
      rows,initial:worst,render,marks,follow,recordAt,exportData,file:'motor-angle-delay',selected:c.sensor,
      prefix:'纳入 '+groups.length+' 段稳速记录，略过 '+omitted+' 点。'};
  }
  root.MotorAngleDesk={defaults,sync,run};
})(globalThis);
