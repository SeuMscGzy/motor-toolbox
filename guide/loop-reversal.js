/* Compare two equal current increments in the same signed dq frame.
   Both traces, including the integrator history, come from current_dq's
   2048-sample experiment. Only the first 1.4 ms is magnified here. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('../analysis/drive-traces.js'));
  else if(root.DriveTraces)factory(root.DriveTraces).mount(root.document);
})(globalThis,function(traces){
  'use strict';
  const size=29,period=50;
  function reversal(){
    const steps=[[],[]];
    const result=traces.loop('--steps',p=>{
      const key=p.k>=1000?0:1,idx=p.k-(key===0?1000:600);
      if(idx<0||idx>=size)return;
      steps[key].push({k:p.k,t:idx*period,request:p.length,applied:Math.hypot(p.ud,p.uq),
        limited:p.length>p.limit,limit:p.limit,i:p.q,target:p.target});
    });
    for(const a of steps){
      const prev=result.rows[a[0].k-1][4];
      for(const r of a)r.pct=100*(r.i-prev)/(r.target-prev);
    }
    return steps;
  }
  function mount(doc){
    const box=doc?.getElementById('reversal-plot');
    if(!box)return;
    const svg=box.querySelector('svg'),bar=box.querySelector('input'),button=box.querySelector('button'),
      out=box.querySelector('output'),state=box.querySelector('.rv-state'),steps=reversal();
    const add=(tag,attrs,text)=>{
      const el=doc.createElementNS('http://www.w3.org/2000/svg',tag);
      for(const [key,v] of Object.entries(attrs))el.setAttribute(key,v);
      if(text!=null)el.textContent=text;
      svg.append(el);return el;
    };
    const ink='#153949',muted='#466371',grid='#dde8e7',up='#b04913',down='#006d65',colors=[up,down];
    const label=(x,y,text,fill=muted,weight=500,anchor='start',size=15)=>
      add('text',{x,y,'font-size':size,fill,'font-weight':weight,'text-anchor':anchor},text);
    const line=(x1,y1,x2,y2,stroke=grid,width=1,dash='')=>
      add('line',{x1,y1,x2,y2,stroke,'stroke-width':width,...(dash?{'stroke-dasharray':dash}:{})});
    const top=94,bottom=299,span=354,edges=[42,488],cap=steps[0][0].limit;
    const x=(k,j)=>edges[j]+k*span/(size-1);
    const y=(v,j)=>bottom-(bottom-top)*v/(j?100:42);
    const paths=(series,key,j)=>{
      let d='';
      for(const [k,r] of series.entries()){
        const px=x(k,j).toFixed(3),py=y(r[key],j).toFixed(3);
        // Applied dq voltage is held until the next update; the current
        // curve joins samples. Do not ramp an already clipped command.
        d+=!k?'M'+px+' '+py:j?'L'+px+' '+py:'H'+px+'V'+py;
      }
      return d;
    };
    const changing=[],lines=[],dots=[];
    const clipped=steps[0].findIndex(r=>!r.limited);
    line(440,8,440,343,grid);
    for(let j=0;j<2;j++){
      const left=edges[j],right=left+span;
      label(left,20,j?'电流变化进度':'电压矢量幅值',ink,690,'start',18);
      label(right,20,j?'已完成 / %':'请求值 → 实际值',muted,500,'end');
      changing[j]=colors.map((color,h)=>{
        const row=48+h*24;
        line(left,row-5,left+22,row-5,color,3);
        label(left+30,row,h?'−8 A':'＋8 A',color,620);
        return label(right,row,'',color,650,'end',17);
      });
      add('rect',{x:left,y:top,width:x(clipped,j)-left,height:bottom-top,fill:'#fff2e6'});
      for(const v of (j?[0,10,50,90,100]:[0,10,20,30,40])){
        const py=y(v,j);
        line(left,py,right,py,j&&(v===10||v===90)?'#9baeb0':grid,1,j&&(v===10||v===90)?'4 5':'');
        label(left-8,py+5,v,muted,510,'end',14);
      }
      for(let k=0;k<size;k+=7){
        const px=x(k,j);
        line(px,top,px,bottom);
        label(px,bottom+22,(k*period/1000).toString(),muted,510,'middle');
      }
      label(left+span/2,bottom+47,'距给定跳变的时间 / ms',muted,520,'middle');
      if(!j){
        const py=y(cap,j);
        line(left,py,right,py,'#a86a42',1.5,'4 4');
        label(right-4,py+19,'电压上限 27.71 V','#87411a',560,'end');
        add('path',{d:paths(steps[0].slice(0,clipped+1),'request',0),stroke:up,fill:'none','stroke-width':2,'stroke-dasharray':'4 3'});
      }
      for(const [h,series]of steps.entries()){
        add('path',{d:paths(series,j?'pct':'applied',j),fill:'none',stroke:colors[h],
          'stroke-linecap':'round','stroke-linejoin':'round','stroke-width':2.8});
      }
      lines[j]=line(left,top-4,left,bottom+3,'#526a75',1.4,'4 3');
      dots[j]=colors.map((fill,h)=>add('circle',{r:h?4:6.5,stroke:'#fff','stroke-width':1.6,fill}));
    }
    const hollow=add('circle',{r:5.4,stroke:up,'stroke-width':2,fill:'white'});
    let frame=0,playing=false,lastStamp=0;
    const fixed=(v,d=2)=>(Math.abs(v)<.5*10**-d?0:v).toFixed(d);
    function draw(index){
      frame=Math.max(0,Math.min(size-1,index));
      const pair=steps.map(s=>s[frame]);
      const p=pair[0];
      bar.value=String(p.t);
      out.value=p.t+' µs';
      for(let j=0;j<2;j++){
        const px=x(frame,j);
        lines[j].setAttribute('x1',px);lines[j].setAttribute('x2',px);
        for(const [h,row]of pair.entries()){
          const target=dots[j][h];
          target.setAttribute('cx',px);target.setAttribute('cy',y(j?row.pct:row.applied,j));
          changing[j][h].textContent=j?fixed(row.i)+' A　·　'+fixed(row.pct,1)+'%':
            fixed(row.request)+' V　→　'+fixed(row.applied)+' V';
        }
      }
      hollow.setAttribute('cx',x(frame,0));hollow.setAttribute('cy',y(p.request,0));
      hollow.setAttribute('visibility',p.limited?'visible':'hidden');
      state.textContent=p.limited?'＋8 A 方向限幅':frame===clipped?'首个未限幅样点':'两向均未限幅';
      state.toggleAttribute('data-limit',p.limited);
      const desc=pair.map((r,j)=>(j?'负':'正')+'向，电压请求 '+fixed(r.request)+' V，实际 '+
        fixed(r.applied)+' V，电流 '+fixed(r.i)+' A，完成 '+fixed(r.pct,1)+'%').join('。');
      bar.setAttribute('aria-valuetext',out.value+'，'+state.textContent+'。'+desc);
      svg.setAttribute('aria-label',desc);
      button.textContent=playing?'暂停':frame===size-1?'重播':frame?'继续':'播放';
    }
    let tick=0;
    function pause(){
      if(!playing)return;
      playing=false;
      doc.defaultView.cancelAnimationFrame(tick);
      draw(frame);
    }
    function animate(t){
      if(!playing)return;
      if(!lastStamp)lastStamp=t;
      if(t-lastStamp>=200){
        lastStamp=t;
        draw(frame+1);
        if(frame===size-1){pause();return;}
      }
      tick=doc.defaultView.requestAnimationFrame(animate);
    }
    button.addEventListener('click',()=>{
      if(playing){pause();return;}
      playing=true;lastStamp=0;draw(frame===size-1?0:frame);
      tick=doc.defaultView.requestAnimationFrame(animate);
    });
    bar.addEventListener('input',()=>{pause();draw(Math.round(bar.valueAsNumber/period));});
    let panel=null;
    function pick(e){
      const matrix=svg.getScreenCTM();
      if(!matrix)return;
      const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;
      const pos=pt.matrixTransform(matrix.inverse());
      if(e.type==='pointerdown'){
        if(e.button!==0||pos.y<top-9||pos.y>bottom+18)return;
        panel=pos.x<440?0:1;
        svg.setPointerCapture?.(e.pointerId);
        bar.focus({preventScroll:true});pause();
      }
      if(panel!==null)draw(Math.round((pos.x-edges[panel])*(size-1)/span));
    }
    svg.addEventListener('pointerdown',pick);
    svg.addEventListener('pointermove',e=>{if(e.buttons&1)pick(e);});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(event,()=>{panel=null;});
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden)pause();});
    if(doc.defaultView.IntersectionObserver){
      const watch=new doc.defaultView.IntersectionObserver(([e])=>{if(!e.isIntersecting)pause();});
      watch.observe(box);
    }
    draw(0);box.hidden=false;
  }
  return {reversal,mount};
});
