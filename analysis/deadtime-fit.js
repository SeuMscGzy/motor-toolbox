/* Estimates from existing records. All frequencies are PWM carrier
   frequencies. These values are not gate-driver interlock settings. */
(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./drive-core.js'):root.DriveCore,
    server?require('../guide/measurement-models.js'):root.MotorMeasurements);
  if(server)module.exports=api;
  else root.DeadtimeFit=api;
})(globalThis,function(core,models){
  'use strict';
  const {deadtimeSignals:signals,channels,io}=core;
  const check=(ok,reason)=>{if(!ok)throw new RangeError(reason)};
  function sheet(info){
    const found=signals(info.names);
    if(!found.means||info.clock.index>=0)return null;
    const keys=['frequency','positive','negative'];
    const cols=keys.map(k=>found[k]);
    const labels=info.names.map(core.describe);
    const bus=labels.findIndex(s=>/^(?:bus|母线|母线电压|udc|vdc)$/.test(s.id)&&s.unit==='V');
    const duty=labels.findIndex(s=>/^(?:duty|占空比|上管指令)$/.test(s.id)&&s.unit==='%');
    if(bus>=0)cols.push(bus);
    if(duty>=0)cols.push(duty);
    // The leading element is a row ordinal. It has no unit of time and never enters a plot.
    const names=cols.map(i=>info.names[i]),rows=[];
    const {dataIndex,doc,delimiter,decimal,count}=info;
    check(count>=2&&count<=io.limits.rows,'多频表至少需要两行记录，最多可读 250,000 行。');
    const idx=info.names.indexOf('source_kind');
    // Our CSV is one row per frequency. Keep counts and within-group ranges
    // separate from the means; never treat an empty range as an exact zero.
    const ncol=info.names.indexOf('pair_count'),rangeCol=info.names.indexOf('sample_range_V');
    const icol=info.names.indexOf('current_A');
    const aggregate=ncol<0?null:[];
    let source='';
    for(let k=0;k<count;k++){
      const line=dataIndex+k+1,cells=io.fields(doc.rows[line-1],delimiter,line);
      check(cells.length===info.names.length,'第 '+line+' 行的列数与表头不一致。');
      const v=cols.map((i,j)=>{
        const x=io.numeric(cells[i],decimal);
        check(Number.isFinite(x)&&Math.abs(x)<=1e100,'第 '+line+' 行「'+names[j]+'」应为有限数值。');
        return x;
      });
      rows.push([k,...v]);
      if(aggregate){
        const n=io.numeric(cells[ncol],decimal);
        check(Number.isSafeInteger(n)&&n>=1&&n<=io.limits.rows,'第 '+line+' 行的配对数应是正整数且不超过 250,000。');
        const spread=rangeCol>=0&&cells[rangeCol]!==''?io.numeric(cells[rangeCol],decimal):null;
        check(spread===null||Number.isFinite(spread)&&spread>=0&&(n>1||spread===0),'第 '+line+' 行的组内极差与配对数不符。');
        const amps=icol>=0&&cells[icol]!==''?io.numeric(cells[icol],decimal):null;
        check(amps===null||Number.isFinite(amps)&&amps>0,'第 '+line+' 行的电流幅值应为正数。');
        aggregate.push({n,spread,amps});
      }
      if(idx>=0){
        const tag=cells[idx].trim();
        check(tag==='example'||tag==='record','第 '+line+' 行的数据来源标记无效。');
        check(!source||tag===source,'多频表中混有样例和导入数据，请分开分析。');
        source=tag;
      }
    }
    const fixed=(index,label)=>{
      if(index<0)return '';
      const j=cols.indexOf(index)+1,x=rows[0][j];
      check(rows.every(r=>r[j]===x),'表内'+label+'不一致。请按相同工况分组后再拟合。');
      return x*labels[index].factor;
    };
    return {names,rows,aggregate,bus:fixed(bus,'母线电压'),duty:fixed(duty,'上管指令'),synthetic:source==='example'};
  }
  function bounds(record,range){
    const n=record.rows.length,first=range?.first??0,last=range?.last??n-1;
    check(Number.isInteger(first)&&Number.isInteger(last)&&first>=0&&last<n&&last>first,
      '区间内至少要有两个不同的采样时刻。');
    return {first,last};
  }
  function estimate(points,bus,duty){
    check(bus>0&&Number.isFinite(bus)&&duty>0&&duty<100&&Number.isFinite(duty),
      '请填写实际母线电压（V）和插入死区前的上管指令（%）。');
    check(points.length>=2,'至少需要两档不同的载波频率。');
    const sets=points.slice().sort((a,b)=>a.hz-b.hz);
    for(let j=0;j<sets.length;++j){
      const r=sets[j];
      check(r.hz>0&&Number.isFinite(r.hz)&&Number.isFinite(r.up)&&Number.isFinite(r.un),
        '请检查载波频率和两组电压均值。');
      if(j)check(r.hz-sets[j-1].hz>=1,'频率间隔小于 1 Hz，请核对重复档位和频率单位。');
      const reading=models.pair(r.up,r.un,bus,1e6/r.hz,duty);
      check(!reading.invalid&&reading.odd>0&&Math.abs(reading.bias)<=reading.odd,
        r.hz+' Hz 的配对读数不适用。'+reading.note);
    }
    const a=sets[0],b=sets.at(-1);
    const half=p=>(p.un-p.up)/2;
    const slope=(half(b)-half(a))/(b.hz-a.hz);
    const edge=slope*1e6/bus,drop=half(a)-slope*a.hz;
    check(Number.isFinite(edge)&&Number.isFinite(drop)&&edge>=0&&edge*b.hz<1e6*Math.min(duty,100-duty)/100,
      '斜率折算的时间为负或已超出脉冲范围。请检查频率、测量极性、占空比和温度。');
    const rows=sets.map((p,k)=>{
      const observed=half(p),predicted=drop+slope*p.hz;
      return {...p,half:observed,eq:1e6*observed/(p.hz*bus),predicted,
        residual:observed-predicted,independent:k>0&&k<sets.length-1};
    });
    const proof=rows.filter(r=>r.independent);
    const worst=proof.reduce((w,p)=>!w||Math.abs(p.residual)>Math.abs(w.residual)?p:w,null);
    const warnings=[];
    if(!proof.length)warnings.push('仅有两档频率，无法用独立频点检查线性假设。');
    if(drop< -1e-6)warnings.push('截距为负，需复查电流、温度和测量极性。');
    if(rows.some(r=>r.spread!=null&&r.spread>=Math.abs(half(b)-half(a))))
      warnings.push('重复读数的极差不小于端点半差的变化量，斜率可能受测量波动支配。');
    return {rows,bus,duty,edge,drop,worst,warning:warnings.join('')};
  }
  function fromLog(data,input){
    const {bus,duty}=input,{first,last}=bounds(data,input.range);
    const reads=channels(data,input,[['frequency','载波频率','Hz'],['positive','正电流电压均值','V'],
      ['negative','负电流电压均值','V']]);
    const groups=new Map();
    for(let k=first;k<=last;k++){
      const row=data.rows[k],hz=reads.frequency(row),up=reads.positive(row),un=reads.negative(row);
      check(hz>0&&Number.isFinite(hz)&&Number.isFinite(up)&&Number.isFinite(un),
        '样点 '+(k+1)+' 含无效的频率或电压。');
      check(bus>0&&Number.isFinite(bus)&&duty>0&&duty<100,
        '请根据实际工况填写母线电压和上管指令。');
      check(0<up&&up<bus&&0<un&&un<bus,'样点 '+(k+1)+' 电压超出母线范围，请检查单位或削顶。');
      check(un>up,'样点 '+(k+1)+' 的电压半差非正，请检查电流方向、电压极性或既有补偿。');
      let p=groups.get(hz);
      if(data.aggregate)check(!p,'汇总表内有重复的频率档位。请核对配对数，或改用逐组读数。');
      if(!p){
        check(groups.size<64,'频率档位超过 64 个。请选择每档固定的载波标称频率。');
        p={hz,n:0,up:0,un:0,low:Infinity,high:-Infinity};groups.set(hz,p);
      }
      if(data.aggregate){
        Object.assign(p,data.aggregate[k],{up,un});
        continue;
      }
      ++p.n;
      p.up+=(up-p.up)/p.n;p.un+=(un-p.un)/p.n;
      const half=(un-up)/2;
      p.low=Math.min(p.low,half);p.high=Math.max(p.high,half);
    }
    const sets=Array.from(groups.values(),p=>data.aggregate?p:{...p,spread:p.high-p.low});
    return {...estimate(sets,bus,duty),reads};
  }
  function checkpoint(result,cfg,synthetic=false){
    const {pair,plus,minus,warning}=result;
    check(pair&&!warning&&pair.odd>0&&plus&&minus,'请先取得两向有效且通过筛选的配对结果。');
    return {hz:1e6/cfg.period,up:plus.u,un:minus.u,n:1,bus:cfg.bus,duty:cfg.duty,
      amps:(plus.i-minus.i)/2,match:cfg.match,synthetic};
  }
  function append(existing,point){
    check(existing.length<16,'当前对照表已达 16 档。请导出数据后再清空。');
    check(!existing.some(p=>Math.abs(p.hz-point.hz)<1),'本档频率已存在。如需替换，请先移除该档。');
    for(const base of existing){
      check(base.synthetic===point.synthetic,'样例和自有记录不能合并拟合。请先清空对照表。');
      check(base.bus===point.bus&&base.duty===point.duty,'母线或上管指令不一致，请核对两次记录的工况。');
      const mismatch=200*Math.abs(point.amps-base.amps)/(point.amps+base.amps);
      check(mismatch<=Math.min(base.match,point.match)+1e-9,
        '各档电流幅值不在同一容差内，请比较工况接近的记录。');
    }
    return [...existing,point].sort((a,b)=>a.hz-b.hz);
  }
  // Compare software stages only. A signed command difference is not an
  // inferred pole voltage, a device delay or a recommendation to alter PWM.
  function commands(data,options){
    const {band,tolerance}=options;
    check(Number.isFinite(band)&&band>=0,'过零排除带须为非负电流幅值。');
    check(Number.isFinite(tolerance)&&tolerance>=0&&tolerance<100,'分辨限用百分点填写，范围是 0 至小于 100。');
    const read=channels(data,options,[['current','判向电流','A'],['base','补偿前占空比'],
      ['request','补偿请求'],['written','实际装载占空比']]);
    const duty=(key)=>{
      const get=read[key];
      check(['','pu','%'].includes(get.unit),'占空比须为 0 至 1 的比例或标明 % 的百分数。');
      return get.unit==='%'?r=>get(r)/100:get;
    };
    const base=duty('base'),request=duty('request'),written=duty('written');
    const {first=0,last=data.rows.length-1}=options.range||{};
    check(Number.isInteger(first)&&Number.isInteger(last)&&first>=0&&last<data.rows.length&&last-first>=1,
      '请选取至少 2 点同周期对齐的补偿记录。');
    const same=v=>Math.abs(v)<=tolerance+1e-10;
    const groups=[1,0,-1].map(sign=>({sign,n:0,requested:[],written:[],wrong:0,reversed:0,unchanged:0,different:0}));
    let worst=null,firstWrong=null,n=0,different=0,wrong=0,reversed=0,unchanged=0;
    const rows=[];
    for(let k=first;k<=last;k++){
      const row=data.rows[k],i=read.current(row),a=base(row),b=request(row),c=written(row);
      check(Number.isFinite(i)&&Number.isFinite(row[0])&&(k===first||row[0]>data.rows[k-1][0]),'检查记录时刻与判向电流。');
      check(a>=0&&a<=1&&c>=0&&c<=1&&b>=-1&&b<=2,
        '第 '+(k+1)+' 个样本的占空比超出范围。补偿前和最终装载值为 0 至 1，限幅前请求可为 −1 至 2。百分数列须标 %。');
      const sign=i>band?1:i< -band?-1:0;
      const ask=100*(b-a),actual=100*(c-a),gap=100*(b-c);
      const item=groups[1-sign],changed=!same(gap);
      const opposite=!!sign&&!same(ask)&&sign*ask<0,reverse=!!sign&&!same(actual)&&sign*actual<0;
      const flat=!!sign&&same(actual);
      if(opposite){wrong++;item.wrong++;}
      if(reverse){reversed++;item.reversed++;}
      if(flat){unchanged++;item.unchanged++;}
      if(changed){different++;item.different++;}
      if(!firstWrong&&(opposite||reverse))firstWrong={k,t:row[0]};
      if(!worst||Math.abs(gap)>Math.abs(worst.gap)+1e-10)worst={k,gap,t:row[0]};
      n++;item.n++;item.requested.push(ask);item.written.push(actual);
      rows.push([row[0],i,a,b,c,ask,actual,gap,sign,sign?+opposite:'',sign?+reverse:'',sign?+flat:'',+changed]);
    }
    function median(list){
      if(!list.length)return null;
      list.sort((a,b)=>a-b);
      return (list[(list.length-1)>>1]+list[list.length>>1])/2;
    }
    const signed=n-groups[1].n;
    for(const g of groups){
      g.requested=median(g.requested);
      g.written=median(g.written);
    }
    return {rows,read,band,tolerance,first,last,n,signed,different,wrong,reversed,unchanged,groups,worst,firstWrong};
  }
  function commandRows(z){
    return [['time_s','ia_used_A','duty_base_pu','duty_request_pu','duty_loaded_pu','requested_pp',
      'applied_pp','request_minus_loaded_pp','current_sign','opposite_request','opposite_applied',
      'no_resolved_change','request_loaded_differ','direction_checked','exclude_A','tolerance_pp'],
      // Keep every column numeric so a report can be brought back into the
      // viewer. Masked flags are not decisions when direction_checked is 0.
      ...z.rows.map(r=>[...r.map(v=>v===''?0:v),+(r[8]!==0),z.band,z.tolerance])];
  }
  return {commands,commandRows,signals,sheet,bounds,fromLog,estimate,checkpoint,append};
});
