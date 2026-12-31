/* Timed examples use one keyboard and pointer model.  Curves are
 * rebuilt only when the parameter changes.  Scrubbing repaints the cursor
 * and the current reading without recomputing the trajectory. */
(function(doc,model){
  'use strict';
  if(!model)return;
  const box=doc.querySelector('figure.axis-example');
  if(!box)return;
  const svg=box.querySelector('svg'),config=box.querySelector('.ax-config');
  const control=config.querySelector('select,input'),setting=config.querySelector('output');
  const time=box.querySelector('.ax-time input'),stamp=box.querySelector('.ax-time output');
  const play=box.querySelector('button'),notes=config.querySelector('span');
  const ns='http://www.w3.org/2000/svg';
  const ink='#103841',muted='#47616b',green='#006d61',orange='#ac4d1a',blue='#225d97',grid='#d6e3e4';
  function add(tag,attrs={},parent=svg){
    const el=doc.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    parent.append(el);
    return el;
  }
  const d=(v,n=1)=>Number(v.toFixed(n)).toFixed(n).replace('-','−');
  const signed=(v,n=1)=>(v>0?'＋':'')+d(v,n);
  const stroke=(x1,y1,x2,y2,color=grid,width=1,dash='')=>add('line',{x1,y1,x2,y2,stroke:color,'stroke-width':width,'stroke-dasharray':dash});
  function rect(x,y,width,height,fill,rx=0){return add('rect',{x,y,width,height,fill,rx});}
  function label(x,y,str,fill=ink,anchor='start',size=18,weight=500){
    const el=add('text',{x,y,fill,'text-anchor':anchor,'font-size':size,'font-weight':weight});
    el.textContent=str;
    return el;
  }
  function path(data,color,width=3,dash='',fill='none'){
    return add('path',{d:data,stroke:color,'stroke-width':width,'stroke-linecap':'round',
      'stroke-linejoin':'round','stroke-dasharray':dash,fill});
  }
  function dot(color,r=6){
    const point=add('circle',{r,fill:color,stroke:'#ffffff','stroke-width':2.4});
    return (x,y)=>{point.setAttribute('cx',x);point.setAttribute('cy',y);};
  }
  const line=(a,x,y)=>a.map((p,i)=>(i?'L':'M')+x(p).toFixed(2)+' '+y(p).toFixed(2)).join('');
  function legend(x,y,title,color,dash=''){
    stroke(x,y-6,x+28,y-6,color,3,dash);label(x+36,y,title,color,'start',18,600);
  }
  function side(){
    rect(653,5,264,367,'#f1f7f5',12);
    stroke(671,176,899,176,'#c8dcd8');
    label(672,36,'游标读数',ink,'start',19,700);
  }
  function pair(row,title,color=ink){
    const y=[73,112,151,243,282,321,360][row];
    label(672,y,title,muted,'start',17);
    const value=label(899,y,'',color,'end',19,650);
    return v=>value.textContent=v;
  }
  function axis(ticks,y,left){
    for(const v of ticks){
      stroke(left,y(v),632,y(v),v===0?'#97b4b7':grid,1);
      label(left-11,y(v)+6,String(v).replace('-','−'),muted,'end',17);
    }
  }
  function cursor(xAt){
    const a=stroke(0,43,0,167,ink,1.6,'5 4');
    const b=stroke(0,216,0,338,ink,1.6,'5 4');
    return t=>{
      const x=xAt(t);
      for(const el of [a,b])el.setAttribute('transform','translate('+x+' 0)');
      return x;
    };
  }
  function xticks(x,ticks,labels=ticks){
    for(const [i,value] of ticks.entries()){
      const pos=x(value);
      for(const [a,b] of [[43,167],[216,338]])stroke(pos,a,pos,b,grid,1);
      label(pos,364,labels[i],muted,i===ticks.length-1?'end':'middle',17);
    }
    label(7,364,'ms',muted,'start',17);
  }
  function duty(){
    const {rows,initial,reverse}=model.duty(control.value);
    const start=rows[0].ms,end=rows.at(-1).ms,last=rows.length-1;
    setting.value='20 kHz';
    notes.textContent=reverse?'故意反接判向信号，比较正电流区的修正方向。':'过零带 ±0.5 A，装载范围 6% 至 94%。';
    const x=t=>61+571*(t-start)/(end-start),X=p=>x(p.ms);
    const y=i=>105-10*i,u=t=>277-21*t;
    rect(61,y(.5),571,y(-.5)-y(.5),'#cfeee0');
    const ticks=Array.from({length:5},(_,i)=>start+(end-start)*i/4);
    xticks(x,ticks,ticks.map(v=>d(v,1)));
    axis([-5,0,5],y,61);axis([-2.4,0,2.4],u,61);
    label(6,26,'判向电流 / A',ink,'start',19,650);
    legend(269,26,'相电流',green);
    rect(424,13,27,13,'#cfeee0');
    label(460,26,'过零带 ±0.5 A',muted);
    path(line(rows,X,p=>y(p.current)),green,3.4);
    label(6,198,'脉宽修正 / µs',ink,'start',19,650);
    legend(176,198,'直接判向',muted,'3 4');
    legend(335,198,'请求',orange,'7 4');
    legend(467,198,'装载',blue);
    // Compare unfiltered sign correction with the request and actual
    // loaded value. All three series advance once per PWM cycle.
    const step=fn=>rows.map((p,i)=>(i?'H':'M')+X(p).toFixed(2)+(i?'V':' ')+u(fn(p)).toFixed(2)).join('');
    const actual=step(p=>p.actual),request=step(p=>p.ask);
    const back=rows.slice().reverse().map(p=>'H'+X(p).toFixed(2)+'V'+u(p.actual).toFixed(2)).join('');
    path(request+back+'Z','none',0,'','#f9e4d5');
    path(step(p=>p.hard),muted,6,'3 4');
    path(actual,blue,3.7);
    path(request,orange,2.2,'7 5');
    side();label(672,209,'上管指令',ink,'start',19,700);
    const current=pair(0,'相电流',green),ask=pair(1,'请求修正',orange),applied=pair(2,'实际修正',blue);
    const base=pair(3,'原占空比'),want=pair(4,'请求值',orange),loaded=pair(5,'装载值',blue),lost=pair(6,'请求差额');
    const pos=cursor(x),probe=dot(green),mark0=dot(muted,8),mark1=dot(orange,6),mark2=dot(blue,4);
    return {last,initial,duration:reverse?9200:6200,
      at:pt=>pt.x<52||pt.x>646?null:(pt.x-61)*last/571,
      paint(k){
        const p=rows[k],at=pos(p.ms);
        probe(at,y(p.current));mark0(at,u(p.hard));mark1(at,u(p.ask));mark2(at,u(p.actual));
        current(signed(p.current,3)+' A');applied(signed(p.actual,3)+' µs');ask(signed(p.ask,3)+' µs');
        base(d(p.base,3)+'%');want(d(p.request,3)+'%');loaded(d(p.written,3)+'%');lost(signed(p.lost,3)+' V');
        stamp.value=d(p.ms,2)+' ms';
        return '判向电流 '+signed(p.current,3)+' A，原占空比 '+d(p.base,3)+'%，请求 '+d(p.request,3)+'%，装载 '+d(p.written,3)+
          '%，请求修正 '+signed(p.ask,3)+' µs，实际修正 '+signed(p.actual,3)+' µs，差额 '+signed(p.lost,3)+' V';
      }
    };
  }
  function speed(){
    const hz=control.valueAsNumber;
    const {design,rows,lead,peak,recovery,maxIq}=model.speed(hz),all=lead.concat(rows);
    setting.value=hz+' Hz';
    notes.textContent='Kp = '+d(design.kp,3)+'，Ki = '+d(design.ki,2);
    const x=ms=>61+(ms+5)*571/85;
    const yr=rpm=>167-(rpm-576)*124/32,yt=torque=>338-200*torque;
    const X=p=>x(p.ms);
    rect(61,yr(606),571,yr(594)-yr(606),'#ddf3e9');
    xticks(x,[0,20,40,60,80]);
    axis([580,590,600,606],yr,61);
    axis([0,.2,.4,.6],yt,61);
    label(6,27,'转速 / (r/min)',ink,'start',19,650);
    legend(306,27,'转速反馈',green);
    legend(464,27,'给定 600',muted,'6 5');
    stroke(61,yr(600),632,yr(600),muted,1.6,'6 5');
    stroke(x(0),43,x(0),167,muted,1.5,'3 4');
    stroke(x(recovery/10),43,x(recovery/10),167,green,2,'5 5');
    path(line(all,X,p=>yr(p.rpm)),green,3.5);
    dot(green,5)(x(recovery/10),yr(rows[recovery].rpm));
    label(6,197,'转矩 / (N·m)',ink,'start',19,650);
    legend(204,197,'电磁转矩',orange);
    legend(409,197,'负载与摩擦之和',blue,'7 4');
    // Fill the signed area between the two torque histories. A real edge
    // rises vertically at t=0 rather than diagonally over one sample.
    function fillGap(series,fill){
      const edge=line(series,X,p=>yt(p.drive));
      const other=line([...series].reverse(),X,p=>yt(p.drag));
      path(edge+'L'+other.slice(1)+'Z','none',0,'',fill);
    }
    fillGap(rows.slice(0,peak+1),'#fae7d6');
    fillGap(rows.slice(peak),'#dbefe8');
    path(line([...lead,{ms:0,drag:lead.at(-1).drag},...rows],X,p=>yt(p.drag)),blue,2.4,'7 4');
    path(line(all,X,p=>yt(p.drive)),orange,3.5);
    side();
    label(672,209,'本次加载',ink,'start',19,700);
    const n=pair(0,'转速',green),a=pair(1,'电磁转矩',orange),b=pair(2,'阻转矩',blue);
    pair(3,'最低转速')(d(rows[peak].rpm,2)+' r/min');
    pair(4,'降至最低')(d(peak/10)+' ms');
    pair(5,'回稳时间')(d(recovery/10)+' ms');
    pair(6,'交轴电流峰值')(d(maxIq,2)+' A');
    const pos=cursor(x),markDot=dot(green),rot=dot(orange),res=dot(blue,5);
    return {
      last:800,initial:peak,duration:9000,at:pt=>pt.x<52||pt.x>646?null:(pt.x-x(0))*800/(x(80)-x(0)),
      paint(i){
        const p=rows[i],at=pos(p.ms);
        markDot(at,yr(p.rpm));rot(at,yt(p.drive));res(at,yt(p.drag));
        n(d(p.rpm,2)+' r/min');a(d(p.drive,3)+' N·m');b(d(p.drag,3)+' N·m');
        stamp.value=d(p.ms)+' ms';
        return '转速 '+d(p.rpm,2)+' r/min'+'，电磁转矩 '+d(p.drive,3)+' N·m，负载与摩擦之和 '+d(p.drag,3)+' N·m。'+
          '最低转速 '+d(rows[peak].rpm,2)+' r/min，回稳时间 '+d(recovery/10)+' ms。';
      }
    };
  }
  function position(){
    const value=control.valueAsNumber;
    const {rows}=model.position(value);
    setting.value=value+'%';
    notes.textContent='位置增益 20 s⁻¹';
    const x=ms=>65+ms*567/1600;
    const yp=turns=>165-turns*30;
    const top=value===100?.02:value>=80?.06:.24;
    const bottom=value===100?-.01:value>=80?-.02:-.04;
    const yr=turns=>338-(turns-bottom)*122/(top-bottom);
    const X=p=>x(p.ms);
    rect(x(250),43,x(875)-x(250),124,'#edf6f3');
    rect(x(250),216,x(875)-x(250),122,'#edf6f3');
    xticks(x,[0,250,500,875,1125,1375,1600]);
    axis([0,1,2,3,4],yp,65);
    axis(value===100?[-.01,0,.01,.02]:value>=80?[-.02,0,.02,.04,.06]:[0,.08,.16,.24],yr,65);
    label(6,27,'位置 / 转',ink,'start',19,650);
    legend(287,27,'目标位置',muted,'7 5');
    legend(469,27,'实际位置',green);
    label(6,197,'位置差 / 转',ink,'start',19,650);
    legend(287,197,'目标 − 实际',orange);
    label(632,197,'正值为落后',muted,'end',17);
    for(const t of [250,875,1375])for(const [a,b] of [[43,167],[216,338]])stroke(x(t),a,x(t),b,'#92aaa9',1.5,'4 5');
    path(line(rows,X,p=>yp(p.pos)),green,4);
    path(line(rows,X,p=>yp(p.target)),muted,2.7,'7 5');
    const gap=line(rows,X,p=>yr(p.error));
    path(gap+'L632 '+yr(0)+'L65 '+yr(0)+'Z','none',0,'','#f9e5d8');
    path(gap,orange,3.4);
    side();
    const a=pair(0,'目标位置'),b=pair(1,'实际位置',green),e=pair(2,'位置差',orange);
    const state=label(672,209,'',ink,'start',19,700);
    const rate=pair(3,'轨迹速度'),feed=pair(4,'前馈分量'),v=pair(5,'实际速度',green);
    pair(6,'匀速稳态差')(d(4*(1-value/100)/20,3)+' 转');
    const track=cursor(x),ref=dot(muted,6),actual=dot(green,5),err=dot(orange);
    return {
      last:1600,initial:750,duration:11200,at:pt=>pt.x<52||pt.x>646?null:(pt.x-65)*1600/567,
      paint(i){
        const p=rows[i],at=track(p.ms);
        a(d(p.target,4)+' 转');b(d(p.pos,4)+' 转');
        const sign=Math.abs(p.error)<.00005?'0.0000':signed(p.error,4);
        e(sign+' 转');
        state.textContent=i<250?'加速段':i<875?'匀速段':i<1375?'减速段':'到位后';
        rate(d(p.rate,3)+' 转/秒');feed(d(p.rate*value/100,3)+' 转/秒');v(d(p.v,3)+' 转/秒');
        ref(at,yp(p.target));actual(at,yp(p.pos));err(at,yr(p.error));
        stamp.value=i+' ms';
        return state.textContent+'，目标 '+d(p.target,4)+' 转，实际 '+d(p.pos,4)+' 转，位置差 '+sign+' 转。';
      }
    };
  }
  function hall(){
    const mode=control.value;
    const {rows}=model.hall(mode);
    const codes=['001','101','100','110','010','011'];
    const bits=v=>v.toString(2).padStart(3,'0');
    notes.textContent='4 对极　·　计时器 1 µs / 计数';
    const cx=151,cy=156;
    const polar=(angle,r)=>[cx+Math.sin(angle*Math.PI/3)*r,cy-Math.cos(angle*Math.PI/3)*r];
    const sectors=[];
    for(let i=0;i<6;i++){
      const p=polar(i-.5,112),q=polar(i+.5,112);
      sectors.push(path('M'+cx+' '+cy+'L'+p.join(' ')+'A112 112 0 0 1 '+q.join(' ')+'Z','#fff',3,'','#e9f1f0'));
    }
    add('circle',{cx,cy,r:52,fill:'#fff',stroke:'#c3d8d7'});
    const center=label(cx,cy+8,'',green,'middle',27,700);
    const codeLabels=codes.map((code,j)=>{
      const [x,y]=polar(j,82);
      return label(x,y+6,code,green,'middle',19,700);
    });
    label(cx,25,'霍尔扇区 · 顺时针为正',ink,'middle',19,650);
    const x=idx=>340+(idx+.5)*63;
    label(300,25,'三路电平与边沿顺序',ink,'start',19,650);
    label(908,25,'亮带为当前读数',muted,'end',17);
    rect(340,42,567,232,'#f7faf9',6);
    const ribbon=rect(340,42,63,232,'#cdeee2');
    for(let i=1;i<rows.length;i++)stroke(340+i*63,43,340+i*63,274,grid,1.2,'4 4');
    for(let j=0;j<3;j++){
      const y=94+j*59,color=[green,blue,orange][j];
      label(315,y-10,'ABC'[j],color,'middle',21,700);
      const f=rows.map(r=>y-35*((r.code>>(2-j))&1));
      let points='M340 '+f[0];
      for(const [i,v] of f.entries())points+='V'+v+'H'+(340+63*(i+1));
      path(points,color,3.4);
    }
    const digits=rows.map((p,i)=>label(x(i),255,bits(p.code),p.sector<0?orange:ink,'middle',19,650));
    rect(4,290,911,88,'#eff6f4',11);
    const readout=[];
    for(const [j,[left,title]] of [[24,'计时器读数'],[220,'相邻读数间隔'],[437,'机械转速'],[641,'边沿判定']].entries()){
      if(j)stroke(left-22,303,left-22,365,'#cbddda');
      label(left,320,title,muted,'start',17);
      readout.push(label(left,355,'',ink,'start',20,650));
    }
    return {
      last:rows.length-1,initial:mode==='forward'?2:3,duration:8400,
      at:p=>p.x<330||p.x>914||p.y>278?null:(p.x-x(0))/63,
      paint(i){
        const p=rows[i];
        for(const [idx,s] of sectors.entries()){
          s.setAttribute('fill',p.sector===idx?green:p.prev===idx?'#c5e6dc':'#e9f1f0');
          codeLabels[idx].setAttribute('fill',p.sector===idx?'white':green);
        }
        ribbon.setAttribute('x',340+i*63);ribbon.setAttribute('fill',p.sector<0?'#ffe1d2':'#cdeee2');
        center.textContent=bits(p.code);
        center.setAttribute('fill',p.sector<0?orange:green);
        for(const [j,el] of digits.entries())el.setAttribute('font-weight',i===j?750:500);
        const dt=i?(p.us-rows[i-1].us)+' µs':'—';
        const velocity=p.valid?signed(p.held,0)+' r/min':'暂不采用';
        [p.tick+' µs',dt,velocity,p.reason].forEach((s,j)=>{
          readout[j].textContent=s;
          if(j>1)readout[j].setAttribute('fill',p.valid?green:orange);
        });
        stamp.value=(i+1)+' / '+rows.length;
        return '霍尔码 '+bits(p.code)+'，计数 '+p.tick+'，间隔 '+dt+'，'+p.reason+'，转速'+velocity+'。';
      }
    };
  }
  function metrics(columns){
    rect(4,290,911,88,'#eff6f4',11);
    const cells=columns.map(([x,caption],idx)=>{
      if(idx)stroke(x-22,303,x-22,365,'#cbddda');
      label(x,320,caption,muted,'start',17);
      return label(x,355,'',ink,'start',20,650);
    });
    return entries=>{
      entries.forEach(([s,c],i)=>{cells[i].textContent=s;cells[i].setAttribute('fill',c||ink);});
      return columns.map(([,title],i)=>title+' '+entries[i][0]).join('，')+'。';
    };
  }
  function tickGrid(x,y,xt,yt,unit,left,right,top,bottom){
    for(const a of xt){
      stroke(x(a),top,x(a),bottom);
      label(x(a),bottom+29,d(a,0),muted,x(a)===right?'end':'middle',17);
    }
    for(const v of yt){
      stroke(left,y(v),right,y(v),v===0?'#87a7ae':grid,v===0?1.6:1);
      label(left-11,y(v)+6,String(v).replace('-','−'),muted,'end',17);
    }
    label(left-18,bottom+29,unit,muted,'end',17,600);
  }
  function tip(c,sz=8){
    const tri=path('M'+sz+' 0L-'+sz*.65+' '+sz*.72+'V-'+sz*.72+'Z',c,1,'',c);
    return (x,y,angle,col=c)=>{
      tri.setAttribute('transform','translate('+x+','+y+') rotate('+angle+')');
      tri.setAttribute('stroke',col);tri.setAttribute('fill',col);
    };
  }
  function bridge(){
    const volts=+control.value,{rows,cross,at}=model.bridge(volts);
    notes.textContent='初始 4 A　·　反电动势 12 V　·　电感 2 mH';
    const mode=volts>0?'A 上管、B 下管':volts<0?'A 下管、B 上管':'A 下管、B 下管';
    label(8,28,mode+'导通',ink,'start',19,700);
    stroke(393,8,393,261,grid);
    const hi=61,mid=157,lo=251,left=97,right=303;
    label(11,hi+6,'＋',ink,'start',22,600);label(11,lo+6,'−',ink,'start',22,600);
    for(const y of [hi,lo])stroke(41,y,360,y,'#96aeb3',2.6);
    const onA=volts>0,onB=volts<0;
    function pole(x,y,on,key){
      const scale=y===hi?1:-1,col=on?green:'#91a3a8';
      const y1=y+scale*26,y2=mid-scale*29;
      stroke(x,y,x,y1,col,2);
      stroke(x,y2,x,mid,col,2);
      stroke(x,y1,x+(on?0:x===left?-18:18),y2,col,3.4);
      for(const yp of [y1,y2])add('circle',{cx:x,cy:yp,r:4,stroke:col,'stroke-width':2,fill:on?col:'white'});
      label(x===left?66:333,(y1+y2)*.5+6,key,col===green?green:muted,x===left?'end':'start',16,on?700:500);
    }
    pole(left,hi,onA,'上管');pole(left,lo,!onA,'下管');
    pole(right,hi,onB,'上管');pole(right,lo,!onB,'下管');
    const a=onA?hi:lo,b=onB?hi:lo;
    const route=path((volts?'M41 '+a+'H'+left:'M'+left+' '+lo)+'V'+mid+'H'+right+'V'+b+'H'+(volts?41:left),green,4.2);
    const marks=path(route.getAttribute('d'),'white',1.9,'2 17');
    for(const [xx,s,align] of [[left,'A','end'],[right,'B','start']]){
      label(xx+(xx===left?-13:13),mid+6,s,ink,align,19,650);
      for(const yy of [hi,lo,mid])add('circle',{cx:xx,cy:yy,r:4.7,fill:ink});
    }
    add('circle',{cx:200,cy:mid,r:32,fill:'#fff',stroke:ink,'stroke-width':2.5});
    label(200,mid+9,'M',ink,'middle',26,700);
    const U=tip(green),V=tip(green),W=tip(green),P=tip(green);
    const direction=label(200,104,'',green,'middle',17,600);
    const leftPlot=470,rightPlot=902,x=us=>leftPlot+us*(rightPlot-leftPlot)/200,y=i=>53+(8-i)*16.5;
    label(418,28,'电枢电流 / A',ink,'start',19,700);
    if(volts<0)label(899,28,'过零 '+d(cross,1)+' µs',muted,'end',18,550);
    tickGrid(x,y,[0,50,100,150,200],[8,6,4,2,0,-2],'µs',leftPlot,rightPlot,53,236);
    path(line(rows,v=>x(v.us),v=>y(v.i)),green,3.2);
    if(volts<0){
      const start=rows.findIndex(r=>r.i<0);
      path(line([at(cross),...rows.slice(start)],v=>x(v.us),v=>y(v.i)),orange,3.2);
      stroke(x(cross),53,x(cross),236,muted,1.5,'4 5');dot(ink,5)(x(cross),y(0));
    }
    const cur=stroke(0,50,0,236,ink,1.5,'5 4');
    const current=dot(green),negative=dot(orange);
    const readout=metrics([[24,'端电压'],[202,'电枢电流'],[424,'端口功率'],[640,'电能流向']]);
    return {
      last:200,initial:100,duration:8100,
      at:p=>p.x<402||p.y>271?null:(p.x-leftPlot)*200/(rightPlot-leftPlot),
      paint(k){
        const {us,i,power}=rows[k],forward=i>0,c=forward?green:orange;
        stamp.value=us+' µs';
        const move=forward?0:180;
        route.setAttribute('stroke',c);
        // Dash direction follows current, never the command voltage.
        const area=rows[k].area;
        marks.setAttribute('stroke-dashoffset',(-area*.53).toFixed(2));
        U(left,(a+mid)/2,(onA?90:-90)+move,c);V(right,(b+mid)/2,(onB?-90:90)+move,c);
        W(134,mid,move,c);P(267,mid,move,c);
        direction.textContent=forward?'A → B':'B → A';direction.setAttribute('fill',c);
        cur.setAttribute('transform','translate('+x(us)+' 0)');
        current(forward?x(us):-20,y(i));negative(!forward?x(us):-20,y(i));
        return readout([[signed(volts,0)+' V'],[signed(i,Math.abs(i)<.1?3:2)+' A',c],
          [signed(power,1)+' W',power<0?blue:ink],
          [volts===0?'下管续流，母线无电流':power<0?'电机端 → 母线':'母线 → 电机端',power<0?blue:ink]]);
      }
    };
  }
  function emf(){
    const rpm=control.valueAsNumber,s=model.emf(rpm),{rows,phase,rms,flux,freq}=s;
    setting.value=rpm+' r/min';
    notes.textContent='四对极　·　电频率 '+d(freq,freq%1?2:0)+' Hz';
    label(10,28,'相电压与线电压的矢量差',ink,'start',19,700);
    const xc=172,yc=146,r=91*rpm/2250,cos=Math.cos,sin=Math.sin;
    stroke(352,8,352,270,grid);
    add('circle',{cx:xc,cy:yc,r:91,fill:'none',stroke:grid,'stroke-dasharray':'4 5'});
    add('circle',{cx:xc,cy:yc,r,fill:'#f8fbfa',stroke:grid,'stroke-width':1.8});
    stroke(31,yc,310,yc,'#89a8ae',1.5);
    stroke(xc,44,xc,246,'#89a8ae',1.5);
    label(16,265,'A 相',green,'start',17,650);
    label(127,265,'B 相',blue,'start',17,650);
    label(234,265,'A 减 B',orange,'start',17,650);
    function vector(col){
      const seg=stroke(0,0,0,0,col,3.5),head=tip(col,7.6);
      return (x1,y1,x2,y2)=>{
        const angle=Math.atan2(y2-y1,x2-x1);
        for(const [k,v] of Object.entries({x1,y1,x2:x2-6*cos(angle),y2:y2-6*sin(angle)}))seg.setAttribute(k,v);
        head(x2-7*cos(angle),y2-7*sin(angle),angle*180/Math.PI);
      };
    }
    const projA=stroke(0,yc,0,yc,green,1.7,'3 3'),projB=stroke(0,yc,0,yc,blue,1.7,'3 3');
    const range=stroke(0,yc,0,yc,orange,5);
    const av=vector(green),bv=vector(blue),ab=vector(orange);
    dot(ink,4)(xc,yc);
    label(375,28,'电压 / V',ink,'start',19,700);
    legend(541,28,'A 相',green,'6 4');
    legend(665,28,'AB 线电压',orange);
    const x=t=>425+23.75*t,y=v=>145-1.74*v;
    tickGrid(x,y,[0,5,10,15,20],[-50,-25,0,25,50],'ms',425,900,53,237);
    path(line(rows,v=>x(v.ms),v=>y(v.va)),green,2.5,'6 4');
    path(line(rows,v=>x(v.ms),v=>y(v.vab)),orange,3.3);
    const cur=stroke(0,48,0,237,ink,1.6,'5 4'),pointA=dot(green,5),pointAB=dot(orange,6);
    const readout=metrics([[24,'相电压峰值'],[234,'线电压有效值'],[462,'此刻的线电压'],[697,'每相磁链']]);
    return {
      last:400,initial:0,duration:9800,
      at:p=>p.x<412||p.y>271?null:(p.x-425)/23.75*20,
      paint(i){
        const {a,b,ms,va,vab}=rows[i];
        stamp.value=d(ms,2)+' ms';
        const ax=xc+r*cos(a),bx=xc+r*cos(b),ay=yc-r*sin(a),by=yc-r*sin(b);
        av(xc,yc,ax,ay);bv(xc,yc,bx,by);ab(bx,by,ax,ay);
        for(const [p,xx,yy] of [[projA,ax,ay],[projB,bx,by]]){
          p.setAttribute('x1',xx);p.setAttribute('x2',xx);p.setAttribute('y2',yy);
        }
        range.setAttribute('x1',bx);range.setAttribute('x2',ax);
        cur.setAttribute('transform','translate('+x(ms)+' 0)');
        pointA(x(ms),y(va));pointAB(x(ms),y(vab));
        return readout([[d(phase,3)+' V',green],[d(rms,3)+' V',orange],
          [d(vab,3)+' V',orange],[d(flux,4)+' Wb']]);
      }
    };
  }

  function lowpass(){
    const hz=control.valueAsNumber;
    const {gain,phase,fc,response,rows}=model.lowpass(hz);
    setting.value=hz+' Hz';
    notes.textContent='采样 100 Hz　·　时间常数 100 ms　·　输入峰值 20 r/min';
    label(8,28,'速度波动 / (r/min)',ink,'start',18,700);
    legend(232,28,'原始',blue,'6 4');legend(343,28,'滤波后',green);
    const x=t=>59+.465*t,y=v=>145-4.2*v;
    tickGrid(x,y,[0,200,400,600,800,1000],[-20,-10,0,10,20],'ms',59,524,54,236);
    path(line(rows,v=>x(v.ms),v=>y(v.x)),blue,2.4,'5 4');
    path(line(rows,v=>x(v.ms),v=>y(v.y)),green,3.1);
    for(const p of rows)add('circle',{cx:x(p.ms),cy:y(p.y),r:1.9,fill:green});
    const cur=stroke(0,54,0,236,ink,1.6,'5 4'),a=dot(blue,5),b=dot(green);
    stroke(550,7,550,272,grid);
    label(578,28,'幅值比',ink,'start',18,700);
    label(898,28,'截止 '+d(fc,3)+' Hz',muted,'end',18,550);
    const fx=f=>618+14*f,fy=v=>235-176*v;
    tickGrid(fx,fy,[0,5,10,15,20],[0,.5,1],'Hz',618,898,59,235);
    stroke(618,fy(Math.SQRT1_2),898,fy(Math.SQRT1_2),muted,1.5,'4 6');
    path(line(Array.from({length:201},(_,k)=>response(k/10)),p=>fx(p.f),p=>fy(p.gain)),green,3);
    dot(ink,4.8)(fx(fc),fy(Math.SQRT1_2));
    stroke(fx(hz),fy(gain),fx(hz),235,orange,2);
    dot(orange)(fx(hz),fy(gain));
    const readout=metrics([[24,'输入 / (r/min)'],[215,'输出 / (r/min)'],[410,'输出峰值 / (r/min)'],[639,'幅值比'],[782,'相位差']]);
    return {
      last:100,initial:5,duration:8200,
      at:p=>p.x<40||p.x>543||p.y>271?null:(p.x-59)/4.65,
      paint(i){
        const {ms,x:X,y:Y}=rows[i],pos=x(ms);
        stamp.value=ms+' ms';
        cur.setAttribute('transform','translate('+pos+' 0)');a(pos,y(X));b(pos,y(Y));
        return readout([[d(X,2),blue],[d(Y,2),green],[d(20*gain,2),green],[d(gain*100,1)+'%',orange],[d(phase*180/Math.PI,1)+'°']]);
      }
    };
  }
  const create={'duty-adjust':duty,'bridge-reversal':bridge,'emf-scaling':emf,'filter-response':lowpass,
    'speed-balance':speed,'position-following':position,'hall-edges':hall}[box.id];
  if(!create)return;
  let state,frame=0,tick=null,drag=null,dragTarget='',played=false;
  function draw(value){
    frame=Math.max(0,Math.min(state.last,Math.round(value)));
    time.value=frame;
    const text=state.paint(frame);
    time.setAttribute('aria-valuetext',stamp.value+'，'+text);
    svg.setAttribute('aria-label',text);
    play.textContent=tick!==null?'暂停':frame===state.last?'重播':played&&frame?'继续':'播放';
  }
  function pause(){
    if(tick===null)return;
    cancelAnimationFrame(tick);tick=null;
    draw(frame);
  }
  function rebuild(){
    pause();
    const old=frame;
    svg.replaceChildren();
    state=create();
    time.max=state.last;
    if(control.tagName==='SELECT'){if(box.id==='hall-edges'||box.id==='duty-adjust')played=false;}
    else control.setAttribute('aria-valuetext',setting.value);
    draw(played?old:state.initial);
  }
  function manual(idx){pause();played=true;draw(idx);}
  time.addEventListener('input',()=>manual(time.valueAsNumber));
  control.addEventListener(control.tagName==='SELECT'?'change':'input',rebuild);
  play.addEventListener('click',()=>{
    if(tick!==null){pause();return;}
    const start=played&&frame<state.last?frame:0;
    played=true;
    const begin=performance.now();
    const step=now=>{
      const target=start+Math.floor(Math.max(0,now-begin)*state.last/state.duration);
      if(target>=state.last){tick=null;draw(state.last);return;}
      if(target!==frame)draw(target);
      tick=requestAnimationFrame(step);
    };
    tick=requestAnimationFrame(step);draw(start);
  });
  function pick(e){
    const screen=svg.getScreenCTM();
    if(!screen)return;
    const pos=svg.createSVGPoint();pos.x=e.clientX;pos.y=e.clientY;
    const at=pos.matrixTransform(screen.inverse());
    const k=state.at(at);
    const tune=box.id==='filter-response'&&at.x>=585&&at.y<=265;
    const cursor=tune?'ew-resize':k==null?'default':'crosshair';
    if(svg.style.cursor!==cursor)svg.style.cursor=cursor;
    if(k==null&&!tune)return;
    if(e.type==='pointerdown'){
      if(e.button!==0||!e.isPrimary)return;
      drag=e.pointerId;
      svg.setPointerCapture(e.pointerId);
      (tune?control:time).focus({preventScroll:true});
      dragTarget=tune?'tone':'time';
    }
    if(drag!==e.pointerId)return;
    if(dragTarget==='time'&&k!=null)manual(k);
    if(dragTarget==='tone'&&tune){
      const hz=Math.max(1,Math.min(20,Math.round((at.x-618)/14)));
      if(hz!==control.valueAsNumber){control.value=hz;rebuild();}
    }
  }
  svg.addEventListener('pointerdown',pick);
  svg.addEventListener('pointermove',e=>{if(drag===e.pointerId)pick(e);});
  for(const t of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(t,()=>{drag=null;});
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)pause();});
  window.addEventListener('pagehide',pause);
  rebuild();
  box.hidden=false;
  if(window.IntersectionObserver)new IntersectionObserver(([entry])=>{if(!entry.isIntersecting)pause();}).observe(box);
})(document,globalThis.AxisModels);
