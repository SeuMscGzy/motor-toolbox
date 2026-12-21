/* A record stays in this tab. Calculations use explicit time stamps, not sample-count means. */
(function(root,factory){
  'use strict';
  if(typeof module!=='undefined'&&module.exports)module.exports=factory(require('../guide/measurement-models.js'));
  else root.DeadtimeRecord=factory(root.MotorMeasurements);
})(globalThis,function(api){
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
    check(rows.length>=2&&rows.length<=20000,'请检查 CSV 样本数。');
    const first=rows[0][0];
    const pts=rows.map(r=>[(r[0]-first)*1e6,r[voltage+1],r[current+1]]);
    check(pts.every((p,i)=>p.every(Number.isFinite)&&(!i||p[0]>pts[i-1][0])),
      '时间须严格递增，两个通道都需要有限数值。');
    const span=pts.at(-1)[0],tol=period*1e-9;
    const n=Math.floor((span-offset+tol)/period);
    check(n>0,'没有完整周期。检查秒与微秒的换算、周期或首个载波边界。');
    check(n<=pts.length-1,'设定周期比平均采样间隔还短，检查单位或换用更高采样率的记录。');
    const cycles=[],rejects={};
    const reject=(c,reason)=>{
      c.reason=reason;rejects[reason]=(rejects[reason]||0)+1;
    };
    // Cursor advances monotonically. A sample interval crossing a cycle boundary
    // contributes a linear-interpolated trapezoid to each of its two neighbours.
    let j=0;
    for(let k=0;k<n;k++){
      const start=offset+k*period,end=Math.min(offset+(k+1)*period,span);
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
    return {cycles,rejects,plus,minus,pair,warning,mismatch,
      tail:Math.max(0,span-offset-n*period)<tol?0:span-offset-n*period};
  }
  let data=null,kind='',initialized=false,downloadURL=null,report=null;
  const el=id=>document.getElementById('dt-'+id);
  const box=()=>document.getElementById('deadtime-check');
  const fmt=(v,d=3)=>Number.isFinite(v)?(Math.abs(v)<.5*10**(-d)?(0).toFixed(d):v.toFixed(d)):'—';
  function showRows(){
    const container=el('rows');container.replaceChildren();
    if(!report||!el('cycles').open)return;
    const frag=document.createDocumentFragment();
    for(const c of report.cycles){
      const row=document.createElement('tr');
      if(c.reason)row.className='dt-rejected';
      for(const val of [c.id,fmt(c.start),fmt(c.meanU),fmt(c.meanI),fmt(c.eq),c.reason||(c.sign>0?'正电流':'负电流')]){
        const td=document.createElement('td');td.textContent=val;row.append(td);
      }
      frag.append(row);
    }
    container.append(frag);
  }
  function refresh(){
    report=null;
    const out=el('values');
    out.replaceChildren();
    el('warning').textContent=el('summary').textContent='';
    el('cycles').hidden=true;el('rows').replaceChildren();
    if(!box().open||!data)return;
    const input={};
    for(const key of Object.keys(defaults)){
      const n=el(key);input[key]=n.tagName==='SELECT'?Number(n.value):n.valueAsNumber;
    }
    const show=(title,value,unit)=>{
      const cell=document.createElement('div'),name=document.createElement('span'),num=document.createElement('strong');
      name.textContent=title;num.textContent=fmt(value)+' '+unit;
      cell.append(name,num);out.append(cell);
    };
    try{
      if(kind&&kind!=='deadtime'){
        el('summary').textContent='在上方选择「等效死区」样例，或打开含有极点电压与相电流的本机 CSV。';return;
      }
      const r=integrate(data,input);report=r;
      if(r.pair){
        show('等效时间',r.pair.eq,'µs');show('电压半差',r.pair.odd,'V');show('中点残差',r.pair.bias,'V');
      }
      if(r.plus)show('正电流 · '+r.plus.n+' 周期',r.plus.u,'V');
      if(r.minus)show('负电流 · '+r.minus.n+' 周期',r.minus.u,'V');
      const notes=[r.cycles.length+' 个完整周期'];
      for(const [k,n] of Object.entries(r.rejects))notes.push('排除 '+n+' 个周期（'+k+'）');
      if(input.offset>0)notes.push('跳过首段 '+fmt(input.offset)+' µs');
      if(r.tail>0)notes.push('忽略末段 '+fmt(r.tail)+' µs');
      if(r.plus&&r.minus){
        notes.push('两组电流 '+fmt(r.plus.i)+' / '+fmt(r.minus.i)+' A');
        notes.push('最大采样间隔 '+fmt(Math.max(r.plus.gap,r.minus.gap),4)+' µs');
      }
      el('summary').textContent=notes.join(' · ');
      el('warning').textContent=r.warning;
      el('cycles').hidden=false;showRows();
    }catch(err){
      el('warning').textContent=err.message;
    }
  }
  function setRecord(d,k){
    data=d;kind=k||'';
    const panel=box();if(!panel)return;
    if(!initialized){
      panel.addEventListener('input',refresh);
      panel.addEventListener('change',refresh);
      panel.addEventListener('toggle',refresh);
      el('cycles').addEventListener('toggle',showRows);
      window.addEventListener('hashchange',()=>{if(location.hash==='#deadtime-check')panel.open=true;});
      initialized=true;
    }
    if(k==='deadtime')panel.open=true;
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
    }
    for(const [key,v] of Object.entries(defaults)){
      const n=el(key);
      if(n.tagName==='SELECT'){
        n.replaceChildren();
        if(k!=='deadtime')n.add(new Option('选择通道',-1));
        d.names.forEach((label,i)=>n.add(new Option(label,i)));
        if(k==='deadtime')n.value=v;
        else{
          const unit=key==='voltage'?/(?:_V|\[V\]|\(V\))$/i:/(?:_A|\[A\]|\(A\))$/i;
          const matches=d.names.map((s,i)=>unit.test(s.trim())?i:-1).filter(i=>i>=0);
          n.value=matches.length===1?matches[0]:-1;
        }
      }else n.value=k!=='deadtime'&&['bus','duty','period'].includes(key)?'':v;
    }
    refresh();
  }
  return {example,integrate,defaults,setRecord};
});
