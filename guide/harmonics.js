(function(root){
  'use strict';
  const tau = 2*Math.PI;
  const cos = Math.cos, sin = Math.sin;
  const phases = [0, -tau/3, tau/3];
  const labels = {phase:['a 相',''],line:['a−b',''],common:['三相平均',''],dq:['d 轴','q 轴']};
  const titleColors = ['#076c73','#593e90'];
  function gcd(a,b){while(b){[a,b]=[b,a%b];}return a;}
  function orders(rpm,p,slots,fsw){
    const fm=rpm/60, fe=fm*p, cog=slots*2*p/gcd(slots,2*p);
    return {fm,fe,six:6*fe,cog,cogHz:cog*fm,lower:fsw-2*fe,upper:fsw+2*fe};
  }
  // Convention: b has a −120° fundamental phase. Magnitude-invariant Clarke.
  function transform(abc,t){
    const [a,b,c]=abc, alpha=(2*a-b-c)/3, beta=(b-c)/Math.sqrt(3);
    return {alpha,beta,d:alpha*cos(t)+beta*sin(t),q:-alpha*sin(t)+beta*cos(t)};
  }
  function sample(t,key,k,d5=true,d7=true,swap=false){
    let abc;
    if(key==='dead') abc=phases.map(ph=>-k*Math.sign(sin(t+ph)));
    else if(key==='sequence') abc=phases.map(ph=>(d5?2*sin(5*(t+ph)):0)+(d7?1.25*sin(7*(t+ph)):0));
    else if(key==='sequence-compare'){
      const [a5,a7]=swap?[1.25,2]:[2,1.25];
      abc=phases.map(ph=>a5*cos(5*(t+ph))+a7*cos(7*(t+ph)));
    }
    else if(key==='offset') abc=[.25,-.08,-.17];
    else if(key==='negative') abc=phases.map(ph=>.35*sin(t-ph));
    else if(key==='gain-ideal'||key==='gain-skew'||key==='gain-double') {
      // Instrument readings, not a load-current model. Independent channels
      // take the same sign-dependent gain at their respective phase angles.
      const eps=key==='gain-skew'?.06:0;
      abc=phases.map(ph=>{const input=10*sin(t+ph);return input+eps*Math.abs(input);});
    }
    else if(key==='even') abc=phases.map(ph=>sin(2*(t+ph)));
    else if(key==='third-balanced'||key==='third-mixed') {
      const wave=sin(3*t), amps=[2,key==='third-mixed'?1.5:2,2];
      abc=phases.map((ph,i)=>10*sin(t+ph)+amps[i]*wave);
    } else abc=[sin(3*t),sin(3*t),sin(3*t)];
    const parkAngle=key==='gain-double'?4*t:t;
    return {abc,parkAngle,...transform(abc,parkAngle)};
  }
  function projection(m,v){const [a,b,c]=m.abc;return v==='dq'?[m.d,m.q]:[v==='line'?a-b:v==='common'?(a+b+c)/3:a];}
  function spectrum(signal,max){
    const N=signal.length;
    return Array.from({length:max+1},(_,k)=>{
      let re=0,im=0;
      for(let i=0;i<N;i++){
        // samples occur halfway into each angular cell. Magnitudes unchanged.
        const a=k*tau*(i+.5)/N;
        re+=signal[i]*cos(a); im-=signal[i]*sin(a);
      }
      return (k===0?1:2)*Math.hypot(re,im)/N;
    });
  }
  function complexOrder(d,q,k){
    let re=0,im=0;
    for(let j=0;j<d.length;j++){
      const a=k*tau*(j+.5)/d.length;
      re+=d[j]*cos(a)+q[j]*sin(a);
      im+=q[j]*cos(a)-d[j]*sin(a);
    }
    return Math.hypot(re,im)/d.length;
  }
  const model={gcd,orders,transform,sample,projection,spectrum,complexOrder};
  if(typeof module==='object' && module.exports){module.exports=model;return;}
  if(!root.document) return;
  const doc=root.document;
  const get=(id)=>doc.getElementById('hh-'+id);
  if(!get('case')) return;
  // One fixed-speed example. Each trace uses mechanical angle as the same independent variable.
  function oneTurn(){
    const host=get('one-turn');
    if(!host || !host.querySelector) return;
    const slider=get('turn'),toggle=get('turn-play'),probe=host.querySelector('[data-angle-probe]');
    if(!slider || !toggle || !probe) return;
    const traces=Array.from(host.querySelectorAll('[data-order-cycles]'),(group,j)=>({
      multiple:Number(group.dataset.orderCycles), y:30+64*j,
      marker:group.querySelector('circle'),read:group.querySelector('[data-periods]')
    }));
    let first=true,playing=false,frame=0,previous=0,angle=90;
    function show(deg){
      const x=81+322*deg/360;
      probe.setAttribute('d','M'+x+' 6V184');
      for(const row of traces){
        const cycles=row.multiple*deg/360;
        row.marker.setAttribute('cx',x);
        row.marker.setAttribute('cy',row.y-19*Math.sin(tau*cycles));
        row.read.textContent=cycles.toFixed(2)+' 周';
      }
      const elapsed=(20*deg/360).toFixed(2);
      slider.value=deg;
      slider.setAttribute('aria-valuetext',deg+' 度，经过 '+elapsed+' 毫秒');
      get('turn-read').textContent=deg+'°　'+elapsed+' ms';
    }
    function play(on){
      if(frame)root.cancelAnimationFrame(frame);
      playing=on; previous=0; frame=0;
      toggle.textContent=on?'暂停':angle===360?'重播一圈':angle===0?'慢放一圈':'继续';
      toggle.setAttribute('aria-pressed',String(on));
      if(on)frame=root.requestAnimationFrame(next);
    }
    function next(now){
      frame=0;
      if(!playing)return;
      if(previous)angle=Math.min(360,angle+Math.min(80,now-previous)*.03);
      previous=now;
      show(Math.floor(angle));
      if(angle>=360)play(false);
      else frame=root.requestAnimationFrame(next);
    }
    slider.addEventListener('input',()=>{first=false;angle=+slider.value;play(false);show(angle);});
    toggle.addEventListener('click',()=>{
      if(!playing && (angle===360 || first)){angle=0;show(0);}
      first=false;play(!playing);
    });
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden&&playing)play(false);});
    host.querySelector('.turn-control').hidden=false;
    show(angle);
  }
  oneTurn();

  const html=(id,v)=>{get(id).innerHTML=v;};
  const out=(id,v)=>{
    const el=get(id);
    if(el.textContent===v)return;
    el.textContent=v;
    if(el.tagName==='P' && /\d /.test(v))root.motorReadingUnits?.(el);
  };
  const nfmt=(v,d=2)=>(Number(v.toFixed(d))||0).toLocaleString('zh-CN',{maximumFractionDigits:d});
  const val=(id,fallback)=>{const e=get(id),v=e.value!==''?Number(e.value):fallback; return Math.min(Number(e.max),Math.max(Number(e.min),Number.isFinite(v)?v:fallback));};
  const numericInputs={'p':4,'slots':48,'fsw':10,'bus':300};
  for (const [i,f] of Object.entries(numericInputs)) {
    get(i).addEventListener('change',()=>{get(i).value=(i==='p'||i==='slots')?Math.round(val(i,f)):val(i,f); update();});
  }
  const line=(x1,y1,x2,y2,s,extra='')=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${s}" ${extra}/>`;
  const label=(x,y,t,extra='')=>`<text x="${x}" y="${y}" fill="#405672" font-size="14" ${extra}>${t}</text>`;
  const grid='#d4e0eb', axis='#7790a9';
  let opts=null, raf=0, play=false, last=null, swapped=false;
  const narrow=typeof root.matchMedia==='function'?root.matchMedia('(max-width:540px)'):null;
  function orderPanel(o,p,sw){
    out('rpm-label',nfmt(val('rpm',3000))+' rpm');
    out('fm',nfmt(o.fm)+' Hz'); out('fe',nfmt(o.fe)+' Hz');
    out('six',nfmt(o.six)+' Hz'); out('cog',o.cog+' 阶 · '+nfmt(o.cogHz)+' Hz');
    const coincide=o.cog===6*p;
    out('order-caption',`每机械转，电气基波完成 ${p} 个周期，电气六次完成 ${6*p} 个周期。槽数 ${Math.round(val('slots',48))} 与极数 ${2*p} 的最小公倍数为 ${o.cog}，对应齿槽基阶 ${o.cog}。`+(coincide?`两项都在 ${nfmt(o.six)} Hz，单靠峰位无法区分。`:`两项相距 ${nfmt(Math.abs(o.cogHz-o.six))} Hz。`));
    if(o.lower>0) out('sideband', `以 ${nfmt(sw)} Hz 为载频，向两侧各偏移两倍电气基频，得到 ${nfmt(o.lower)} Hz 和 ${nfmt(o.upper)} Hz。能否观察到这对边带，还要看调制方式和测点。`);
    else out('sideband', `当前载频为 ${nfmt(sw)} Hz，减去两倍电气基频后已不大于零。此时不能用正频率上分列载频两侧的一对谱线来解释。`);
    const max=Math.max(o.cogHz,o.six), x=(f)=>148+f/max*470;
    const items=[['机械 1×',o.fm,'#076c73'],['电气 1×',o.fe,'#593e90'],['电气 6×',o.six,'#593e90'],['齿槽基阶',o.cogHz,'#984900']];
    html('orders-plot','<title id="hh-orders-svg-title">机械转频、电气基频和齿槽频率的线性位置对照</title>'+items.map(([name,f,c],i)=>{
      const y=22+i*28, xp=x(f);
      return label(8,y+5,name)+line(148,y,618,y,grid)+line(148,y,xp,y,c,'stroke-width="2"')+`<circle cx="${xp}" cy="${y}" r="5" fill="${c}"/>`+label(xp>518?xp-9:xp+9,y-5,nfmt(f)+' Hz',xp>518?'text-anchor="end"':'');
    }).join('')+line(148,128,618,128,axis)+label(148,144,'0 Hz')+label(618,144,nfmt(max)+' Hz','text-anchor="end"'));
  }
  function update(){
    const p=Math.round(val('p',4)), sw=1000*val('fsw',10), o=orders(val('rpm',3000),p,Math.round(val('slots',48)),sw);
    orderPanel(o,p,sw);
    const key=get('case').value, v=get('view').value, t=val('dead',1), k=val('bus',300)*sw*t/1e6;
    const h5=get('h5').checked,h7=get('h7').checked;
    get('dead-control').hidden=key!=='dead';get('bus-control').hidden=key!=='dead';
    for(const el of doc.querySelectorAll('.hh-seq-control')) el.hidden=key!=='sequence';
    out('dead-label',t.toFixed(1)+' μs');
    const explanations={
      dead:`平均极点电压误差的幅值约为 ${nfmt(k,3)} V。相电流每次过零，误差就可能换向。切到 dq 坐标系可观察直流、六阶与十二阶。当前死区占开关周期的 ${nfmt(t*sw/1e4)}%。窄脉冲被抑制时，方波近似会失准。`,
      sequence:'分别选取负序五次（a 相峰值 2 V）和正序七次（a 相峰值 1.25 V）。两者在旋转坐标系中方向相反，单独观察 d 轴或 q 轴时都能看到六阶。',
      'sequence-compare':`合成电压，5 次负序 ${swapped?'1.25':'2.00'} V，7 次正序 ${swapped?'2.00':'1.25'} V。a 相余弦初相为零；d 轴波形不变、q 轴反号。`,
      offset:'在三相读数上分别叠加 +0.25 A、−0.08 A 和 −0.17 A 的偏置。偏置在静止坐标系中合成固定矢量，换到旋转坐标系后，每个电周期波动一次。',
      negative:'模拟 0.35 A 峰值的基波负序增量。静止参考系是电气 1×，同步 dq 看到 −2×，实数幅值谱显示 2×。这里只画负序增量，不加基波正序。',
      third:'三路极点电压同时叠加峰值为 1 V 的三次分量。相对同一个参考点可测到它，a、b 两相相减时则恰好抵消。',
      'third-balanced':'三相基波 10 V；各加同相三次 2 V（峰值）。在线电压里三次抵消，三相平均里保留。',
      'third-mixed':'仅将 B 路三次降到 1.5 V。a−b 的三次为 0.5 V，三相平均的三次为 1.833 V；这个第三阶不是纯零序。',
      'gain-ideal':'合成采样：三路真实输入均为 10 A 峰值的平衡正弦，测量增益为 1。a 相的半周配对和为零。',
      'gain-skew':'同一组真实输入。模拟测量链正半周增益 1.06、负半周 0.94：读数破坏半波反对称性。这里只模拟读数变化，不改变电机实际电流。',
      'gain-double':'输入与理想测量相同。接口已经给电角，却在 Park 前又乘了一次固定的示例极对数 4。这里只改变计算角，不改变三相波形。',
      even:'用 1 V 峰值的二次分量表示一种破坏半波对称的畸变。三相仍按相位移构造，二次是负序：相谱 2 阶 → 同步 dq 实数谱 3 阶，并不等于基波负序形成的 dq 2 阶。此处只画新增分量。'
    };
    out('case-summary',explanations[key]);
    const ref={phase:'a 通道（相对共同基准）',line:'a−b 的差',common:'三相平均值',dq:'同步坐标 d / q'};
    const seq=key==='sequence'||key==='sequence-compare';
    const signed=key==='sequence-compare'?'−6（5 次负序）、+6（7 次正序）':key==='sequence'?((h5?'−6（5 次负序）':'')+(h5&&h7?'、':'')+(h7?'+6（7 次正序）':'')):'';
    if(get('frame-context'))out('frame-context','当前观察：'+ref[v]+'。'+(signed?'理论有符号 dq 阶次：'+signed+'；实数幅值谱不显示旋向。':explanations[key]));

    const gain=key.startsWith('gain-');
    const unit=(key==='offset'||key==='negative'||gain)?'A':'V';
    const n=768, tracks = v==='dq' ? [[],[]] : [[]];
    let maxVector=0;
    for(let i=0;i<n;i++){
      const m=sample(tau*(i+.5)/n,key,k,h5,h7,swapped);
      maxVector=Math.max(maxVector,Math.hypot(m.alpha,m.beta));
      projection(m,v).forEach((value,j)=>tracks[j].push(value));
    }
    opts={key,v,k,h5,h7,unit,o,p,maxVector};
    drawWave(tracks); drawSpectrum(tracks.map(a=>spectrum(a,18))); cursor();
    const signedBox=get('signed-order');
    signedBox.hidden=!(v==='dq'&&(gain||seq||key==='negative'||key==='even'));
    if(!signedBox.hidden){
      const k=seq?6:key==='negative'?2:3;
      const bins=[-k,k].map(order=>nfmt(complexOrder(tracks[0],tracks[1],order),4));
      out('signed-order',`用图中同一组 d+jq 数据计算有符号复谱：−${k} 阶 ${bins[0]} ${unit} · +${k} 阶 ${bins[1]} ${unit}（复系数模，不乘 2）。`+
        (key==='sequence'?' 可分别关闭 5 次或 7 次验证：实数谱仍可能有 6 阶，但反向或正向分量会单独消失。':''));
    }
  }
  function svgLegend(v){
    return labels[v].filter(Boolean).map((a,j)=>line(105+j*120,20,130+j*120,20,titleColors[j],`stroke-width="3" ${j?'stroke-dasharray="7 4"':''}`)+label(137+j*120,25,a)).join('');
  }
  function drawWave(tracks){
    const {v,unit}=opts;
    const peak=Math.max(...tracks.map(a=>Math.max(...a.map(Math.abs))));
    const m=peak>1e-10?peak*1.13:1;
    const x=(n)=>57+n*526,y=(v)=>119-v/m*74;
    opts.waveX=x; opts.waveY=y;
    let w='<title id="hh-wave-title">单电气周波形</title>'+svgLegend(v);
    for(let i=0;i<=4;i++){
      w+=line(x(i/4),43,x(i/4),196,grid)+label(x(i/4),219,(90*i)+'°','text-anchor="middle"');
    }
    w+=line(57,119,583,119,axis,'stroke-dasharray="4 3"')+label(53,55,nfmt(m,2),'text-anchor="end"')+label(53,124,'0','text-anchor="end"')+label(53,193, '−'+nfmt(m,2),'text-anchor="end"')+label(10,22,unit)+label(318,240,'电角度 θe','text-anchor="middle"');
    w+=tracks.map((a,j)=>`<path d="${a.map((val,i)=>(i?' L':'M')+x((i+.5)/a.length).toFixed(2)+' '+y(val).toFixed(2)).join('')}" fill="none" stroke="${titleColors[j]}" stroke-width="2.5" ${j?'stroke-dasharray="7 4"':''}/>`).join('');
    w+=`<line id="hh-wcursor" x1="0" y1="36" x2="0" y2="199" stroke="#9b4e11" stroke-width="1.8"/><g id="hh-wmarkers"></g>`;
    html('wave',w);
  }
  function drawSpectrum(spec){
    const {o,v,unit,key}=opts, max=Math.max(0,...spec.flat()), relative=max>1e-10?max:0, scale=relative||1;
    let s='<title id="hh-spectrum-title">单电气周均匀采样得到的离散傅里叶阶谱</title>'+svgLegend(v);
    const start=62, step=27.5;
    for(let i=0;i<=3;i++){
      const y=191-i*46;
      s+=line(50,y,584,y,grid)+label(45,y+4,nfmt(i/3*scale,2),'text-anchor="end"');
    }
    s+=label(14,25,unit);
    const marks=[];
    for(let i=0;i<=18;i++){
      s+=label(start+i*step,212,String(i),`text-anchor="middle" class="${i%2?'hh-minor-tick':'hh-major-tick'}"`);
      for(let j=0;j<spec.length;j++){
        const a=spec[j][i], h=a/scale*138;
        if(h>.18)s+=`<rect x="${start+i*step+(spec.length===2?(j===0?-9:1):-5)}" y="${191-h}" width="9" height="${h}" rx="1" fill="${titleColors[j]}" opacity="${j?'.77':'1'}"><title>${labels[v][j]} · ${i} 阶 · ${nfmt(a,5)} ${unit}</title></rect>`;
        if(a>Math.max(relative*(key.startsWith('gain-')?.004:key==='third-mixed'?.005:.035),1e-9))marks.push({amp:a,k:i,j});
      }
    }
    s+=label(317,239,'电气阶次（0＝直流）','text-anchor="middle"');
    html('spectrum',s);
    marks.sort((a,b)=>b.amp-a.amp||a.k-b.k);
    const list=marks.slice(0,6).map(({amp,k,j})=>`${labels[v][j]} ${k===0?'DC':k+'阶／'+nfmt(k*o.fe)+' Hz'}：${nfmt(amp,3)} ${unit}`);
    out('peaks',list.length?list.join(' · '):'在该测点，构造信号抵消或为零。');
  }
  function cursor(){
    const {key,v,k,h5,h7,unit,maxVector,waveX,waveY}=opts, degrees=Number(get('angle').value), t=degrees*tau/360;
    const m=sample(t,key,k,h5,h7,swapped), f=projection(m,v), x=waveX(degrees/360);
    if(get('swap-plot'))drawSwap(degrees);
    out('angle-label',degrees+'°');
    get('wcursor').setAttribute('x1',x);get('wcursor').setAttribute('x2',x);
    let waveMarks=f.map((p,j)=>`<circle cx="${x}" cy="${waveY(p)}" r="4.7" fill="#fff" stroke="${titleColors[j]}" stroke-width="2"/>`).join('');
    out('wave-reading',`当前位置 ${degrees}°：`+f.map((x,j)=>`${labels[v][j]} ${nfmt(x,3)} ${unit}`).join(' · '));
    const halfBox=get('half-pair');
    halfBox.hidden=!(key.startsWith('gain-')&&v==='phase');
    if(!halfBox.hidden){
      const other=(degrees+180)%360, a=m.abc[0], b=sample(other*tau/360,key,k).abc[0], xb=waveX(other/360), yb=waveY(b);
      waveMarks+=line(xb,36,xb,199,'#664c8c','stroke-width="1.8" stroke-dasharray="4 4"')+
        `<rect x="${xb-4}" y="${yb-4}" width="8" height="8" fill="#fff" stroke="#664c8c" stroke-width="2"/>`;
      out('half-pair',`a 相半周配对：实线圆点 ${degrees}°＝${nfmt(a,3)} A；虚线方点 ${other}°＝${nfmt(b,3)} A；两点相加＝${nfmt(a+b,3)} A。`);
    }
    html('wmarkers',waveMarks);
    const angleBox=get('park-angle');
    angleBox.hidden=!(key==='gain-ideal'||key==='gain-double');
    if(!angleBox.hidden){
      const used=(degrees*(key==='gain-double'?4:1))%360, truth=degrees%360;
      out('park-angle',`接口收到电角 ${truth}°；Park 使用 ${used}°（折回单圈）。`+
        (key==='gain-double'?'紫色 d/q 轴按误用角转，青色电流矢量没有改变。':'接口电角直接入 Park，没有再乘极对数。'));
    }
    const cx=159,cy=104,r=72, s=maxVector>1e-10?r/maxVector:0,phi=m.parkAngle;
    const point=(a,b)=>[cx+a,cy-b], d=point(r*cos(phi),r*sin(phi)), q=point(-r*sin(phi),r*cos(phi)), p=point(m.alpha*s,m.beta*s), pd=point(m.d*s*cos(phi),m.d*s*sin(phi));
    const arrow=(end,clr,id,w=2.5)=>line(cx,cy,...end,clr,`stroke-width="${w}" marker-end="url(#${id})"`);
    const marker=(id,c)=>`<marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0l8 4-8 4z" fill="${c}"/></marker>`;
    let svg='<title id="hh-vector-title">静止 αβ 轴上的空间矢量及转动的 d 轴</title><defs>'+marker('hh-ad','#5a408e')+marker('hh-aq','#664c8c')+marker('hh-av','#076c73')+'</defs>';
    svg+=`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#f1f7fc" stroke="#ccdce9"/>`+line(cx-86,cy,cx+86,cy,axis,'stroke-dasharray="4 4"')+line(cx,cy-87,cx,cy+87,axis,'stroke-dasharray="4 4"')+label(cx+89,cy+4,'α')+label(cx-4,14,'β');
    svg+=arrow(d,'#5a408e','hh-ad')+arrow(q,'#664c8c','hh-aq',1.5)+label(d[0]+(d[0]>=cx?6:-8),d[1]+(d[1]>=cy?11:-4),'d',d[0]<cx?'text-anchor="end"':'')+label(q[0]+(q[0]>=cx?6:-8),q[1]+(q[1]>=cy?11:-4),'q',q[0]<cx?'text-anchor="end"':'');
    if(Math.hypot(m.alpha,m.beta)>1e-10) svg+=line(...p,...pd,'#984900','stroke-dasharray="4 3"')+arrow(p,'#076c73','hh-av',3.5);
    if(!narrow||!narrow.matches) svg+=line(275,51,301,51,'#5a408e','stroke-width="3"')+label(310,56,'d、q 随 Park 使用角转动')+
         line(275,84,301,84,'#076c73','stroke-width="3"')+label(310,89,'同一个 αβ 矢量')+
         line(275,117,301,117,'#984900','stroke-width="2" stroke-dasharray="4 3"')+label(310,122,'沿 q 投到 d 轴')+
         label(275,163,`d = ${nfmt(m.d,3)} ${unit}`)+label(275,188,`q = ${nfmt(m.q,3)} ${unit}`);
    get('vector').setAttribute('viewBox',narrow&&narrow.matches?'22 0 275 210':'0 0 520 210');
    html('vector',svg);
    out('vector-reading',`α = ${nfmt(m.alpha,3)} ${unit}，β = ${nfmt(m.beta,3)} ${unit}；d = ${nfmt(m.d,3)} ${unit}，q = ${nfmt(m.q,3)} ${unit}。青色为 αβ 矢量，紫色为旋转坐标轴。圆按本预设峰值缩放。`);
  }
  function setPlay(on){
    play=on;get('play').setAttribute('aria-pressed',String(play));out('play',play?'暂停角度扫描':'播放角度扫描');
    if(raf) root.cancelAnimationFrame(raf);
    raf=0; last=null;
    if(play) raf=root.requestAnimationFrame(tick);
  }
  let exact=30;
  function tick(ms){
    if(!play)return;
    if(last!==null) exact=(exact+Math.min(ms-last,50)*.070)%360;
    last=ms;
    const ang=Math.round(exact);
    if(Number(get('angle').value)!==ang){get('angle').value=ang;cursor();}
    raf=root.requestAnimationFrame(tick);
  }
  for(const i of ['rpm','p','slots','fsw','case','view','dead','bus','h5','h7'])get(i).addEventListener('input',update);
  get('angle').addEventListener('input',()=>{setPlay(false);exact=Number(get('angle').value);cursor();});
  get('play').addEventListener('click',()=>{exact=Number(get('angle').value);setPlay(!play);});
  if(narrow&&narrow.addEventListener)narrow.addEventListener('change',()=>{if(opts)cursor();});
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)setPlay(false);});
  function drawSwap(deg){
    const active=opts.key==='sequence-compare', e=get('swap-amplitudes');
    e.setAttribute('aria-pressed',String(active&&swapped));
    const t=(active?deg:0)*tau/360, flip=active&&swapped;
    const m=sample(t,'sequence-compare',0,true,true,flip);
    const next=sample(t+.00001,'sequence-compare',0,true,true,flip);
    const x=d=>160+36*d, y=q=>73-36*q;
    const vx=x(next.d)-x(m.d),vy=y(next.q)-y(m.q), len=Math.hypot(vx,vy);
    const tangent=[x(m.d)+vx*18/len,y(m.q)+vy*18/len];
    html('swap-plot','<defs><marker id="six-pos" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#087280"/></marker><marker id="six-tan" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#a65317"/></marker></defs>'+
      line(24,73,300,73,axis)+line(160,13,160,125,axis)+label(306,78,'d / V')+label(169,17,'q / V')+
      '<ellipse cx="160" cy="73" rx="117" ry="27" fill="none" stroke="#947ac1" stroke-width="1.4" stroke-dasharray="3 3"/>'+
      line(160,73,x(m.d),y(m.q),'#087280','stroke-width="2.6" marker-end="url(#six-pos)"')+
      line(x(m.d),y(m.q),...tangent,'#a65317','stroke-width="2.6" marker-end="url(#six-tan)" data-sixth-tangent')+
      label(x(-3.25),133,'−3.25','text-anchor="middle"')+label(x(3.25),133,'+3.25','text-anchor="middle"'));
    const movement=vy>1e-9?'向下':vy< -1e-9?'向上':'沿水平方向';
    const view=opts.v==='dq'?'':'；请选同步旋转 d / q 对照下方谱';
    const reading=active?`${deg}°：d = ${nfmt(m.d,3)} V，q = ${nfmt(m.q,3)} V；切向${movement}${view}。`:'静态预览：0° 时矢量从原点指向 (3.25, 0) V。点击上方按钮进入对照。';
    if(get('swap-reading').textContent!==reading)out('swap-reading',reading);
  }
  function loadSwap(angle,change){
    setPlay(false);
    if(opts.key!=='sequence-compare') swapped=false;
    if(change)swapped=!swapped;
    get('case').value='sequence-compare';get('view').value='dq';
    get('angle').value=angle;exact=angle;update();
  }
  if(get('swap-plot')){
    get('swap-init').onclick=()=>loadSwap(0,false);
    get('swap-next').onclick=()=>loadSwap((opts.key==='sequence-compare'?Number(get('angle').value)+5:5)%360,false);
    get('swap-amplitudes').onclick=()=>loadSwap(opts.key==='sequence-compare'?Number(get('angle').value):0,true);
  }
  update();
})(typeof window==='object'?window:globalThis);
