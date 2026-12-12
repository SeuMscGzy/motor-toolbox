'use strict';
(() => {
  const angle = degrees => degrees * Math.PI / 180;
  const number = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 4});
  const reading = value => number.format(Math.abs(value) < 0.00005 ? 0 : value);
  const withUnit = (value,unit) => reading(value)+' '+(unit==='0/1' ? (value?'· 是':'· 否') : unit);
  const shownNumber = value => Number(reading(value).replaceAll(',',''));
  const parameter = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2, useGrouping: false});
  const fmt = value => parameter.format(value);
  const attr = (element, attrs) => Object.entries(attrs).forEach(([key,value]) => element.setAttribute(key,value));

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
    let sumX=0, sumY=0;
    const chain=['0,0'];
    for (let i=0;i<phases.length;i++) {
      const signedLength = 5.6*phases[i];
      const x=signedLength*Math.cos(phaseAxes[i]), y=-signedLength*Math.sin(phaseAxes[i]);
      attr(q('[data-park-phase="'+'abc'[i]+'"]'),{cx:x,cy:y});
      sumX+=2*x/3;sumY+=2*y/3;
      chain.push(sumX+','+sumY);
      if(i<2) attr(q('[data-park-part="'+'ab'[i]+'"]'),{cx:sumX,cy:sumY});
    }
    attr(q('[data-park-sum]'),{points:chain.join(' ')});
    q('[data-park-stationary]').textContent = 'α '+amps(alpha)+'　β '+amps(beta)+' A';
    q('[data-park-input]').textContent = phaseText(phases);
    q('[data-park-return]').textContent = phaseText(restored);
    q('[data-park-position-label]').textContent = rotor+'°';
    const a = angle(degrees);
    const reach = Math.sin(a)*123;
    const x = 220 + reach*Math.cos(a), y = 244 - reach*Math.sin(a);
    const qx = 220 - 123*Math.cos(a)*Math.sin(a), qy = 244 - 123*Math.cos(a)**2;
    attr(q('[data-park-axes]'), {transform:'rotate('+(-degrees)+' 220 244)'});
    attr(q('[data-park-tag]'), {y:219-99*Math.sin(a)});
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

  function drawWeakening(layer,frame,motor,id){
    const {speed,iq}=frame.point, {r,ld,lq,flux,imax,umax}=motor;
    const psi=flux+ld*id;
    const ud=r*id-speed*lq*iq, uq=r*iq+speed*psi;
    const voltage=Math.hypot(ud,uq), current=Math.hypot(id,iq);
    const excess=voltage>umax || current>imax;
    const point=layer.querySelector('[data-fw-point]'), stem=layer.querySelector('[data-fw-stem]');
    const color=excess?'#ffc986':'#9be3ab';
    const dx=point.dataset.fwScale*(id-point.dataset.fwBase);
    const transform=`translate(${dx} 0)`;
    attr(point,{transform});
    attr(stem,{transform});
    attr(point.firstElementChild,{stroke:color});
    const labels=layer.querySelectorAll('[data-fw-detail] text');
    const stator=1000*ld*id;
    const flag=voltage>umax ? '电压已超限' : current>imax ? '电流已超限' : '两项均有余量';
    [`电流磁链  ${fmt(stator)}`,`合成  ${fmt(1000*psi)}`,`所需  ${voltage.toFixed(2)} V`,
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
      note:voltage>umax?'白点位于电压椭圆之外。向左移动，直轴磁链减小，所需电压随之降低。':
        current>imax?'白点越过了电流圆。直轴电流的绝对值过大，剩余的交轴电流容量已不足 15 A。':
          '白点位于绿色线段内，电压与电流均满足限制。直轴电流的绝对值越大，铜耗越高，允许的交轴电流就越小。'};
  }

  function spaceVectorPicture(q, values) {
    const x = 135, y = 121, radius = 96;
    const [a,b] = values.map(p => p/100);
    const joint = x + radius*a;
    const tipX = joint + radius*b*.5;
    const tipY = y - radius*b*Math.sqrt(3)/2;
    attr(q('[data-svm-first]'),{x2:joint,opacity:a>1e-9?1:0});
    attr(q('[data-svm-second]'),{x1:joint,x2:tipX,y2:tipY,opacity:b>1e-9?1:0});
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
    const z = values[2]/400, left=66, span=326;
    const bands = [z,a/2,b/2,2*z,b/2,a/2,z];
    let boundary=left;
    bands.forEach((share,j)=>{
      const width=span*share;
      attr(q('[data-svm-band="'+j+'"]'),{x:boundary,width});
      attr(q('[data-svm-state="'+j+'"]'),{x:boundary+width/2,opacity:width>=19?1:0});
      boundary+=width;
    });
    [z,z+a/2,z+(a+b)/2].forEach((start,j)=>{
      const y=298+j*27, on=left+span*start, off=left+span*(1-start);
      attr(q('[data-svm-gate="'+j+'"]'),{d:'M'+left+' '+y+' H'+on+' V'+(y-13)+' H'+off+' V'+y+' H'+(left+span)});
      q('[data-svm-duty="'+j+'"]').textContent=fmt(100*(1-2*start))+'%';
    });
  }

  function delayPicture(q, rpm, lag) {
    const x=43, y=148, radius=95, a=angle(4*lag);
    const vx = x+170*Math.cos(a), vy = y-170*Math.sin(a);
    const arcX = x+radius*Math.cos(a), arcY = y-radius*Math.sin(a);
    attr(q('[data-delay-vector]'),{x2:vx,y2:vy,opacity:lag===0?0:1});
    attr(q('[data-delay-tip]'),{cx:vx,cy:vy});
    attr(q('[data-delay-arc]'),{d:lag===0?'':'M '+(x+radius)+' '+y+' A '+radius+' '+radius+' 0 0 0 '+arcX+' '+arcY});
    attr(q('[data-delay-wedge]'),{d:lag===0?'':'M '+x+' '+y+' H '+(x+radius)+' A '+radius+' '+radius+' 0 0 0 '+arcX+' '+arcY+' Z'});
    q('[data-delay-label]').textContent = '相差 '+fmt(lag)+'°';
    const px = 270+160*rpm/6000, py = 154-94*lag/7.2;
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
    const accumulated = card.querySelector('[data-track-area]');
    if (accumulated) attr(accumulated,{width:x-84});
    for (const dot of card.querySelectorAll('[data-track-dot]')) {
      const {trackDot,trackZero,trackScale}=dot.dataset;
      attr(dot,{cx:x,cy:Number(trackZero)-Number(trackScale)*values[trackDot]});
    }
  }

  // Each live demonstration has one physical input. Its picture and readouts use the
  // same mathematical state, including values between the examples in the appendix.
  const live = {
    'fixed-point': {
      min:-22,max:22,step:.01,start:-22,title:amps=>'输入 '+fmt(amps)+' A',
      draw:(_,q) => amps => {
        const scaled=amps*32768/20;
        const wide=Math.sign(scaled)*Math.round(Math.abs(scaled));
        const saturated=Math.min(32767,Math.max(-32768,wide));
        const wrapped=((wide+32768)%65536+65536)%65536-32768;
        const values=[amps,20*saturated/32768,20*wrapped/32768];
        [wide,saturated,wrapped].forEach((code,j)=>{
          q('[data-q15-code="'+j+'"]').textContent=String(code);
          attr(q('[data-q15-dot="'+j+'"]'),{cx:240+7.9*values[j]});
        });
        const note=wide===saturated ? '宽码仍在有符号 16 位范围内，两种结果重合。'
          : '宽码已经超出有符号 16 位范围。饱和运算停在最近的端码，直接截位则从另一端绕回。';
        return {values,note};
      }
    },
    mpc: {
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
      min:0,max:1.296,step:.001,start:0,title:energy=>'净回馈 '+energy.toFixed(3)+' J',
      draw:(_,q) => energy => {
        const voltage=Math.sqrt(48*48+2*energy/.002);
        const margin=55-voltage, x=66+273*energy;
        attr(q('[data-cap-cursor]'),{x1:x,x2:x});
        attr(q('[data-cap-voltage]'),{cx:x,cy:170-9*(voltage-48)});
        attr(q('[data-cap-returned]'),{width:98*energy});
        const note=Math.abs(margin)<1e-8 ? '净回馈量恰为 0.721 J，末压正好 55 V，电压余量为 0 V。'
          : margin>0 ? '新回馈的能量叠在初始储能上。青色条还没碰到紫线，金点也仍在 55 V 之下。'
          : '储能已经越过 55 V 所对应的界线。在相同电容上，末压随总储能的平方根上升。';
        return {values:[energy,voltage,margin],note};
      }
    },
    'current-sensing': {
      min:1858,max:2258,step:1,start:1858,title:code=>'原码 '+code,
      draw:(_,q) => code => {
        const amperesPerCode=3.3/4096/.02;
        const corrected=(code-2058)*amperesPerCode, biased=(code-2048)*amperesPerCode;
        const x=69+.855*(code-1858);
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
        const note=code>=2048 && code<2058 ? '原码还没有到真实零点，金色读数却已到零或转为正值。两条线的过零位置相差 10 码。'
          : '原码每走一步，A 相变化约 0.0403 A。C 相取自固定的第二个样本，B 相须向相反方向变化，三相之和才仍为零。';
        return {values:[corrected,biased,corrected],note};
      }
    },
    thermal: {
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
    'angle-delay': {
      min:0,max:6000,step:50,start:0,title:v=>fmt(v)+' rpm',
      draw:(_,q) => v => {
        const lag=360*4*(v/60)*50e-6;
        delayPicture(q,v,lag);
        return {values:[v,lag,lag],note:'在固定的 50 µs 内，机械转速越高，电角变化越大。图中的补角取恒速模型的预测量。'};
      }
    },
    timing: {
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
      min:27,max:28,step:.01,start:27,title:v=>'输入 '+fmt(v)+' Hz',
      draw:(_,q) => spectrumModel(q)
    },
    'current-loop': {
      min:0,max:2,step:.01,start:0,title:v=>fmt(v)+' ms',
      draw:card => v => {
        const rate=2*Math.PI*400;
        const error=10*Math.exp(-rate*v/1000);
        const feedback=10-error;
        const voltage=.0012*rate*error+.12*feedback;
        const values=[feedback,error,voltage];
        trackPicture(card,v,2,values);
        return {values,note:'随着电流接近 10 A，用来改变电流的电压逐步减小，所需电压趋向 1.2 V 的电阻压降。'};
      }
    },
    experiment: {
      min:0,max:1,step:.01,start:0,title:v=>'阶跃后 '+fmt(v)+' s',
      draw:card => v => {
        const error=Math.exp(-v/.2);
        const feedback=1-error;
        const values=[v,feedback,error,.2*feedback];
        trackPicture(card,v,1,values);
        return {values,note:'上图从起点到游标的填色面积，对应下图绿点的高度。当前误差越小，游标每向右一步新增的面积就越小。'};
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
      attr(q('[data-field-part="'+i+'"]'),{x1:x,y1:y,x2,y2});
      x=x2;y=y2;
      return Math.abs(current)<.005?'0.00':(current>0?'+':'−')+Math.abs(current).toFixed(2);
    });
    attr(q('[data-field-result]'),{transform:'rotate('+(-electricalAngle)+' 120 108)'});
    q('[data-field-currents]').textContent=samples.join(' / ');
    const tip=a=>(237+62*Math.cos(angle(a))).toFixed(3)+' '+(99-62*Math.sin(angle(a))).toFixed(3);
    attr(q('[data-slip-field]'),{transform:'rotate('+(-fieldAngle)+' 237 99)'});
    attr(q('[data-slip-shaft]'),{transform:'rotate('+(-shaftAngle)+' 237 99)'});
    const wedge=fieldAngle>shaftAngle ? 'M237 99L'+tip(shaftAngle)+'A62 62 0 0 0 '+tip(fieldAngle)+'Z' : '';
    attr(q('[data-slip-sector]'),{d:wedge});
    attr(q('[data-slip-field-turns]'),{width:248*fieldTurns/6.25});
    attr(q('[data-slip-shaft-turns]'),{width:248*shaftTurns/6.25});
    q('[data-slip-field-count]').textContent=reading(fieldTurns)+' 圈';
    q('[data-slip-shaft-count]').textContent=reading(shaftTurns)+' 圈';
    q('[data-slip-speed]').textContent='转轴 '+shaftRpm+' rpm';
    q('[data-slip-time]').textContent=fmt(ms)+' ms';
    q('[data-slip-gap]').textContent='机械角差 '+fmt(fieldAngle-shaftAngle)+'°';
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
    const calculate = model?.draw(card,q);
    const jumpButtons = new Map(Array.from(card.querySelectorAll('[data-demo-jump]'),
      button => [Number(button.dataset.demoJump),button]));
    let activeJump=null;
    const checkpoints = new Map(model ? data.frames.map(frame => [frame.position,frame]) : []);
    let position=model?.start??data.startIndex??0, timer=null, autoFrame=null;
    let referenceValues=null, shownValues;
    const rotorLesson=card.dataset.lesson==='machine-comparison';
    const bridge=card.dataset.lesson==='deadtime' ? DeadtimeLesson.mount(card,stop) : null;
    let rotorElapsed=250;
    const rotorTime=rotorLesson && q('[data-rotor-ms]');
    const rotorRead=rotorLesson && q('[data-rotor-read]');
    const fw=card.dataset.lesson==='weakening' && q('[data-fw-id]');
    const fwRead=fw && q('[data-fw-read]');
    const customOption=fw && new Option('自定直轴电流','adjusted');
    if(fw) {
      customOption.disabled=true;
      fw.addEventListener('input',()=>{stop();changeField(Number(fw.value));});
    }
    if(rotorTime?.addEventListener) rotorTime.addEventListener('input',()=>{stop();moveRotor(Number(rotorTime.value));});
    let movingToMinimum=Boolean(model && model.start>model.min);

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
      meters.forEach(({row,output,difference}, j) => {
        const {min,max,unit}=data.series[j], value=values[j];
        const fraction=(value-min)/(max-min), base=Math.max(0,Math.min(1,(0-min)/(max-min)));
        row.style.setProperty('--start',(Math.min(base,fraction)*100)+'%');
        row.style.setProperty('--end',(Math.max(base,fraction)*100)+'%');
        const printed=withUnit(value,unit);
        if (output.textContent!==printed) output.textContent=printed;
        if (!referenceValues) return;
        const delta=shownNumber(value)-shownNumber(referenceValues[j]);
        const changeUnit=unit==='%'?'个百分点':unit;
        difference.textContent = !delta ? '同值' : unit==='0/1' ? '状态改变' : (delta>0?'+':'−')+reading(Math.abs(delta))+' '+changeUnit;
        difference.dataset.changed=String(Boolean(delta));
      });
    }

    function setReference(frame, at) {
      referenceValues=frame?.values??null;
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
    }

    function sweepField(){
      if(position===0 || Number(fw.value)<=-45)show(1);
      const start=performance.now(),initial=Number(fw.value);
      const frame=t=>{
        const current=Math.max(-45,Math.round(10*(initial-(t-start)/175))/10);
        changeField(current);
        if(current===-45)stop();
        else autoFrame=requestAnimationFrame(frame);
      };
      autoFrame=requestAnimationFrame(frame);
    }

    function changeField(value) {
      const index=data.frames.findIndex(f=>f.point.speed===data.frames[position].point.speed && f.point.id===value);
      if(index>=0){show(index);return;}
      const custom=drawWeakening(scenes[position],data.frames[position],data.motor,value);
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
      const frame=model?calculate(position):data.frames[position];
      const checkpoint=checkpoints.get(position);
      const heading=checkpoint?.label ?? (model?model.title(position):frame.label);
      const observation=checkpoint?.note ?? frame.note;
      if (!namedCases) input.setAttribute('aria-valuetext',heading);
      if (caption.textContent!==heading) caption.textContent=heading;
      if (note.textContent!==observation) note.textContent=observation;
      const selected=jumpButtons.get(position);
      if (selected!==activeJump) {
        activeJump?.removeAttribute('aria-current');
        selected?.setAttribute('aria-current','true');
        activeJump=selected;
      }
      if (!model) {
        if (bridge) bridge.select(frame);
        if (rotorLesson) {
          moveRotor(rotorElapsed);
        }
        if(fw) {
          fw.value=frame.point.id;
          fwRead.textContent=fmt(frame.point.id)+' A';
          drawWeakening(scenes[position],frame,data.motor,frame.point.id);
        }
        counter.textContent = (position+1)+' / '+data.frames.length;
        scenes.forEach((scene,j) => {
          scene.classList.toggle('is-active',j===position);
          scene.setAttribute('aria-hidden',String(j!==position));
        });
      }
      renderReadouts(frame.values);
      explain(frame);
    }

    function stop() {
      if (timer!==null) {clearInterval(timer);timer=null;}
      if (autoFrame!==null) {cancelAnimationFrame(autoFrame);autoFrame=null;}
      play.textContent='播放';
      play.setAttribute('aria-pressed','false');
    }

    function playSweep() {
      if (position===model.max) {
        show(model.start);
        movingToMinimum=model.start>model.min;
      }
      const startedAt=performance.now(), from=position;
      const fullRange=model.max-model.min;
      const distanceToTurn=movingToMinimum ? from-model.min : 0;
      const duration=5200;
      function draw(time) {
        const distance=(time-startedAt)*fullRange/duration;
        movingToMinimum=distance<distanceToTurn;
        const raw=movingToMinimum ? from-distance : from-distanceToTurn+(distance-distanceToTurn);
        const rounded=model.min+Math.round((raw-model.min)/model.step)*model.step;
        const next=Number(Math.min(model.max,rounded).toFixed(6));
        if (next!==position) show(next);
        if (position===model.max) stop();
        else autoFrame=requestAnimationFrame(draw);
      }
      autoFrame=requestAnimationFrame(draw);
    }

    function playRotor() {
      if (rotorElapsed>=250) rotorElapsed=0;
      const startedAt=performance.now()-rotorElapsed*20;
      function draw(time) {
        // A five-second slow-motion replay represents a quarter second of motion.
        rotorElapsed=Math.min(250,Math.max(0,time-startedAt)/20);
        moveRotor(rotorElapsed);
        if (rotorElapsed===250) stop();
        else autoFrame=requestAnimationFrame(draw);
      }
      draw(performance.now());
    }

    play.addEventListener('click',() => {
      if (timer!==null || autoFrame!==null) {stop();return;}
      play.setAttribute('aria-pressed','true');
      play.textContent='暂停';
      if (fw) {sweepField();return;}
      if (model) {playSweep();return;}
      if (bridge) {
        const from=bridge.time>=bridge.end ? 0 : bridge.time, start=performance.now();
        function advance(now) {
          const t=Math.min(bridge.end,from+(now-start)/160);
          bridge.seek(t);
          if (t===bridge.end) stop();
          else autoFrame=requestAnimationFrame(advance);
        }
        autoFrame=requestAnimationFrame(advance);
        return;
      }
      if (rotorLesson) {playRotor();return;}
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
    input.addEventListener(namedCases?'change':'input',()=>selectPosition(Number(input.value)));
    if (card.dataset.lesson==='foc') {
      q('[data-park-position-control]').hidden=false;
      q('[data-park-position]').addEventListener('input',()=>selectPosition(position));
    }
    const scrub = model && q('[data-demo-scrub]');
    if (scrub) {
      function readPointer(event) {
        const transform = scrub.getScreenCTM();
        if (!transform) return;
        const point = new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
        const fraction = Math.max(0,Math.min(1,(point.x-scrub.x.baseVal.value)/scrub.width.baseVal.value));
        const ticks = Math.round(fraction*(model.max-model.min)/model.step);
        show(Number((model.min+ticks*model.step).toFixed(6)));
      }
      scrub.addEventListener('pointerdown',event=>{
        if (!event.isPrimary || event.button!==0) return;
        event.preventDefault();
        stop();
        input.focus({preventScroll:true});
        scrub.setPointerCapture(event.pointerId);
        readPointer(event);
      });
      scrub.addEventListener('pointermove',event=>{
        if (scrub.hasPointerCapture(event.pointerId)) readPointer(event);
      });
      scrub.addEventListener('pointerup',event=>{
        if (!scrub.hasPointerCapture(event.pointerId)) return;
        readPointer(event);
        scrub.releasePointerCapture(event.pointerId);
      });
    }
    for (const [value,button] of jumpButtons) {
      button.disabled=false;
      button.addEventListener('click',()=>selectPosition(value));
    }
    reference.hidden=false;
    referenceToggle.addEventListener('click',()=>{
      if (referenceValues) {setReference(null);return;}
      stop();
      setReference({label:caption.textContent+(fw?' · '+fwRead.textContent:''), values:shownValues},position);
    });
    const pair=Array.from(document.querySelectorAll('[data-lesson-compare-jump]'));
    if (pair.length===2) {
      pair[0].closest('table').querySelector('[data-compare-hint]').hidden=false;
      const [a,b]=pair.map(button=>Number(button.dataset.lessonCompareJump));
      for (const [button,value,other] of [[pair[0],a,b],[pair[1],b,a]]) {
        button.disabled=false;
        button.addEventListener('click',()=>{
          selectPosition(value);
          setReference(model ? checkpoints.get(other) : data.frames[other],other);
          card.scrollIntoView({block:'start'});
          input.focus({preventScroll:true});
        });
      }
    }
    q('[data-case-hint]').hidden=false;
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
    if ('IntersectionObserver' in window) {
      const observer=new IntersectionObserver(entries => {if(!entries[0].isIntersecting)stop();});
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
  }
})();
