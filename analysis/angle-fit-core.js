/* A signed, differential angle fit on synchronised steady-speed captures.
   Angles below are electrical degrees. The file's first column is seconds.
   The model observes relative lag, never the absolute delay of one device. */
(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./drive-core.js'):root.DriveCore);
  if(node)module.exports=api;else root.MotorAngleFit=api;
})(globalThis,function(core){
  'use strict';
  const {fail,number,span,channels}=core;
  const wrap=x=>x-360*Math.floor((x+180)/360);
  function angleReader(signal,mode,pairs,title){
    if(!['deg','rad','mech-deg','mech-rad'].includes(mode))fail('请选择'+title+'的角度类型。');
    const unit=mode.endsWith('rad')?'rad':'deg';
    if(signal.unit&&signal.unit!==unit)fail(title+'单位与列名不一致，请核对 ° 和 rad。');
    const factor=(unit==='rad'?180/Math.PI:1)*(mode.startsWith('mech-')?pairs:1);
    return row=>wrap(number(signal(row)*factor,title+'（电角度）',-1e9,1e9));
  }
  const turn=x=>x<0&&x+360<360?x+360:x<0?0:x;
  const names=['rpm','ref_deg','encoder_deg','delta_deg','fit_deg','residual_deg','group_id'];
  function estimate(data,cols,options={}){
    const {pairs,coarse=0,reference='deg',sensor='deg',minCount=16,spread=50}=options;
    if(!Number.isInteger(pairs)||pairs<1||pairs>1000)fail('请填写电机极对数（1 至 1000 的整数），请勿填写总极数。');
    number(coarse,'估计角差（±360°）',-360,360);
    number(spread,'段内允许转速极差（r/min）',0,1000000);
    if(!Number.isInteger(minCount)||minCount<2||minCount>250000)fail('每段最少样点数须为 2 至 250000 的整数。');
    const s=span(data,options,2);
    const ch=channels(data,cols,[['speed','机械转速'],['reference','参考角','angle'],
      ['sensor','待测角','angle'],['steady','稳速标志','',true]]);
    if(!['','rpm','rad/s'].includes(ch.speed.unit))fail('请输入带符号的机械转速，单位为 r/min、r/s 或 rad/s。');
    if(ch.steady?.unit)fail('稳速标志须为不带单位的 0 或 1。');
    const factor=ch.speed.unit==='rad/s'?30/Math.PI:1;
    const ref=angleReader(ch.reference,reference,pairs,'参考角');
    const enc=angleReader(ch.sensor,sensor,pairs,'待测角');
    const samples=data.rows;
    const intervals=[];
    for(let i=s.first+1;i<=s.last;i++){
      const dt=samples[i][0]-samples[i-1][0];
      if(!Number.isFinite(dt)||dt<=0)fail('时间列必须严格递增。');
      intervals.push(dt);
    }
    intervals.sort((a,b)=>a-b);
    const nominal=intervals[(intervals.length-1)>>1],gap=5*nominal;
    const skipped={unmarked:0,stopped:0,short:0,ramp:0};
    const groups=[],rows=[];
    let first=-1,prev=0,low=0,high=0;
    let mx=0,my=0,xx=0,xy=0,positive=0,negative=0;
    const speed=row=>number(ch.speed(row)*factor,'机械转速',-1e6,1e6);
    // Keep a segment only if its *entire* speed range fits the bound.
    // Locally slow ramps must not be accepted as a sequence of plateaus.
    function endRun(last){
      if(first<0)return;
      const start=first,n=last-first+1;
      first=-1;
      if(n<minCount){skipped.short+=n;return;}
      if(high-low>spread+1e-9){skipped.ramp+=n;return;}
      const group={start,last,begin:rows.length,count:n,lo:low,hi:high,mean:0,error:0};
      for(let i=start;i<=last;i++){
        const raw=samples[i],rpm=speed(raw),a=ref(raw),b=enc(raw);
        const y=wrap(a-b-coarse);
        if(Math.abs(y)>=90)fail('在 '+Number(raw[0].toPrecision(8))+' s，扣除预估值后的角差达到或超过 90°。请核对零位、极对数、方向、单位和时间基准。');
        if(rpm>0)positive++;else negative++;
        // Online centred covariance matches the C and Python reference pair.
        const dx=rpm-mx;
        mx+=dx/(rows.length+1);my+=(y-my)/(rows.length+1);
        xx+=dx*(rpm-mx);xy+=dx*(y-my);
        group.mean+=rpm/n;group.error+=y/n;
        rows.push([raw[0],rpm,turn(a),turn(b),coarse+y,0,0,groups.length+1]);
      }
      groups.push(group);
    }
    for(let i=s.first;i<=s.last;i++){
      const raw=samples[i],v=speed(raw);
      const take=ch.steady?ch.steady(raw):1;
      if(take!==1&&take!==0)fail('稳速标志只能含 0 或 1。');
      if(!take||!v){
        skipped[take?'stopped':'unmarked']++;
        endRun(i-1);continue;
      }
      if(first>=0 && (raw[0]-samples[i-1][0]>gap || v*prev<0 || Math.abs(v-prev)>spread+1e-9))endRun(i-1);
      if(first<0){first=i;low=v;high=v;}
      low=Math.min(low,v);high=Math.max(high,v);prev=v;
    }
    endRun(s.last);
    if(!rows.length)fail('未找到合格的稳速段。已略过未标记 '+skipped.unmarked+' 点、零速 '+skipped.stopped+
      ' 点、过短 '+skipped.short+' 点、转速跨度过大 '+skipped.ramp+' 点。可用 0 / 1 标明稳定区间。');
    if(!positive||!negative)fail('缺少'+(!positive?'正转':'反转')+'的稳速记录。需要两个方向的有符号实测机械转速，方可分离固定角差与时延。');
    if(xx/rows.length<1)fail('所选转速范围过窄，无法分离角差和时延。');
    const slope=xy/xx,intercept=coarse+my-slope*mx,delay=slope*1e6/(6*pairs);
    if(Math.abs(intercept-coarse)>=90)fail('拟合偏差已离开预估角所在的半周，请检查两路角度的基准。');
    let energy=0,worst=-1,peak=0;
    for(const g of groups){
      g.error+=coarse;
      g.fit=intercept+g.mean*slope;
      g.bias=g.error-g.fit;
      g.rms=0;g.peak=-1;
      for(let i=g.begin;i<g.begin+g.count;i++){
        const row=rows[i];
        row[5]=intercept+row[1]*slope;
        row[6]=row[4]-row[5];
        if(Math.abs(row[6])>=90||Math.abs(row[5]-coarse)>=90)
          fail('拟合残差或预计角差超出当前半周，无法确认角度分支。请复查参考信号。');
        const error=Math.abs(row[6]);
        energy+=error*error;g.rms+=error*error;
        if(error>g.peak){g.peak=error;g.worst=i;}
        if(worst<0||error>peak){peak=error;worst=i;}
      }
      g.rms=Math.sqrt(g.rms/g.count);
    }
    return {pairs,coarse,nominal,minCount,spread,groups,rows,names:[...names],skipped,
      total:s.n,omitted:s.n-rows.length,positive,negative,intercept,offset:wrap(intercept),delay,
      slope,peak,worst,rms:Math.sqrt(energy/rows.length)};
  }
  return {estimate,wrap};
});
