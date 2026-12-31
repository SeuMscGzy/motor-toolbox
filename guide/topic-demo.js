'use strict';
(() => {
  const angle = degrees => degrees * Math.PI / 180;
  const number = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 4});
  const reading = value => number.format(Math.abs(value) < 0.00005 ? 0 : value);
  // The table specifies normalization. The readout itself has no dimensional suffix.
  const withUnit = (value,unit) => {
    if(unit==='0/1')return reading(value)+(value?' · 是':' · 否');
    return unit==='归一化'||unit==='枚举'?reading(value):reading(value)+' '+unit;
  };
  const shownNumber = value => Number(reading(value).replaceAll(',',''));
  const parameter = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2, useGrouping: false});
  const fmt = value => parameter.format(Math.abs(value)<.005 ? 0 : value);
  const attr = (element, attrs) => Object.entries(attrs).forEach(([key,value]) => element.setAttribute(key,value));

  // Use the same half-open interval for the dial, the error trace and pinned readings.
  const resolverArc = a => (a + 540) % 360 - 180;
  function resolverPicture(q,scene,frame,control) {
    const source=Number(control.value), phase=angle(source);
    const [gs,gc]=frame.gains;
    const s=gs*Math.sin(phase), c=gc*Math.cos(phase);
    const heading=resolverArc(Math.atan2(s,c)*180/Math.PI);
    const gap=resolverArc(heading-source), magnitude=Math.hypot(s,c);
    const range=gs<0?180:8;
    const el=k=>scene.querySelector('[data-rdc-'+k+']');
    const x=123+62*c, y=101-62*s;
    attr(el('c'),{x2:x});
    attr(el('s'),{x1:x,x2:x,y2:y});
    attr(el('radius'),{x2:x,y2:y});
    attr(el('point'),{cx:x,cy:y});
    attr(el('true'),{transform:'rotate('+(-source)+' 357 101)'});
    attr(el('indicator'),{transform:'rotate('+(-heading)+' 357 101)'});
    const arc=Array.from({length:33},(_,j)=>{
      const a=angle(source+gap*j/32);
      return [357+43*Math.cos(a),101-43*Math.sin(a)].join(',');
    }).join(' ');
    attr(el('arc'),{points:arc,visibility:Math.abs(gap)<.005?'hidden':'visible'});
    const degrees=v=>fmt(v).replace('-','−')+'°';
    el('reading').textContent='解算 '+degrees(heading);
    el('gap').textContent='误差 '+(gap>.005?'+':'')+degrees(gap);
    attr(el('cursor'),{x1:70+source,x2:70+source});
    attr(el('dot'),{cx:70+source,cy:290-34*gap/range});
    q('[data-rdc-angle]').textContent='真实角 '+source+'°';
    q('[data-rdc-read]').textContent=source+'°';
    control.setAttribute('aria-valuetext',source+'°，解算角 '+degrees(heading)+'，角度误差 '+degrees(gap));
    let note=frame.note;
    if(source!==30) {
      if(gs<0) note=source%180===0?
        '两支指针恰好在横轴上重合。继续转过这个位置，正弦通道的极性错误才会显现。':
        '真实角沿逆时针方向增加，紫针却顺时针转。金线在 ±180° 处断开，表示同一个反向位置有两种角度写法。';
      else if(gs===gc) note=gs===1?'每个位置的合成向量都落在 1 V 圆上。紫针始终沿白色虚线，角度误差为零。':
        '两路同时减半，测量点沿 0.5 V 的圆运动。它和原点的连线仍指向真实方向，整圈都没有角度偏差。';
      else note=source%90===0?
        '在坐标轴上总有一路为零。只要另一路的极性正确，幅值再小一些也不改变理想解算角。':
        '紫色椭圆在竖直方向变窄，紫针偏向横轴。'+(gap<0?'这时解算方向落后。':'这时解算方向超前。')+'真实角再转过半圈，同样的角差会重现。';
    }
    // Keep the table's 30° checkpoints exact, including precision of their four displayed readings.
    const values=source===30?frame.values:[s,c,magnitude,Number(heading.toFixed(2))];
    return {...frame,values,note,source,gap};
  }

  function triggerWindow(scene,frame,ratio,control,read) {
    const rate=frame.values[0],n=frame.samples,before=n*ratio/100,after=n-before;
    const pre=before/rate,post=after/rate,x=40+ratio*4;
    attr(scene.querySelector('[data-store-before]'),{width:x-40});
    attr(scene.querySelector('[data-store-after]'),{x,width:440-x});
    attr(scene.querySelector('[data-store-head]'),{transform:'translate('+x+' 0)'});
    scene.querySelector('[data-store-pre]').textContent=before+' 点 · '+pre+' ms';
    scene.querySelector('[data-store-post]').textContent=after+' 点 · '+post+' ms';
    read.textContent=ratio+'%';
    control.setAttribute('aria-valuetext',ratio+'%，触发前 '+pre+' ms，触发后 '+post+' ms');
    let note=frame.note;
    if(ratio!==40){
      const entry=pre>120?'触发前保留了变化开始前的 '+(pre-120)+' ms。':pre===120?'首点恰好在变化开始处，没有更早的基线。':'变化发生在记录开始前 '+(120-pre)+' ms。';
      const exit=post>150?'记录延伸到恢复结束之后。':post===0?'触发后没有留存样本。':post===150?'末点比恢复结束早一个采样间隔。':'恢复结束时，记录已停止。';
      note=entry+exit;
    }
    return {...frame,values:[rate,n/rate,pre,pre-120],note};
  }

  function windingPicture(q,frame,phase) {
    // The phasor diagram uses RMS. The lower trace shows the projection of the peak phasor.
    const star=frame.connection==='Y';
    const peak=frame.values[0]*Math.SQRT2, single=peak/Math.sqrt(3);
    const an=single*Math.sin(angle(phase)), bn=single*Math.sin(angle(phase-120));
    const ab=an-bn, x=41+1.12*phase;
    const volts=[star?an:ab,bn,ab], names=star?['A−N','B−N','A−B']:['绕组','','线电压'];
    attr(q('[data-coil-cursor]'),{x1:x,x2:x});
    q('[data-coil-read]').textContent=phase+'°';
    const spoken=[];
    volts.forEach((v,j)=>{
      const dot=q('[data-coil-dot="'+j+'"]'), text=q('[data-coil-v="'+j+'"]');
      const visibility=names[j]?'visible':'hidden';
      const value=Math.abs(v)<.05?'0':v.toFixed(1).replace('-','−');
      const line=names[j]+'  '+value+' V';
      if(text.textContent!==line)text.textContent=line;
      if(names[j])spoken.push(line);
      attr(text,{visibility,x:(star?[82,239,393]:[125,239,355])[j]});
      attr(dot,{visibility,cx:x,cy:271-48*v/(400*Math.SQRT2),r:star?4.5:j?3:6.5});
    });
    q('[data-coil-angle]').setAttribute('aria-valuetext',phase+'°，'+spoken.join('，'));
    return {...frame,instant:{an,bn,ab,phase}};
  }

  function parkPicture(q, degrees) {
    const rotor = Number(q('[data-park-position]').value) || 0;
    const phaseAxes = [0, 120, 240].map(angle);
    const currentAngle = angle(rotor + 90);
    const phases = phaseAxes.map(axis => 10 * Math.cos(currentAngle - axis));
    const [ia,ib,ic] = phases;
    const alpha = (2*ia-ib-ic)/3, beta = (ib-ic)/Math.sqrt(3);
    const theta = angle(rotor + degrees), cos = Math.cos(theta), sin = Math.sin(theta);
    const d = alpha*cos + beta*sin, quad = -alpha*sin + beta*cos;
    const backAlpha = d*cos - quad*sin, backBeta = d*sin + quad*cos;
    const restored = phaseAxes.map(axis => backAlpha*Math.cos(axis) + backBeta*Math.sin(axis));
    const amps = value => (Math.abs(value)<.0005?0:value).toFixed(3).replace('-','−');
    const phaseText = values => values.map((v,i) => 'ABC'[i]+' '+amps(v)).join('　 ');
    attr(q('[data-park-stator-current]'),{x2:5.6*alpha,y2:-5.6*beta});
    const real = angle(rotor);
    attr(q('[data-park-d-axis]'),{x2:56*Math.cos(real),y2:-56*Math.sin(real)});
    attr(q('[data-park-angle]'),{d:rotor===360?'M22 0A22 22 0 1 0 -22 0A22 22 0 1 0 22 0':
      'M0 0H22 A22 22 0 '+(rotor>180?1:0)+' 0 '+(22*Math.cos(real))+' '+(-22*Math.sin(real))+'Z'});
    let sumX=0, sumY=0;
    const chain=['0,0'];
    for (let i=0;i<phases.length;i++) {
      const signedLength = 5.6*phases[i];
      const x=signedLength*Math.cos(phaseAxes[i]), y=-signedLength*Math.sin(phaseAxes[i]);
      attr(q('[data-park-phase="'+'abc'[i]+'"]'),{cx:x,cy:y});
      sumX+=2*x/3;sumY+=2*y/3;
      chain.push(sumX+','+sumY);
      attr(q('[data-park-segment="'+i+'"]'),{d:'M'+chain[i]+'L'+chain[i+1]});
      attr(q('[data-park-wave="'+i+'"]'),{cx:148+rotor,cy:324-2.2*phases[i]});
      if(i<2) attr(q('[data-park-part="'+'ab'[i]+'"]'),{cx:sumX,cy:sumY});
    }
    attr(q('[data-park-sum]'),{points:chain.join(' ')});
    attr(q('[data-park-cursor]'),{x1:148+rotor,x2:148+rotor});
    q('[data-park-stationary]').textContent = 'α '+amps(alpha)+'　β '+amps(beta)+' A';
    q('[data-park-input]').textContent = phaseText(phases);
    q('[data-park-return]').textContent = phaseText(restored);
    q('[data-park-position-label]').textContent = rotor+'°';
    const a = angle(degrees);
    const reach = Math.sin(a)*123;
    const x = 220 + reach*Math.cos(a), y = 244 - reach*Math.sin(a);
    const qx = 220 - 123*Math.cos(a)*Math.sin(a), qy = 244 - 123*Math.cos(a)**2;
    attr(q('[data-park-offset]'),{d:degrees===0 ? '' :
      'M220 244H340A120 120 0 0 '+(degrees>0?0:1)+' '+(220+120*Math.cos(a))+' '+(244-120*Math.sin(a))+'Z'});
    q('[data-park-error]').textContent='Δθ = '+(degrees>0?'+':'')+fmt(degrees).replace('-','−')+'°';
    // Complete the rectangle in the estimated axes. Its diagonal is the
    // original 10 A vector. Neither side is a new physical phase current.
    attr(q('[data-park-box]'),{d:'M220 244L'+x+' '+y+'L220 121L'+qx+' '+qy+'Z'});
    const side=Math.min(5,Math.abs(reach)*.45);
    const ux=-side*Math.sin(a),uy=-side*Math.cos(a);
    const vx=-Math.sign(reach)*side*Math.cos(a),vy=Math.sign(reach)*side*Math.sin(a);
    attr(q('[data-park-normal]'),{d:'M'+(x+ux)+' '+(y+uy)+'l'+vx+' '+vy+'l'+(-ux)+' '+(-uy),opacity:side>2?1:0});
    attr(q('[data-park-axes]'), {transform:'rotate('+(-degrees)+' 220 244)'});
    attr(q('[data-park-tag]'), {y:209-135*Math.sin(a)});
    attr(q('[data-park-qtag]'), {x:194-147*Math.sin(a)});
    attr(q('[data-park-proj]'),{x2:x,y2:y,opacity:degrees===0?0:1});
    attr(q('[data-park-guide]'),{x1:x,y1:y});
    attr(q('[data-park-q]'),{x2:qx,y2:qy,opacity:degrees===0?.58:1});
    attr(q('[data-park-q-guide]'),{x1:qx,y1:qy,opacity:degrees===0?0:1});
    attr(q('[data-park-q-foot]'),{cx:qx,cy:qy,opacity:degrees===0?0:1});
    attr(q('[data-park-foot]'),{cx:x,cy:y});
    const index = 291+76*10*Math.sin(a);
    attr(q('[data-park-ruler]'),{x2:index});
    attr(q('[data-park-index]'),{transform:'translate('+index+' 300)'});
    return [d,quad,Math.hypot(alpha,beta)];
  }

  // Slice the voltage ellipse at the commanded iq in the same peak-value
  // convention as the lesson. Use the analytic intersection, not the pixels.
  function fieldWindow(layer,motor,speed,iq) {
    const {r,ld,lq,flux,imax,umax}=motor;
    const segment=layer.querySelector('[data-fw-min]');
    if(segment.dataset.speed===String(speed))return;
    const vector=layer.querySelector('[data-fw-vector]');
    const cx=Number(vector.getAttribute('x1')),cy=Number(vector.getAttribute('y1'));
    const scale=Number(layer.querySelector('[data-fw-point]').dataset.fwScale);
    const wd=speed*ld,wq=speed*lq,e=speed*flux,det=r*r+wd*wq;
    const points=[];
    for(let j=0;j<=240;j++){
      const theta=j*Math.PI/120;
      const u=umax*Math.cos(theta),v=umax*Math.sin(theta)-e;
      const x=cx+scale*(r*u+wq*v)/det, y=cy-scale*(r*v-wd*u)/det;
      points.push(x.toFixed(3)+','+y.toFixed(3));
    }
    const polygon=points.join(' ');
    attr(layer.querySelector('[data-fw-bound]'),{points:polygon});
    attr(layer.querySelector('[data-fw-shade]'),{points:polygon});
    const a=r*r+wd*wd,b=2*(wd*(r*iq+e)-r*wq*iq);
    const c=(wq*iq)**2+(r*iq+e)**2-umax*umax;
    const discriminant=b*b-4*a*c;
    const limit=Math.sqrt(imax*imax-iq*iq),root=Math.sqrt(discriminant);
    const low=Math.max(-limit,(-b-root)/(2*a)),high=Math.min(limit,(-b+root)/(2*a));
    const ok=low<=high; // NaN from either constraint also means no intersection.
    attr(layer.querySelector('[data-fw-marks]'),{visibility:ok?'visible':'hidden'});
    segment.dataset.speed=String(speed);
    if(!ok){
      segment.removeAttribute('data-fw-max');
      segment.dataset.fwMin='';
      return;
    }
    const x1=cx+scale*low,x2=cx+scale*high;
    attr(segment,{x1,x2,'data-fw-min':low,'data-fw-max':high});
    attr(layer.querySelector('[data-fw-left]'),{x1,x2:x1});
    attr(layer.querySelector('[data-fw-right]'),{x1:x2,x2});
  }

  function drawWeakening(layer,frame,motor,id,speed=frame.point.speed){
    const {iq}=frame.point, {r,ld,lq,flux,imax,umax}=motor;
    fieldWindow(layer,motor,speed,iq);
    const psi=flux+ld*id;
    const ud=r*id-speed*lq*iq, uq=r*iq+speed*psi;
    const voltage=Math.hypot(ud,uq), current=Math.hypot(id,iq);
    const excess=voltage>umax || current>imax;
    const loss=1.5*r*(id*id+iq*iq), baseLoss=1.5*r*iq*iq;
    layer.querySelector('[data-fw-loss]').textContent='三相铜耗 '+loss.toFixed(1)+' W';
    layer.querySelector('[data-fw-factor]').textContent='初值的 '+(loss/baseLoss).toFixed(2)+' 倍';
    attr(layer.querySelector('[data-fw-added]'),{width:432*id*id/(iq*iq+45*45)});
    const point=layer.querySelector('[data-fw-point]'), stem=layer.querySelector('[data-fw-stem]');
    const color=excess?'#ffc986':'#9be3ab';
    const dx=point.dataset.fwScale*(id-point.dataset.fwBase);
    const transform=`translate(${dx} 0)`;
    attr(point,{transform});
    attr(stem,{transform});
    attr(point.firstElementChild,{stroke:color});
    attr(point.querySelector('[data-fw-halo]'),{fill:color});
    // Show the distance to the admissible interval on this *constant iq*
    // section, not the radial distance from the current circle.
    const feasible=layer.querySelector('[data-fw-min][data-fw-max]');
    const vector=layer.querySelector('[data-fw-vector]');
    const px=Number(vector.getAttribute('x1'))+Number(point.dataset.fwScale)*id;
    const nearest=feasible?Math.max(+feasible.getAttribute('x1'),Math.min(px,+feasible.getAttribute('x2'))):px;
    attr(vector,{x2:px});
    attr(layer.querySelector('[data-fw-missing]'),{x1:px,x2:nearest,opacity:Math.abs(nearest-px)>.35?.95:0});
    const labels=layer.querySelectorAll('[data-fw-detail] text');
    const stator=1000*ld*id;
    const flag=voltage>umax && current>imax?'电压电流均超限':voltage>umax ? '电压已超限' : current>imax ? '电流已超限' : '两项均有余量';
    [`电流磁链  ${fmt(stator)}`,`直轴合计  ${fmt(1000*psi)}`,`所需  ${voltage.toFixed(2)} V`,
      `电流  ${current.toFixed(2)} A`,flag,`d 轴给定 ${fmt(id)} A`].forEach((v,i)=>{labels[i].textContent=v;});
    attr(labels[4],{fill:color});
    const end=280+163*psi/flux;
    function updateArrow(key,start,y,tint) {
      const group=layer.querySelector(`[data-fw-${key}]`);
      let vector=group.querySelector('path[data-arrow]');
      if (!vector) {
        vector=document.createElementNS('http://www.w3.org/2000/svg','path');
        attr(vector,{'data-arrow':'',fill:tint});
        group.replaceChildren(vector);
      }
      const sign=Math.sign(end-start);
      const size=Math.min(9,Math.abs(end-start)*.5);
      const base=end-sign*size, wing=size*.5, half=Math.min(1.8,size/2);
      const d=`M${start},${y-half} H${base} V${y-wing} L${end},${y} L${base},${y+wing} V${y+half} H${start}Z`;
      attr(vector,{d,opacity:sign?1:0});
    }
    updateArrow('stator',443,108,'#d2a9f3');
    updateArrow('flux',280,152,'#9be3ab');
    return {point:{speed,id,iq},values:[imax-current,umax-voltage],
      note:!feasible?'在这条水平线上，电流圆与电压椭圆已无公共区间。要保持 15 A 交轴电流，必须降低转速或提高可用电压。':
        feasible.dataset.grid==='empty'?'两条边界之间还留有极小的交集，却放不下任何 0.1 A 步长的给定值。稍微降低电角速度，再看绿段。':
        voltage>umax?'白点位于电压椭圆之外。向左移动，直轴磁链减小，所需电压随之降低。':
        current>imax?'白点越过了电流圆。直轴电流的绝对值过大，剩余的交轴电流容量已不足 15 A。':
          '白点位于绿色线段内，电压与电流均满足限制。直轴电流的绝对值越大，铜耗越高，允许的交轴电流就越小。'};
  }

  // In one PWM period use the very same seven dwell times for the strip, gates
  // and instantaneous space vector. A boundary belongs to the following segment.
  function scanPeriod(q,bands) {
    const control=q('[data-svm-us]');
    const time=Number(control.value);
    const states=['000','100','110','111','110','100','000'];
    let edge=0, index=0;
    while(index<6 && time+1e-9>=edge+bands[index]*50)edge+=50*bands[index++];
    const code=states[index];
    // With no 111 time, the two halves of the centre dwell meet. At a
    // sector boundary a second zero-width state may separate them.
    let low=edge, high=edge+bands[index]*50;
    for(let j=index-1;j>=0&&(bands[j]<1e-12||states[j]===code);j--)low-=50*bands[j];
    for(let j=index+1;j<bands.length&&(bands[j]<1e-12||states[j]===code);j++)high+=50*bands[j];
    // Cumulative volt-seconds divided by T, not a partial-period mean.
    // Only active vectors move the dot. It arrives at the target after V1's last dwell.
    let x=135, y=121, remaining=time/50;
    const trace=['M135 121'];
    for(let j=0;j<bands.length && remaining>0;j++){
      const dt=Math.min(bands[j],remaining);
      if(states[j]==='100')x+=96*dt;
      if(states[j]==='110'){x+=48*dt;y-=48*Math.sqrt(3)*dt;}
      trace.push('L'+x+' '+y);
      remaining-=dt;
    }
    attr(q('[data-svm-integral]'),{d:trace.join(' ')});
    attr(q('[data-svm-dot]'),{cx:x,cy:y});
    attr(q('[data-svm-halo]'),{cx:x,cy:y});
    const width=(high-low)*326/50;
    const tone=code==='100'?'#82ddeb':code==='110'?'#ffc986':'#d2a9f3';
    const instant=code==='100'?[231,121]:code==='110'?[183,121-48*Math.sqrt(3)]:[135,121];
    attr(q('[data-svm-basis]'),{d:'M135 121L'+instant.join(' '),stroke:tone,opacity:instant[0]===135?0:1});
    for(let j=0;j<states.length;j++){
      const active=j===index;
      attr(q('[data-svm-band="'+j+'"]'),{'fill-opacity':active?.43:.18});
      attr(q('[data-svm-state="'+j+'"]'),{fill:active?'#fff':'#d6e4ed','font-weight':active?700:460});
    }
    attr(q('[data-svm-window]'),{x:66+326*low/50,width,fill:tone,opacity:.14});
    attr(q('[data-svm-instant]'),{cx:instant[0],cy:instant[1],visibility:'visible',stroke:tone});
    attr(q('[data-svm-probe]'),{transform:'translate('+(66+326*time/50)+',0)',visibility:'visible'});
    for(let j=0;j<3;j++){
      attr(q('[data-svm-level="'+j+'"]'),{cy:298+j*27-13*Number(code[j])});
    }
    const detail=code==='000'||code==='111'?'零矢量':code==='100'?'矢量 1':'矢量 2';
    const span=reading(low)+'–'+reading(high)+' µs';
    const lineVoltages=['AB','BC','CA'].map((name,j)=>{
      const difference=48*(Number(code[j])-Number(code[(j+1)%3]));
      return name+' '+(difference<0?'−48':difference)+' V';
    });
    q('[data-svm-lines]').textContent='瞬时线电压　'+lineVoltages.join('　');
    q('[data-svm-status]').textContent=code+' · '+detail+'    '+span;
    q('[data-svm-read]').textContent=reading(time)+' µs';
    control.setAttribute('aria-valuetext',reading(time)+' 微秒，状态 '+code.split('').join(' ')+'，'+detail);
  }

  function spaceVectorPicture(q, values) {
    const x = 135, y = 121, radius = 96;
    const [a,b] = values.map(p => p/100);
    const joint = x + radius*a;
    const tipX = joint + radius*b*.5;
    const tipY = y - radius*b*Math.sqrt(3)/2;
    attr(q('[data-svm-first]'),{x2:joint,opacity:a>1e-9?1:0});
    attr(q('[data-svm-second]'),{x1:joint,x2:tipX,y2:tipY,opacity:b>1e-9?1:0});
    // Parallelogram of the two dwell-weighted contributions.
    const oppositeX=x+(tipX-joint);
    attr(q('[data-svm-fill]'),{d:'M135 121H'+joint+'L'+tipX+' '+tipY+'H'+oppositeX+'Z'});
    attr(q('[data-svm-component]'),{d:'M135 121L'+oppositeX+' '+tipY+'H'+tipX,opacity:Math.min(a,b)>.025?1:0});
    attr(q('[data-svm-target]'),{x2:tipX,y2:tipY});
    attr(q('[data-svm-joint]'),{cx:joint});
    attr(q('[data-svm-tip]'),{cx:tipX,cy:tipY});
    attr(q('[data-svm-projection]'),{d:'M'+tipX+' '+tipY+' V'+y,opacity:b>.035?.98:0});
    const volts=32*Math.hypot(a+b/2,b*Math.sqrt(3)/2);
    const degrees=Math.atan2(b*Math.sqrt(3)/2,a+b/2)*180/Math.PI;
    q('[data-svm-result]').textContent='平均电压 '+fmt(volts)+' V · 方向 '+fmt(degrees)+'°';
    let barX = 273;
    values.forEach((share,j) => {
      const width = 164*share/100;
      attr(q('[data-svm-share="'+j+'"]'),{x:barX,width});
      q('[data-svm-time="'+j+'"]').textContent=fmt(share*.5)+' µs';
      barX += width;
    });
    // Divide the zero time, not the full period. The two active
    // dwells and hence the period-averaged line voltages are invariant.
    const k=Number(q('[data-svm-split]').value)/100;
    const zero=values[2]/100, z=(1-k)*zero/2, left=66, span=326;
    const bands = [z,a/2,b/2,k*zero,b/2,a/2,z];
    q('[data-svm-split-read]').textContent=fmt(k*100)+'%';
    q('[data-svm-low]').textContent=reading(2*z*50)+' µs';
    q('[data-svm-high]').textContent=reading(k*zero*50)+' µs';
    q('[data-svm-split]').setAttribute('aria-valuetext',fmt(k*100)+'%，111 共 '+reading(k*zero*50)+' 微秒，000 共 '+reading(2*z*50)+' 微秒');
    scanPeriod(q,bands);
    let boundary=left;
    bands.forEach((share,j)=>{
      const width=span*share;
      attr(q('[data-svm-band="'+j+'"]'),{x:boundary,width});
      attr(q('[data-svm-state="'+j+'"]'),{x:boundary+width/2,opacity:width>=29?1:0});
      boundary+=width;
    });
    const duties=[a+b+k*zero,b+k*zero,k*zero];
    duties.forEach((d,j)=>{
      const y=298+j*27, end=left+span;
      const pulse=f=>f<1e-12?'M'+left+' '+y+'H'+end:f>1-1e-12?'M'+left+' '+(y-13)+'H'+end:
        'M'+left+' '+y+' H'+(left+span*(1-f)/2)+' V'+(y-13)+' H'+(left+span*(1+f)/2)+' V'+y+' H'+end;
      attr(q('[data-svm-ghost="'+j+'"]'),{d:pulse(d-(k-.5)*zero),visibility:k===.5?'hidden':'visible'});
      attr(q('[data-svm-gate="'+j+'"]'),{d:pulse(d)});
      q('[data-svm-duty="'+j+'"]').textContent=fmt(100*d)+'%';
    });
    const avg=duties.map((d,j)=>fmt(48*(d-duties[(j+1)%3])).replace('-','−')+' V');
    q('[data-svm-mean]').textContent='周期均值　AB '+avg[0]+'　BC '+avg[1]+'　CA '+avg[2];
  }

  function delayPicture(q, rpm, advance, bias) {
    // Keep the predictor at the time-only angle. The gap to the target
    // is the fixed term, even after reversing the speed.
    const lag=Number((bias+advance).toFixed(9));
    const predicted=angle(3*advance);
    const px0=28+159*Math.cos(predicted), py0=154-159*Math.sin(predicted);
    attr(q('[data-delay-prediction]'),{x2:px0,y2:py0,opacity:bias&&advance?1:0});
    attr(q('[data-delay-ring]'),{cx:px0,cy:py0});
    const signed=(bias>0?'+':'')+fmt(bias).replace('-','−')+'°';
    q('[data-delay-residual]').textContent='补时延后差 '+signed;
    q('[data-delay-bias-read]').textContent=signed;
    q('[data-delay-bias]').setAttribute('aria-valuetext','固定电角误差 '+signed);
    const yAt=d=>154-94*d/10;
    attr(q('[data-delay-line]'),{y1:yAt(bias-7.2),y2:yAt(bias+7.2)});
    attr(q('[data-delay-intercept]'),{y1:yAt(bias),y2:yAt(bias),opacity:bias ? .8 : 0});
    attr(q('[data-delay-pair]'),{cx:350-100*rpm/6000,cy:yAt(bias-advance),opacity:Math.abs(rpm)>=350?1:0});
    const x=28, y=154, radius=95, a=angle(3*lag), arcFlags=lag<0?' 0 0 1 ':' 0 0 0 ';
    const vx = x+159*Math.cos(a), vy = y-159*Math.sin(a);
    const arcX = x+radius*Math.cos(a), arcY = y-radius*Math.sin(a);
    attr(q('[data-delay-vector]'),{x2:vx,y2:vy,opacity:lag===0?0:1});
    attr(q('[data-delay-tip]'),{cx:vx,cy:vy});
    attr(q('[data-delay-arc]'),{d:lag===0?'':'M '+(x+radius)+' '+y+' A '+radius+' '+radius+arcFlags+arcX+' '+arcY});
    attr(q('[data-delay-wedge]'),{d:lag===0?'':'M '+x+' '+y+' H '+(x+radius)+' A '+radius+' '+radius+arcFlags+arcX+' '+arcY+' Z'});
    q('[data-delay-label]').textContent = '相差 '+fmt(lag).replace('-','−')+'°';
    const d=-10*Math.sin(angle(lag)), quad=10*Math.cos(angle(lag));
    attr(q('[data-lag-d]'),{x2:238+12*d});
    attr(q('[data-lag-q]'),{x2:238+12*quad});
    q('[data-lag-direct]').textContent=fmt(d).replace('-','−')+' A';
    q('[data-lag-quad]').textContent=fmt(quad)+' A';
    const px = 350+100*rpm/6000, py = yAt(lag);
    attr(q('[data-delay-guide]'),{x1:px,x2:px,y1:py});
    attr(q('[data-delay-level]'),{x2:px,y1:py,y2:py});
    attr(q('[data-delay-point]'),{cx:px,cy:py});
  }

  function timingPicture(q, write, margin) {
    const x = 35 + 6.5*write;
    const color = margin>2 ? '#80e2ea' : '#ffab99';
    const status = margin>2 ? '满足预留' : margin>0 ? '预留不足' : margin===0 ? '与装载同刻' : '目标已过';
    attr(q('[data-timing-write]'),{transform:'translate('+x+' 0)'});
    attr(q('[data-timing-compute]'),{x2:x});
    attr(q('[data-timing-margin]'),{x1:x,stroke:color});
    attr(q('[data-timing-remainder]'),{transform:'translate('+(93+32*margin)+' 0)',fill:color});
    attr(q('[data-timing-span]'),{x2:93+32*margin,stroke:color});
    const verdict=q('[data-timing-verdict]');
    attr(verdict,{fill:color});
    verdict.textContent=(margin>0?'+':'')+fmt(margin)+' µs · '+status;
    q('[data-timing-label]').textContent = '写入 '+fmt(write);
  }

  function spectrumModel(q) {
    const count = 400;
    const bins = [25,26,27,28,29,30];
    const phase = Array.from({length:count},(_,n) => 2*Math.PI*n/count);
    const window = phase.map(p => .5-.5*Math.cos(p));
    const bases = bins.map(k => ({real:phase.map(p=>Math.cos(k*p)),imag:phase.map(p=>Math.sin(k*p))}));
    const x = hz => 70+(hz-25)*68;
    return frequency => {
      const samples = phase.map(p => 2*Math.sin(p*frequency));
      const weighted = samples.map((sample,i) => sample*window[i]);
      const amplitude = bases.map(({real,imag}) => {
        let sumReal=0, sumImag=0;
        for (let n=0;n<count;n++) {
          sumReal += weighted[n]*real[n];
          sumImag += weighted[n]*imag[n];
        }
        return 4*Math.hypot(sumReal,sumImag)/count;
      });
      const peak = amplitude.reduce((j,v,i)=>v>amplitude[j]?i:j,0);
      attr(q('[data-spectrum-wave]'),{points:samples.slice(0,50).map((v,i)=>(63+355*i/49).toFixed(2)+','+(70-15*v).toFixed(2)).join(' ')});
      attr(q('[data-spectrum-frequency]'),{x1:x(frequency),x2:x(frequency)});
      attr(q('[data-spectrum-input]'),{transform:'translate('+x(frequency)+' 173)'});
      bins.forEach((k,j) => {
        const y=257-42*amplitude[j], color=j===peak?'#d2a9f3':'#82ddeb';
        attr(q('[data-spectrum-stem="'+k+'"]'),{y2:y,stroke:color});
        attr(q('[data-spectrum-dot="'+k+'"]'),{cy:y,fill:color});
      });
      q('[data-spectrum-bin]').textContent='最高谱线 '+bins[peak]+' Hz · '+amplitude[peak].toFixed(3);
      attr(q('[data-spectrum-drop]'),{d:'M'+x(frequency)+' 173V'+(257-42*amplitude[peak])+'H'+x(bins[peak])});
      const note = Number.isInteger(frequency)
        ? '输入与一个频点重合，校正后该格读数接近真实幅值 2。'
        : '输入幅值仍为 2。峰附近能量分散，最高格仍落在整数 Hz，读数低于真实幅值。';
      return {values:[frequency,bins[peak],amplitude[peak]],note};
    };
  }

  function trackPicture(card, value, max, values) {
    const x = 84+334*value/max;
    attr(card.querySelector('[data-track-cursor]'),{x1:x,x2:x});
    attr(card.querySelector('[data-track-pointer]'),{transform:'translate('+x+' 245)'});
    // Axis-specific derivative in screen units, without estimating a slope from sampled dots.
    const current=max===2, y=(current?128:245)-70*(current?values[0]/10:values[3]/.2);
    const slope=current ? 2*Math.PI*.4*values[1] : values[2];
    const gradient=-slope*70*max/(334*(current?10:.2));
    const half=46/Math.hypot(1,gradient);
    attr(card.querySelector('[data-slope]'),{d:'M'+(x-half)+' '+(y-gradient*half)+'L'+(x+half)+' '+(y+gradient*half)});
    card.querySelector('[data-slope-value]').textContent=current?'斜率 '+slope.toFixed(2)+' A/ms':'斜率 '+slope.toFixed(3);
    const accumulated = card.querySelector('[data-track-area]');
    if (accumulated) attr(accumulated,{width:x-84});
    for (const dot of card.querySelectorAll('[data-track-dot]')) {
      const {trackDot,trackZero,trackScale}=dot.dataset;
      attr(dot,{cx:x,cy:Number(trackZero)-Number(trackScale)*values[trackDot]});
    }
  }

  // Each live demonstration has one physical input. Its picture and readouts use the
  // same mathematical state, including values between the examples in the appendix.
  function sampledTrace(hz,readNote) {
    return (card,q,data)=>{
      const line=q('[data-replay-line]'), dots=Array.from(card.querySelectorAll('[data-replay-dot]'));
      const gaps=Array.from(card.querySelectorAll('[data-replay-gap]'));
      const start=+line.dataset.start, end=+line.dataset.end;
      const origin=Math.round(data.frames[0].position*hz);
      let lastIndex=-1;
      return seconds=>{
        const index=Math.round(seconds*hz)-origin;
        const row=data.replay[index];
        if (index!==lastIndex) {
          const cx=start+(end-start)*index/(data.replay.length-1);
          attr(line,{x1:cx,x2:cx});
          for(const dot of dots){
            attr(dot,{cx,cy:+dot.dataset.shift-dot.dataset.scale*row[+dot.dataset.replayDot]});
          }
          for(const gap of gaps){
            const i=Number(gap.dataset.replayGap);
            const {shift,scale}=dots[i].dataset;
            attr(gap,{x1:cx,x2:cx,y1:Number(shift)-scale*row[i],y2:Number(shift)-scale*row[i+1]});
          }
          lastIndex=index;
        }
        return {values:row.slice(0,data.series.length),note:readNote(seconds,row)};
      };
    };
  }

  const live = {
    filter:{
      min:0,max:500,step:10,start:10,title:ms=>ms+' ms',
      pauses:[[20,500],[50,840],[70,460],[80,1100],[100,700],[240,1040],[250,1320]],
      landmarks:[0,10,20,30,40,50,70,80,100,240,250,500],
      draw:(_,q)=>{
        const path=q('[data-lp-steps]'), cursor=q('[data-lp-probe]');
        const point=q('[data-lp-probe] circle'), gap=q('[data-lp-gap]');
        const before=q('[data-lp-before]'), change=q('[data-lp-add]'), part=q('[data-lp-part]');
        const x=k=>57+7.8*k, y=k=>45+158*(10/11)**k;
        const steps=['57,203'];
        for(let k=1;k<=50;k++)steps.push(steps[k-1]+' '+x(k)+','+y(k-1)+' '+x(k)+','+y(k));
        return ms=>{
          const k=ms/10, residual=(10/11)**k, old=k?(10/11)**(k-1):1;
          attr(path,{points:steps[k]});
          attr(cursor,{transform:'translate('+x(k)+' 0)'});
          attr(point,{cy:y(k)});
          attr(gap,{y2:y(k)});
          attr(part,{fill:k?'#d2a9f3':'#9be3ab'});
          before.textContent=(k?'更新前还差 ':'初始差值 ')+reading(old);
          change.textContent=k?'本次补上 '+reading(old/11):'尚未更新';
          const note=k===0?'输入刚跳到 1，输出还保持在 0。到 10 ms 才执行第一次更新。':
            k<8?'七次更新后输出仍略低于一半。把游标再向右移一格，看紫色阶梯从哪里越过 50% 线。':
            k===8?'第 8 次更新，输出由 0.4868 升至 0.5335，第一次超过一半。':
            k===10?'已经过一个时间常数。这里每隔 10 ms 按后向欧拉法更新，输出约为 0.6145，略低于连续系统的 0.6321。':
            k<24?'每次都消除剩余差值的 1/11。绿线越短，下一次输出上升的幅度就越小。':
            k===24?'第 24 次更新，输出约为 0.8985，距离 90% 还差约 0.0015。下一次更新能越过这条线吗？':
            k===25?'第 25 次更新，剩余误差首次小于 0.1。输出达到 0.9077，从阶跃开始共用了 250 ms。':
            k===50?'经过五个时间常数，输出约为 0.9915。误差仍约为 0.0085，在这个纵轴比例下已经很难从图上分辨。':
            '输出已越过 90%。阶梯看起来越来越平，因为每次只能补上更新前剩余差值的 1/11。';
          return {values:[ms,1,1-residual,residual],note};
        };
      }
    },
    'thermal-duty':{
      min:1,max:10,step:1,start:1,title:k=>'第 '+k+' 周期',
      draw:(card,q,data)=>{
        const layers=[...card.querySelectorAll('[data-scene-step]')], control=q('[data-cycle-seconds]');
        const {run_s:run,pause_s:rest,tau_s:tau,steady_running_rise_k:ss}=data.model;
        const period=run+rest;
        control.max=period;
        let selected=0;
        return cycle=>{
          if(selected!==cycle){
            layers.forEach((g,j)=>{
              g.classList.toggle('is-active',j+1===cycle);
              g.setAttribute('aria-hidden',String(j+1!==cycle));
            });
            selected=cycle;
          }
          const initial=data.cycleStarts[cycle-1];
          const heating=t=>ss+(initial-ss)*Math.exp(-t/tau);
          const peak=heating(run), cooldown=t=>peak*Math.exp(-(t-run)/tau);
          const time=Number(control.value), temp=time<=run?heating(time):cooldown(time);
          const x=58+363*((cycle-1)+time/period)/layers.length;
          const zoom=58+363*time/period;
          attr(q('[data-cycle-dot]'),{cx:x,cy:151-3.7*temp});
          attr(q('[data-cycle-zoom]'),{cx:zoom,cy:314-3.6*temp});
          attr(q('[data-cycle-stem]'),{d:'M'+x+' 35V151 M'+zoom+' 210V314'});
          const phase=time===run?'切换':time<run?'运行':'冷却';
          q('[data-cycle-temp]').textContent=phase+' · 温升 '+temp.toFixed(2)+' K';
          q('[data-cycle-read]').textContent=fmt(time)+' s';
          control.setAttribute('aria-valuetext',fmt(time)+' 秒，'+phase+'，温升 '+temp.toFixed(2)+' K');
          attr(q('[data-cycle-marker]'),{visibility:'visible'});
          const values=[initial,peak,cooldown(period)].map(v=>Number(v.toFixed(2)));
          const note='这一轮从 '+values[0]+' K 开始。运行 30 s 后升到 '+values[1]+' K，再冷却到 '+values[2]+' K。';
          return {values,note};
        };
      }
    },
    pi:{
      pauses:[[1.499,950],[1.5,1500],[1.6,950],[1.87,850],[1.871,1450],[2,600]],
      min:1.4,max:3,step:.001,start:1.4,title:t=>t.toFixed(3)+' s · 给定 '+(t<1.5?'1':'0'),
      draw:sampledTrace(1000,(t,[yp,ya,ip,ia,up,ua])=>{
        const action=t<1.5?'反馈接近，但积分在分离。':up>=.6?'给定已归零，普通组仍被积分推在正限幅上。':'普通组已退出正限幅，反馈开始下降。';
        return action+'此拍输出为普通组 '+reading(up)+'、回算组 '+reading(ua)+'。';
      })
    },
    dob:{
      pauses:[[3,1100],[3.01,1100],[3.1,850],[3.5,650],[3.58,800],[3.59,1350]],
      min:2.9,max:8.99,step:.01,start:2.9,title:t=>t.toFixed(2)+' s',
      draw:sampledTrace(100,(t,[base,compensated,estimate])=>{
        if(t<3)return '负载未变化，补偿量接近零。';
        if(t===3)return '本拍负载刚改变，测得的反馈仍是上一个采样间隔的结果。下一拍才会看到扰动的影响。';
        return '真实扰动为 −0.8 /s，估计还相差 '+reading(Math.abs(-.8-estimate))+' /s。'+
          (t<3.25?'滤波器逐拍吸收残差，补偿尚未完全建立。':'再看上图两组反馈的恢复程度。');
      })
    },
    regeneration:{
      pauses:[[.36,900],[.75,1100]],
      min:0,max:1,step:.001,start:0,title:e=>'电容吸收 '+e.toFixed(3)+' J',
      draw:(_,q)=>e=>{
        const speed=100*Math.sqrt(1-e),u=Math.sqrt(48**2+1000*e);
        const x=72+348*e,y=270-10.4*(u-48);
        attr(q('[data-regen-dot]'),{cx:x,cy:y});
        attr(q('[data-regen-guide]'),{d:'M72 '+y+' H'+x+' V270'});
        for(const key of ['clip','energy'])attr(q('[data-regen-'+key+']'),{width:348*e});
        q('[data-regen-speed]').textContent='终速 '+fmt(speed)+' rad/s';
        q('[data-regen-gain]').textContent='进入电容 '+e.toFixed(3)+' J';
        q('[data-regen-rest]').textContent='轴上剩余 '+(1-e).toFixed(3)+' J';
        q('[data-regen-volts]').textContent=u.toFixed(3)+' V';
        const note=e<.75?'转速仍高于初始值的一半，剩余动能超过四分之一。':
          e===.75?'转速正好减半，轴上动能只剩四分之一。':'转速降到初始值的一半以下，剩余动能已不足四分之一。';
        return {values:[speed,e,Number(u.toFixed(3))],note};
      }
    },
    sensorless:{
      pauses:[[.05,850],[.099,950],[.1,1200],[.5,720]],
      min:0,max:1,step:.001,start:0,title:emf=>'反电动势 '+emf.toFixed(3)+' V',
      draw:(card,q)=>{
        const plots=[...card.querySelectorAll('[data-emf-vector]')];
        return emf=>{
          const valid=+(emf>=.1);
          for(const plot of plots) {
            const [alpha,beta,vector,arrow,dot]=plot.children;
            const x=+plot.dataset.cx, reach=Math.min(1,plot.dataset.emfVector==='1'?.12:1,emf)*plot.dataset.scale;
            const u=x-reach*.5, v=135-reach*Math.sqrt(3)/2;
            attr(alpha,{x1:x,x2:u,y1:v,y2:v});
            attr(beta,{x1:u,x2:u,y1:135,y2:v});
            attr(vector,{x2:u,y2:v});
            attr(arrow,{transform:'translate('+u+' '+v+') rotate(-30)',visibility:reach>=12?'visible':'hidden'});
            attr(dot,{cx:u,cy:v,visibility:reach>=12?'hidden':'visible'});
          }
          // Rotate to the true EMF direction. Both sides share a scale so the angle is exact.
          const scale=76/Math.hypot(emf,.01);
          const dx=emf*scale,dy=-.01*scale;
          attr(q('[data-emf-parallel]'),{x2:293+dx});
          attr(q('[data-emf-normal]'),{x1:293+dx,x2:293+dx,y2:343+dy});
          attr(q('[data-emf-result]'),{x2:293+dx,y2:343+dy,opacity:emf?1:0});
          attr(q('[data-emf-wedge]'),{d:emf?'M293 343h55A55 55 0 0 0 '+(293+dx*55/76)+' '+(343+dy*55/76)+'Z':''});
          q('[data-emf-angle]').textContent=emf?'方向偏差 '+(Math.atan2(.01,emf)*180/Math.PI).toFixed(2)+'°':'零幅值，方向未定义';
          const status=q('[data-emf-valid]');
          status.textContent=valid?'幅值门槛通过':'幅值不足';
          attr(status,{fill:valid?'#9be3ab':'#ffda9f'});
          q('[data-emf-zoom]').textContent=emf>.12?'已超出右图范围':'阈值差 '+reading(emf-.1)+' V';
          const note=valid?'紫色矢量达到幅值门槛。判断位置是否可信还要考虑电压误差。':'矢量端点仍在阈值圆内。即使分量之比不变，电压误差对角度的影响也会随幅值降低而增大。';
          return {values:[-.5*emf,emf*Math.sqrt(3)/2,emf,valid],note};
        };
      }
    },
    'fixed-point': {
      pauses:[[-20,920],[15,720],[19.99,620],[20,1140]],
      min:-22,max:22,step:.01,start:-22,title:amps=>'输入 '+fmt(amps)+' A',
      draw:(_,q) => amps => {
        const scaled=amps*32768/20;
        const wide=Math.sign(scaled)*Math.round(Math.abs(scaled));
        const saturated=Math.min(32767,Math.max(-32768,wide));
        const wrapped=((wide+32768)%65536+65536)%65536-32768;
        const values=[amps,20*saturated/32768,20*wrapped/32768];
        [wide,saturated,wrapped].forEach((code,j)=>{
          q('[data-q15-code="'+j+'"]').textContent=String(code);
          if(j>0){
            const low=code&0xffff, bits=low.toString(2).padStart(16,'0');
            q('[data-q15-sign="'+j+'"]').textContent=bits[0];
            q('[data-q15-bits="'+j+'"]').textContent=bits.slice(1);
            q('[data-q15-hex="'+j+'"]').textContent='0x'+low.toString(16).toUpperCase().padStart(4,'0');
          }
          attr(q('[data-q15-dot="'+j+'"]'),{cx:274+7.45*values[j]});
        });
        const coord=value=>(274+7.45*value).toFixed(3);
        const rawX=coord(amps), satX=coord(values[1]), wrapX=coord(values[2]);
        attr(q('[data-q15-sat]'),{d:'M'+rawX+' 37L'+satX+' 74'});
        attr(q('[data-q15-wrap]'),{d:wide===saturated ? 'M'+satX+' 86V122':
          'M'+rawX+' 37V104H'+wrapX+'V122'});
        const note=wide===saturated ? '宽码仍在有符号 16 位范围内，两种结果重合。'
          : '宽码已经超出有符号 16 位范围。饱和运算停在最近的端码，直接截位则从另一端绕回。';
        return {values,note};
      }
    },
    mpc: {
      pauses:[[.1,600],[.184,1080],[.5,570]],
      min:.01,max:1,step:.001,start:.01,title:rho=>'输入权重 ρ = '+rho.toFixed(3),
      draw:(_,q) => rho => {
        const cost=u=>10*(.04*u-.5)**2+rho*u*u;
        const unconstrained=.2/(.016+rho), u=Math.min(1,unconstrained);
        const x=input=>245+172*input, y=score=>137-45*(score-2);
        const curve=Array.from({length:81},(_,i)=>{
          const candidate=-1+i/40;
          return x(candidate).toFixed(2)+','+y(cost(candidate)).toFixed(2);
        });
        attr(q('[data-mpc-cost]'),{points:curve.join(' ')});
        attr(q('[data-mpc-choice]'),{cx:x(u),cy:y(cost(u))});
        attr(q('[data-mpc-floor]'),{x1:x(u),x2:x(u),y2:y(cost(u))});
        q('[data-mpc-desired]').textContent='无限幅时 u = '+unconstrained.toFixed(3);
        const operatingX=73+344*(rho-.01)/.99;
        attr(q('[data-mpc-operating]'),{cx:operatingX,cy:281-66*u});
        attr(q('[data-mpc-guide]'),{x1:operatingX,x2:operatingX});
        const note=rho<.184 ? '不加限制时，最低点在 +1 右侧。允许区间内最合算的动作只能取右端点。'
          : rho===.184 ? '此刻抛物线的顶点恰在 +1。再增加一点动作权重，最低点就会退回允许区间内部。'
          : '金点已经离开右边界。动作变小后，下一拍更靠近当前状态，离目标留下的偏差也更大。';
        return {values:[u,.04*u,.5-.04*u],note};
      }
    },
    'hw-dc-link': {
      pauses:[[.721,1400]],
      min:0,max:1.296,step:.001,start:0,title:energy=>'净回馈 '+energy.toFixed(3)+' J',
      draw:(_,q) => energy => {
        const voltage=Math.sqrt(48*48+2*energy/.002);
        const margin=55-voltage, x=66+273*energy;
        attr(q('[data-cap-cursor]'),{x1:x,x2:x});
        attr(q('[data-cap-voltage]'),{cx:x,cy:170-9*(voltage-48)});
        attr(q('[data-cap-returned]'),{width:98*energy});
        attr(q('[data-cap-excess]'),{width:98*Math.max(0,energy-.721)});
        const balance=q('[data-cap-reserve]');
        balance.textContent=(energy>.721?'超出 ':'剩余 ')+Math.abs(.721-energy).toFixed(3)+' J';
        attr(balance,{fill:energy>.721?'#ffafa0':'#82ddeb'});
        const note=Math.abs(margin)<1e-8 ? '净回馈量恰为 0.721 J，末压正好 55 V，电压余量为 0 V。'
          : margin>0 ? '新回馈的能量叠在初始储能上。青色条还没碰到紫线，金点也仍在 55 V 之下。'
          : '储能已经越过 55 V 所对应的界线。在相同电容上，末压随总储能的平方根上升。';
        return {values:[energy,voltage,margin],note};
      }
    },
    'current-sensing': {
      pauses:[[2048,730],[2053,850],[2058,1120]],
      min:1858,max:2258,step:1,start:1858,title:code=>'原码 '+code,
      draw:(_,q) => code => {
        const amperesPerCode=3.3/4096/.02;
        const corrected=(code-2058)*amperesPerCode, biased=(code-2048)*amperesPerCode;
        const x=52+.47*(code-1858);
        const nearZero=code>=2046&&code<=2060;
        attr(q('[data-adc-magnifier]'),{opacity:nearZero?1:0,transform:'translate('+(292+11*(Math.min(2060,Math.max(2046,code))-2046))+' 0)'});
        attr(q('[data-zoom-true]'),{cy:101-106*corrected});
        attr(q('[data-zoom-biased]'),{cy:101-106*biased});
        attr(q('[data-adc-guide]'),{x1:x,x2:x});
        attr(q('[data-adc-correct]'),{cx:x,cy:101-6.2*corrected});
        attr(q('[data-adc-biased]'),{cx:x,cy:101-6.2*biased});
        // In states 100 and 110 the DC shunt measures ia and -ic respectively.
        const ic=-(1958-2058)*amperesPerCode, ib=-corrected-ic;
        const amps=a=>(Math.abs(a)<.005?'0.00':(a>0?'+':'')+a.toFixed(2))+' A';
        Object.entries({a:corrected,b:ib,c:ic}).forEach(([phase,a])=>{
          attr(q('[data-reconstructed-bar="'+phase+'"]'),{x2:255+7*a});
          q('[data-reconstructed-value="'+phase+'"]').textContent=amps(a);
        });
        q('[data-reconstructed-dq]').textContent='d '+amps(corrected)+'　q '+amps((corrected+2*ib)/Math.sqrt(3));
        q('[data-adc-zero]').textContent=code===2058?'实际零点':code===2048?'旧零点':
          code>2048&&code<2058?'两者异号':code<2048?'两者均负':'两者均正';
        const note=code>=2048 && code<2058 ? '原码还没有到真实零点，金色读数却已到零或转为正值。两条线的过零位置相差 10 码。'
          : '原码每走一步，A 相变化约 0.0403 A。C 相取自固定的第二个样本，B 相须向相反方向变化，三相之和才仍为零。';
        return {values:[corrected,biased,corrected],note};
      }
    },
    thermal: {
      pauses:[[199,670],[200,1210],[300,650]],
      min:0,max:400,step:1,start:0,title:t=>'经过 '+t+' s',
      draw:(_,q) => t => {
        const heating=t<200;
        const rise=heating ? 40*(-Math.expm1(-t/200)) : 40*(1-Math.exp(-1))*Math.exp(-(t-200)/200);
        const loss=heating?20:0, outgoing=rise/2;
        const x=64+.886*t;
        attr(q('[data-heat-cursor]'),{x1:x,x2:x});
        attr(q('[data-heat-loss]'),{cx:x,cy:86-1.65*loss});
        attr(q('[data-heat-sink]'),{cx:x,cy:86-1.65*outgoing});
        attr(q('[data-heat-temp]'),{cx:x,cy:243-4.32*rise});
        q('[data-heat-flow]').textContent='散热 '+fmt(outgoing)+' W';
        const speed=(loss-outgoing)/100;
        attr(q('[data-heat-balance]'),{x1:x,x2:x,y1:86-1.65*loss,y2:86-1.65*outgoing,stroke:heating?'#ffc986':'#82ddeb'});
        q('[data-heat-slope]').textContent='斜率 '+(speed>0?'+':'')+speed.toFixed(3).replace('-','−')+' K/s';
        attr(q('[data-heat-slope]'),{fill:heating?'#ffc986':'#82ddeb'});
        const note=heating ? '金点高于青点，多出的热量留在节点内。温度升得越高，向环境散出的功率就越大。'
          : '金点已经降到零，青点仍高于零。节点正在放出先前存下的热量，散热功率也随温差缩小。';
        return {values:[t,loss,Number((25+rise).toFixed(2))],note};
      }
    },
    foc: {
      min:-7.2,max:7.2,step:.1,start:0,title:v=>'Δθ = '+fmt(v)+'°',
      draw:(_,q) => v => {
        const result=parkPicture(q,v);
        const note=v===0 ? '两套坐标轴重合，10 A 电流只落在 q 轴。'
          : '金色箭头保持 10 A。计算轴'+(v<0?'落后，粉色 d 轴投影为负。':'超前，粉色 d 轴投影为正。');
        return {values:result,note};
      }
    },
    svpwm: {
      min:0,max:60,step:1,start:0,title:v=>'第一扇区 θ = '+fmt(v)+'°',
      draw:(_,q) => v => {
        const first = 75*Math.sin(angle(60-v)), second =75*Math.sin(angle(v));
        const values=[first,second,100-first-second];
        spaceVectorPicture(q,values);
        const note = v===30 ? '两支有效矢量各占 18.75 µs。A 包含两个有效状态与中间的 111，B 只包含 110 和 111，C 只包含 111。'
          : '色带显示 000、100、110、111 的先后。每个状态的三位数由上到下对应 A、B、C，在波形上累加接高的时间就得到各相占空比。';
        return {values,note};
      }
    },
    'encoder-resolver': {
      min:0,max:1023,step:1,start:0,title:k=>'计数 '+k,
      draw:(_,q)=>{
        let previous=null;
        return k=>{
          const mech=360*k/1024,elec=(3*mech+15)%360,x=62+380*k/1023;
          attr(q('[data-enc-guide]'),{x1:x,x2:x});
          for(const [key,cx,degrees] of [['mech',126,mech],['elec',354,elec]]){
            const a=angle(degrees);
            attr(q('[data-enc-needle="'+key+'"]'),{transform:'rotate('+(-degrees)+' '+cx+' 106)'});
            attr(q('[data-enc-sector="'+key+'"]'),{d:degrees===0?'M'+cx+' 106':
              'M'+cx+' 106h54A54 54 0 '+(degrees>180?1:0)+' 0 '+(cx+54*Math.cos(a))+' '+(106-54*Math.sin(a))+'Z'});
            q('[data-enc-reading="'+key+'"]').textContent=reading(degrees)+'°';
            attr(q('[data-enc-point="'+key+'"]'),{cx:x,cy:297-76*degrees/360});
          }
          const raw=k-previous;
          const step=previous!==null && (Math.abs(raw)===1||Math.abs(raw)===1023);
          const delta=raw===-1023?1:raw===1023?-1:raw;
          // A scrub across distant codes has no measured trajectory. Only show a
          // signed displacement at adjacent codes, including either wrap direction.
          const normal='从零码起算　机械角 +'+reading(mech)+'°　电角度 +'+reading(3*mech)+'°';
          const edge= k===0?'零位　机械角 0°　电角度 15°':
                      k===1023?'下一步正转过零　1023 → 0　角位移 +0.3516°':normal;
          const signed=n=>(n>0?'+':'−')+(Number.isInteger(n)?Math.abs(n):reading(Math.abs(n)));
          q('[data-enc-difference]').textContent=!step?edge:
            (delta>0?'正转':'反转')+(Math.abs(raw)>1?'过零':'一步')+'　'+previous+' → '+k+
            (Math.abs(raw)>1?'　原始差 '+signed(raw)+'，折回后为 '+signed(delta)+' 码':
              '　机械角 '+signed(delta*360/1024)+'°，电角度 '+signed(delta*1080/1024)+'°');
          q('[data-enc-difference]').dataset.single=q('[data-enc-difference]').textContent;
          previous=k;
          const note='转轴每前进 1 码，机械角增加约 0.3516°，电角度增加约 1.0547°。表盘上的角度回到零点时，实际转向没有改变。';
          return {values:[k,mech,elec],note};
        };
      }
    },
    'angle-delay': {
      pauses:[[-3000,750],[0,690],[1000,480],[3000,750]],
      min:-6000,max:6000,step:50,start:0,title:v=>fmt(v).replace('-','−')+' rpm',
      draw:(_,q) => v => {
        const advance=360*4*(v/60)*50e-6;
        const bias=Number(q('[data-delay-bias]').value);
        const lag=Number((advance+bias).toFixed(9));
        delayPicture(q,v,advance,bias);
        const signed=x=>(x>0?'+':'')+fmt(x).replace('-','−')+'°';
        const note = bias ? v===0?'零速时，50 µs 内转子没有移动。此时量出的 '+signed(bias)+' 全部来自固定角差。':
          '同速正反转时，角差分别为 '+signed(bias+Math.abs(advance))+' 和 '+signed(bias-Math.abs(advance))+
          '。均值 '+signed(bias)+' 是固定项，半差 '+signed(Math.abs(advance))+' 是正转时的延迟项。':
          v<0 ? '反转时目标角沿负方向移动。旧角相对目标角超前，10 A 的正交轴电流在计算 d 轴上投下正分量。' :
          '正转时目标角沿正方向移动。旧角相对目标角滞后，计算 d 轴上出现负分量。转速越高，这一分量的绝对值越大。';
        return {values:[v,lag,advance],note};
      }
    },
    timing: {
      pauses:[[45,540],[48,1020],[50,1140],[50.1,740]],
      min:40,max:51,step:.1,start:40,title:v=>'写入完成 t = '+fmt(v)+' μs',
      draw:(_,q) => v => {
        const margin=50-v;
        timingPicture(q,v,margin);
        let note = '余量大于 2 µs，满足本例的严格余量判据。';
        if(v===50) note='写入与目标装载标记重合。仅凭时间标记，无法判定这次装载读到了哪一个比较值。';
        else if(v>50) note='写入出现在目标装载之后，已错过这次装载。';
        else if(margin<=2) note='还未到目标装载，余量已不满足判据。是否实际装载，要看到对应的更新事件。';
        return {values:[v-27,margin,Number(margin>2)],note};
      }
    },
    spectrum: {
      pauses:[[27.5,1480]],
      min:27,max:28,step:.01,start:27,title:v=>'输入 '+fmt(v)+' Hz',
      draw:(_,q) => spectrumModel(q)
    },
    'current-loop': {
      min:0,max:2,step:.01,start:0,title:v=>'阶跃后 '+fmt(v)+' ms',
      draw:card => v => {
        const rate=2*Math.PI*400;
        const error=10*Math.exp(-rate*v/1000);
        const feedback=10-error;
        const voltage=.0012*rate*error+.12*feedback;
        const values=[feedback,error,voltage];
        trackPicture(card,v,2,values);
        const resistive=.12*feedback;
        card.querySelector('[data-rl-ri]').textContent='电阻 '+resistive.toFixed(2)+' V';
        card.querySelector('[data-rl-ldi]').textContent='电感 '+(voltage-resistive).toFixed(2)+' V';
        attr(card.querySelector('[data-rl-share]'),{width:424*resistive/voltage});
        return {values,note:'随着电流接近 10 A，用来改变电流的电压逐步减小，所需电压趋向 1.2 V 的电阻压降。'};
      }
    },
    experiment: {
      pauses:[[.03,620],[.2,850],[.4,690],[.47,780]],
      min:0,max:1,step:.01,start:0,title:v=>'阶跃后 '+fmt(v)+' s',
      draw:card => v => {
        const error=Math.exp(-v/.2);
        const feedback=1-error;
        const values=[v,feedback,error,.2*feedback];
        trackPicture(card,v,1,values);
        attr(card.querySelector('[data-iae-share]'),{width:424*feedback});
        card.querySelector('[data-iae-now]').textContent='已累积 '+values[3].toFixed(4)+' s';
        card.querySelector('[data-iae-tail]').textContent='预计剩余 '+(.2*error).toFixed(4)+' s';
        for (const pct of [10,90]) {
          attr(card.querySelector('[data-rise-'+pct+']'),{fill:feedback>=pct/100?'#ffc986':'#162a37'});
        }
        const threshold=feedback<.1?'尚未达到 10%。':feedback<.9?'已过 10%，还没有到 90%。':'已过 90%，可以量出完整的上升时间。';
        return {values,note:threshold+'紫色误差曲线越接近零，同样长的一段时间里，新增的误差面积越小。'};
      }
    }
  };

  function rotorPicture(q,frame,ms) {
    const [fieldRpm,shaftRpm]=frame.values;
    const fieldTurns=fieldRpm*ms/60000, shaftTurns=shaftRpm*ms/60000;
    const fieldAngle=360*fieldTurns, shaftAngle=360*shaftTurns;
    const electricalAngle=2*fieldAngle;
    let x=120,y=108;
    const samples=[0,120,240].map((axis,i)=>{
      const current=Math.cos(angle(electricalAngle-axis));
      const x2=x+39*current*Math.cos(angle(axis)), y2=y-39*current*Math.sin(angle(axis));
      for(const sign of [-1,1]){
        attr(q('[data-field-pole="'+i+'-'+sign+'"]'),{opacity:.12+.88*Math.max(0,current*sign)});
      }
      attr(q('[data-field-part="'+i+'"]'),{x1:x,y1:y,x2,y2});
      attr(q('[data-field-end="'+i+'"]'),{cx:x2,cy:y2});
      x=x2;y=y2;
      return Math.abs(current)<.005?'0.00':(current>0?'+':'−')+Math.abs(current).toFixed(2);
    });
    attr(q('[data-field-result]'),{transform:'rotate('+(-electricalAngle)+' 120 108)'});
    const az=angle(electricalAngle);
    // Trace the tip over the last 1/6 electrical cycle. Angles are mechanical on the right.
    const tail=angle(Math.max(electricalAngle-60,0));
    const onOrbit=t=>(120+58.5*Math.cos(t))+' '+(108-58.5*Math.sin(t));
    attr(q('[data-field-arc]'),{d:'M'+onOrbit(tail)+'A58.5 58.5 0 0 0 '+onOrbit(az)});
    attr(q('[data-slip-poles]'),{transform:'rotate('+(-fieldAngle)+' 237 99)'});
    q('[data-field-currents]').textContent=samples.join(' / ');
    const tip=a=>(237+62*Math.cos(angle(a))).toFixed(3)+' '+(99-62*Math.sin(angle(a))).toFixed(3);
    attr(q('[data-slip-field]'),{transform:'rotate('+(-fieldAngle)+' 237 99)'});
    attr(q('[data-slip-shaft]'),{transform:'rotate('+(-shaftAngle)+' 237 99)'});
    const wedge=fieldAngle>shaftAngle ? 'M237 99L'+tip(shaftAngle)+'A62 62 0 0 0 '+tip(fieldAngle)+'Z' : '';
    attr(q('[data-slip-sector]'),{d:wedge});
    attr(q('[data-slip-advance]'),{d:wedge ? 'M'+tip(shaftAngle)+'A62 62 0 0 0 '+tip(fieldAngle) : ''});
    attr(q('[data-slip-hub]'),{transform:'rotate('+(-shaftAngle)+' 237 99)'});
    // Both trails span the same interval as the one-sixth electrical arc.
    const dt=Math.min(ms,5000/fieldRpm);
    function trail(radius,theta,speed){
      const point=a=>(237+radius*Math.cos(angle(a)))+' '+(99-radius*Math.sin(angle(a)));
      return dt>0?'M'+point(theta-6*speed*dt/1000)+'A'+radius+' '+radius+' 0 0 0 '+point(theta):'';
    }
    attr(q('[data-field-trail]'),{d:trail(71.5,fieldAngle,fieldRpm)});
    attr(q('[data-shaft-trail]'),{d:trail(43,shaftAngle,shaftRpm)});
    attr(q('[data-slip-field-turns]'),{width:216*fieldTurns/6.25});
    attr(q('[data-slip-shaft-turns]'),{width:216*shaftTurns/6.25});
    q('[data-slip-field-count]').textContent=reading(fieldTurns)+' 圈';
    q('[data-slip-shaft-count]').textContent=reading(shaftTurns)+' 圈';
    q('[data-slip-speed]').textContent='转轴 '+shaftRpm+' rpm';
    q('[data-slip-time]').textContent=fmt(ms)+' ms';
    q('[data-slip-gap]').textContent='机械角差 '+fmt(fieldAngle-shaftAngle)+'°';
    const slipAngle=2*(fieldAngle-shaftAngle);
    const sx=405+32*Math.cos(angle(slipAngle)), sy=306-32*Math.sin(angle(slipAngle));
    attr(q('[data-slip-electric-arc]'),{d:slipAngle>0?'M405 306H437A32 32 0 0 0 '+sx+' '+sy+'Z':''});
    attr(q('[data-slip-electric-needle]'),{transform:'rotate('+(-slipAngle)+' 405 306)'});
    q('[data-slip-electric]').textContent=fmt(slipAngle)+'°';
  }

  // Move the active board instead of recreating it. This preserves live controls,
  // exact readings, the current mode and the event handlers on a chart.
  function createStage(article,card,lab,{play,pause,step,sync,rate}){
    const title=article.querySelector('h2').lastChild.textContent.trim();
    const enlarge=document.createElement('button'),dialog=document.createElement('dialog');
    enlarge.className=lab?'open-lab':'open-studio';enlarge.type='button';enlarge.setAttribute('aria-haspopup','dialog');
    enlarge.innerHTML='<svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5"/></svg>放大演示';
    article.querySelector('h2').after(enlarge);
    dialog.className=lab?'lab-studio':'lesson-studio';
    const titleId=lab?card.id+'-title':'studio-title';
    dialog.setAttribute('aria-labelledby',titleId);
    dialog.innerHTML='<div class="studio-bar"><strong id="'+titleId+'" tabindex="-1"></strong>'+
      '<div class="'+(lab?'lab-step':'studio-jump')+'" role="group" aria-label="切换工况">'+
      '<button type="button" aria-label="上一工况" title="上一工况（←）">←</button><span></span>'+
      '<button type="button" aria-label="下一工况" title="下一工况（→）">→</button></div>'+
      '<select aria-label="演示播放速度" title="只改变回放速度，保留物理时间与读数">'+
      '<option value=".5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option></select>'+
      '<button class="studio-close" type="button" title="返回正文（Esc）">返回正文 <span aria-hidden="true">×</span></button></div>';
    const heading=dialog.querySelector('strong');
    heading.textContent=title;
    const [previous,next,close]=dialog.querySelectorAll('button'),counter=dialog.querySelector('.studio-jump span,.lab-step span');
    const speed=dialog.querySelector('select');
    if(lab){
      speed.setAttribute('aria-label','实验播放速度');
      for(const [button,label] of [[previous,'上一组'],[next,'下一组']]){
        button.setAttribute('aria-label',label);
        button.title=label+(button===previous?'（←）':'（→）');
      }
    }
    const parking=document.createElement('div');
    parking.hidden=true;parking.setAttribute('aria-hidden','true');
    card.before(parking);article.append(dialog);
    previous.addEventListener('click',()=>step(-1));
    next.addEventListener('click',()=>step(1));
    speed.addEventListener('change',()=>rate(Number(speed.value)));
    enlarge.addEventListener('click',()=>{
      if(dialog.open)return;
      const box=card.getBoundingClientRect();
      parking.style.height=box.height+'px';
      parking.hidden=false;
      dialog.append(card);dialog.showModal();sync();
      dialog.scrollTop=0;heading.focus({preventScroll:true});
    });
    function restore(){
      if(!dialog.contains(card))return;
      pause();rate(1);speed.value='1';
      parking.after(card);parking.hidden=true;
      sync();
      enlarge.focus({preventScroll:true});
    }
    function dismiss(){
      if(!dialog.open)return;
      dialog.close();restore();
    }
    close.addEventListener('click',dismiss);
    dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss();});
    dialog.addEventListener('close',()=>{if(!dialog.open)restore();});
    dialog.addEventListener('click',e=>{
      if(e.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();
    });
    dialog.addEventListener('keydown',e=>{
      if(e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('select,input,textarea,[contenteditable],[role=slider]'))return;
      if(['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();step(e.key==='ArrowRight'?1:-1);
      }
      if(e.code==='Space'&&!e.repeat&&!e.target.closest('button,summary,a')){
        e.preventDefault();play.click();
      }
    });
    window.addEventListener('hashchange',dismiss);
    return {dialog,previous,next,counter};
  }

  // The large timing and harmonic diagrams use their own solvers. The common
  // viewer changes only elapsed viewing time, never PWM frequency or ADC timing.
  if(typeof HTMLDialogElement!=='undefined'){
    for(const [key,choices] of [['hx','[data-cause]'],['pwm','#pwm-senses button'],['cs','[data-sensor]']]){
      const board=document.getElementById(key+'-board');
      if(!board)continue;
      const article=board.closest('section');
      const play=document.getElementById(key+'-play');
      const modes=[...board.querySelectorAll(choices)];
      if(!article||!play||modes.length<2)continue;
      const current=()=>modes.findIndex(b=>b.getAttribute('aria-pressed')==='true');
      function rate(factor){
        board.dataset.playbackRate=String(factor);
        board.style.setProperty('--cs-flow-duration',(1.6/factor)+'s');
      }
      function pause(){if(play.getAttribute('aria-pressed')==='true')play.click();}
      function step(dir){modes[current()+dir]?.click();sync();}
      function sync(){
        const i=current();
        counter.textContent=(i+1)+' / '+modes.length;
        previous.disabled=i<=0;
        next.disabled=i>=modes.length-1;
      }
      const {dialog,previous,next,counter}=createStage(article,board,true,{play,pause,step,sync,rate});
      board.addEventListener('click',e=>{
        if(dialog.open&&e.target.closest(choices))sync();
      });
    }
  }

  // Only the reference is copied, into an isolated, non-interactive SVG tree.
  // Display changes and motion are different for a cyclic position.
  // Reduce the count only once, in the mechanical coordinate. Reducing
  // the electrical angle separately can reverse a valid 270° increment.
  function compareEncoder(q,n,anchor){
    const panel=q('[data-enc-increment]'), pin=q('[data-enc-pin]');
    const visible=anchor!=null;
    panel.hidden=!visible;
    q('[data-demo-note]').hidden=visible;
    pin.setAttribute('visibility',visible && anchor!==n?'visible':'hidden');
    const ribbon=q('[data-enc-difference]');
    if(!visible){ribbon.textContent=ribbon.dataset.single;return;}
    const x=62+380*anchor/1023, degrees=anchor*360/1024;
    attr(pin,{transform:'translate('+x+' 0)'});
    attr(q('[data-enc-mark="mech"]'),{cy:297-76*degrees/360});
    attr(q('[data-enc-mark="elec"]'),{cy:297-76*((3*degrees+15)%360)/360});
    const diff=n-anchor, tie=Math.abs(diff)===512;
    const steps=diff+(diff>512?-1024:diff< -512?1024:0);
    const signed=v=>(v<0?'−':v>0?'+':'')+reading(Math.abs(v));
    ribbon.textContent='参照 '+anchor+' → 当前 '+n+'　'+(tie?'相隔半圈，方向未定':'短弧位移 '+signed(steps)+' 码');
    q('[data-enc-qualification]').textContent=tie
      ?'两次读数相隔半圈。要判断转向，还需中间读数或独立的方向信号。'
      :'仅当两次采样间转轴转过不到半圈时，短弧才代表实际位移。电角位移是机械位移的 3 倍。';
    q('[data-enc-steps]').textContent=tie?'方向未定':signed(steps)+' 码';
    q('[data-enc-shift="mech"]').textContent=tie?'±180°':signed(steps*360/1024)+'°';
    q('[data-enc-shift="elec"]').textContent=tie?'±540°':signed(steps*1080/1024)+'°';
    panel.dataset.ambiguous=String(tie);
  }

  function createStudio(card,{play,input,positions,position,go,pause,context,rate}) {
    if(typeof HTMLDialogElement==='undefined')return;
    const article=card.closest('#lesson-demo'),desk=card.querySelector('.demo-desk');
    const figure=desk?.querySelector('figure'), plot=figure?.querySelector('svg');
    if(!article||!plot)return;
    const {dialog,previous,next,counter}=createStage(article,card,false,{play,pause,step,sync,rate});
    const liveLabel=document.createElement('div'),fixedLabel=document.createElement('div'),still=document.createElement('div');
    const insight=card.querySelector('p.demo-insight'),savedProof=document.createElement('p');
    savedProof.className='studio-proof';
    const pane=document.createElement('div'),shadow=pane.attachShadow({mode:'open'});
    liveLabel.className=fixedLabel.className='studio-caption';
    still.className='studio-reference';pane.setAttribute('aria-hidden','true');
    still.append(fixedLabel,pane,savedProof);
    const sheet=document.createElement('style');
    sheet.textContent='svg{display:block;width:100%;height:auto;max-height:var(--studio-height);box-sizing:border-box;'+
      'font:560 16px var(--mt-font);font-variant-numeric:tabular-nums;border-radius:10px;border:1px solid #466375;'+
      'background:radial-gradient(ellipse at 40% 36%,#173a4a77,transparent 86%),#102739;pointer-events:none}';
    shadow.append(sheet);
    let frozen=null;
    function label(node,which,message){
      if(node.dataset.label===message)return;
      const b=document.createElement('b');
      b.textContent=which;
      node.replaceChildren(b,document.createTextNode(message));
      node.dataset.label=message;
    }
    function update(){
      if(!dialog.open)return;
      const v=position(),ix=positions.indexOf(v);
      const anchored=ix>=0&&input.value!=='adjusted';
      const stepText=anchored?(ix+1)+' / '+positions.length:'自定';
      if(counter.textContent!==stepText)counter.textContent=stepText;
      previous.disabled=v<=positions[0];next.disabled=v>=positions.at(-1);
      if(frozen)label(liveLabel,'当前',context());
    }
    function sync(){
      if(dialog.open && frozen){
        // Keep the original figure first in DOM order for all live selectors.
        if(!still.isConnected){
          desk.append(still);figure.prepend(liveLabel);
          if(insight&&!insight.hidden)figure.querySelector('figcaption').before(insight);
        }
        card.classList.add('studio-pair');
      }else{
        card.classList.remove('studio-pair');
        still.remove();liveLabel.remove();
        if(insight?.parentElement===figure)desk.after(insight);
      }
      update();
    }
    function capture(enabled){
      frozen?.remove();frozen=null;
      if(enabled){
        frozen=plot.cloneNode(true);
        for(const other of frozen.querySelectorAll('[data-scene-step]:not(.is-active),[data-enc-pin]'))other.remove();
        const encoder=frozen.querySelector('[data-enc-difference]');
        if(encoder)encoder.textContent='参照位置　'+context()+'　单圈共 1024 码';
        frozen.classList.remove('is-scrubbing');
        shadow.append(frozen);
        label(fixedLabel,'参照',context());
        savedProof.textContent=insight?.querySelector('[data-demo-insight]')?.textContent||'';
      }
      sync();
    }
    function step(dir){
      const v=position(),at=(dir>0?positions:positions.slice().reverse()).find(x=>(x-v)*dir>0);
      if(at!==undefined)go(at);
    }
    return {update,capture,opened:()=>dialog.open};
  }

  // Wire selected phrases to their actual controls; keep plain text when scripting is off.
  // Work with the rendered text nodes to preserve formula spans and avoid parsing HTML.
  function wireExamples(card,cues,activate) {
    if(!cues?.length) return;
    const paragraph=document.getElementById('weave-title');
    if(!paragraph) return;
    const nodes=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);
    const marks=[];
    let index=0;
    for(let node=nodes.nextNode();node;node=nodes.nextNode()){
      let start=0;
      while(index<cues.length){
        const cue=cues[index], word=cue[0], at=node.nodeValue.indexOf(word,start);
        if(at<0)break;
        marks.push({node,at,cue});
        start=at+word.length;
        index++;
      }
    }
    if(index!==cues.length)return;
    card.id=card.id||'lesson-illustration';
    const clear=()=>paragraph.querySelector('[aria-current]')?.removeAttribute('aria-current');
    for(const type of ['input','change','pointerdown','click','keydown']){
      card.addEventListener(type,clear,true);
    }
    for(const control of document.querySelectorAll('[data-lesson-compare-jump]'))control.addEventListener('click',clear);
    for(const {node,at,cue} of marks.reverse()){
      const label=cue[0],button=document.createElement('button');
      button.type='button';
      button.className='lesson-cue';
      button.textContent=label;
      button.title='在图中查看「'+label+'」';
      button.setAttribute('aria-label',button.title);
      button.setAttribute('aria-controls',card.id);
      const chunk=node.splitText(at);
      chunk.splitText(label.length);
      chunk.replaceWith(button);
      button.addEventListener('click',()=>{
        clear();
        activate(...cue.slice(1));
        button.setAttribute('aria-current','true');
        // Keep the next phrase and the diagram together, even when this
        // sentence was reached at the bottom of the reader's viewport.
        const diagram=card.querySelector('.lesson-scene svg')||card.querySelector('.demo-desk');
        const end=diagram.getBoundingClientRect().bottom;
        const top=paragraph.getBoundingClientRect().top;
        const safe=Math.max(76,document.querySelector('header[data-site]')?.getBoundingClientRect().bottom||0)+10;
        if(top<safe-5 || end>innerHeight-8){
          window.scrollBy({top:top-safe,left:0,behavior:'instant'});
        }
      });
    }
    paragraph.classList.add('has-cues');
  }

  for (const card of document.querySelectorAll('[data-topic-demo]')) {
    const q = selector => card.querySelector(selector);
    const data = JSON.parse(q('[data-demo-data]').textContent);
    const input = q('#demo-range');
    const namedCases = input.tagName === 'SELECT';
    const play = q('[data-demo-play]');
    const caption = q('[data-demo-caption]');
    const note = q('[data-demo-note]');
    const counter = q('[data-demo-counter]');
    const meters = Array.from(card.querySelectorAll('[data-demo-meter]'), row => ({
      row, output:row.querySelector('output'), saved:row.querySelector('.reference-value'),
      difference:row.querySelector('.demo-difference')
    }));
    const reference = q('.demo-reference');
    const referenceToggle = q('[data-reference-toggle]');
    const referenceLabel = q('[data-reference-label]');
    const columnHeads = q('.reference-headings');
    const scenes = Array.from(card.querySelectorAll('[data-scene-step]'));
    const model = live[card.dataset.lesson];
    const calculate = model?.draw(card,q,data);
    const motion = window.createLessonMotion?.(card,data);
    const jumpButtons = new Map(Array.from(card.querySelectorAll('[data-demo-jump]'),
      button => [Number(button.dataset.demoJump),button]));
    let activeJump=null;
    const checkpoints = new Map(model ? data.frames.map(frame => [frame.position,frame]) : []);
    let position=model?.start??data.startIndex??0, timer=null, autoFrame=null, resumeStage=null;
    const cycleTime=card.dataset.lesson==='thermal-duty' && q('[data-cycle-seconds]');
    let referenceValues=null, shownValues;
    const coil=card.dataset.lesson==='hw-motor' && q('[data-coil-angle]');
    const resolver=card.dataset.lesson==='hw-position' && q('[data-rdc-position]');
    const storeRatio=card.dataset.lesson==='hw-bench' && q('[data-store-ratio]');
    const rotorLesson=card.dataset.lesson==='machine-comparison';
    const svm=card.dataset.lesson==='svpwm' && q('[data-svm-us]');
    const bias=card.dataset.lesson==='angle-delay' && q('[data-delay-bias]');
    const split=svm && q('[data-svm-split]');
    const bridge=card.dataset.lesson==='deadtime' ? DeadtimeLesson.mount(card,stop) : null;
    let rotorElapsed=250;
    const rotorTime=rotorLesson && q('[data-rotor-ms]');
    const rotorRead=rotorLesson && q('[data-rotor-read]');
    const fw=card.dataset.lesson==='weakening' && q('[data-fw-id]');
    const fwRead=fw && q('[data-fw-read]');
    const fwSpeed=fw && q('[data-fw-speed]');
    const customOption=fw && new Option('自定转速与电流','adjusted');
    // A comparison or a table row is an authored example. A change on the
    // main selector, on the other hand, keeps the axes chosen by the reader.
    const originalPosition=position;
    const rotor=card.dataset.lesson==='foc' && q('[data-park-position]');
    const extras=[rotor,rotorTime,svm,split,bias,cycleTime,coil,resolver,storeRatio,bridge&&q('[data-leg-direction]')].filter(Boolean)
      .map(el=>[el,el.defaultValue??el.value]);
    const reset=q('[data-demo-reset]');
    function syncReset(){
      if(!reset)return;
      const dirty=position!==originalPosition || Boolean(resumeStage || autoFrame!==null)
        || (fw&&input.value==='adjusted') || (bridge&&bridge.time!==data.frames[position].probe)
        || extras.some(([el,initial])=>Number(el.value)!==Number(initial));
      const visible=!referenceValues&&Boolean(dirty);
      if(reset.hidden===visible)reset.hidden=!visible;
      if(referenceLabel.hidden!==visible)referenceLabel.hidden=visible;
    }
    function example(value) {
      for(const [el,initial] of extras)el.value=initial;
      if(rotorTime)rotorElapsed=Number(rotorTime.value);
      selectPosition(value);
    }
    reset?.addEventListener('click',()=>{
      example(originalPosition);
      input.focus?.({preventScroll:true});
    });
    for(const type of ['input','change'])card.addEventListener?.(type,syncReset);
    if(fw) {
      customOption.disabled=true;
      for(const slider of [fw,fwSpeed])slider.addEventListener('input',()=>{stop();changeField(Number(fw.value));});
    }
    if(bias)bias.addEventListener('input',()=>{stop();show(position);});
    if(rotorTime?.addEventListener) rotorTime.addEventListener('input',()=>{stop();moveRotor(Number(rotorTime.value));});
    let movingToMinimum=Boolean(model && model.start>model.min);

    // Presentation time can be slowed without changing the experiment's units.
    let speedFactor=1, realOrigin=0, animationOrigin=0;
    const clock=(ms=performance.now())=>animationOrigin+(ms-realOrigin)*speedFactor;
    function changeSpeed(factor){
      const at=performance.now();
      animationOrigin=clock(at);realOrigin=at;speedFactor=factor;
    }
    function viewLabel(){
      let label=caption.textContent;
      if(bridge)label+=' · '+(Number(q('[data-leg-direction]').value)>0?'+2 A':'−2 A')+' · '+fmt(bridge.time)+' µs';
      if(svm)label+=' · '+Number(svm.value)+' µs'+(Number(split.value)===50?'':' · 111 占 '+split.value+'%');
      if(bias)label+=' · 固定角差 '+q('[data-delay-bias-read]').textContent;
      if(rotorTime)label+=' · '+fmt(rotorElapsed)+' ms';
      if(coil)label+=' · '+coil.value+'°';
      if(resolver)label+=' · '+resolver.value+'°';
      if(storeRatio)label+=' · 触发前 '+storeRatio.value+'%';
      if(fw)label=fwSpeed.value+' rad/s · '+fwRead.textContent;
      if(rotor)label+=' · 转子 '+rotor.value+'°';
      if(cycleTime)label+=' · '+cycleTime.value+' s';
      return label;
    }
    const landmarks=model?.landmarks??[...jumpButtons.keys()].sort((a,b)=>a-b);
    const studio=createStudio(card,{play,input,positions:landmarks,
      position:()=>position,go:selectPosition,pause:()=>stop(true),context:viewLabel,rate:changeSpeed});
    if(studio)for(const type of ['input','change'])card.addEventListener(type,()=>studio.update());
    function repaint(callback){
      return requestAnimationFrame(ms=>{
        callback(clock(ms));
        syncReset();
        if(studio?.opened())studio.update();
      });
    }
    const insight = q('[data-demo-insight]');
    function explain(frame) {
      if (!insight || !window.lessonInsight) return;
      const text = window.lessonInsight(card.dataset.lesson,position,frame,data,q,rotorElapsed);
      if (insight.textContent!==text) insight.textContent=text;
      insight.parentElement.hidden=false;
    }
    if (bridge) q('[data-leg-direction]').addEventListener('change',()=>explain(data.frames[position]));

    function renderReadouts(values) {
      shownValues = values;
      if(card.dataset.lesson==='encoder-resolver')compareEncoder(q,values[0],referenceValues?.[0]);
      meters.forEach(({row,output,difference}, j) => {
        const {min,max,unit}=data.series[j], value=values[j];
        const fraction=(value-min)/(max-min), base=Math.max(0,Math.min(1,(0-min)/(max-min)));
        row.style.setProperty('--start',(Math.min(base,fraction)*100)+'%');
        row.style.setProperty('--end',(Math.max(base,fraction)*100)+'%');
        const printed=withUnit(value,unit);
        if (output.textContent!==printed) output.textContent=printed;
        if (!referenceValues) return;
        const rawChange=shownNumber(value)-shownNumber(referenceValues[j]);
        const delta=resolver&&j===3?shownNumber(resolverArc(rawChange)):rawChange;
        const changeUnit=unit==='%'?' 个百分点':unit==='归一化'?'':' '+unit;
        difference.textContent = !delta ? '同值' : unit==='0/1'||unit==='枚举' ? '状态改变' : (delta>0?'+':'−')+reading(Math.abs(delta))+changeUnit;
        difference.dataset.changed=String(Boolean(delta));
      });
    }

    function setReference(frame, at) {
      studio?.capture(Boolean(frame));
      bridge?.pin(Boolean(frame));
      referenceValues=frame?.values?.slice()??null;
      for (const [j,{saved,difference}] of meters.entries()) {
        const unit=data.series[j].unit, value=referenceValues?.[j];
        saved.textContent=frame ? withUnit(value,unit) : '';
        saved.hidden=difference.hidden=!frame;
        if (!frame) difference.textContent='';
      }
      referenceLabel.textContent=frame ? '参照 · '+frame.label : '图中读数';
      referenceToggle.textContent=frame ? '清除参照' : '设为参照';
      referenceToggle.title=frame ? '恢复单列读数' : '保留此刻的读数，再与另一个工况比较';
      columnHeads.hidden=!frame;
      card.classList.toggle('comparing-readings',Boolean(frame));
      if (!namedCases) {
        const mark=q('[data-reference-stop]');
        mark.hidden=!frame;
        if (frame) mark.style.setProperty('left',100*(at-Number(input.min))/(Number(input.max)-Number(input.min))+'%');
      }
      renderReadouts(shownValues);
      syncReset();
    }

    function sweepField(){
      if(Number(fw.value)<=-45)changeField(0);
      const initial=Number(fw.value);
      let prev=initial;
      const stops=[[-9,820],[-20,950],[-42.4,820],[-45,0]].filter(([x])=>x<initial);
      traverse(initial,stops,151,raw=>{
        const value=Math.round(10*raw)/10;
        if(value!==prev){changeField(value);prev=value;}
      });
    }

    function showFieldRange(index){
      const segment=scenes[index].querySelector('[data-fw-min][data-fw-max]');
      const min=Number(fw.min),max=Number(fw.max),step=Number(fw.step);
      const range=q('[data-fw-interval]');
      // Round IN towards feasible command values on the real 0.1 A slider.
      // A nearest-value rounding can recommend a point outside the ellipse.
      const lo=segment?Math.max(min,step*Math.ceil(+segment.dataset.fwMin/step-1e-8)):max+step;
      const hi=segment?Math.min(max,step*Math.floor(+segment.dataset.fwMax/step+1e-8)):max;
      const pct=x=>100*(x-min)/(max-min)+'%';
      const show=x=>x.toFixed(1).replace('-','−');
      fw.style.setProperty('--valid-min',pct(lo>hi?max:lo));
      fw.style.setProperty('--valid-max',pct(hi));
      if(segment)segment.dataset.grid=lo>hi?'empty':'ok';
      range.textContent=!segment?'无交集':lo>hi?'步长内无解':show(lo)+' 至 '+show(hi)+' A';
      q('[data-fw-speed-read]').textContent=fwSpeed.value+' rad/s';
    }
    function changeField(value) {
      const speed=Number(fwSpeed.value);
      const index=data.frames.findIndex(f=>f.point.speed===speed && f.point.id===value);
      if(index>=0){show(index);return;}
      const frame=data.frames[position];
      fieldWindow(scenes[position],data.motor,speed,frame.point.iq);
      showFieldRange(position);
      const custom=drawWeakening(scenes[position],frame,data.motor,value,speed);
      fw.value=value;
      fwRead.textContent=fmt(value)+' A';
      if(!customOption.isConnected) input.add(customOption);
      input.value='adjusted';
      counter.textContent='自定';
      caption.textContent='电角速度 '+custom.point.speed+' rad/s';
      note.textContent=custom.note;
      activeJump?.removeAttribute('aria-current');
      activeJump=null;
      renderReadouts(custom.values);
      explain(custom);
    }

    function moveRotor(ms){
      ms=Math.round(ms*10)/10;
      rotorElapsed=ms;
      if(rotorTime) {
        rotorTime.value=ms;
        rotorRead.textContent=fmt(Number(rotorTime.value))+' ms';
      }
      const frame=data.frames[position];
      rotorPicture(q,frame,ms);
      const [sync,shaft]=frame.values;
      note.textContent = ms===250 || sync===shaft ? frame.note :
        '经过 '+ms+' ms，旋转磁场转过 '+reading(sync*ms/60000)+' 圈，转轴转过 '+reading(shaft*ms/60000)+
        ' 圈。两者的转速相差 '+(sync-shaft)+' r/min，累计机械角位移相差 '+fmt((sync-shaft)*ms*.006)+'°。';
      explain(frame);
    }
    function show(next) {
      if(fw) customOption.remove();
      position=next;
      input.value=position;
      if (!namedCases) input.style.setProperty('--played',(100*(position-Number(input.min))/(Number(input.max)-Number(input.min)))+'%');
      const frame=model?calculate(position):storeRatio?
        triggerWindow(scenes[position],data.frames[position],Number(storeRatio.value),storeRatio,q('[data-store-ratio-read]')):
        resolver?resolverPicture(q,scenes[position],data.frames[position],resolver):data.frames[position];
      const checkpoint=checkpoints.get(position);
      const heading=checkpoint?.label ?? (model?model.title(position):frame.label);
      const customZero=split && Number(split.value)!==50;
      const customBias=bias&&Number(bias.value)!==0;
      let observation=customBias?frame.note:checkpoint?.note ?? frame.note;
      if(customZero){
        const change=frame.values[2]*(Number(split.value)/100-.5);
        const limit=Number(split.value)===0?'C 相上管全程关断。':Number(split.value)===100?'A 相上管全程接通。':'';
        observation='对照均分时的虚线，三相占空比都'+(change>0?'增加':'减少')+fmt(Math.abs(change))+' 个百分点。'+limit+
          '平均极点电压都'+(change>0?'升高':'降低')+fmt(Math.abs(change)*.48)+' V，相减后这部分抵消。';
      }
      if (!namedCases) input.setAttribute('aria-valuetext',heading);
      if (caption.textContent!==heading) caption.textContent=heading;
      if (note.textContent!==observation) note.textContent=observation;
      const customPoint=customBias||customZero||(storeRatio&&Number(storeRatio.value)!==40)||(resolver&&Number(resolver.value)!==30);
      const selected=customPoint?null:jumpButtons.get(position);
      if (selected!==activeJump) {
        activeJump?.removeAttribute('aria-current');
        selected?.setAttribute('aria-current','true');
        activeJump=selected;
      }
      if (!model) {
        if (bridge) {
          bridge.select(frame);
          // Selecting a named case shows its explanation. Moving the probe then reads the instant.
          note.textContent=observation;
        }
        if (rotorLesson) {
          moveRotor(rotorElapsed);
        }
        if(fw) {
          fw.value=frame.point.id;
          fwSpeed.value=frame.point.speed;
          fwRead.textContent=fmt(frame.point.id)+' A';
          drawWeakening(scenes[position],frame,data.motor,frame.point.id);
          showFieldRange(position);
        }
        counter.textContent = (position+1)+' / '+data.frames.length;
        scenes.forEach((scene,j) => {
          scene.classList.toggle('is-active',j===position);
          scene.setAttribute('aria-hidden',String(j!==position));
        });
      }
      motion?.enter(position,frame);
      renderReadouts(frame.values);
      if(coil)moveCoil(Number(coil.value));else explain(frame);
      syncReset();
      studio?.update();
    }

    function stop(keepStage=false) {
      if (timer!==null) {clearInterval(timer);timer=null;}
      if (autoFrame!==null) {cancelAnimationFrame(autoFrame);autoFrame=null;}
      if(keepStage!==true){resumeStage=null;motion?.paint(1);}
      card.classList.remove('is-replaying');
      play.textContent='播放';
      play.setAttribute('aria-pressed','false');
    }

    // Run a physical variable linearly between named points. Hold only at
    // author-selected snapshots; never interpolate measured data or flags.
    function traverse(from,stops,speed,paint,finish=stop) {
      let begin=clock(), last=from, idx=0;
      function schedule(now){
        const spent=Math.max(0,now-begin);
        resumeStage=()=>{
          begin=clock()-spent;
          autoFrame=repaint(tick);
        };
        autoFrame=repaint(tick);
      }
      function tick(now){
        const [end,hold=0]=stops[idx];
        const duration=Math.abs(end-last)*speed;
        const elapsed=Math.max(0,now-begin);
        if(elapsed<duration) paint(last+(end-last)*elapsed/duration,false);
        else {
          paint(end,true);
          if(elapsed>=duration+hold){
            last=end;
            if(++idx===stops.length){finish();return;}
            begin=now;
          }
        }
        schedule(now);
      }
      schedule(begin);
    }

    function playModulation() {
      if (position===model.max) {
        show(model.start);
        movingToMinimum=model.start>model.min;
      }
      const order=[...checkpoints.keys()].sort((a,b)=>a-b);
      const points=movingToMinimum ? order.filter(x=>x<position).reverse().concat(order.filter(x=>x>model.min))
                                   : order.filter(x=>x>position);
      const normalized=raw=>Number((model.min+Math.round((raw-model.min)/model.step)*model.step).toFixed(6));
      const render=raw=>{
        const next=Math.max(model.min,Math.min(model.max,normalized(raw)));
        if (next===model.min) movingToMinimum=false;
        if (next!==position) show(next);
      };
      const path=points.map(x=>[x,x===model.max?0:780]);
      const speed=5100/(model.max-model.min);
      if (svm && position<=30) {
        // Separate a change of the reference angle from the progression of time.
        const after=path.filter(([x])=>x>30);
        const scan=()=>{
          let previous=-1;
          traverse(0,[[10,700],[15,700],[25,900],[49.999,420]],128,t=>{
            const us=Math.round(t*1000)/1000;
            if(us!==previous){previous=us;svm.value=us;spaceVectorPicture(q,shownValues);}
          },()=>{svm.value=25;spaceVectorPicture(q,shownValues);traverse(position,after,speed,render);});
        };
        if(position===30)scan();
        else traverse(position,path.filter(([x])=>x<=30),speed,render,scan);
      } else traverse(position,path,speed,render);
    }

    function playSweep() {
      if (card.dataset.lesson==='encoder-resolver') {
        const stops=[256,512,768,1023].filter(k=>k>position).map(k=>[k,k===1023?1060:660]);
        // 1024 is the unwrapped endpoint of one turn. The physical encoder
        // reports zero there. Hold both neighbours so the final step is visible.
        traverse(position,[...stops,[1024,950]],7,k=>{
          const count=Math.round(k)%1024;
          if(count!==position)show(count);
        });
        return;
      }
      if (svm) { playModulation();return; }
      if (position===model.max) {
        show(model.start);
        movingToMinimum=model.start>model.min;
      }
      let startedAt=clock();
      const from=position;
      const illustratePark=card.dataset.lesson==='foc' && movingToMinimum && from===0 && Number(rotor.value)===0;
      const fullRange=model.max-model.min;
      if (model.pauses) {
        // Keep the two sides of a sampled event legible even on a slow display.
        // Start signed sweeps at rest and show both directions with a pause at zero.
        const turn=movingToMinimum && from>model.min;
        const reverse=turn ? [...model.pauses.filter(([x])=>x<from).reverse(),[model.min,650]] : [];
        const stops=reverse.concat(model.pauses.filter(([x])=>x>(turn?model.min:from)),[[model.max,0]]);
        traverse(from,stops,5500/fullRange,raw=>{
          const step=Math.round((raw-model.min)/model.step);
          const next=Number((model.min+step*model.step).toFixed(6));
          if(next!==position)show(next);
        });
        return;
      }
      const distanceToTurn=movingToMinimum ? from-model.min : 0;
      const duration=5200;
      function draw(time) {
        const elapsed=Math.max(0,time-startedAt);
        let distance=elapsed*fullRange/duration;
        if(illustratePark){
          // Move the physical rotor first. Then hold it while changing the estimated angle.
          const startOffset=820, halfLeg=duration/4;
          const actual=Math.min(30,Math.round(30*elapsed/680));
          if(Number(rotor.value)!==actual){rotor.value=actual;show(0);}
          if(elapsed<startOffset){
            note.textContent='三相读数随转子位置变化。真实坐标轴跟着转子一起转，电流始终沿 q 轴，交轴分量仍为 10 A。';
          }
          if(elapsed<halfLeg){
            distance=.5*distanceToTurn*Math.max(0,elapsed-startOffset)/(halfLeg-startOffset);
          }
        }
        movingToMinimum=distance<distanceToTurn;
        const raw=movingToMinimum ? from-distance : from-distanceToTurn+(distance-distanceToTurn);
        const rounded=model.min+Math.round((raw-model.min)/model.step)*model.step;
        const next=Number(Math.min(model.max,rounded).toFixed(6));
        if (next!==position) show(next);
        if (position===model.max) stop();
        else {
          resumeStage=()=>{startedAt=clock()-elapsed;autoFrame=repaint(draw);};
          autoFrame=repaint(draw);
        }
      }
      autoFrame=repaint(draw);
    }

    function moveCoil(value) {
      const phase=Math.min(360,Math.max(0,Math.round(value)));
      coil.value=phase;
      explain(windingPicture(q,data.frames[position],phase));
    }
    function playCoil() {
      const initial=Number(coil.value)===360?0:Number(coil.value);
      moveCoil(initial);
      const stops=[[60,1050],[90,980],[180,360],[240,650],[270,600],[360,0]];
      traverse(initial,stops.filter(([t])=>t>initial),16,t=>{
        if(Math.round(t)!==Number(coil.value))moveCoil(t);
      });
    }

    function playRotor() {
      if (rotorElapsed>=250) rotorElapsed=0;
      const startedAt=clock()-rotorElapsed*20;
      function draw(time) {
        // A five-second slow-motion replay represents a quarter second of motion.
        rotorElapsed=Math.min(250,Math.max(0,time-startedAt)/20);
        moveRotor(rotorElapsed);
        if (rotorElapsed===250) stop();
        else autoFrame=repaint(draw);
      }
      draw(clock());
    }

    function playCases() {
      // Read each case on its own time axis. Space between cases is only
      // reading time, never an interpolated measurement or a command.
      const order=position===data.frames.length-1 ? 0 : position;
      if(order!==position)show(order);
      const dwell=data.frames.slice(order).map((f,j)=>[order+j+1,Math.min(2400,Math.max(780,f.note.length*54-1550))]);
      traverse(order,dwell,2810,(raw,atEnd)=>{
        const index=atEnd?Math.round(raw)-1:Math.floor(raw);
        if(index!==position)show(index);
        motion.paint(atEnd?1:raw-index);
      });
    }

    play.addEventListener('click',() => {
      if (timer!==null || autoFrame!==null) {stop(true);return;}
      play.setAttribute('aria-pressed','true');
      card.classList.add('is-replaying');
      play.textContent='暂停';
      if(resumeStage){resumeStage();return;}
      if (fw) {sweepField();return;}
      if (cycleTime) {
        const end=Number(cycleTime.max), first=position===model.max?1:position;
        const stops=Array.from({length:model.max-first+1},(_,j)=>[(first+j)*end,0]);
        traverse((first-1)*end,stops,34,t=>{
          const cycle=Math.min(model.max,Math.floor(t/end)+1);
          const phase=Math.min(end,Math.round((t-(cycle-1)*end)*10)/10);
          if (cycle!==position || phase!==Number(cycleTime.value)) {
            cycleTime.value=phase;
            if(cycle!==position)show(cycle);else calculate(cycle);
          }
        });
        return;
      }
      if (model) {playSweep();return;}
      if (bridge) {
        const stops=bridge.gaps.map(([a,b])=>[(a+b)/2,1000]).filter(([t])=>t<bridge.end);
        stops.push([bridge.end,0]);
        let prev=-1;
        traverse(0,stops,132,t=>{
          const next=Math.round(t*10)/10;
          if(next!==prev){bridge.seek(next);prev=next;}
        });
        return;
      }
      if (resolver) {
        const initial=Number(resolver.value)===360?0:Number(resolver.value);
        const stops=[[30,430],[48,600],[90,610],[135,520],[180,470],[270,450],[360,0]];
        const display=a=>{
          if(Math.round(a)===Number(resolver.value))return;
          resolver.value=Math.round(a);show(position);
        };
        display(initial);
        traverse(initial,stops.filter(([a])=>a>initial),17,display);
        return;
      }
      if (coil) {playCoil();return;}
      if (rotorLesson) {playRotor();return;}
      if (motion) {playCases();return;}
      if (position===data.frames.length-1) show(0);
      const longestNote=Math.max(...data.frames.map(frame=>frame.note.length));
      const hold=Math.max(3500,Math.min(6500,longestNote*68));
      timer=setInterval(() => {
        show(position+1);
        if (position===data.frames.length-1) stop();
      },hold);
    });
    function selectPosition(value) {
      stop();
      movingToMinimum=Boolean(model && value===model.start && value>model.min);
      show(value);
    }
    input.addEventListener(namedCases?'change':'input',()=>{
      // The disabled, transient "adjusted" option displays a free d-axis
      // setting. It is not an index into the four named operating points.
      if(fw&&input.value==='adjusted')return;
      selectPosition(Number(input.value));
    });
    if(card.dataset.lesson==='encoder-resolver'){
      const step=d=>selectPosition((position+d+1024)%1024);
      q('[data-enc-back]').addEventListener('click',()=>step(-1));
      q('[data-enc-next]').addEventListener('click',()=>step(1));
      input.addEventListener('keydown',event=>{
        if(event.altKey||event.ctrlKey||event.metaKey)return;
        const d=/^Arrow(Left|Down)$/.test(event.key)?-1:/^Arrow(Right|Up)$/.test(event.key)?1:0;
        if(d){event.preventDefault();step(d);}
      });
    }
    if (card.dataset.lesson==='foc') {
      q('[data-park-position-control]').hidden=false;
      q('[data-park-position]').addEventListener('input',()=>selectPosition(position));
    }
    // Use the SVG coordinate system itself, including any page zoom or aspect ratio.
    // Capture on the SVG so a layer change does not interrupt a drag.
    function bindDiagram(region, control, action) {
      if (!region?.ownerSVGElement || !control) return;
      const svg=region.ownerSVGElement;
      const project=event=>{
        const transform=svg.getScreenCTM();
        return transform && new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
      };
      region.classList.add('diagram-handle');
      region.addEventListener('pointerdown',event=>{
        if(!event.isPrimary || event.button!==0)return;
        const point=project(event);
        if(!point)return;
        event.preventDefault();
        stop();
        control.focus({preventScroll:true});
        const start=region.getBBox();
        const padding=Number(region.dataset.hitPadding||0);
        const move=e=>{
          if(e.pointerId!==event.pointerId)return;
          const p=project(e);
          if(!p)return;
          const fraction=Math.max(0,Math.min(1,(p.x-start.x-padding)/(start.width-2*padding)));
          action(fraction,p);
          // Chart drags and single clicks do not necessarily emit a range input.
          syncReset();
          studio?.update();
        };
        const release=e=>{
          if(e.pointerId!==event.pointerId)return;
          if(e.type==='pointerup')move(e);
          for(const type of ['pointerup','pointercancel','lostpointercapture'])svg.removeEventListener(type,release);
          svg.removeEventListener('pointermove',move);
          svg.classList.remove('is-scrubbing');
          if(svg.hasPointerCapture(event.pointerId))svg.releasePointerCapture(event.pointerId);
        };
        svg.setPointerCapture(event.pointerId);
        svg.classList.add('is-scrubbing');
        svg.addEventListener('pointermove',move);
        for(const type of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(type,release);
        move(event);
      });
    }
    const adjust=(element,value)=>{
      element.value=value;
      element.dispatchEvent(new Event('input',{bubbles:true}));
    };
    if(model)bindDiagram(q('[data-demo-scrub]'),input,f=>adjust(input,model.min+f*(model.max-model.min)));
    if(card.dataset.lesson==='current-sensing'){
      bindDiagram(q('[data-adc-scrub]'),input,f=>adjust(input,2046+Math.round(14*f)));
    }
    if(cycleTime){
      cycleTime.addEventListener('input',()=>{stop();calculate(position);});
      bindDiagram(q('[data-cycle-select]'),input,f=>adjust(input,Math.min(10,Math.floor(10*f)+1)));
      bindDiagram(q('[data-cycle-phase]'),cycleTime,f=>adjust(cycleTime,f*Number(cycleTime.max)));
    }
    const discrete=q('[data-case-scrub]');
    if(discrete)bindDiagram(discrete,input,f=>{
      const at=Math.round(f*(data.frames.length-1));
      if(position!==at)selectPosition(at);
    });
    const legTime=q('[data-leg-time]');
    if(legTime)bindDiagram(q('[data-leg-scrub]'),legTime,f=>bridge.seek(50*f));
    if(svm){
      svm.addEventListener('input',()=>{stop();spaceVectorPicture(q,shownValues);});
      split.addEventListener('input',()=>{stop();show(position);});
      bindDiagram(q('[data-svm-scrub]'),svm,f=>adjust(svm,50*f));
    }
    if(coil){
      coil.addEventListener('input',()=>{stop();moveCoil(Number(coil.value));});
      bindDiagram(q('[data-coil-scrub]'),coil,f=>adjust(coil,360*f));
    }
    if(resolver){
      resolver.addEventListener('input',()=>selectPosition(position));
      bindDiagram(q('[data-rdc-scrub]'),resolver,f=>adjust(resolver,360*f));
      bindDiagram(q('[data-rdc-dial]'),resolver,(_,p)=>{
        const dx=p.x-357, dy=101-p.y;
        if(Math.hypot(dx,dy)>7)adjust(resolver,(Math.atan2(dy,dx)*180/Math.PI+360)%360);
      });
    }
    if(storeRatio){
      storeRatio.addEventListener('input',()=>selectPosition(position));
      bindDiagram(q('[data-store-scrub]'),storeRatio,f=>adjust(storeRatio,100*f));
    }
    if(rotorTime)bindDiagram(q('[data-rotor-scrub]'),rotorTime,f=>moveRotor(f*250));
    if(fw)for(const zone of card.querySelectorAll('[data-fw-scrub]')) {
      bindDiagram(zone,fw,f=>adjust(fw,-45+45*f));
    }
    if(card.dataset.lesson==='sensorless')for(const zone of card.querySelectorAll('[data-emf-scrub]')){
      const cx=zone.cx.baseVal.value, scale=cx===128?73:640;
      bindDiagram(zone,input,(_,p)=>adjust(input,Math.min(cx===128?1:.12,Math.max(0,((cx-p.x)*.5+(135-p.y)*Math.sqrt(3)/2)/scale))));
    }
    if(rotor)bindDiagram(q('[data-park-time]'),rotor,f=>adjust(rotor,f*360));
    if(rotor)bindDiagram(q('[data-park-scrub]'),rotor,(_,p)=>{
      const dx=p.x-115, dy=115-p.y;
      if(Math.hypot(dx,dy)<7)return;
      adjust(rotor,(Math.atan2(dy,dx)*180/Math.PI+270)%360);
    });
    // Keyboard stepping between authored examples is exact, even between irregular ticks.
    input.addEventListener('keydown',event=>{
      if(!['PageUp','PageDown'].includes(event.key)||event.ctrlKey||event.metaKey||event.altKey)return;
      const direction=event.key==='PageUp'?1:-1;
      const next=(direction>0?landmarks:landmarks.slice().reverse()).find(n=>(n-position)*direction>0);
      event.preventDefault();
      if(next!==undefined)selectPosition(next);
    });
    input.title=model?.landmarks?'Page Up / Page Down 可逐个查看关键时刻':'Page Up / Page Down 可依次切换到表中的工况';
    for (const [value,button] of jumpButtons) {
      button.disabled=false;
      button.addEventListener('click',()=>example(value));
    }
    reference.hidden=false;
    referenceToggle.addEventListener('click',()=>{
      if (referenceValues) {setReference(null);return;}
      stop();
      setReference({label:viewLabel(), values:shownValues},position);
    });
    const pair=Array.from(document.querySelectorAll('[data-lesson-compare-jump]'));
    if (pair.length===2) {
      pair[0].closest('table').querySelector('[data-compare-hint]').hidden=false;
      const [a,b]=pair.map(button=>Number(button.dataset.lessonCompareJump));
      for (const [button,value,other] of [[pair[0],a,b],[pair[1],b,a]]) {
        button.disabled=false;
        button.addEventListener('click',()=>{
          // Render and freeze the other *actual* state before showing the requested one.
          example(other);
          setReference(model ? checkpoints.get(other) : data.frames[other],other);
          example(value);
          const focusChart=new CustomEvent('lesson:compare',{bubbles:true,cancelable:true});
          if(card.dispatchEvent(focusChart))card.scrollIntoView({block:'start'});
          input.focus({preventScroll:true});
        });
      }
    }
    q('[data-case-hint]').hidden=false;
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop(true);});
    if ('IntersectionObserver' in window) {
      const observer=new IntersectionObserver(entries => {if(!entries.at(-1).isIntersecting&&!studio?.opened())stop(true);});
      observer.observe(card);
    }
    if (model) {
      input.min=model.min;
      input.max=model.max;
      input.step=model.step;
      input.setAttribute('value',model.start);
      caption.removeAttribute('role');
      counter.hidden=true;
    }
    show(position);
    q('[data-demo-controls]').hidden=false;
    wireExamples(card,data.cues,(value,secondary,setting)=>{
      // Counter wrap requires a preceding sample. Apply both in order, even
      // when the reader jumped in from a completely different counter value.
      if(Array.isArray(value)){
        for(const step of value)example(step);
      }else example(value);
      let target=input;
      if(secondary!==undefined){
        if(bridge) {
          const leg=q('[data-leg-direction]');
          leg.value=String(setting);
          leg.dispatchEvent(new Event('change',{bubbles:true}));
          bridge.seek(secondary);
          target=q('[data-leg-time]');
        }else{
          target=[rotor,rotorTime,svm,bias,coil,resolver,storeRatio,fw].find(Boolean);
          target.value=secondary;
          target.dispatchEvent(new Event('input',{bubbles:true}));
          if((split||fwSpeed) && setting!==undefined){
            target=split||fwSpeed;
            target.value=setting;
            target.dispatchEvent(new Event('input',{bubbles:true}));
          }
        }
      }
      if(card.dataset.lesson==='commissioning' && value===3 && !referenceValues){
        setReference({label:viewLabel(),values:shownValues},position);
      }
      syncReset();
      // The next arrow key fine-tunes the same parameter shown in the sentence.
      if(target.type==='range')target.focus({preventScroll:true});
    });
  }
})();
