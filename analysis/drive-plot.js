/* Local SVG recorder. The cursor uses real timestamps even when the display
   envelope contains fewer points. Traces from two recordings can share a clock. */
(function(root){
  'use strict';
  const io=root.MotorData;
  const colors=['#77e6d1','#ffbc86','#adb5ff','#f6d57e','#e8a0ca'];
  const ns='http://www.w3.org/2000/svg';
  const make=(tag,attributes={},value)=>{
    const node=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attributes))node.setAttribute(k,v);
    if(value!==undefined)node.textContent=value;
    return node;
  };
  const fmt=(v,n=5)=>!Number.isFinite(v)?'—':v===0?'0':Math.abs(v)>1e5||Math.abs(v)<1e-4?
    Number(v.toPrecision(n)).toExponential():String(Number(v.toPrecision(n)));
  const clock=t=>String(Number(t.toPrecision(15)));
  const round=v=>Number(v.toFixed(2));
  function ticks(lo,hi,n){
    const target=(hi-lo)/n,p=10**Math.floor(Math.log10(target));
    if(!(p>0)||!Number.isFinite(p))return [];
    const step=p*([1,2,2.5,5,10].find(v=>v*p>=target)||10);
    const first=Math.ceil(lo/step-1e-10),last=Math.floor(hi/step+1e-10);
    return Array.from({length:Math.min(14,Math.max(0,last-first+1))},(_,j)=>(j+first)*step);
  }
  function create(container) {
    const svg=container.querySelector('svg'),time=container.querySelector('output');
    const slider=container.querySelector('input[type=range]');
    const local=container.querySelector('[data-zoom]');
    const full=container.querySelector('[data-full]');
    const note=container.querySelector('[data-window-span]');
    let state=null,index=0,first=0,last=0,left,right,bottom,width,fx,points=[],cursor;
    let dragging=null,startX=0,selecting=false,band;
    function draw(){
      if(!state||container.clientWidth<1)return;
      const {rows,tracks}=state;
      const half=rows.length===1?state.chart.spacing*.5:0;
      const t0=rows[first][0]-half,t1=rows[last][0]+half;
      const timeScale=t1-t0<.002?1e6:t1-t0<1?1e3:1;
      const base=Math.abs(t0)/(t1-t0)>1e3?t0:0;
      const timeLabel=timeScale===1e6?'μs':timeScale===1e3?'ms':'s';
      width=Math.max(740,Math.round(svg.clientWidth||container.clientWidth));
      const lane=tracks.length>2?128:156;
      const top=12;
      left=74;right=width-22;bottom=top+tracks.length*lane;
      fx=t=>left+(t-t0)/(t1-t0)*(right-left);
      const els=[];
      const cursorSegments=[];
      const line=(x1,y1,x2,y2,stroke,dash='',sz=1)=>make('line',{x1,y1,x2,y2,stroke,
        'stroke-width':sz,'stroke-dasharray':dash||'none'});
      const text=(x,y,s,fill='#c3dade',anchor='start',size=13,weight=460)=>
        make('text',{x,y,fill,'text-anchor':anchor,'font-size':size,'font-weight':weight},s);
      const rect=(x,y,w,h,f,opacity=1)=>make('rect',{x,y,width:Math.max(0,w),height:h,fill:f,opacity});
      svg.setAttribute('viewBox','0 0 '+width+' '+(bottom+39));
      els.push(rect(0,0,width,bottom+39,'#102d36'));
      const axisLabel=(base?'(t − '+String(base)+' s)':state.relative?'相对时间':'时间')+' / '+timeLabel;
      for(const v of ticks((t0-base)*timeScale,(t1-base)*timeScale,Math.min(9,Math.floor((right-left)/90)))){
        const x=round(fx(base+v/timeScale));
        els.push(line(x,top+22,x,bottom,'#2d4f58'));
        if(x<right-Math.max(97,axisLabel.length*8+32))els.push(text(x,bottom+21,fmt(v),'#bed7da','middle'));
      }
      els.push(text(right,bottom+21,axisLabel,'#cee1e2','end'));
      points=[];
      const runs=state.bands||[];
      // Merge intervals that would cover the same pixels. The event table keeps
      // the complete list, including single-sample incidents.
      let a=null,b=null;
      const paint=()=>{
        if(a!==null)els.push(rect(a,top+22,Math.max(1.4,b-a),bottom-top-22,'#ed935e',.15));
      };
      for(const r of runs){
        if(r.end<t0||r.start>t1)continue;
        const x=Math.max(left,fx(r.start)),y=Math.min(right,fx(r.end));
        if(a===null||x>b+1.2){paint();a=x;b=y;}else b=Math.max(b,y);
      }
      paint();
      if(t0<0&&t1>0)els.push(line(fx(0),top,fx(0),bottom,'#9ab8bd','4 4',1.4));
      tracks.forEach((track,j)=>{
        const head=top+j*lane,lowY=head+35,highY=head+lane-8;
        cursorSegments.push('M0 '+(head+23)+' V'+(head+lane-4));
        els.push(rect(0,head-3,width,26,'#183c45'));
        els.push(text(17,head+15,track.name+(track.unit?' / '+track.unit:''),'#e8f4f4','start',14,620));
        let min=Infinity,max=-Infinity;
        const series=track.lines.map((v,i)=>{
          const source=v.rows||rows,get=typeof v.read==='function'?v.read:r=>r[v.col];
          const begin=source===rows?first:Math.max(0,io.nearest(source,t0)-1);
          const end=source===rows?last:Math.min(source.length-1,io.nearest(source,t1)+1);
          const ids=io.envelope(source,get,begin,end,right-left);
          for(const k of ids){
            const y=get(source[k]);if(y<min)min=y;if(y>max)max=y;
          }
          return {...v,source,get,ids,color:v.color||colors[i]};
        });
        for(const marker of track.levels||[]){min=Math.min(min,marker.y);max=Math.max(max,marker.y);}
        const mid=min+(max-min)/2;
        if(min===max){const pad=Math.max(.25,Math.abs(min)*.1);min-=pad;max+=pad;}
        const pad=.08*(max-min);min-=pad;max+=pad;
        const offset=Math.abs(min)>1000*(max-min)?mid:0;
        const fy=v=>highY-(v-min)/(max-min)*(highY-lowY);
        for(const v of ticks(min-offset,max-offset,lane>150?4:3)){
          const y=round(fy(v+offset));
          const level=fmt(v);
          els.push(line(left,y,right,y,v===0&&!offset?'#65868c':'#31515b',v===0&&!offset?'4 4':''));
          els.push(text(left-9,y+4,level,'#c9dbde','end',level.length<9?13:11));
        }
        if(offset)els.push(text(left+4,lowY+9,'y − ('+String(offset)+')','#bbdcd9','start',11));
        for(const marker of track.levels||[]){
          const y=fy(marker.y);
          els.push(line(left,y,right,y,marker.color||'#ffbc86','6 5',1.3));
        }
        series.forEach((s,i)=>{
          const step=Math.min(202,(right-left-138)/series.length);
          const x=right-(series.length-i)*step;
          const size=step<160?11.5:13;
          const label=text(x+23,head+15,s.name,s.color,'start',size,600);
          const val=text(x+step-8,head+15,'',s.color,'end',size,600);
          els.push(line(x,head+10,x+17,head+10,s.color,s.dash?'4 3':'',2.3),label,val);
          let d='';
          for(let n=0;n<s.ids.length;n++){
            const k=s.ids[n],r=s.source[k];
            const px=round(fx(r[0])),py=round(fy(s.get(r)));
            if(s.discrete){
              // Keep invalid cycles blank instead of connecting across lost pulses.
              d+='M'+px+' '+py+'h.01';
            }else d+=!n?'M'+px+' '+py:s.digital?'H'+px+'V'+py:'L'+px+' '+py;
          }
          const plot=make('svg',{x:left-1,y:lowY-3,width:right-left+2,height:highY-lowY+6,
            viewBox:(left-1)+' '+(lowY-3)+' '+(right-left+2)+' '+(highY-lowY+6),overflow:'hidden'});
          plot.append(make('path',{d,fill:'none',stroke:s.color,'stroke-width':s.discrete?(s.ids.length>180?3.4:6.5):s.dash?1.6:1.95,
            'stroke-linecap':s.discrete?'round':'butt',
            'stroke-linejoin':'round','stroke-dasharray':s.dash?'6 4':'none'}));
          els.push(plot);
          const dot=make('circle',{r:4,fill:s.color,stroke:'#031b20','stroke-width':1.3});
          points.push({...s,val,fy,dot,track:track.name,compact:step<177});
        });
      });
      band=rect(0,top,0,bottom-top,'#94e7d6',.2);
      cursor=make('path',{d:cursorSegments.join(' '),fill:'none',stroke:'#ffce87',
        'stroke-dasharray':'5 4','stroke-width':1.5,'pointer-events':'none'});
      els.push(band,cursor,...points.map(o=>o.dot));
      svg.replaceChildren(...els);
      slider.min=first;slider.max=last;
      note.textContent=(rows.length===1?clock(rows[0][0]):clock(t0)+' 至 '+clock(t1))+' s　·　'+(last-first+1).toLocaleString('en-US')+' '+(state.chart?.unit||'点');
      full.disabled=first===0&&last===rows.length-1;
      local.disabled=last-first<8;
      probe(index);
    }
    function probe(k){
      if(!state||!cursor)return;
      const rows=state.rows;
      index=Math.max(first,Math.min(last,k));
      const t=rows[index][0],x=fx(t);
      slider.value=index;
      time.value=clock(t)+' s';
      cursor.setAttribute('transform','translate('+round(x)+' 0)');
      const values=[];
      for(const s of points){
        const i=s.source===rows?index:io.nearest(s.source,t);
        const value=s.get(s.source[i]);
        const label=fmt(value,s.compact?4:5);
        const px=fx(s.source[i][0]);
        s.dot.setAttribute('visibility',px>=left&&px<=right?'visible':'hidden');
        s.dot.setAttribute('cx',px);
        s.dot.setAttribute('cy',s.fy(value));
        s.val.textContent=label;
        values.push(s.track+' '+s.name+' '+label);
      }
      const label=time.value+'，'+values.join('，');
      slider.setAttribute('aria-valuetext',label);
      svg.setAttribute('aria-label',label);
      state.onProbe?.(index);
    }
    function changeView(a,b,k=index) {
      if(!state)return;
      a=Math.max(0,Math.floor(a));b=Math.min(state.rows.length-1,Math.ceil(b));
      if(a>=b)return;
      first=a;last=b;index=Math.min(last,Math.max(first,k));draw();
    }
    function jump(k){
      if(!state)return;
      if(k<first||k>last)changeView(0,state.rows.length-1,k);
      else probe(k);
    }
    function sample(x){
      const rows=state.rows,a=rows[first][0],b=rows[last][0];
      return io.nearest(rows,a+(x-left)/(right-left)*(b-a),first,last);
    }
    function position(e,start=false){
      const matrix=svg.getScreenCTM();
      if(!matrix||!state)return null;
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
      if(start&&(p.x<left||p.x>right||p.y<3||p.y>bottom))return null;
      return Math.max(left,Math.min(right,p.x));
    }
    svg.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0||dragging!==null)return;
      const x=position(e,true);
      if(x===null)return;
      dragging=e.pointerId;startX=x;selecting=e.shiftKey;
      svg.setPointerCapture(dragging);e.preventDefault();slider.focus({preventScroll:true});
      if(!selecting)probe(sample(x));
    });
    svg.addEventListener('pointermove',e=>{
      if(e.pointerId!==dragging)return;
      const x=position(e);if(x===null)return;
      if(selecting){
        band.setAttribute('x',Math.min(startX,x));band.setAttribute('width',Math.abs(x-startX));
      }else probe(sample(x));
    });
    svg.addEventListener('pointerup',e=>{
      if(e.pointerId!==dragging)return;
      const x=position(e);
      if(selecting&&x!==null&&Math.abs(x-startX)>3)changeView(sample(Math.min(x,startX)),sample(Math.max(x,startX)));
    });
    svg.addEventListener('lostpointercapture',()=>{dragging=null;band?.setAttribute('width',0);});
    slider.oninput=()=>probe(Number(slider.value));
    local.onclick=()=>{
      const range=Math.max(4,Math.floor((last-first)/10));
      changeView(index-range,index+range);
    };
    full.onclick=()=>{if(state)changeView(0,state.rows.length-1);};
    const observer=new ResizeObserver(()=>{if(state&&Math.abs(svg.clientWidth-width)>1)draw();});
    observer.observe(container);
    return {
      show(options){
        if(!options.rows?.length||options.rows.length<2&&!(options.chart?.spacing>0)||!options.tracks.length)throw Error('没有可绘制的区间。');
        state=options;index=options.initial??0;first=0;last=options.rows.length-1;
        draw();
      },
      clear(){state=null;points=[];cursor=null;dragging=null;svg.replaceChildren();},
      jump,window:changeView,get index(){return index;}
    };
  }
  root.DrivePlot={create,make,fmt,ticks,colors};
})(globalThis);
