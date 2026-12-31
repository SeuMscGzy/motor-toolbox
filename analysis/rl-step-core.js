/* Offline branch R/L from one recorded terminal-voltage step at standstill.
   Initial and final values come from time-weighted plateaus. The two crossings
   use the original samples. A feedback-loop command is not a terminal voltage. */
(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./drive-core.js'):root.DriveCore);
  if(node)module.exports=api;else root.MotorRLStep=api;
})(globalThis,function(core){
  'use strict';
  const {fail,number,channels,span,describeTrace}=core;
  const fractions=[.1,-Math.expm1(-1),.9];
  function fit(data,cols,settings={}){
    const {zone=10,tolerance=2}=settings;
    number(zone,'两端平台窗口（2% 至 25%）',2,25);
    number(tolerance,'波动提示限（0.01% 至 10%）',.01,10);
    const {first,last,start,end,n}=span(data,settings,32);
    if(cols.voltage===cols.current)fail('电压与电流不能选同一列，请检查测点。');
    const d=channels(data,cols,[['voltage','绕组端电压','V'],['current','同支路电流','A']]);
    const spec=core.describe(data.names[cols.voltage]);
    if(/bus|vdc|udc|电源|母线|pwm|指令|给定|目标|占空|cmd|command|target|ref|setpoint/.test(spec.id))
      fail('不能用母线电压或控制指令代替该支路的实测平均端电压。');
    if(/ref|cmd|command|target|setpoint|指令|给定|目标/.test(core.describe(data.names[cols.current]).id))
      fail('电流列需要同一支路的实测反馈。');
    const raw=data.rows;
    const rows=new Array(n);
    for(let j=0;j<n;j++){
      const r=raw[first+j];
      if(!Number.isFinite(r[0])||j&&rows[j-1][0]>=r[0])fail('请检查原始记录的时间顺序。');
      rows[j]=[r[0],number(d.voltage(r),'端电压',-1e10,1e10),number(d.current(r),'支路电流',-1e10,1e10)];
    }
    const zoneTime=(end-start)*zone/100;
    const eps=Number.EPSILON*8*Math.max(1,Math.abs(start),Math.abs(end));
    let pre=0,post=n-1;
    while(pre<n-1&&rows[pre+1][0]<=start+zoneTime+eps)pre++;
    while(post>0&&rows[post-1][0]>=end-zoneTime-eps)post--;
    if(pre<3||post>n-4)fail('每个平台至少需要 4 点。请扩大平台窗口或延长所选记录。');
    const plateau=(a,b)=>{
      const points=rows.slice(a,b+1);
      const u=describeTrace(points,r=>r[1]),i=describeTrace(points,r=>r[2]);
      return {a,b,from:rows[a][0],to:rows[b][0],count:b-a+1,u:u.mean,i:i.mean,spreadU:u.max-u.min,spreadI:i.max-i.min};
    };
    const before=plateau(0,pre),after=plateau(post,n-1);
    const du=after.u-before.u,di=after.i-before.i;
    if(Math.abs(du)<1e-10*Math.max(1,Math.abs(before.u),Math.abs(after.u)))fail('两端电压没有可分辨的台阶。');
    if(Math.abs(di)<1e-10*Math.max(1,Math.abs(before.i),Math.abs(after.i)))fail('两端电流变化不足，无法估计电阻。');
    const resistance=du/di;
    if(!(resistance>0))fail('电压和电流的变化方向相反。请按电流流入电压正端的约定核对极性。');
    const ripple=Math.max(before.spreadU/Math.abs(du),after.spreadU/Math.abs(du),
      before.spreadI/Math.abs(di),after.spreadI/Math.abs(di))*100;
    if(ripple>tolerance+1e-9)fail('首尾平台峰峰值达到阶跃量的 '+Number(ripple.toPrecision(4))+'%。请选取已稳定的两端，或检查纹波、温漂和选区。');
    const position=r=>(r[2]-before.i)/di;
    let edge=-1;
    for(let j=0;j<n;j++){
      const change=(rows[j][1]-before.u)/du;
      if(change>=.5&&edge<0)edge=j;
      if(Math.abs(change-(edge<0?0:1))*100>tolerance+1e-9)
        fail('电压偏离两个稳定平台，或出现了多次跳变。请只选一次完整的平均端电压阶跃，勿使用开关节点的脉冲。');
    }
    if(edge<=pre||edge>=post)fail('电压跳变落入平台区间，请核对起止时刻。');
    if(Math.abs(position(rows[edge-1]))*100>tolerance+1e-9)fail('电压跳变前电流已明显变化，请先检查通道对时和初始状态。');
    const tEdge=rows[edge][0];
    function cross(fraction){
      for(let k=edge;k<n;k++){
        const b=position(rows[k]);if(b<fraction)continue;
        const a=position(rows[k-1]);
        if(a>=fraction)break;
        const dt=rows[k][0]-rows[k-1][0];
        const t=rows[k-1][0]+(fraction-a)*dt/(b-a);
        return {fraction,k,t,dt,level:before.i+fraction*di};
      }
      fail('没有找到完整的电流变化过程。请核对初值与终值。');
    }
    const crossings=fractions.map(cross),[c10,c63,c90]=crossings;
    const rise=c90.t-c10.t;
    let maxGap=0;
    for(let j=c10.k;j<=c90.k;j++)maxGap=Math.max(maxGap,rows[j][0]-rows[j-1][0]);
    if(!(rise>0)||c90.k-c10.k<4||maxGap>rise/2)
      fail('10% 至 90% 区间采样过疏。两次穿越至少要隔 4 个采样间隔，最大间隔不能超过响应时长的一半。');
    const tau=rise/Math.log(9),inductance=resistance*tau;
    const t0=c10.t+Math.log(.9)*tau,lag=t0-tEdge;
    const t63error=c63.t-(t0+tau);
    if(c63.t<tEdge)fail('电流穿越早于电压跳变，请检查通道对时及采样间隔。');
    const measured63=c63.t-tEdge;
    if(![tau,inductance,t0,t63error].every(Number.isFinite)||!(inductance>0))fail('结果超出有效范围，请核对数据单位。');
    // The 63.2% sample does not participate in the two-point time estimate.
    const model=t=>before.i+di*(-Math.expm1(-Math.max(0,t-t0)/tau));
    for(const r of rows){
      const current=model(r[0]);
      r.push(current,r[2]-current);
    }
    const residual=describeTrace(rows,r=>r[4]);
    const peakPct=100*residual.absPeak/Math.abs(di);
    const edgeWidth=tEdge-rows[edge-1][0];
    if(edgeWidth>rise/2)fail('电压边沿处采样过疏，无法确认阶跃的起点。');
    const delayed=t0<rows[edge-1][0]-c10.dt||t0>tEdge+c10.dt;
    return {rows,first,last,start,end,zone,tolerance,before,after,du,di,ripple,edge,tEdge,edgeWidth,
      crossings,tau,inductance,resistance,t0,lag,t63error,measured63,residual,peakPct,delayed,maxGap,
      warning:delayed||peakPct>tolerance||Math.abs(t63error)>Math.max(c63.dt,tau*tolerance/100),
      series:{names:['terminal_V','winding_A','i_model_A','i_error_A'],rows}};
  }
  function exportTable(r){
    const header=['time_s',...r.series.names,'region','R_ohm','L_H','tau_s','edge_s','t10_s','t63_s','t90_s',
      'model_start_s','t63_error_s','peak_error_pct','zone_pct','tolerance_pct','review'];
    const values=[r.resistance,r.inductance,r.tau,r.tEdge,...r.crossings.map(c=>c.t),r.t0,r.t63error,
      r.peakPct,r.zone,r.tolerance,+r.warning];
    return [header,...r.rows.map((row,k)=>[...row,k<=r.before.b?'before':k>=r.after.a?'after':'response',...values])];
  }
  return {fit,exportTable};
});