'use strict';
/* A timed reading of discrete experiments. The chart retains the selected
   sample. The overlay follows a physical path or reconstructs a calculation,
   and never interpolates two distinct observations into a new sample. */
window.createLessonMotion = (card,data) => {
  const svg=card.querySelector('figure svg'), name=card.dataset.lesson;
  if (!svg || !svg.viewBox || !data.frames.length) return;
  const ns='http://www.w3.org/2000/svg';
  const blue='#81deed', gold='#ffca85', green='#96edc1', violet='#d7b5ff',
    ink='#eaf6f7', faint='#658891', slate='#102939', rose='#ffab9a';
  const PI=Math.PI,rad=a=>a*PI/180, clamp=(t,a=0,b=1)=>Math.max(a,Math.min(b,t));
  const num=(v,d=2)=>String(Number(v.toFixed(d))).replace('-','−');
  const settings=(el,attrs)=>{for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;};
  const oldHeight=svg.viewBox.baseVal.height;
  const root=document.createElementNS(ns,'g');
  settings(root,{'class':'lesson-motion','data-motion':name,'aria-hidden':true,'pointer-events':'none',
    'stroke-linecap':'round','stroke-linejoin':'round'});
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let painters=[];
  const add=(tag,attrs,parent=root)=>{
    const el=document.createElementNS(ns,tag);
    settings(el,attrs);parent.append(el);return el;
  };
  const path=(pts,col=blue,w=2,dash='',fill='none')=>add('path',{
    d:'M'+pts.map(([x,y])=>x.toFixed(2)+' '+y.toFixed(2)).join('L'),stroke:col,'stroke-width':w,fill,...(dash?{'stroke-dasharray':dash}:{})});
  const line=(a,b,c,d,s=blue,w=2,dash='')=>path([[a,b],[c,d]],s,w,dash);
  const dot=(cx,cy,fill=ink,r=4,stroke=slate,w=1.5)=>add('circle',{cx,cy,r,fill,stroke,'stroke-width':w});
  const label=(x,y,text,c=ink,anchor='middle',size=15)=>{
    const el=add('text',{x,y,fill:c,stroke:'none','text-anchor':anchor,'font-weight':'500','font-size':size});
    el.textContent=text;return el;
  };
  const rect=(x,y,width,height,fill=blue,opacity=.12,rx=3)=>add('rect',{x,y,width,height,rx,fill,opacity});
  const row=(space=85)=>{
    const y=oldHeight;
    svg.setAttribute('viewBox','0 0 480 '+(y+space));
    line(25,y+2,455,y+2,faint,.8,'3 4');
    return y;
  };
  const move=(el,x,y)=>el.setAttribute('transform','translate('+x+' '+y+')');
  const follow=(el,fn,a=0,b=1)=>painters.push(p=>{const t=clamp((p-a)/(b-a));move(el,...fn(t));});
  const point=(x,y,r,a)=>[x+r*Math.cos(rad(a)),y-r*Math.sin(rad(a))];
  const arc=(x,y,r,a,b,c,w=2)=>path(Array.from({length:65},(_,j)=>point(x,y,r,a+(b-a)*j/64)),c,w);
  function trace(el,duration=1,delay=0) {
    const len=el.getTotalLength();
    if (len>0) {
      el.setAttribute('stroke-dasharray',len+' '+(len+2));
      painters.push(t=>el.setAttribute('stroke-dashoffset',(1-clamp((t-delay)/duration))*len));
    }
    return el;
  }
  function run(pts,c,from=0,to=1,wide=2) {
    const line=path(pts,c,wide);
    const n=line.getTotalLength();
    if(n<.01)return;
    // Keep the full path as a dim guide. Only the calculated distance has
    // a solid stroke, and the ring stops at this step's actual endpoint.
    const guide=line.cloneNode(false);
    settings(guide,{opacity:'.16','stroke-width':wide+.8});
    line.before(guide);
    const halo=dot(0,0,c,8.3,'none',0);
    const mark=dot(0,0,ink,3.4,c,1.3);
    trace(line,to-from,from);
    painters.push(t=>{
      const v=clamp((t-from)/(to-from)),pt=line.getPointAtLength(n*v);
      move(mark,pt.x,pt.y);move(halo,pt.x,pt.y);
      const alpha=Math.min(1,20*v,20*(1-v));
      mark.setAttribute('opacity',alpha);
      halo.setAttribute('opacity',.23*alpha);
    });
    return line;
  }
  function flow(a,b,col,cycles=4) {
    const [x,y]=a,[u,v]=b;
    for(let j=0;j<3;j++) {
      const tail=line(x,y,x,y,col,2.2);
      const ball=dot(0,0,ink,2.8,col,1);
      painters.push(p=>{
        const t=(p*cycles+j/3)%1;
        const k=Math.max(0,t-.14),cx=x+(u-x)*t,cy=y+(v-y)*t;
        const alpha=p>0&&p<1?Math.min(1,7*t,7*(1-t)):0;
        move(ball,cx,cy);
        settings(tail,{x1:x+(u-x)*k,y1:y+(v-y)*k,x2:cx,y2:cy,opacity:alpha*.72});
        ball.setAttribute('opacity',alpha);
      });
    }
  }
  const fn={
    'hw-motor'(v,i){
      const delta=i===0||i===2, y=row(101), origin=y+49;
      // A full electrical period. The phase of u_AB leads u_AN by 30 degrees.
      const wave=(value,offset,c)=>{
        const pts=Array.from({length:145},(_,j)=>[29+j*1.79,origin-30*value/400*Math.sin(j*PI/72+offset)]);
        path(pts,c,2);
        follow(dot(0,0,c,4),t=>[29+t*257.76,origin-30*value/400*Math.sin(t*2*PI+offset)]);
      };
      line(29,origin,288,origin,faint,1);
      wave(v[0],PI/6,blue);
      if(delta) {
        path(Array.from({length:145},(_,j)=>[29+j*1.79,origin-30*v[0]/400*Math.sin(j*PI/72+PI/6)]),gold,2.2,'7 7');
      } else wave(v[1],0,gold);
      label(313,y+31,'线电压 A–B',blue,'start');
      label(313,y+54,'绕组 '+(delta?'A–B':'A–N'),gold,'start');
      label(313,y+79,delta?'两条波形重合':'相位差 30°',ink,'start');
    },
    'hw-inverter'(v,i){
      const n=Math.round(v[1]), y=row(96),left=72,w=336/n,edges=[];
      // A 50 percent gate pattern illustrates the event count only.
      for(let j=0;j<n;j++){
        const x=left+w*j;
        path([[x,y+60],[x+w/4,y+60],[x+w/4,y+26],[x+3*w/4,y+26],[x+3*w/4,y+60],[x+w,y+60]],blue,2.3);
        for(const q of [.25,.75]) edges.push(rect(x+w*q-2.5,y+16,5,54,gold,.68));
      }
      const mark=line(0,y+12,0,y+66,ink,1.6);
      follow(mark,t=>[72+336*t,0]);
      follow(dot(0,0,gold,4),t=>[72+336*t,y+((t*n%1)>=.25&&(t*n%1)<.75?26:60)]);
      const count=label(240,y+86,'',ink);
      let before=-1;
      painters.push(t=>{
        const passed=Math.floor(t*n*2+.5);
        if(passed===before)return;
        before=passed;
        edges.forEach((bar,i)=>bar.setAttribute('opacity',i<passed ? .74 : .15));
        count.textContent='门极示意 · 窗内已发生 '+passed+' / '+2*n+' 个开关沿';
      });
    },
    'hw-gate-drive'(v){
      const [us,charge,drop]=v,k=charge / drop,start=80/k;
      const y=row(76),x=77,full=300;
      rect(x,y+20,full,13,ink,.1);
      const cap=rect(x,y+20,0,13,blue,.87), tail=rect(x+full*80/180,y+20,0,13,gold,.88);
      label(78,y+58,'开通 80 nC',blue,'start');
      label(437,y+58,'保持 '+num(charge-80)+' nC',gold,'end');
      const mark=dot(0,0,ink,4,gold);
      painters.push(p=>{
        const s=clamp(p/(us===0?.87:.22)),r=clamp((p-.22)/.78);
        cap.setAttribute('width',full*80*s/180);tail.setAttribute('width',full*(charge-80)*r/180);
        move(mark,75+3.5*us*r,151-29*(start*s+(drop-start)*r));
      });
    },
    'hw-protection'(v) {
      const [a,b,total]=v, y=row(78);
      const max=12;
      const left=t=>58+27*t;
      const trace1=path([[left(0),y+43],[left(a),y+43],[left(a),y+21],[left(max),y+21]],blue);
      const trace2=path([[left(0),y+65],[left(total),y+65],[left(total),y+43],[left(max),y+43]],gold);
      line(328,y+11,328,y+67,ink,1,'3 4');
      label(447,y+26,'识别',blue,'end',14);label(447,y+58,'反馈',gold,'end',14);
      const bar=line(0,41,0,130,ink,1.4), lane=line(0,y+10,0,y+67,ink,1.5);
      const logic=dot(0,0,blue,4),response=dot(0,0,gold,4);
      follow(logic,t=>[left(12*t),y+(12*t<a?43:21)]);
      follow(response,t=>[left(12*t),y+(12*t<total?65:43)]);
      for(const e of [bar,lane])follow(e,t=>[left(12*t),0]);
      for(const e of [trace1,trace2])e.setAttribute('opacity','.92');
    },
    'hw-thermal'(v){
      const [watts,cs,tw]=v;
      flow([118,135],[189,135],blue,watts/4);
      flow([291,135],[362,135],blue,watts/4);
      const y=row(91),yp=c=>y+69-(c-25)*1.04;
      for(const [x,vv,c] of [[67,tw,violet],[240,cs,gold],[413,25,ink]]){
        line(x,y+75,x,yp(vv),faint,1,'2 3');dot(x,yp(vv),c,4);
      }
      run([[67,yp(tw)],[240,yp(cs)],[413,yp(25)]],green);
      label(432,y+23,'温度分布',ink,'end',14);
    },
    selection(v){
      const [rpm,tq]=v;
      const y=row(111);
      const cx=87,cy=y+56,r=35;
      dot(cx,cy,'none',r,faint,1.2);
      for(let j=0;j<12;j++)line(...point(cx,cy,31,j*30),...point(cx,cy,34,j*30),faint,1.3);
      const spoke=add('g',{});
      for(let j=0;j<3;j++)spoke.append(line(cx,cy,...point(cx,cy,26,120*j),blue,2.6));
      spoke.append(dot(cx+26,cy,gold,4));dot(cx,cy,ink,3);
      if(rpm===0){
        // A stationary shaft can carry torque. Indicate the couple, not a displacement.
        trace(arc(cx,cy,41,10,127,gold,2),.72);
        trace(arc(cx,cy,41,190,307,gold,2),.72);
        for(const a of [127,307]) {
          const [u,v]=point(cx,cy,41,a);
          const tip=path([point(u,v,6,a-115),[u,v],point(u,v,6,a-65)],gold,2);
          painters.push(p=>tip.setAttribute('opacity',clamp((p-.65)*7)));
        }
      }
      // 40 ms of shaft motion at 0, 300, 1500 or 3000 r/min.
      painters.push(p=>spoke.setAttribute('transform','rotate('+(-rpm*.24*p)+' '+cx+' '+cy+')'));
      label(151,y+36,'40 ms 内转过 '+num(rpm/1500)+' 圈',blue,'start');
      label(151,y+69,rpm===0?'保持转矩 2 N·m，做功 0 J':'轴上做功 '+num(tq*rpm*2*PI/1500)+' J',gold,'start');
    },
    literature(v,i){
      const y=row(62);
      if(i<2){
        // Read the two terminal definitions before drawing phasors.
        for(const [n,yy] of [111,164].entries()){
          const p=run([[47,yy],[157,yy],[275,yy]],n?gold:blue,.38*n,.5+.38*n);
          if(p)p.setAttribute('stroke-width','1.55');
        }
      }else{
        const n=[155,127],a=[237,127],b=[114,127+41*Math.sqrt(3)];
        run([n,a],blue,.05,.36,3);
        run([n,b],gold,.31,.62,3);
        if(i===3)run([b,a],violet,.60,1,3.2);
        else trace(arc(...n,29,-120,0,green,2),.34,.6);
      }
      label(240,y+37,['400 V 和 230 V 各量在哪两点之间？','相电压接 A、N，线电压接 A、B','同一起点，两相电压相差 120°','从 B 指向 A，长度为相电压的 √3 倍'][i],green);
    },
    'hw-current-chain'(v){
      const [amps,volts,code]=v;
      const y=row(90),target=65+88*volts;
      run([[target,151],[target,151-110*code/4095],[65,151-110*code/4095]],blue,0,1,1.4);
      line(61,y+32,417,y+32,faint,2.3);
      const z=65+88*1.65;
      line(z,y+17,z,y+45,ink,1.5,'3 3');
      run([[z,y+32],[target,y+32]],volts>3.3?gold:blue,0,.7,4);
      dot(target,y+32,gold,4.5);
      label(63,y+68,'标称零点 1.65 V',ink,'start');
      label(421,y+68,'输入 '+num(volts)+' V',gold,'end');
    },
    'hw-position'(v){
      const [s,c]=v;
      const x=132+66*c,y=111-66*s;
      run([[132,111],[x,111]],gold,0,.39,2.8);
      run([[x,111],[x,y]],blue,.35,.76,2.8);
      dot(x,y,violet,3.6);
      const tick=arc(357,111,49,0,v[3],violet,1.6);
      trace(tick,.32,.68);
      // The shaft stays at 30°. Show the phase error separately from the
      // recovered angle, including the case where the amplitude alone changes.
      const target=point(357,111,60,30);
      dot(...target,ink,3.1);
      const end=point(357,111,53,v[3]);
      const read=dot(...end,violet,4.1);
      if(Math.abs(v[3]-30)>.01){
        const difference=arc(357,111,40,30,v[3],gold,3);
        trace(difference,.24,.76);
      }
      painters.push(t=>read.setAttribute('opacity',String(clamp((t-.72)/.18))));
      dot(357,111,ink,2.4);
    },
    'encoder-resolver'(v,i) {
      // Angle changes relative to the preceding count, not the physical speed.
      const m=v[1],prev=i ? data.frames[i-1].values[1] : -360/1024;
      if(!i)for(const [cx,c] of [[129,gold],[351,violet]])run([[cx-35,244],[cx+35,244]],c,.07,.96,2.2);
      for(const [cx,col] of [[129,gold],[351,violet]]){
        const angle=theta=>cx===129?theta:3*theta+15;
        // Mechanical travel and electrical travel share one time variable.
        // Use unwrapped angles to preserve the +270° direction across 360°.
        const start=angle(prev),end=angle(m);
        const needle=svg.querySelector('[data-scene-step="'+i+'"] [data-dial-needle="'+cx+'"]');
        const halo=dot(0,0,col,7,'none',0);
        const tip=dot(0,0,col,3.1,ink,1);
        if(i>0){
          trace(arc(cx,108,59,start,end,col,2.2),1);
          dot(...point(cx,108,59,start),slate,2.7,col,1.4);
        }
        dot(cx,108,ink,3.8,col,1.6);
        painters.push(t=>{
          const a=start+(end-start)*t;
          if(needle)needle.setAttribute('transform','rotate('+(end-a)+' '+cx+' 108)');
          const pt=point(cx,108,62,a);
          move(halo,...pt);move(tip,...pt);
          halo.setAttribute('opacity',String(.26*Math.sin(t*PI)));
        });
      }
    },
    'sample-pair'(v) {
      const y=a=>162-(a-4.4)*108;
      const points=[[71,y(v[0])],[297,y(v[1])]];
      for(let j=0;j<2;j++)run([points[j],[184,y(v[2])]],j?gold:blue,.09,.8,2.4);
      const ring=dot(184,y(v[2]),'none',10,violet,1.3);
      painters.push(t=>ring.setAttribute('opacity',String(clamp((t-.68)/.3))));
    },
    filter(v,i) {
      const x=ms=>55+7.12*ms,y=a=>165-121*a, prev=i?data.frames[i-1].values[2]:0;
      const past=[[55,165]];
      for(let k=0;k<=i;k++){
        const [t,_,val]=data.frames[k].values;
        past.push([x(t),past.at(-1)[1]],[x(t),y(val)]);
      }
      if(past.length>3)path(past.slice(0,-2),violet,1.5);
      run(past.slice(-3),violet,.06,.94,2.3);
      const yy=row(58);
      label(30,yy+35,'本拍增量',ink,'start');
      label(449,yy+35,'(1 − '+num(prev,4)+') ÷ 11 ≈ '+num(v[2]-prev,4),green,'end');
    },
    'motor-model'(v) {
      const [pe,pm]=v;
      for(const [value,x,u,c] of [[pe,132,185,blue],[pm,295,348,gold]]) {
        if(value!==0)flow([value>0?x:u,129],[value>0?u:x,129],c,4);
      }
      flow([240,158],[240,204],violet,3);
      const y=row(63);
      label(38,y+37,'电端 − 机电转换',ink,'start');
      label(444,y+37,num(pe)+' − ('+num(pm)+') = '+num(v[2])+' W',violet,'end',14);
    },
    'modulation-tradeoffs'(v) {
      const value=v[0],x=234-.46*value,u=234+.92*value,shift=-.23*value;
      for(const a of [x,u])line(a,252,a+shift,296,green,1.1,'3 4');
      const g=add('g',{});
      g.append(line(x,252,u,252,ink,2.1),dot(x,252,green,4),dot(u,252,green,4));
      painters.push(t=>{move(g,shift*t,44*t);g.setAttribute('opacity',t===1?0:.87)});
    },
    identify(v){
      const [i,slope,u]=v,mid=240+78*i,end=240+156*u;
      run([[240,59],[mid,59],[mid,114]],blue,0,.53);
      run([[mid,114],[end,114],[end,169]],gold,.53,1);
      const yy=row(78),x=240;
      line(82,yy+41,398,yy+41,faint,1);
      line(x,yy+13,x,yy+67,faint,1,'3 4');
      const graph=path([[97,yy+41+.23*slope],[383,yy+41-.23*slope]],green,2.5);
      trace(graph,.7);dot(x,yy+41,green,3.5);
      label(31,yy+39,'i(t)',green,'start');label(441,yy+38,'t',ink,'end');
    },
    pid(v,i) {
      const x=77+i*108;
      const lanes=[[81,42,blue],[164,4200,gold],[219,210,violet]];
      lanes.forEach(([floor,scale,c],idx)=>{
        const pts=[];
        for(let j=0;j<i;j++){
          pts.push([77+j*108,floor-scale*data.frames[j].values[idx]]);
          pts.push([77+(j+1)*108,floor-scale*data.frames[j].values[idx]]);
        }
        pts.push([x,floor-scale*v[idx]]);
        if(i)trace(path(pts,c,1.7),.38,.27*idx);
        const ring=dot(x,floor-scale*v[idx],'none',10,c,1.5);
        painters.push(t=>ring.setAttribute('opacity',clamp(1-Math.abs(t-(idx+1)/3)*3)));
      });
    },
    'hw-aux-io'(v) {
      const y=row(92),n=v[1],ratio=n===0?1:n===1?0:-1/3;
      // First reflection at the right end. Γ=(ZL-Z0)/(ZL+Z0).
      const x0=103,x1=377;
      line(x0,y+45,x1,y+45,faint,1,'4 3');
      // Keep a reference pulse at rest, including the matched case with no echo.
      path([[x0,0],[x0+13,0],[x0+13,-22],[x0+29,-22],[x0+29,0],[x0+46,0]].map(([x,v])=>[x+55,y+45+v]),blue,1.4,'3 3');
      const pulse=path([[0,0],[0,-22],[16,-22],[16,0]],blue,2.8);
      const echo=path([[0,0],[0,-22*ratio],[16,-22*ratio],[16,0]],gold,2.8);
      const marker=dot(0,0,ink,4.3),markerL=dot(0,0,ink,4.3);
      painters.push(t=>{
        const back=t>.5,x=back?x1-274*(t-.5)*2:x0+274*t*2;
        move(pulse,x-8,y+45);move(echo,x-8,y+45);
        pulse.setAttribute('opacity',back?0:1);
        echo.setAttribute('opacity',back&&ratio!==0?1:0);
        for(const [m,yy] of [[marker,74],[markerL,150]]){
          move(m,x,yy);
          settings(m,{fill:back?gold:blue,opacity:t>=1||back&&!ratio?0:1});
        }
      });
      label(26,y+26,'入射',blue,'start');label(452,y+26,'右端',ink,'end');
      label(240,y+80,'首次反射系数  Γ = '+(ratio===0?'0 · 匹配':ratio===1?'+1 · 同向反射':'−1/3 · 反向反射'),gold);
    },
    can(v,i){
      if(i<2)run([[40,113],[178,113]],gold);
      if(i===2)run([[196,77],[283,77]],blue);
      if(v[3]>0)run([[i===4?240:76,182],[76+8.2*v[3],182]],gold);
      const y=row(81);
      const events=['已写入待用区','尚未获准切换','活动增益已更新','收到控制帧','同一载荷再次到达'];
      label(31,y+47,events[i],ink,'start');
      label(448,y+47,i<3?'活动 Kp = '+num(v[0]/1000):'接收时刻  '+num(v[3])+' ms',i<3?blue:gold,'end');
    },
    state(v,i){
      const paths=[[[29,105],[142,105]],[[149,71],[179,71]],[[302,71],[332,71]],
                   [[394,100],[394,164],[303,164]],[[178,164],[86,164],[86,100]]];
      run(paths[i],green,.05,.8,3);
      const y=row(71);
      const s=['关闭确认','重新使能','收到请求','锁存故障','清故障'];
      for(let j=0;j<5;j++){
        const x=63+j*88;
        if(j<4)line(x,y+22,x+88,y+22,faint,1.2,'4 3');
        dot(x,y+22,j===i?green:slate,5,j===i?green:faint);
        label(x,y+52,s[j],j===i?green:ink,'middle',13.6);
      }
    },
    'hw-bench'(v) {
      const [_,full,pre]=v,y=row(100),a=225-.36*pre,b=225+.36*(full-pre);
      rect(a,y+15,225-a,48,blue,.12);rect(225,y+15,b-225,48,gold,.13);
      line(225,y+10,225,y+67,ink,1);
      const x=225-.36*120;
      line(x,y+9,x,y+66,violet,1.7,'3 3');
      const points=[[81,y+49],[x,y+49],[x,y+21],[225,y+21],[225,y+49],[441,y+49]];
      path(points,faint,1.4);
      let tracePts=pre>=120?[[a,y+49],[x,y+49],[x,y+21]]:[[a,y+21]];
      run([...tracePts,[225,y+21],[225,y+49],[b,y+49]],green,.04,.96);
      label(240,y+86,pre>=120?'示意信号 · 已记录 −120 ms 的变化':'示意信号 · 漏掉了 −120 ms 的变化',pre>=120?green:gold);
    },
    integration(v,i) {
      const y=row(148);
      if(i===0||i===3)run([[151,y+(i?123:80)],[425,y+(i?123:80)]],faint,.1,.93,1.4);
      label(31,y+30,'版本',ink,'start');
      for(const [j,text] of ['编译','主机','实机'].entries())label(178+j*110,y+30,text,ink);
      for(const [r,values] of [i<3?v:data.frames[2].values,i>=3?v:[]].entries()){
        const yy=y+64+43*r,active=r===(i<3?0:1);
        if(active)rect(23,yy-18,431,35,green,.08,6);
        label(49,yy+5,'AB'[r],active?green:faint);
        for(let j=0;j<3;j++) {
          const x=178+110*j;
          if(values[j])run([[x-8,yy],[x-2,yy+6],[x+10,yy-7]],active?green:faint,.2*j,.43+.2*j,2.6);
          else line(x-7,yy,x+7,yy,faint,1.8);
        }
      }
    },
    commissioning(v) {
      const flags=[v[0],!v[1],v[2]];
      for(const [j,b] of flags.entries()){
        const y=47+j*66;
        run([[203,y],[239,y]],b?green:rose,.19*j,.27+.19*j);
        if(!b){
          line(235,y-4,243,y+4,rose,2.6);line(243,y-4,235,y+4,rose,2.6);
        }
      }
      if(v[3])run([[239,47],[239,179],[239,113],[278,113]],green,.63,1);
      const yy=row(72);
      label(27,yy+43,'许可 = '+flags.map(x=>x?1:0).join(' × ')+' = '+v[3],ink,'start');
      label(450,yy+43,v[3]?'条件均满足':['检查未完成','故障未清除','等待新请求'][flags.findIndex(x=>!x)],v[3]?green:gold,'end');
    },
    'signal-workflow'(v,i) {
      const times=[[0,1,2,3],[0,1,2,4],[0,1,1,2],[0,.9,2,3]][i],y=row(109);
      label(34,y+26,'相对理想时刻的偏差',ink,'start');
      line(56,y+68,415,y+68,faint,1.2,'4 4');
      for(let j=0;j<4;j++) {
        const x=65+116*j,dt=times[j]-j,yy=y+68-22*dt;
        if(dt)trace(line(x,y+68,x,yy,gold,2.6),.25,j*.2);
        dot(x,yy,dt?gold:blue,3.8);
        label(x,yy+(dt>=0?-9:-12),num(dt)+' ms',dt?gold:blue,'middle',13.1);
        const cursor=dot(55+times[j]*90,j===2&&times[1]===times[2]?70:99,'none',11,green,2);
        painters.push(t=>cursor.setAttribute('opacity',t>=j/4&&t<(j+1)/4?1:0));
      }
    },
    'test-metrics'(v,i) {
      const errors=[[-2,-2,-2,-2],[-2,2,-2,2],[0,0,0,4],[-.5,.5,-.5,.5]][i],y=row(111);
      label(27,y+28,'误差平方',ink,'start',14);
      label(450,y+28,'总和  '+num(4*v[1]*v[1])+' A²',green,'end',14);
      for(let j=0;j<4;j++){
        const x=136+84*j,a=Math.abs(errors[j])*14,c=errors[j]>=0?blue:gold;
        line(x-30,y+92,x+30,y+92,faint,1.1);
        const block=rect(x-a/2,y+92-a,a,a,c,.64,0);
        painters.push(t=>{
          const width=clamp((t-j*.15)*3)*a;
          settings(block,{width,height:width,y:y+92-width,x:x-width/2});
        });
      }
    },
    'hil-verdict'(v,i) {
      const seq=['000111','000011','001101','0011?1','??0011'][i],y=row(101);
      line(73,y+64,408,y+64,faint,1);
      line(274,y+17,274,y+78,gold,1.2,'3 4');
      label(73,y+24,'禁止反馈',ink,'start',14);
      for(let j=0;j<6;j++) {
        const s=seq[j],x=73+67*j;
        if(s==='?'){label(x,y+56,'?',violet);continue;}
        let yy=y+64-28*Number(s);
        line(x-21,yy,x+21,yy,s==='1'?green:gold,2.5);
      }
      const mark=line(0,y+29,0,y+79,ink,1.5);
      follow(mark,t=>[73+67*Math.min(5,Math.floor(t*6)),0]);
      label(240,y+93,'各点只表示一次采样，问号不补零',ink,'middle',13.4);
    },
    'emc-debug'(v,i) {
      for(const [j,pts] of [[0,[0,2]],[1,[1,3]]]){
        for(const id of pts){
          const [p,c]=data.frames[id].values,x=84+334*id/3;
          const a=dot(x,128-70*p/200,'none',8.4,j?gold:blue,1.4);
          const b=dot(x,245-70*c/10,'none',8.4,j?gold:blue,1.4);
          painters.push(t=>{const o=(t>=.12&&t<.8?j===(i%2):id===i)?1:.18;for(const el of [a,b])el.setAttribute('opacity',o)});
        }
      }
    },
    'fault-diagnosis'(v,i) {
      const prev=data.frames[Math.max(0,i-1)].values;
      const x=174+59*i;
      if(i===0)run([[x-13,64],[x-13,187]],blue,.04,.94,1.5);
      for(let j=0;j<4;j++) {
        const y=75+34*j;
        if(i>0 && v[j]!==prev[j])run([[x-51,y],[x-10,y]],v[j]?green:gold,j*.13,.55+j*.13);
      }
      const y=row(60);
      label(33,y+36,['初始记录','欠压出现','禁止与锁存出现','速度超差出现','欠压清除，其余保持'][i],ink,'start');
      label(446,y+36,i?'间隔 '+(data.frames[i].time_ms-data.frames[i-1].time_ms)+' ms':'起点 0 ms',blue,'end');
    }
  };
  if(!Object.hasOwn(fn,name))return;
  svg.append(root);
  const paint=p=>{
    const progress=reduced.matches?1:clamp(p);
    for(const render of painters)render(progress);
    card.style.setProperty('--case-drawn',progress);
  };
  card.classList.add('case-playback');
  function enter(i,frame) {
    root.replaceChildren();
    painters=[];
    fn[name](frame.values,i);
    paint(1);
  }
  return {enter,paint};
};
