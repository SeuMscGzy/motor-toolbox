/* Integrate the interpolated instantaneous power in one continuous capture.
   No resampling of raw U/I and no assumption about an unobserved supply. */
(function(root,factory){
  const local=typeof module==='object'&&module.exports;
  const api=factory(local?require('./drive-core.js'):root.DriveCore);
  if(local)module.exports=api;
  else root.MotorPower=api;
})(globalThis,core=>{
  'use strict';
  const {fail,describe,number}=core;
  function positive(a,b,dt) {
    if(a<=0&&b<=0)return 0;
    if(a>=0&&b>=0)return (a+b)*.5*dt;
    const peak=Math.max(a,b);
    return .5*dt*peak*(peak/Math.abs(a-b));
  }
  function columns(data,opts){
    if(!Number.isInteger(opts.v)||opts.v<0)fail('请选择母线或电源端电压。');
    const requested=key=>opts[key]!=null&&opts[key]!==-1;
    if(requested('t')!==requested('n'))fail('轴端功率需要同一时刻的转矩和机械转速。也可将两列都留空。');
    const voltage=core.readColumn(data,opts.v,'直流端电压','V');
    const current=requested('i')?core.readColumn(data,opts.i,'直流端电流','A'):null;
    const torque=requested('t')?core.readColumn(data,opts.t,'实测转矩','N·m'):null;
    const speed=requested('n')?core.readColumn(data,opts.n,'机械转速'):null;
    const marked=new Set(),guessed=[];
    for(const x of [voltage,current,torque,speed].filter(Boolean)){
      if(marked.has(x.index))fail('同一列不能重复作为两个测量量。');
      marked.add(x.index);
      if(!x.unit&&!(x===speed&&/^rpm$/i.test(x.label)))guessed.push(x.label);
    }
    if(speed&&speed.unit&&!['rpm','rad/s','deg/s'].includes(speed.unit))
      fail('转速列需要机械 rpm、r/min、r/s、rad/s 或 deg/s，请先从电频率换算到轴速。');
    if(speed&&/电角|电频率|电转速|erpm|electri|(?:^omegae$)|ref|cmd|给定|指令/.test(describe(speed.label).id))
      fail('请用实测机械转速，不能直接代入电角速度或转速给定。');
    if(torque&&/ref|cmd|estimate|估计|指令|给定|电磁转矩/.test(describe(torque.label).id))
      fail('请核对扭矩传感器测点。轴端功率需要轴上实测转矩。');
    if(current&&/^(?:i(?:[abcdquvw]|phase|[dq]ref)|current[dq]|相电流|[abcuvw]相电流|[qd]轴电流)(?:[0-9]|meas|fb|raw|fdb|phase|filtered|actual|实测|反馈|测量|采样)*$|ref|cmd|给定|指令/.test(describe(current.label).id))
      fail('请用直流端电流。相电流、dq 轴电流和给定值不能直接与母线电压相乘。');
    if(/^(?:[vu](?:[abcdquvw]|phase)|voltage[dq]|相电压|[abcuvw]相电压|[qd]轴电压)(?:[0-9]|meas|fb|raw|fdb|phase|filtered|actual|实测|反馈|测量|采样)*$|极点|桥臂|指令|给定/.test(describe(voltage.label).id))
      fail('请选择直流端电压。桥臂极点电压、相电压和 dq 分量不适用。');
    if(guessed.length&&!opts.units)fail('有列未标单位，请核实并确认表单注明的单位。');
    if(current&&![-1,1].includes(opts.direction))fail('请选择直流端电流的正方向。');
    if(torque&&![-1,1].includes(opts.torqueSign))fail('请选择转矩传感器的正方向。');
    if(!current&&opts.cap==null)fail('请选择同一测点的直流端电流。只有电压时，填写母线等效电容可估算储能变化。');
    if(opts.cap!=null&&!(Number.isFinite(opts.cap)&&opts.cap>0))fail('母线电容应为正数，单位 µF。');
    return {voltage,current,torque,speed,guessed};
  }
  function analyze(data,opts){
    const {first=0,last=data.rows.length-1}=opts;
    if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last>=data.rows.length||last<=first)
      fail('至少选择两个不同时刻。');
    const fields=columns(data,opts);
    const {voltage,current,torque,speed}=fields;
    const cap=opts.cap==null?0:opts.cap*1e-6;
    const times=new Float64Array(last-first);
    for(let k=first;k<last;k++){
      const delta=data.rows[k+1][0]-data.rows[k][0];
      if(!(delta>0)||!Number.isFinite(delta))fail('采样时间须严格递增。');
      times[k-first]=delta;
    }
    const sorted=times.slice().sort(),nominal=sorted[(times.length-1)>>1];
    const gap=times.findIndex(x=>x>4*nominal*(1+1e-9));
    if(gap>=0)fail('时间 '+Number(data.rows[first+gap][0].toPrecision(8))+' s 后的间隔超过典型步长的 4 倍。请核对丢帧或分段采集，用 A、B 选取连续时段。');
    const irregular=times.some(d=>Math.abs(d/nominal-1)>.05);
    const headings=['terminal_V'];
    if(current)headings.push('inward_A','dc_W','draw_J','return_J','net_J');
    if(torque)headings.push('rpm','shaft_Nm','shaft_W','shaft_J');
    if(cap)headings.push('cap_delta_J');
    const index=Object.fromEntries(headings.map((h,j)=>[h,j+1]));
    const rows=[];
    const scale=speed?.unit==='rad/s'?30/Math.PI:speed?.unit==='deg/s'?1/6:1;
    let input=0,returned=0,work=0,negativeTime=0;
    let lastP=0,lastS=0,initial,peak=-Infinity,peakAt=0,min=Infinity,minAt=0,max=-Infinity,maxAt=0;
    let net=0,compensation=0,delta=0,peakEnergy=0;
    function stored(v){
      return .5*cap*(v-initial)*(v+initial);
    }
    for(let k=first;k<=last;k++){
      const raw=data.rows[k],v=voltage(raw),x=[raw[0],v];
      if(k===first)initial=v;
      if(v<0)fail('出现负的直流端电压，请核对电压极性和单位。');
      if(v>peak){peak=v;peakAt=k-first;}
      const dt=times[k-first-1]||0;
      if(current){
        const i=current(raw)*opts.direction,p=i*v;
        input+=positive(lastP,p,dt);
        returned+=positive(-lastP,-p,dt);
        if(lastP<0&&p<0)negativeTime+=dt;
        else if(lastP<0||p<0)negativeTime+=dt*(-Math.min(lastP,p)/Math.abs(p-lastP));
        const y=(lastP+p)*.5*dt-compensation;
        const z=net+y;
        compensation=(z-net)-y;net=z;
        x.push(i,p,input,returned,net);
        if(p<min){min=p;minAt=k-first;}
        if(p>max){max=p;maxAt=k-first;}
        lastP=p;
      }
      if(torque){
        const rpm=speed(raw)*scale,tq=torque(raw)*opts.torqueSign,s=rpm*Math.PI/30*tq;
        work+=(lastS+s)*.5*dt;
        x.push(rpm,tq,s,work);
        lastS=s;
      }
      if(cap){delta=stored(v);peakEnergy=Math.max(peakEnergy,delta);x.push(delta);}
      if(!x.every(v=>Number.isFinite(v)&&Math.abs(v)<1e100))fail('记录或计算结果超出可分析范围，请检查数量级、单位和缺失点。');
      rows.push(x);
    }
    const start=rows[0][0],end=rows.at(-1)[0];
    const duration=number(end-start,'测量时间');
    return {rows,names:headings,index,fields,first,last,start,end,duration,irregular,
      initial,final:rows.at(-1)[1],peak,peakAt,delta:cap?delta:null,peakEnergy:cap?peakEnergy:null,
      shaft:torque?{work,average:number(work/duration,'轴端功率')}:null,
      dc:current?{input,returned,net,average:number(net/duration,'直流功率'),negativeTime,min,minAt,max,maxAt}:null};
  }
  return {analyze,positive};
});
