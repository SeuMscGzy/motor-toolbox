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
      const tail=add('line',{x1:x,y1:y,x2:x,y2:y,stroke:col,'stroke-width':2.2});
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
    'hw-inverter'(v,i){
      const {window_us:duration}=data.model;
      const n=Math.round(data.frames[i].freq_kHz*duration/1000);
      const count=svg.querySelector('[data-scene-step="'+i+'"] [data-edge-count] text');
      const marks=[];
      for(let j=0;j<n;j++){
        for(const q of [.25,.75]){
          const x=60+(j+q)*360/n;
          marks.push(rect(x-3.5,48,7,60,gold,.4,2));
        }
      }
      const sweep=line(0,44,0,111,ink,1.7),probe=dot(0,0,ink,4.4);
      let previous=-1;
      painters.push(progress=>{
        const passed=Math.floor(progress*n*2+.5);
        const x=60+progress*360;
        move(sweep,x,0);
        move(probe,x,passed%2?58:98);
        if(passed===previous)return;
        previous=passed;
        marks.forEach((mark,j)=>mark.setAttribute('opacity',j<passed ? .52 : .04));
        count.textContent='开通 '+Math.ceil(passed/2)+' 次　关断 '+Math.floor(passed/2)+' 次';
      });
    },
    'hw-gate-drive'(v,i){
      const {gate_nC:qg}=data.model;
      const [us,charge,drop]=v,cap=data.frames[i].cap_nF,first=qg/cap;
      const spent=svg.querySelector('[data-scene-step="'+i+'"] [data-charge-fill]');
      const [c,tail]=spent.querySelectorAll('rect');
      const cursor=dot(0,0,ink,4,violet);
      const tNow=label(244,27,'',ink,'middle');
      painters.push(p=>{
        const s=clamp(p/(us===0?.84:.25)),r=clamp((p-.25)/.75);
        c.setAttribute('width',2*qg*s);
        tail.setAttribute('width',2*(charge-qg)*r);
        move(cursor,60+3.6*us*r,201-38*(first*s+(drop-first)*r));
        // The time origin is the end of gate charging, not the start of the transition.
        tNow.textContent=p>=1?'':s<1?'栅极充电':num(us*r,0)+' µs';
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
      const y=row(45);
      if(i===0){
        for(const [j,cx] of [122,358].entries()){
          const glow=rect(cx-94,101,188,73,j?gold:blue,.07,8);
          run([[cx-50,202],[cx+50,202]],j?gold:blue,j*.45,j*.45+.45,1.7);
          painters.push(t=>glow.setAttribute('opacity',.18*Math.sin(PI*clamp((t-j*.45)/.45))));
        }
      }else if(i===1){
        // Show the two probes together. Do not imply a current path between them.
        for(const [j,ends] of [[[184,136],[86.5,136+32.5*Math.sqrt(3)]],[[420,136],[355,136]]].entries()){
          for(const [cx,cy] of ends){
            const ring=dot(cx,cy,'none',10,j?gold:blue,2.2);
            painters.push(t=>{
              const phase=clamp(2*t-j),pulse=Math.sin(PI*phase);
              settings(ring,{r:8+5*pulse,opacity:pulse});
            });
          }
        }
      }else{
        const n=[127,146],a=[217,146],b=[82,146+45*Math.sqrt(3)];
        run([n,a],blue,.03,.33,2.8);run([n,b],gold,.3,.59,2.8);
        if(i===3)run([b,a],violet,.57,.99,3.1);
        else trace(arc(...n,24,-120,0,green,2),.35,.6);
      }
      label(240,y+30,['能否把这两个数直接相减？','电压表的两支表笔各接在哪里？','以星点 N 为参考，画出两支相电压相量','线电压有效值为 398.37 V，与标称值相差约 1.63 V'][i],green);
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
    'sample-pair'(v,i) {
      const layer=svg.querySelector('[data-scene-step="'+i+'"]');
      const [,second,mean]=layer.querySelectorAll('[data-pair-point]');
      const report=layer.querySelector('[data-pair-report]');
      line(184,260,410,260,violet,1.5,'3 4');
      const clock=dot(0,0,ink,4.6,slate);
      const elapsed=line(184,260,184,260,green,2.2);
      elapsed.after(clock);
      const msg=label(240,315,'',ink);
      let last='';
      painters.push(t=>{
        // The midpoint is a timestamp, not a third conversion. The average uses BOTH samples.
        move(clock,71+339*t,260);
        second.setAttribute('opacity',t<2/3?0:1);
        mean.setAttribute('opacity',t<.69?0:1);
        report.setAttribute('opacity',t<1?0:1);
        elapsed.setAttribute('d','M184 260 H'+Math.max(184,71+339*t));
        const detail=t<1/3?'第一点读到 '+num(v[0])+' A，还缺第二点。':
          t<2/3?'到了时间中点，第二次采样还没有发生。':
          t<1?'可以计算均值了，时间戳取两点中间的 20 µs。':
          '反馈延迟  40 − 20 = 20 µs';
        if(detail!==last){msg.textContent=detail;last=detail;}
      });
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
      const [rate,full,pre]=v,post=full-pre,y=row(186);
      const x=t=>240+t,first=Math.max(-200,-pre),last=Math.min(200,post);
      label(31,y+26,'相对触发时刻 (ms)',ink,'start');
      label(449,y+26,'采样间隔 '+num(1000/rate)+' µs',blue,'end');
      const t0=-120,t1=150;
      rect(x(first),y+44,-first,70,blue,.13,0);
      rect(x(0),y+44,last,70,gold,.12,0);
      for(const t of [-200,t0,0,t1,200]) {
        const col=t===0?ink:t===t0||t===t1?violet:faint;
        line(x(t),y+40,x(t),y+118,col,t===0?1.6:1,t===0?'':'3 4');
        label(x(t),y+138,t===0?'触发':(t>0?'+':'')+num(t),col===faint?ink:col,'middle',14);
      }
      // An illustrative dropout begins before the trigger, deepens at t=0
      // and recovers at +150 ms. Crop it in physical time, not path length.
      const signal=[[-200,54],[t0,54],[t0,75],[0,75],[0,105],[t1,54],[200,54]];
      path(signal.map(([t,h])=>[x(t),y+h]),faint,1.8);
      const recorded=[];
      for(let i=1;i<signal.length;i++) {
        const [a,u]=signal[i-1],[b,w]=signal[i];
        if(b<first || a>last)continue;
        if(a===b){
          if(first<a && last>a)recorded.push([x(a),y+u],[x(b),y+w]);
          continue;
        }
        const lo=Math.max(a,first),hi=Math.min(b,last);
        if(hi>lo)for(const t of [lo,hi])recorded.push([x(t),y+u+(w-u)*(t-a)/(b-a)]);
      }
      // The final timestamp is one interval before the end of the nominal
      // window. The overview has 1 ms per drawing unit.
      run(recorded,green,.02,.94,3.1);
      const verdict=pre>120?'起点前有记录':pre===120?'恰从变化处开始':'缺少起点';
      const ending=post>150?'恢复结束可见':post===150?'末点早于恢复结束':'恢复结束未记录';
      label(31,y+170,verdict,pre>120?green:gold,'start');
      label(449,y+170,ending,post>150?green:gold,'end');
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
      const times=data.frames[i].times_ms;
      const rows=[...svg.querySelectorAll('[data-scene-step="'+i+'"] [data-stamp-row]')];
      const worst=times.reduce((best,time,j)=>Math.abs(time-j)>Math.abs(times[best]-best)+1e-8?j:best,0);
      let last=-1;
      painters.push(t=>{
        const k=t===1?worst:Math.floor(t*times.length);
        if(k===last)return;
        rows.forEach((row,j)=>row.setAttribute('display',j===k?'inline':'none'));
        last=k;
      });
    },
    'test-metrics'(v,i) {
      const errors=data.frames[i].errors,y=row(176);
      const total=errors.reduce((s,e)=>s+e*e,0),rms=Math.sqrt(total/errors.length);
      label(28,y+26,'各拍误差的平方 (A²)',ink,'start');
      label(448,y+26,'平方和 '+num(total)+' A²',green,'end');
      for(const [j,e] of errors.entries()){
        const x=115+89*j,a=Math.abs(e)*12,c=e>=0?blue:gold;
        const block=rect(x-a/2,y+83-a,a,a,c,.84,0);
        line(x-29,y+83,x+29,y+83,faint,1.15);
        label(x,y+104,num(e*e),e===0?ink:c);
        // Once all four source areas are visible, show what equal sharing
        // would give. It is an area calculation, not four new measurements.
        painters.push(t=>{
          const width=clamp((t-j*.10)*4)*a;
          settings(block,{width,height:width,y:y+83-width,x:x-width/2});
        });
      }
      line(30,y+117,450,y+117,faint,.9);
      label(28,y+149,'均分',ink,'start');
      for(let j=0;j<errors.length;j++){
        const x=91+j*33,edge=rms*12;
        const tile=rect(x-edge/2,y+142-edge/2,edge,edge,green,.93,0);
        settings(tile,{'data-rms-square':j});
        painters.push(t=>{
          const w=clamp((t-.62)/.29)*edge;
          settings(tile,{width:w,height:w,x:x-w/2,y:y+142-w/2});
        });
      }
      label(448,y+149,'√('+num(total)+' ÷ 4) = '+num(rms)+' A',green,'end',17);
    },
    'hil-verdict'(v,i) {
      const active=svg.querySelector('[data-scene-step="'+i+'"]');
      const trials=[...active.querySelectorAll('[data-hil-variant]')];
      const probe=dot(0,57,ink,4.8,green,2.1);
      const stem=line(0,63,0,78,green,1.8);
      const focus=add('rect',{x:0,y:82,width:38,height:41,rx:6,stroke:green,'stroke-width':1.6,fill:'none'});
      const mark=trials.length?null:line(0,205,0,290,ink,1.5);
      painters.push(t=>{
        const at=Math.min(5,Math.floor(t*6/(trials.length ? .52:1)));
        const x=46+61*at;
        move(probe,x,0);move(stem,x,0);move(focus,x-19,0);
        const opacity=t<(trials.length ? .52:.97)?1:0;
        for(const e of [probe,stem,focus])e.setAttribute('opacity',opacity);
        if(mark){move(mark,x,0);mark.setAttribute('opacity',opacity);}
        for(let j=0;j<trials.length;j++){
          const phase=(t-.48)*trials.length/.46;
          trials[j].setAttribute('opacity',.23+.77*clamp((phase-j)*3.8));
        }
      });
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
