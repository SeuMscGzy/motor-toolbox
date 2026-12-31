/* A record stays in this tab. Calculations use explicit time stamps, not sample-count means. */
(function(root,factory){
  'use strict';
  if(typeof module!=='undefined'&&module.exports)module.exports=factory(require('../guide/measurement-models.js'),
    require('./drive-core.js'),require('./deadtime-fit.js'));
  else root.DeadtimeRecord=factory(root.MotorMeasurements,root.DriveCore,root.DeadtimeFit);
})(globalThis,function(api,core,multi){
  'use strict';
  const check=(b,m)=>{if(!b)throw new RangeError(m);};
  const defaults={voltage:0,current:1,period:50,bus:48,duty:50,zero:.1,match:5,offset:0};
  const example=()=>{
    // Centre-aligned ideal pulse [12.5,37.5] µs. One high pulse per carrier period.
    // td=2, ton=0.4, toff=0.1 µs. Channel bias 48 mV and odd drop 96 mV at 2 A.
    const rows=Array.from({length:7001},(_,k)=>{
      const t=k/20,x=(k%1000)/20,i=k<=3000?2:k>=4000?-2:2-4*(k-3000)/1000;
      const rise=i>=0?14.9:12.6,fall=i>=0?37.6:39.9;
      const h=Math.max(0,Math.min(1,.5+Math.min(x-rise,fall-x)/.1));
      return [k/2e7,Number((48*h+.048-.048*i).toFixed(7)),Number(i.toFixed(6))];
    });
    return {names:['uA_V','iA_A'],rows,origin:'合成样例 · 等效死区',
      note:'48 V · 20 kHz · 指令高电平 12.50～37.50 µs · 20 MSa/s。默认只画极点电压。第 4 个周期电流过零。'};
  };
  function integrate(record,config){
    const {voltage,current,period,bus,duty,zero,match,offset}=config;
    const {rows,names}=record;
    check([voltage,current].every(i=>Number.isInteger(i)&&i>=0&&i<names.length)&&voltage!==current,
      '需要两个不同的通道，分别记录极点电压和同相电流。');
    check([period,bus,duty,zero,match,offset].every(Number.isFinite),
      '请根据这份记录填写母线电压、载波周期和上管指令，并检查筛选条件。');
    check(period>0&&bus>0&&duty>0&&duty<100,'周期和母线须为正数。持续钳位时无法反算。');
    check(zero>=0&&match>=0&&match<100&&offset>=0&&offset<period,
      '零区不能为负，幅值容差须在 0% 至 100% 之间且小于 100%，首个边界的偏移须小于一个周期。');
    check(rows.length>=2&&rows.length<=core.io.limits.rows,'请检查 CSV 样本数。');
    const reads=core.channels(record,config,[['voltage','极点电压','V'],['current','同相电流','A']]);
    const {first:lo,last:hi}=multi.bounds(record,config.range);
    const first=rows[0][0];
    const pts=rows.slice(lo,hi+1).map(r=>[(r[0]-first)*1e6,reads.voltage(r),reads.current(r)]);
    check(pts.every((p,i)=>p.every(Number.isFinite)&&(!i||p[0]>pts[i-1][0])),
      '时间须严格递增，两个通道都需要有限数值。');
    const span=pts.at(-1)[0],tol=period*1e-9;
    // Anchor the carrier at the first sample of the file. A/B select
    // complete cycles; moving A cannot reset PWM phase or renumber cycles.
    const begin=Math.max(0,Math.ceil((pts[0][0]-offset-tol)/period));
    const n=Math.floor((span-offset+tol)/period)-begin;
    check(Number.isSafeInteger(begin+n)&&Number.isSafeInteger(begin),'采样间隔或周期的数量级异常，请检查时间单位。');
    check(n>0,'没有完整周期。检查秒与微秒的换算、周期或首个载波边界。');
    check(n<=pts.length-1,'设定周期比平均采样间隔还短，检查单位或换用更高采样率的记录。');
    const cycles=[],rejects={};
    const reject=(c,reason)=>{
      c.reason=reason;rejects[reason]=(rejects[reason]||0)+1;
    };
    // Cursor advances monotonically. A sample interval crossing a cycle boundary
    // contributes a linear-interpolated trapezoid to each of its two neighbours.
    let j=0;
    for(let k=begin;k<begin+n;k++){
      const start=Math.max(offset+k*period,pts[0][0]),end=Math.min(offset+(k+1)*period,span);
      let sumU=0,sumI=0,minI=Infinity,maxI=-Infinity,maxGap=0,minU=Infinity,maxU=-Infinity;
      let firstRail=0,lastRail=0,edges=0,intervals=0;
      const observe=(u,i)=>{
        minI=Math.min(minI,i);maxI=Math.max(maxI,i);
        minU=Math.min(minU,u);maxU=Math.max(maxU,u);
        const rail=u<=.2*bus?-1:u>=.8*bus?1:0;
        if(rail){
          if(!firstRail)firstRail=rail;
          if(lastRail&&rail!==lastRail)edges++;
          lastRail=rail;
        }
      };
      while(j+1<pts.length&&pts[j+1][0]<=start)j++;
      let h=j;
      for(;h+1<pts.length&&pts[h][0]<end;h++){
        const [t0,v0,i0]=pts[h],[t1,v1,i1]=pts[h+1];
        const a=Math.max(start,t0),b=Math.min(end,t1),dt=t1-t0;
        if(!(b>a))continue;
        const q=(a-t0)/dt,r=(b-t0)/dt;
        const ua=v0+(v1-v0)*q,ub=v0+(v1-v0)*r,ia=i0+(i1-i0)*q,ib=i0+(i1-i0)*r;
        if(!intervals)observe(ua,ia);
        observe(ub,ib);
        sumU+=(ua+ub)*.5*(b-a);sumI+=(ia+ib)*.5*(b-a);
        maxGap=Math.max(maxGap,dt);intervals++;
      }
      const meanU=sumU/(end-start),meanI=sumI/(end-start);
      const sign=minI>zero?1:maxI< -zero?-1:0;
      const c={id:k+1,start,end,meanU,meanI,sign,maxGap,reason:'',eq:null};
      cycles.push(c);
      if(!Number.isFinite(meanU)||!Number.isFinite(meanI))reject(c,'读数越界');
      else if(maxGap>period/40+tol)reject(c,'采样间隔过大');
      else if(!sign)reject(c,'过零或进入零区');
      else if(minU<-.5*bus||maxU>1.5*bus)reject(c,'电压量程异常');
      else if(minU>.2*bus||maxU<.8*bus||meanU<=0||meanU>=bus)reject(c,'缺少完整高低电平');
      else if(edges+Number(firstRail!==lastRail)!==2)reject(c,'换向次数异常');
      else c.eq=sign*(bus*duty/100-meanU)*period/bus;
    }
    const group=s=>{
      const accepted=cycles.filter(c=>c.sign===s&&!c.reason);
      const mean=f=>accepted.reduce((sum,c)=>sum+f(c),0)/accepted.length;
      return accepted.length?{n:accepted.length,u:mean(c=>c.meanU),i:mean(c=>c.meanI),
        dt:mean(c=>c.eq),gap:Math.max(...accepted.map(c=>c.maxGap)),
        spread:Math.max(...accepted.map(c=>c.eq))-Math.min(...accepted.map(c=>c.eq))}:null;
    };
    const plus=group(1),minus=group(-1);
    let pair=null,warning='',mismatch=null;
    if(!plus||!minus)warning='缺少一个或两个电流方向的有效周期。单向读数不能消除共同偏置。';
    else{
      const norm=(plus.i-minus.i)/2;
      mismatch=Math.abs(plus.i+minus.i)*100/norm;
      const largest=Math.max(...cycles.filter(c=>!c.reason).map(c=>100*Math.abs(Math.abs(c.meanI)-norm)/norm));
      if(mismatch>match+1e-9||largest>match+1e-9){
        warning='正负组幅值差 '+mismatch.toFixed(2)+'%，单周期最大偏离 '+largest.toFixed(2)+'%。请重新选择等幅、稳定的区间。';
      }else{
        const a=api.pair(plus.u,minus.u,bus,period,duty);
        if(a.invalid)warning=a.note;
        else {
          pair=a;
          const gap=Math.max(plus.gap,minus.gap);
          if(a.odd<=0||Math.abs(a.bias)>Math.abs(a.odd))warning=a.note;
          else if(gap>=a.eq/2)warning='最大采样间隔已达等效时间的一半或以上。请用更密的记录交叉检查。';
          else if(Math.max(plus.spread,minus.spread)>.1*a.eq)warning='同方向的单周期极差超过估算值的 10%。请检查脉宽、温度、母线波动和周期对齐。';
        }
      }
    }
    const lead=offset+begin*period-pts[0][0],tail=span-offset-(begin+n)*period;
    return {cycles,rejects,plus,minus,pair,warning,mismatch,reads,lead:lead<tol?0:lead,tail:tail<tol?0:tail};
  }
  let dutyReport=null;
  const commandSeries=k=>['dt-command','dt-inverted'].includes(k);
  let data=null,kind='',initialized=false,downloadURL=null,report=null,summary=null,settings=null;
  let range=null,page=0,saved=[],handlers={},table=null,restore=null;
  const perPage=48;
  const el=id=>document.getElementById('dt-'+id);
  const box=()=>document.getElementById('deadtime-check');
  const fmt=(v,d=3)=>Number.isFinite(v)?(Math.abs(v)<.5*10**(-d)?(0).toFixed(d):v.toFixed(d)):'—';
  const small=v=>String(Number(v.toPrecision(9)));
  const node=(tag,text='',cls='')=>{
    const item=document.createElement(tag);item.textContent=text;
    if(cls)item.className=cls;
    if(tag==='button')item.type='button';
    return item;
  };
  function csv(name,table) {
    const rows=table.map(row=>row.map(v=>core.io.quote(v??'')).join(',')).join('\r\n');
    handlers.download('\ufeff'+rows+'\r\n','text/csv;charset=utf-8',name+'.csv');
  }
  function sendCycles(){
    if(!report||!settings)return;
    const {bus,period,duty,offset,zero,match}=settings;
    csv('deadtime-cycles',[
      ['cycle','start_us','end_us','mean_V','mean_A','polarity','single_us','max_gap_us','status',
        'bus_V','period_us','duty_pct','offset_us','zero_A','match_pct','paired_us','half_V','bias_V'],
      ...report.cycles.map(c=>[c.id,c.start,c.end,c.meanU,c.meanI,c.sign,c.eq,c.maxGap,
        c.reason||'可用',bus,period,duty,offset,zero,match,report.pair?.eq,report.pair?.odd,report.pair?.bias])
    ]);
  }
  const synthetic=()=>table?table.synthetic:!!kind||/(?:^|·\s*)(?:内置)?合成样例/.test(data.origin);
  function sendSummary(result,sets=null) {
    const example=sets?synthetic():saved[0]?.synthetic;
    sets??=saved;
    if(!sets.length)return;
    const rows=result?.rows||sets;
    csv('deadtime-frequency',[
      ['pwm_Hz','positive_V','negative_V','pair_count','half_V','equivalent_us','predicted_V',
        'residual_V','sample_range_V','role','bus_V','duty_pct','current_A','edge_us','drop_V','source_kind'],
      ...rows.map(p=>[p.hz,p.up,p.un,p.n,(p.un-p.up)/2,p.eq,p.predicted,p.residual,p.spread,
        result?p.independent?'独立复核':'拟合端点':'原始配对',result?.bus??p.bus,result?.duty??p.duty,p.amps,
        result?.edge,result?.drop,example?'example':'record'])
    ]);
  }
  function showRows(){
    const container=el('rows');container.replaceChildren();
    if(!report||!el('cycles').open)return;
    const frag=document.createDocumentFragment();
    const total=report.cycles.length,begin=page*perPage,stop=Math.min(total,begin+perPage);
    el('pages').hidden=total<=perPage;
    el('page').textContent=(begin+1)+'–'+stop+' / '+total;
    el('prev').disabled=!begin;el('next').disabled=stop>=total;
    for(const c of report.cycles.slice(begin,stop)){
      const row=node('tr','',c.reason?'dt-rejected':'');
      const a=node('button',String(c.id));
      a.setAttribute('aria-label','在波形图查看第 '+c.id+' 周期');
      const first=node('td');first.append(a);row.append(first);
      a.onclick=()=>{
        const t=data.rows[0][0],where=x=>core.io.nearest(data.rows,t+x*1e-6);
        const begin=where(c.start),end=where(c.end);
        if(begin===end){el('notice').textContent='该周期内没有两个不同的记录点。';return;}
        handlers.zoom(begin,end,settings.voltage,settings.current);
      };
      for(const val of [fmt(c.start),fmt(c.meanU),fmt(c.meanI),fmt(c.eq),c.reason||(c.sign>0?'正电流':'负电流')])
        row.append(node('td',val));
      frag.append(row);
    }
    container.append(frag);
    container.closest('.dt-scroll').scrollTop=0;
  }
  function tile(title,value,unit){
    const cell=node('div');
    cell.append(node('span',title),node('strong',fmt(value)+' '+unit));
    el('values').append(cell);
  }
  function units(reads) {
    const notes=[];
    for(const [key,read] of Object.entries(reads)){
      const expected=key==='current'?'A':key==='frequency'?'Hz':'V';
      if(!read.unit)notes.push('“'+read.label+'” 未标单位，按 '+expected+' 读取');
      else if(read.factor!==1)notes.push('“'+read.label+'” 已换算为 '+read.unit);
    }
    el('units').textContent=notes.length?notes.join('。')+'。':'';
  }
  function renderCycles(input){
    const r=integrate(data,input);report=r;
    units(r.reads);
    if(r.pair){
      tile('等效时间',r.pair.eq,'µs');tile('电压半差',r.pair.odd,'V');tile('中点残差',r.pair.bias,'V');
    }
    if(r.plus)tile('正电流 · '+r.plus.n+' 周期',r.plus.u,'V');
    if(r.minus)tile('负电流 · '+r.minus.n+' 周期',r.minus.u,'V');
    const notes=[r.cycles.length+' 个完整周期'];
    for(const [k,n] of Object.entries(r.rejects))notes.push('排除 '+n+' 个周期（'+k+'）');
    if(r.lead>0)notes.push('跳过首段 '+fmt(r.lead)+' µs');
    if(r.tail>0)notes.push('忽略末段 '+fmt(r.tail)+' µs');
    if(r.plus&&r.minus){
      notes.push('两组电流 '+fmt(r.plus.i)+' / '+fmt(r.minus.i)+' A');
      notes.push('最大采样间隔 '+fmt(Math.max(r.plus.gap,r.minus.gap),4)+' µs');
    }
    el('summary').textContent=notes.join(' · ');
    el('warning').textContent=r.warning;
    el('keep').hidden=!(r.pair&&r.pair.odd>0&&!r.warning);
    el('cycles').hidden=false;
    el('tools').hidden=false;el('export').textContent='导出逐周期 CSV';
    showRows();
  }
  function chart(container,result){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 1100 244');svg.setAttribute('role','img');
    svg.setAttribute('aria-label','左图为载波频率与电压半差，右图为各频率的实测减预测。独立复核点为橙色。');
    const draw=(tag,attr,txt)=>{
      const n=document.createElementNS(svg.namespaceURI,tag);
      for(const [k,v] of Object.entries(attr))n.setAttribute(k,v);
      if(txt!=null)n.textContent=txt;svg.append(n);
    };
    const line=(x1,y1,x2,y2,color='#34545d',w=1)=>draw('line',{x1,y1,x2,y2,stroke:color,'stroke-width':w});
    const text=(x,y,txt,color='#cbe2e1',size=14,anchor='start')=>
      draw('text',{x,y,fill:color,'font-size':size,'text-anchor':anchor},txt);
    const points=result.rows,low=points[0],high=points.at(-1);
    const scale=Math.max(.001, ...points.map(p=>Math.abs(p.residual)*1000))*1.22;
    const max=Math.max(...points.map(p=>p.half))*1.17;
    const x=(left,p)=>left+410*(p.hz-low.hz)/(high.hz-low.hz);
    const Y=v=>197-144*v/max;
    const Z=v=>125-72*v*1000/scale;
    const muted='#a4c3c6',fit='#77e6d1',check='#ffbb7e';
    draw('rect',{width:1100,height:244,rx:10,fill:'#102f38'});
    text(23,29,'电压半差 / V',fit,16);text(576,29,'实测 − 预测 / mV',check,16);
    text(1074,29,'载波频率 / kHz',muted,14,'end');line(548,14,548,226);
    const terse=v=>String(Number(v.toPrecision(4)));
    for(const v of [0,max/2,max]){
      line(88,Y(v),498,Y(v));text(77,Y(v)+4,terse(v),muted,13,'end');
    }
    for(const v of [-scale,0,scale]){
      const y=Z(v/1000);
      line(638,y,1048,y,v?'#34545d':'#78969a');text(626,y+4,terse(v),muted,13,'end');
    }
    line(88,Y(low.half),498,Y(high.half),fit,2);
    const labelled=[low,high];if(result.worst)labelled.push(result.worst);
    for(const p of points){
      const color=p.independent?check:fit;
      draw('circle',{cx:x(88,p),cy:Y(p.half),r:4.8,fill:color});
      line(x(638,p),125,x(638,p),Z(p.residual),color,3);
      draw('circle',{cx:x(638,p),cy:Z(p.residual),r:4,fill:color});
      if(!labelled.includes(p) && labelled.every(l=>Math.abs(x(88,p)-x(88,l))>79))labelled.push(p);
    }
    const placed=[];
    for(const p of labelled){
      if(placed.some(l=>Math.abs(x(88,l)-x(88,p))<72))continue;
      placed.push(p);
      for(const left of [88,638])text(x(left,p),222,terse(p.hz/1000),muted,14,'middle');
    }
    if(result.worst)text(810,29,'最大偏差 '+fmt(result.worst.residual*1000,2)+' mV',check,14,'middle');
    container.append(svg);
  }

  function listFrequencies(container,result,editable=false) {
    const measured=result?.rows||saved;
    if(result)chart(container,result);
    const div=node('div','','dt-scroll'),table=node('table');
    const head=table.createTHead().insertRow(),body=table.createTBody();
    const names=['频率 / kHz',editable?'电流 / A':'配对数','正向 / V','负向 / V','半差 / V','折算 / µs',
      '预测 / V','偏差 / mV','用途'];
    if(editable)names.push('操作');
    for(const label of names)head.append(node('th',label));
    measured.forEach((p,i)=>{
      const row=body.insertRow();
      const half=(p.un-p.up)/2;
      const info=[small(p.hz/1000),editable?fmt(p.amps):p.n,fmt(p.up),fmt(p.un),fmt(half),
        fmt(p.eq??1e6*half/(p.hz*p.bus)),fmt(p.predicted),
        p.independent?fmt(p.residual*1000):'—',!result?'待拟合':p.independent?'独立复核':'拟合端点'];
      for(const v of info)row.insertCell().textContent=v;
      if(editable){
        const remove=node('button','移除');
        remove.setAttribute('aria-label','移除 '+small(p.hz/1000)+' kHz');
        remove.onclick=()=>{
          saved.splice(i,1);el('notice').textContent='';showSaved();
          if(saved.length)el('clear').focus({preventScroll:true});
        };
        row.insertCell().append(remove);
      }
    });
    div.append(table);container.append(div);
    if(result)container.append(node('p','由斜率折算时间项，以截距估算固定压降。用其余频率的残差复核拟合，折算值不能直接用作上下管互锁时间。','dt-method'));
  }

  function showSaved(){
    const savedBlock=el('saved');
    el('collector').hidden=!saved.length;
    savedBlock.replaceChildren();
    if(!saved.length){el('compare-csv').onclick=null;return;}
    let result;
    const base=saved[0];
    el('saved-count').textContent=(base.synthetic?'合成样例 · ':'')+saved.length+' 档 · '+
      base.bus+' V · '+base.duty+'%';
    if(saved.length>1){
      try{
        result=multi.estimate(saved,base.bus,base.duty);
        const title=node('div','','dt-frequency-head');
        title.append(node('strong','时间项 '+fmt(result.edge)+' µs'),
          node('strong','固定压降 '+fmt(result.drop)+' V'));
        if(result.worst)title.append(node('span','最大复核偏差 '+fmt(result.worst.residual*1000)+' mV'));
        savedBlock.append(title);
        if(result.warning)savedBlock.append(node('p',result.warning,'dt-caution'));
      }catch(e){savedBlock.append(node('p',e.message,'dt-caution'));}
    }
    listFrequencies(savedBlock,result,true);
    el('compare-csv').onclick=()=>sendSummary(result);
  }
  function renderFrequencies(input){
    const r=multi.fromLog(table||data,input);
    summary=r;units(r.reads);
    tile('时间项',r.edge,'µs');tile('固定压降项',r.drop,'V');
    tile('低频端点',r.rows[0].hz/1000,'kHz');
    tile('高频端点',r.rows.at(-1).hz/1000,'kHz');
    if(r.worst)tile('最大复核偏差',r.worst.residual*1000,'mV');
    const body=el('frequency-view');
    body.hidden=false;
    listFrequencies(body,r);
    const samples=r.rows.reduce((sum,p)=>sum+p.n,0);
    const repeats=r.rows.filter(p=>p.n>1);
    el('summary').textContent=samples+' 组配对，分为 '+r.rows.length+' 档。'+
      (r.worst?'最大偏差出现在 '+small(r.worst.hz/1000)+' kHz，实测半差为 '+fmt(r.worst.half)+
        ' V，预测值为 '+fmt(r.worst.predicted)+' V。':'')+
      (!repeats.length?'':repeats.some(p=>p.spread==null)?'部分频率缺少组内极差，需回到原始读数复核。':
        '同频组内半差的最大极差为 '+fmt(1000*Math.max(...repeats.map(p=>p.spread)))+' mV。');
    el('warning').textContent=r.warning;
    el('tools').hidden=false;el('export').textContent='导出各档均值 CSV';
  }
  function renderCommands(input){
    const z=multi.commands(data,input);
    const when=t=>Math.abs(t)<.1?small(1000*t)+' ms':small(t)+' s';
    el('domain').textContent=(synthetic()?'合成样例':'导入记录')+' · '+el('domain').textContent;
    dutyReport=z;
    const notes=[];
    for(const [key,r]of Object.entries(z.read)){
      if(!r.unit)notes.push('“'+r.label+'” 未标单位，按'+(key==='current'?' A':'占空比比例')+'读取');
      if(r.unit==='%')notes.push('“'+r.label+'” 已从 % 换算');
      if(key==='current'&&r.factor!==1)notes.push('“'+r.label+'” 已换算为 A');
    }
    el('units').textContent=notes.length?notes.join('。')+'。':'';
    for(const [title,value]of [
      ['参与判向',z.signed+' / '+z.n+' 点'],['请求反向',z.signed?z.wrong+' 点':'—'],
      ['装载反向',z.signed?z.reversed+' 点':'—'],['请求与装载不符',z.different+' 点'],
      ['最大绝对差',fmt(Math.abs(z.worst.gap))+' 个百分点']]){
      const box=node('div');box.append(node('span',title),node('strong',value));el('values').append(box);
    }
    const body=el('command-view');
    body.hidden=el('tools').hidden=false;
    el('export').textContent='导出逐点核对 CSV';
    const view=node('div','','dt-scroll'),table=node('table');
    table.setAttribute('aria-label','按判向电流比较请求与实际装载的补偿');
    const head=table.createTHead().insertRow(),rows=table.createTBody();
    for(const name of ['判向电流','点数','请求增量中位数','装载增量中位数','请求反向','装载反向','未分辨出修正','请求与装载不符']){
      const cell=node('th',name);cell.scope='col';head.append(cell);
    }
    for(const group of z.groups){
      const g=group,s=g.sign>0?'正向':g.sign<0?'负向':'过零带';
      const row=rows.insertRow(),valid=g.sign&&g.n;
      for(const v of [s,g.n,fmt(g.requested),fmt(g.written),valid?g.wrong:'—',
        valid?g.reversed:'—',valid?g.unchanged:'—',g.n?g.different:'—'])
        row.insertCell().textContent=v;
    }
    view.append(table);
    const method=node('p','表中增量以补偿前为基准，单位为百分点。过零带内只比数值，不判方向。'+
      '请求与最终装载的差超过分辨限时计入“不符”，需对照限幅、量化和共同偏移记录判断原因。','dt-method');
    body.append(view,method);
    el('summary').textContent='排除过零带 '+(z.n-z.signed)+' 点。'+
      (z.different?'最大差值出现在 '+when(z.worst.t)+'，请求减装载为 '+fmt(z.worst.gap)+' 个百分点。':
        '所有点的请求与装载之差都在分辨限内。')+
      (z.unchanged?'带外有 '+z.unchanged+' 点未分辨出装载修正。':'');
    const warnings=[];
    if(!z.signed)warnings.push('没有可判向的样本，请检查电流单位与过零排除带。');
    else if(!z.groups[0].n||!z.groups[2].n)warnings.push('只覆盖一种电流方向，缺少另一方向的核对。');
    if(z.firstWrong)warnings.push('首次反向修正在 '+when(z.firstWrong.t)+'。先核对相别、电流正方向和 PWM 更新时间，再检查补偿符号。');
    el('warning').textContent=warnings.join('');
    const actions=document.createDocumentFragment();
    function inspect(title,at,cols){
      const b=node('button',title);
      b.onclick=()=>{
        const half=Math.min(96,Math.max(3,Math.ceil(z.n/64)));
        const a=Math.max(z.first,at-half),end=Math.min(z.last,at+half);
        handlers.inspect(a,end,at,cols);
      };
      b.dataset.inspect='';actions.append(b);
    }
    if(z.firstWrong)inspect('定位首次反向',z.firstWrong.k,[input.current,input.base,input.request,input.written]);
    if(z.different)inspect('定位最大差值',z.worst.k,[input.base,input.request,input.written]);
    el('tools').prepend(actions);
  }
  function refresh(){
    dutyReport=null;
    el('tools').querySelectorAll('[data-inspect]').forEach(b=>b.remove());
    el('command-view').replaceChildren();el('command-view').hidden=true;
    report=null;settings=null;summary=null;page=0;
    el('values').replaceChildren();
    for(const id of ['units','warning','summary','notice'])el(id).textContent='';
    el('cycles').hidden=el('tools').hidden=el('keep').hidden=el('frequency-view').hidden=true;
    el('rows').replaceChildren();el('frequency-view').replaceChildren();
    if(!table)el('bus').readOnly=el('duty').readOnly=false;
    if(!box().open||!data)return;
    const command=!table&&el('mode').value==='duty';
    const means=!!table||el('mode').value==='means';
    el('mode').closest('label').hidden=!!table;
    el('capture').hidden=!!table;
    el('table-info').hidden=el('close-table').hidden=!table;
    el('collector').hidden=!!table||saved.length===0;
    el('save-sheet').hidden=true;
    el('frequency-view').removeAttribute('data-sheet');
    el('how-wave').hidden=means||command;el('how-means').hidden=!means;
    el('how-command').hidden=el('duty-help').hidden=!command;
    box().querySelector('.dt-settings').hidden=means||command;
    for(const id of ['voltage','current','period'])el(id).closest('label').hidden=means||command;
    for(const id of ['bus','duty'])el(id).closest('label').hidden=command;
    for(const id of ['sense','base','request','written','band','tolerance'])el(id).closest('label').hidden=!command;
    for(const id of ['frequency','positive','negative'])el(id).closest('label').hidden=!!table||!means;
    const input={range};
    for(const key of [...Object.keys(defaults),'frequency','positive','negative']){
      const n=el(key);
      input[key]=n.tagName==='SELECT'?Number(n.value):n.valueAsNumber;
    }
    if(table)Object.assign(input,{frequency:0,positive:1,negative:2,range:null});
    el('whole').hidden=!!table||!range;
    const compact=data.rows.at(-1)[0]-data.rows[0][0]<=.002&&Math.max(Math.abs(data.rows[0][0]),Math.abs(data.rows.at(-1)[0]))<.1;
    const stamp=i=>small(data.rows[i][0]*(compact?1e6:1));
    el('domain').textContent=table?'无时间列的汇总表 · '+table.rows.length+' 行':
      range?'已取区间 '+stamp(range.first)+' 至 '+stamp(range.last)+(compact?' μs':' s')+'（已固定）':'整份记录';
    try{
      if(command){
        if(kind&&!commandSeries(kind)){
          el('summary').textContent='请选择死区补偿样例，或导入判向电流与三步占空比。';return;
        }
        if(el('band').value===''||el('tolerance').value===''){
          el('summary').textContent='请按电流噪声与占空比分辨率填写过零排除带和分辨限。';return;
        }
        renderCommands({range,base:+el('base').value,request:+el('request').value,
          written:+el('written').value,current:+el('sense').value,band:el('band').valueAsNumber,
          tolerance:el('tolerance').valueAsNumber});
        return;
      }
      if(!table&&kind&&!['deadtime','dt-mean','dt-drift'].includes(kind)){
        el('summary').textContent='请选择等效死区样例，或打开含极点电压与相电流的记录。';return;
      }
      settings=input;
      if(means){
        renderFrequencies(input);
        if(table){
          el('frequency-view').dataset.sheet=table.synthetic?'example':'record';
          el('save-sheet').hidden=!document.getElementById('save-analysis');
        }
      }
      else renderCycles(input);
    }catch(e){el('warning').textContent=e.message;}
  }

  function openTable(info,file){
    const sheet=multi.sheet(info);
    if(!sheet)return false;
    if(!table)restore={bus:el('bus').value,duty:el('duty').value};
    table=sheet;
    el('bus').value=sheet.bus;el('duty').value=sheet.duty;
    el('bus').readOnly=sheet.bus!=='';el('duty').readOnly=sheet.duty!=='';
    el('table-info').textContent=(sheet.synthetic?'合成样例 · ':'')+file.name+'　按 '+sheet.names.slice(0,3).join('、')+' 读取，保留上方时域记录。'+
      (sheet.bus!==''||sheet.duty!==''?'灰底字段沿用表内工况。':'');
    box().open=true;
    refresh();
    el('close-table').focus({preventScroll:true});
    box().scrollIntoView({block:'start'});
    return true;
  }
  function showRange(){
    if(!initialized)return;
    const selected=handlers.selectedRange?.();
    el('capture').disabled=!selected||selected.last<=selected.first;
    el('capture').title=el('capture').disabled?'在波形图上固定 A 点，再移动 B 点。':'用当前选区重新计算，后续移动游标不改变已取区间。';
  }
  function listeners(panel){
    initialized=true;
    panel.addEventListener('input',refresh);
    panel.addEventListener('toggle',refresh);
    el('cycles').addEventListener('toggle',showRows);
    el('mode').addEventListener('change',()=>{
      if(kind&&!table){
        const choice={trace:'deadtime',means:'dt-mean',duty:'dt-command'}[el('mode').value];
        const presets=document.getElementById('preset');
        if(choice&&presets.value!==choice){presets.value=choice;presets.dispatchEvent(new Event('change'));}
      }else refresh();
    });
    window.addEventListener('hashchange',()=>{if(location.hash==='#deadtime-check')panel.open=true;});
    el('prev').onclick=()=>{page=Math.max(0,page-1);showRows();};
    el('next').onclick=()=>{if(report&&(page+1)*perPage<report.cycles.length)page++;showRows();};
    el('capture').onclick=()=>{
      const selected=handlers.selectedRange?.();
      if(selected&&selected.last>selected.first){range={...selected};refresh();}
    };
    el('whole').onclick=()=>{range=null;refresh();};
    el('close-table').onclick=()=>{
      table=null;
      if(restore)for(const [k,v] of Object.entries(restore))el(k).value=v;
      restore=null;el('table-info').textContent='';
      refresh();showRange();
      el('mode').focus({preventScroll:true});
    };
    el('export').onclick=()=>{
      if(dutyReport)csv(synthetic()?'deadtime-duty-example':'deadtime-duty',multi.commandRows(dutyReport));
      else if(summary)sendSummary(summary,summary.rows);else sendCycles();
    };
    el('keep').onclick=()=>{
      if(!report||!settings)return;
      try{
        const point=multi.checkpoint(report,settings,synthetic());
        saved=multi.append(saved,point);showSaved();
        el('notice').textContent='';
      }catch(e){el('notice').textContent=e.message;}
    };
    el('clear').onclick=()=>{
      saved=[];el('notice').textContent='';showSaved();
      if(!el('tools').hidden)el('export').focus({preventScroll:true});
    };
  }
  function setRecord(d,k,hooks={}){
    data=d;kind=k||'';handlers=hooks;range=null;table=null;restore=null;
    const panel=box();if(!panel)return;
    if(!initialized)listeners(panel);
    el('table-info').textContent='';
    showRange();
    const hit=multi.signals(d.names),means=kind==='dt-mean'||kind==='dt-drift'||!kind&&hit.means;
    const set=core.dutySignals(d.names);
    const command=commandSeries(k)||!k&&(d.operation==='duty'||set.found&&!means);
    el('mode').value=command?'duty':means?'means':'trace';
    if(k==='deadtime'||command||means||!k&&hit.pole)panel.open=true;
    else if(k)panel.open=location.hash==='#deadtime-check';
    const download=document.getElementById('scope-example');
    if(downloadURL){URL.revokeObjectURL(downloadURL);downloadURL=null;}
    if(k==='deadtime'){
      const csv=['time_s,'+d.names.join(','),...d.rows.map(row=>row.join(','))].join('\r\n')+'\r\n';
      downloadURL=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
      download.href=downloadURL;download.download='deadtime-48V-20kHz.csv';
      download.textContent='下载本例 CSV';
    }else{
      download.href='./sample.csv';download.download='';download.textContent='下载样例 CSV';
      if(k&&globalThis.MotorData){
        const body='\ufeff'+MotorData.csv(d);
        downloadURL=URL.createObjectURL(new Blob([body],{type:'text/csv;charset=utf-8'}));
        download.href=downloadURL;download.download=(d.source||'motor-'+k)+'.csv';
        download.textContent='下载本例 CSV';
      }
    }
    for(const key of ['base','sense','request','written']){
      const select=el(key);
      select.replaceChildren(new Option('选择通道','-1'),...d.names.map((name,i)=>new Option(name,String(i))));
      select.value=String(set[key==='sense'?'current':key]);
    }
    el('band').value=commandSeries(k)?'0.5':'';
    el('tolerance').value=commandSeries(k)?'0.05':'';
    for(const key of ['frequency','positive','negative','voltage','current']){
      const select=el(key);
      select.replaceChildren(new Option('选择通道','-1'),...d.names.map((name,i)=>new Option(name,String(i))));
      select.value=String(hit[key]);
    }
    for(const [key,value] of Object.entries(defaults)){
      const n=el(key);
      if(n.tagName==='SELECT')continue;
      const sample=k==='deadtime'||k==='dt-mean'||k==='dt-drift';
      n.value=!sample&&['bus','duty','period'].includes(key)?'':value;
    }
    refresh();
  }
  return {example,integrate,defaults,setRecord,showRange,openTable};
});
