/* Match each residual to the same raw observation at its signed speed.
   Render occupied pixels for large captures. The fit, the cursor, and the
   exported data use every accepted row. No connecting line crosses a gap. */
(function(root){
  'use strict';
  const {make,fmt,ticks,colors}=root.DrivePlot;
  const nz=v=>Math.abs(v)<1e-10?0:v;
  const positive=colors[0],negative=colors[1],gold='#ffe190';
  function create(container){
    const svg=container.querySelector('svg'),time=container.querySelector('output');
    const slider=container.querySelector('input[type=range]');
    const buttons=[...container.querySelectorAll('[data-zoom],[data-full]')];
    const hint=container.querySelector('.dr-hint'),oldHint=hint.textContent;
    const note=container.querySelector('[data-window-span]');
    const oldLabel=slider.getAttribute('aria-label');
    let options=null,panes=[],width=0,index=0;
    function draw(){
      if(!options)return;
      const {rows}=options,fit=options.chart.fit;
      width=Math.max(760,Math.round(svg.clientWidth||container.clientWidth));
      const height=333,upper=52,lower=276,mid=width/2;
      const nodes=[];
      const line=(x1,y1,x2,y2,stroke,dash='',w=1)=>
        nodes.push(make('line',{x1,y1,x2,y2,stroke,'stroke-dasharray':dash||'none','stroke-width':w}));
      const label=(x,y,t,c='#c9dfdf',align='start',size=13,weight=480)=>{
        const obj=make('text',{x,y,fill:c,'text-anchor':align,'font-size':size,'font-weight':weight},t);
        nodes.push(obj);return obj;
      };
      svg.setAttribute('viewBox','0 0 '+width+' '+height);
      nodes.push(make('rect',{width,height,fill:'#102d36'}));
      let xMin=0,xMax=0,lo=fit.intercept,hi=lo;
      for(const row of rows){
        xMin=Math.min(xMin,row[1]);xMax=Math.max(xMax,row[1]);
        lo=Math.min(lo,row[4],row[5]);hi=Math.max(hi,row[4],row[5]);
      }
      const dx=(xMax-xMin)*.055,dy=Math.max(.01,(hi-lo)*.12),peak=Math.max(.001,fit.peak*1.16);
      const panesSpec=[
        {name:'转速与电角度差',desc:'机械转速 / (r/min)',l:73,r:mid-21,x0:xMin-dx,x1:xMax+dx,y0:lo-dy,y1:hi+dy,
          points:r=>[r[1],r[4]],pointsLabel:r=>fmt(r[1])+' r/min   '+fmt(nz(r[4]))+'°'},
        {name:'转子位置与残差',desc:'参考电角度 / °',l:mid+73,r:width-28,x0:0,x1:360,y0:-peak,y1:peak,
          points:r=>[r[2],r[6]],pointsLabel:r=>fmt(r[2])+'°   '+fmt(nz(r[6]))+'°'}
      ];
      line(mid,16,mid,height-17,'#3c5962');
      panes=panesSpec.map((p,j)=>{
        const {l,r,x0,x1,y0,y1}=p;
        const sx=x=>l+(x-x0)/(x1-x0)*(r-l);
        const sy=y=>lower-(y-y0)/(y1-y0)*(lower-upper);
        label(l,24,p.name+' / °','#edf8f7','start',15,640);
        const value=label(r,24,'',gold,'end',width>1010?14:12,620);
        label((l+r)/2,height-9,p.desc,'#d1e6e7','middle');
        for(const tick of j?[0,60,120,180,240,300,360]:ticks(x0,x1,6)){
          line(sx(tick),upper,sx(tick),lower,tick===0?'#698893':'#31515b');
          label(sx(tick),lower+23,fmt(nz(tick)),'#c9dfdf','middle',12);
        }
        for(const tick of ticks(y0,y1,5)){
          const s=fmt(nz(tick),5);
          line(l,sy(tick),r,sy(tick),tick===0?'#78969c':'#31515b',tick===0?'4 4':'');
          label(l-9,sy(tick)+4,s,'#c9dfdf','end',s.length>8?10:12);
        }
        if(j===0){
          line(sx(xMin),sy(fit.intercept+fit.slope*xMin),sx(xMax),sy(fit.intercept+fit.slope*xMax),'#f5f9fb','6 4',2);
          const x=sx(0),y=sy(fit.intercept);
          nodes.push(make('circle',{cx:x,cy:y,r:4.3,stroke:'#f4feff',fill:'#102d36','stroke-width':2}));
        }
        // Bound SVG complexity by the plot area. Separate direction bins so
        // an overlapping pair does not cause one direction to be discarded.
        const occupied=new Set(),paths=[[],[]];
        const pitch=rows.length>20000?2.8:1.5;
        const coords=new Float32Array(rows.length*2);
        for(let i=0;i<rows.length;i++){
          const row=rows[i],[x,y]=p.points(row),a=sx(x),b=sy(y);
          coords[2*i]=a;coords[2*i+1]=b;
          const sign=+(row[1]<0);
          const cell=2*(Math.round(a/pitch)*1024+Math.round(b/pitch))+sign;
          if(occupied.has(cell))continue;
          occupied.add(cell);
          paths[sign].push('M'+a.toFixed(1)+' '+b.toFixed(1)+'v.2');
        }
        paths.forEach((path,i)=>nodes.push(make('path',{d:path.join(''),stroke:i?negative:positive,
          'stroke-width':j?3.7:5,'stroke-linecap':'round',fill:'none',opacity:.83})));
        const dot=make('circle',{r:6.3,stroke:gold,'stroke-width':2.5,fill:'#102d36','fill-opacity':.33});
        nodes.push(dot);
        return {...p,coords,dot,value,upper,lower};
      });
      svg.replaceChildren(...nodes);
      jump(index);
    }
    function jump(k){
      if(!options)return;
      const rows=options.rows;
      index=Math.min(rows.length-1,Math.max(0,k));
      const r=rows[index];
      slider.value=index;
      time.value=fmt(r[0],10)+' s';
      for(const p of panes){
        p.dot.setAttribute('cx',p.coords[index*2]);
        p.dot.setAttribute('cy',p.coords[index*2+1]);
        p.value.textContent=p.pointsLabel(r);
      }
      note.textContent='第 '+r[7]+' 段　角差 '+fmt(nz(r[4]))+'°　拟合 '+fmt(nz(r[5]))+'°　残差 '+fmt(nz(r[6]))+'°';
      const desc='时刻 '+time.value+'，'+fmt(r[1])+' r/min，'+note.textContent;
      slider.setAttribute('aria-valuetext',desc);svg.setAttribute('aria-label',desc);
      options.onProbe?.(index);
    }
    svg.addEventListener('pointerdown',e=>{
      if(!options||!e.isPrimary||e.button!==0)return;
      const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      const panel=panes.find(p=>point.x>=p.l-6&&point.x<=p.r+6&&point.y>=p.upper-5&&point.y<=p.lower+5);
      if(!panel)return;
      const {coords}=panel;
      let best=Infinity,at=0;
      for(let i=0;i<coords.length;i+=2){
        const score=(coords[i]-point.x)**2+(coords[i+1]-point.y)**2;
        if(score<best){best=score;at=i/2;}
      }
      e.preventDefault();slider.focus({preventScroll:true});jump(at);
    });
    slider.addEventListener('input',()=>{if(options)jump(Number(slider.value));});
    new ResizeObserver(()=>{if(options&&Math.abs(width-svg.clientWidth)>1)draw();}).observe(container);
    return {
      show(view){
        options=view;index=view.initial||0;
        hint.textContent='青色为正转，橙色为反转。点选散点可同步读数。';
        for(const b of buttons)b.hidden=true;
        slider.min=0;slider.max=options.rows.length-1;slider.step=1;
        slider.setAttribute('aria-label','按时序查看纳入拟合的实际样点');
        draw();
      },
      clear(){
        options=null;panes=[];
        svg.replaceChildren();hint.textContent=oldHint;
        slider.setAttribute('aria-label',oldLabel);
        for(const b of buttons)b.hidden=false;
      },
      jump,get index(){return index;}
    };
  }
  root.MotorAnglePlot={create};
})(globalThis);
