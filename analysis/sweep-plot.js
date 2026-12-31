/* Linked frequency and time views. No resampling of the measured response.
   Logarithmic positions belong to measured tones; the crossing is an estimate. */
(function(root){
  'use strict';
  const {fmt,ticks,colors,make}=root.DrivePlot;
  const W=1160,H=418,x0=79,x1=790,side=824,ink='#d6e9e8',muted='#aac7ca',grid='#33525b',
    paper='#102f3a',hot='#ffb797',alert='#ff9986',mono='Consolas, "Microsoft YaHei", monospace';
  const line=(g,x,y,u,v,stroke=grid,width=1,dash='')=>{
    const props={x1:x,y1:y,x2:u,y2:v,stroke,'stroke-width':width};
    if(dash)props['stroke-dasharray']=dash;
    g.append(make('line',props));
  };
  const label=(g,x,y,s,size=14,color=ink,anchor='start',numeric=false,bold=false)=>{
    const attrs={x,y,fill:color,'font-size':size,'text-anchor':anchor,'font-weight':bold?650:450};
    if(numeric)attrs['font-family']=mono;
    g.append(make('text',attrs,s));
  };
  const point=(g,x,y,color,r=4)=>{
    g.append(make('circle',{cx:x,cy:y,r,fill:paper,stroke:color,'stroke-width':2}));
  };
  function frequencyLabels(points,map){
    const low=points[0].f,high=points.at(-1).f;
    if(low===high)return [low];
    const candidates=[low];
    const a=Math.floor(Math.log10(low)),b=Math.floor(Math.log10(high));
    if(high/low<=3){
      candidates.push(...ticks(low,high,6));
    }else{
      for(let e=a;e<=b;e++){
        for(const factor of [1,2,5]){
          const f=factor*10**e;
          if(f>low && f<high)candidates.push(f);
        }
      }
    }
    const included=[low];
    for(const f of candidates){
      if(map(f)-map(included.at(-1))>83 && map(high)-map(f)>80)included.push(f);
    }
    included.push(high);
    return included;
  }
  function axisValues(points,key,ref){
    const values=points.map(p=>p[key]).filter(Number.isFinite);
    if(values.length===0)return key==='gain'?[-6,1]:[-180,0];
    let a=Math.min(...values),b=Math.max(...values);
    if(key==='gain' && ref!=null && ref>=a-6 && ref<=b+6){
      a=Math.min(a,ref);b=Math.max(b,ref);
    }
    const margin=Math.max(key==='gain'?.65:4,(b-a)*.11);
    return [a-margin,b+margin];
  }
  function singleTrace(g,state,p){
    const {data,analysis:{reads,unit}}=state;
    const rows=data.rows,begin=p.begin??p.first;
    const t0=rows[begin][0],t1=rows[p.last][0];
    const stop=Math.min(t1-t0,3/p.f);
    const per=1/p.f;
    if(!(stop>0&&Number.isFinite(per))){
      label(g,x0,165,'此段没有足够的采样时刻。请检查起止时间。',16);
      return;
    }
    let end=begin;
    while(end<p.last&&rows[end+1][0]-t0<=stop*(1+1e-9))end++;
    const xs=t=>x0+(x1-x0)*(t/stop);
    const unitText=unit?' / '+unit:'';
    const hint=p.ref&&p.fb?'实线为记录，虚线为同频拟合':'实线为记录，拟合数据不足';
    label(g,x1,28,hint,14,muted,'end');
    for(const [key,title,yt,yb,color] of [
      ['ref','给定',45,179,colors[2]],['fb','反馈',234,368,colors[0]]]){
      label(g,21,yt-17,title+unitText,16,color,'start',false,true);
      const read=reads[key],term=p[key];
      const predict=t=>term.offset+term.cos*Math.cos(2*Math.PI*p.f*t)+term.sin*Math.sin(2*Math.PI*p.f*t);
      let lo=term?term.offset-term.amp:Infinity,hi=term?term.offset+term.amp:-Infinity;
      for(let j=begin;j<=end;j++){
        const value=read(rows[j]);lo=Math.min(lo,value);hi=Math.max(hi,value);
      }
      const pad=Math.max((hi-lo)*.12,Math.abs(hi)*1e-8,1e-10);
      lo-=pad;hi+=pad;
      const y=v=>yb-(v-lo)*(yb-yt)/(hi-lo);
      for(let n=0;n<=6;n++){
        const sec=n*per*.5;
        if(sec>stop*(1+1e-9))break;
        line(g,xs(sec),yt,xs(sec),yb,n%2?grid:'#456670',1,n%2?'4 5':'');
        if(key==='fb')label(g,xs(sec),389,fmt(sec*1000),13,muted,'middle',true);
      }
      for(const v of ticks(lo,hi,4)){
        line(g,x0,y(v),x1,y(v));
        label(g,x0-10,y(v)+5,fmt(v,4),13,muted,'end',true);
      }
      const count=end-begin+1;
      let path='';
      const draw=j=>{
        const px=xs(rows[j][0]-t0),py=y(read(rows[j]));
        path+=(path?'L':'M')+px.toFixed(2)+' '+py.toFixed(2);
        if(count<=70)g.append(make('circle',{cx:px,cy:py,r:2.8,fill:color}));
      };
      const stride=Math.max(1,Math.ceil(count/840));
      for(let j=begin;j<=end;j+=stride){
        let min=j,max=j;
        for(let k=j+1;k<=Math.min(end,j+stride-1);k++){
          if(read(rows[k])<read(rows[min]))min=k;
          if(read(rows[k])>read(rows[max]))max=k;
        }
        draw(Math.min(min,max));if(min!==max)draw(Math.max(min,max));
      }
      g.append(make('path',{d:path,fill:'none',stroke:color,'stroke-width':3,'stroke-linejoin':'round'}));
      if(term){
        const coords=[];
        for(let j=0;j<=350;j++){
          const t=j*stop/350;
          coords.push(xs(t).toFixed(2)+','+y(predict(t)).toFixed(2));
        }
        g.append(make('polyline',{points:coords.join(' '),fill:'none',stroke:'#fff2c8','stroke-width':1.6,'stroke-dasharray':'7 5'}));
      }
    }
    label(g,(x0+x1)/2,412,(p.begin==null?'距记录段起点':'距拟合起点')+' / ms（前 3 周期内）',14,muted,'middle');
  }

  function traces(g,state){
    const {points,band,comparison}=state.analysis;
    const other=comparison?.shown||[];
    const map=state.map,invalid=points.some(p=>!p.valid)||other.some(p=>!p.valid);
    g.append(make('rect',{width:W,height:H,fill:paper}));
    line(g,side,16,side,H-18);
    if(points.length===1&&!state.analysis.table){singleTrace(g,state,points[0]);return;}
    const marks=frequencyLabels(points,map);
    const panels=[['gain','幅值增益 / dB',44,181,colors[0]],['phase','相位差 / °',237,368,colors[1]]];
    for(const [key,title,yt,yb,color] of panels){
      const [low,high]=axisValues([...points,...other],key,band.target);
      const y=v=>yb-(v-low)*(yb-yt)/(high-low);
      state[key]=y;
      label(g,21,yt-16,title,16,color,'start',false,true);
      if(key==='gain'){
        if(invalid)label(g,x1,yt-16,'×  未通过筛选，折线在此断开',14,alert,'end');
        else if(band.hz!=null)label(g,x1,yt-16,'−3 dB 交点约 '+fmt(band.hz,3)+' Hz',14,ink,'end');
      }else label(g,x1,yt-16,'反馈相对给定',14,muted,'end');
      for(const f of marks)line(g,map(f),yt,map(f),yb);
      for(const v of ticks(low,high,4)){
        line(g,x0,y(v),x1,y(v),v===0?'#64858a':grid);
        label(g,x0-12,y(v)+4,fmt(v,4),13,muted,'end',true);
      }
      if(key==='gain'&&band.target!=null&&band.target>low&&band.target<high){
        line(g,x0,y(band.target),x1,y(band.target),'#bdd3dc',1.4,'6 5');
        if(band.hz!=null){
          line(g,map(band.hz),yt,map(band.hz),yb,'#ddece9',1.3,'5 5');
          point(g,map(band.hz),y(band.target),'#fdedc9',5);
        }
      }
      // Preserve every measured vertex. Starting a new dashed line for every
      // pair makes a dense repeat sweep look solid. One path also avoids two
      // DOM nodes per point when the CSV contains thousands of frequencies.
      const draw=(series,stroke,compare=false)=>{
        if(!series.length)return;
        let trace='',rejected='',missing='',last=-Infinity;
        const dots=[],connect=(a,b)=>a?.valid&&b?.valid&&(key!=='phase'||Math.abs(a.phase-b.phase)<180);
        for(let i=0;i<series.length;i++){
          const p=series[i],cx=Math.max(x0,Math.min(x1,map(p.f))),cy=Number.isFinite(p[key])?y(p[key]):yb-6;
          if(!p.valid){
            if(!Number.isFinite(p[key]))missing+='M'+cx+' '+yt+'V'+yb;
            rejected+='M'+(cx-4)+' '+(cy-4)+'l8 8m-8 0l8 -8';
            continue;
          }
          const before=connect(series[i-1],p),after=connect(p,series[i+1]);
          trace+=(before?'L':'M')+cx.toFixed(3)+' '+cy.toFixed(3);
          if(series.length<=48||!before||!after||cx-last>=33&&map(series.at(-1).f)-cx>=20){
            dots.push([cx,cy]);
            last=cx;
          }
        }
        if(trace)g.append(make('path',{d:trace,fill:'none',stroke,'stroke-linejoin':'round',
          'data-sweep-curve':key,'stroke-width':compare?2:2.6,...(compare?{'stroke-dasharray':'6 5'}:{})}));
        if(missing)g.append(make('path',{d:missing,fill:'none',stroke:'#875853','stroke-dasharray':'4 6'}));
        if(rejected)g.append(make('path',{d:rejected,fill:'none',stroke:alert,'stroke-width':2}));
        for(const [cx,cy] of dots){
          if(compare)g.append(make('rect',{x:cx-3,y:cy-3,width:6,height:6,stroke,fill:paper,'stroke-width':1.7,'data-freq-overlay':key}));
          else point(g,cx,cy,stroke,series.length>48?2.8:4);
        }
      };
      draw(points,color);
      draw(other,'#c3bcff',true);
    }
    for(const f of marks)label(g,map(f),390,fmt(f),14,muted,'middle',true);
    label(g,(x0+x1)/2,411,'激励频率 / Hz（对数坐标）',14,muted,'middle');
  }
  // Draw only the measured rows, even if a tone is rejected. Use the same
  // vertical scale for command and feedback, with the DC level included.
  function miniature(g,state,p) {
    const {data,analysis:{reads,unit}}=state;
    const rows=data.rows,first=p.begin??p.first,last=p.last;
    const left=846,right=W-22,top=177,bottom=284;
    let start=last;
    while(start>first && (rows[last][0]-rows[start][0])*p.f<2-1e-8)start--;
    label(g,left,30,fmt(p.f,6)+' Hz',21,ink,'start',true,true);
    label(g,right,29,p.valid?'可用':'待复测',14,p.valid?colors[0]:alert,'end',false,true);
    label(g,left,61,'幅值增益',14,muted);label(g,left+153,61,'相位差',14,muted);
    const sense=v=>Number.isFinite(v)?fmt(v,5):'—';
    label(g,left,88,sense(p.gain)+' dB',18,colors[0],'start',true,true);
    label(g,left+153,88,sense(p.phase)+'°',18,colors[1],'start',true,true);
    line(g,left,109,right,109);
    label(g,left,133,'记录片段'+(unit?' / '+unit:''),14,ink);
    line(g,left+151,128,left+168,128,colors[2],2.2,'5 3');
    label(g,left+173,133,'给定',13,ink);
    line(g,left+221,128,left+239,128,colors[0],2.2);
    label(g,left+245,133,'反馈',13,ink);
    if(start<last){
      let lo=Infinity,hi=-Infinity;
      for(let i=start;i<=last;i++){
        lo=Math.min(lo,reads.ref(rows[i]),reads.fb(rows[i]));
        hi=Math.max(hi,reads.ref(rows[i]),reads.fb(rows[i]));
      }
      const x=k=>left+(right-left)*(rows[k][0]-rows[start][0])/(rows[last][0]-rows[start][0]);
      const y=a=>hi===lo?(top+bottom)/2:bottom-(a-lo)*(bottom-top)/(hi-lo);
      for(const yi of [top,(top+bottom)/2,bottom])line(g,left,yi,right,yi,grid,1,'4 3');
      label(g,left,top-8,fmt(hi),13,muted,'start',true);
      label(g,left,bottom+17,fmt(lo),13,muted,'start',true);
      const ms=(rows[last][0]-rows[start][0])*1000;
      label(g,right,bottom+17,'末段 '+fmt(ms,5)+' ms',13,muted,'end');
      // Decimate the small overview only. Calculations and export use all
      // original rows. Preserve both extrema of a dense display column.
      const stride=Math.max(1,Math.ceil((last-start+1)/480));
      for(const [read,color,dashed] of [[reads.ref,colors[2],true],[reads.fb,colors[0],false]]){
        let path='';
        const draw=k=>{path+=(path?' L':'M')+x(k).toFixed(2)+' '+y(read(rows[k])).toFixed(2)};
        for(let i=start;i<=last;i+=stride){
          const end=Math.min(last,i+stride-1);
          let a=i,b=i;
          for(let j=i+1;j<=end;j++){
            if(read(rows[j])<read(rows[a]))a=j;
            if(read(rows[j])>read(rows[b]))b=j;
          }
          draw(Math.min(a,b));if(a!==b)draw(Math.max(a,b));
        }
        const prop={d:path,fill:'none',stroke:color,'stroke-width':2,'stroke-linejoin':'round'};
        if(dashed)prop['stroke-dasharray']='5 3';
        g.append(make('path',prop));
      }
    }else label(g,left,226,'记录太短，无法显示波形',14,muted);
    const info=[
      ['拟合点数',String(p.used)],
      ['反馈残差',p.fb?(p.fb.residual<.001?'<0.001%':fmt(p.fb.residual,3)+'%'):'—'],
      ['限幅点数',p.limited==null?'未提供':String(p.limited)]];
    for(const [j,[name,val]] of info.entries()){
      label(g,left,337+30*j,name,14,muted);
      label(g,right,337+30*j,val,15,j===2&&p.limited?hot:ink,'end',true);
    }
  }

  // A table cannot reconstruct the actual waveforms. Show the direction
  // of the unit phasor relative to the setpoint, with the gain separately.
  function phasor(g,p){
    const left=846,right=W-22,cx=992,cy=220,r=78;
    label(g,left,30,fmt(p.f,6)+' Hz',21,ink,'start',true,true);
    label(g,right,29,p.valid?'纳入':'待复测',14,p.valid?colors[0]:alert,'end',false,true);
    label(g,left,62,'幅值增益',14,muted);label(g,left+153,62,'相位差',14,muted);
    const value=(n,suffix)=>n==null?'—':fmt(n,5)+' '+suffix;
    label(g,left,89,value(p.gain,'dB'),18,colors[0],'start',true,true);
    label(g,left+153,89,value(p.phase,'°'),18,colors[1],'start',true,true);
    g.append(make('circle',{cx,cy,r,fill:'#123943',stroke:'#446b73','stroke-width':1.5}));
    line(g,cx-r-9,cy,cx+r+9,cy,'#41636d');line(g,cx,cy-r-9,cx,cy+r+9,'#41636d');
    label(g,cx,cy-r-17,'+90°',14,muted,'middle');
    label(g,cx,cy+r+28,'−90°',14,muted,'middle');
    label(g,cx+r+17,cy+5,'0°',14,muted);
    label(g,cx-r-14,cy+5,'180°',14,muted,'end');
    const reference=colors[0],feedback=p.valid?colors[1]:alert;
    line(g,cx,cy,cx+r,cy,reference,2.4);
    point(g,cx+r,cy,reference,4);
    if(p.phase!=null){
      const phi=-p.phase*Math.PI/180;
      const u=Math.cos(phi),v=Math.sin(phi);
      const x=cx+r*u,y=cy+r*v;
      if(Math.abs(phi)>.001)g.append(make('path',{d:'M'+(cx+37)+' '+cy+' A37 37 0 0 '+(phi>0?1:0)+' '+(cx+37*u)+' '+(cy+37*v),
        fill:'none',stroke:feedback,'stroke-width':2}));
      line(g,cx,cy,x,y,feedback,2.6);
      g.append(make('path',{d:'M'+x+' '+y+'l'+(-12*u-5*v)+' '+(-12*v+5*u)+'l'+(10*v)+' '+(-10*u)+'Z',fill:feedback}));
    }
    point(g,cx,cy,ink,2);
    label(g,cx,353,'给定为 0°，箭头仅表示相位',14,muted,'middle');
    label(g,cx,389,p.valid?(p.coherence==null?'频响表第 '+p.line+' 行':'相干度 '+fmt(p.coherence,4)):p.status,
      16,p.valid?ink:alert,'middle',false,true);
  }

  function create(container){
    const svg=container.querySelector('svg'),out=container.querySelector('output'),
      slider=container.querySelector('input[type=range]'),caption=container.querySelector('[data-window-span]');
    const cursor=make('g',{}),base=make('g',{});
    let state=null,index=0;
    function jump(k){
      if(!state)return;
      const {analysis:{points},map}=state;
      index=Math.max(0,Math.min(k,points.length-1));
      const p=points[index],x=map(p.f);
      cursor.replaceChildren();
      if(points.length>1){
        line(cursor,x,43,x,368,'#d5e7e6',1.3,'3 5');
        for(const key of ['gain','phase']){
          const pair=state.analysis.comparison?.matches.get(p)?.point;
          if(pair?.valid){
            const center=Math.max(x0,Math.min(x1,map(pair.f)));
            cursor.append(make('rect',{x:center-8,y:state[key](pair[key])-8,width:16,height:16,
              fill:paper,stroke:'#c3bcff','stroke-width':2}));
          }
          if(p.valid)point(cursor,x,state[key](p[key]),'#e7fffb',6);
        }
      }
      if(state.analysis.table)phasor(cursor,p);
      else miniature(cursor,state,p);
      out.textContent=fmt(p.f,6)+' Hz';
      slider.value=String(index);
      const description=p.valid?'增益 '+fmt(p.gain)+' dB，反馈相位 '+fmt(p.phase)+'°':p.status;
      caption.textContent=description;
      slider.setAttribute('aria-valuetext',out.textContent+'，'+description);
      const summary=state.analysis.table?'闭环频响表与相位图。':points.length>1?'闭环幅频与相频曲线。':'单个频点的给定与反馈波形。';
      svg.setAttribute('aria-label',summary+'当前频点 '+out.textContent+'，'+description);
      state.follow?.(index);
    }
    function mouse(e){
      if(!state||e.button!==0&&e.type==='pointerdown')return;
      const matrix=svg.getScreenCTM();
      if(!matrix)return;
      const x=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()).x;
      if(x>side)return;
      const tones=state.analysis.points;
      let nearest=0;
      for(let i=1;i<tones.length;i++)if(Math.abs(state.map(tones[i].f)-x)<Math.abs(state.map(tones[nearest].f)-x))nearest=i;
      if(index!==nearest)jump(nearest);
    }
    slider.addEventListener('input',()=>jump(Number(slider.value)));
    svg.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;
      svg.setPointerCapture?.(e.pointerId);mouse(e);
      slider.focus({preventScroll:true});
    });
    svg.addEventListener('pointermove',e=>{if(e.buttons&1)mouse(e)});
    svg.setAttribute('viewBox','0 0 '+W+' '+H);
    return {
      show({chart,initial,onProbe}){
        const {points}=chart.analysis;
        const a=Math.log(points[0].f),b=Math.log(points.at(-1).f);
        const map=f=>a===b?(x0+x1)/2:x0+(x1-x0)*(Math.log(f)-a)/(b-a);
        state={...chart,map,follow:onProbe};
        svg.replaceChildren(base,cursor);base.replaceChildren();traces(base,state);
        slider.max=String(points.length-1);
        slider.disabled=points.length===1;
        container.querySelector('.dr-hint').textContent=points.length===1?(chart.analysis.table?'单个频点 · 增益与相位':'单个频点 · 对照记录与拟合'):'点击曲线或拖动游标查看各频点';
        container.querySelector('.dr-slider').classList.toggle('dr-single',points.length===1);
        jump(initial);
      },
      clear(){
        state=null;svg.replaceChildren();base.replaceChildren();cursor.replaceChildren();
        caption.textContent=out.textContent='';
      },
      jump,get index(){return index;}
    };
  }
  root.SweepPlot={create};
})(globalThis);
