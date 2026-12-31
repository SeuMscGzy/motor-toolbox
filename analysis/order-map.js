/* Inspect one frame at a time. Interpolation is reserved for the analysis
   and the reference line, never for displayed FFT peaks or stored samples. */
(() => {
  'use strict';
  const core=globalThis.MotorOrderMap;
  const node=(tag,id='',text='')=>{
    const element=document.createElement(tag);
    if(id)element.id=id;
    element.textContent=text;
    return element;
  };
  const get=id=>document.getElementById('order-'+id);
  const steps=['#112c38','#153544','#1a455d','#206488','#168a9f','#1bb2ac','#65d6b7','#b2eabb','#eaf0a3','#ffcf69','#ff9460'];
  const levelCount=72,range=54;
  const shades=Array.from({length:levelCount},(_,i)=>{
    const u=i/(levelCount-1)*(steps.length-1),j=Math.min(steps.length-2,Math.floor(u)),f=u-j;
    const rgb=steps[j].slice(1).match(/../g).map((a,k)=>Math.round(parseInt(a,16)*(1-f)+parseInt(steps[j+1].slice(2*k+1,2*k+3),16)*f));
    return 'rgb('+rgb.join(',')+')';
  });
  const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
  const round=x=>Number(x.toFixed(2));
  function create({$,plot,svg,fmt,send,refresh,emf}){
    const caption=plot.parentElement.querySelector('figcaption');
    const oldTitle=caption.textContent,heading=document.querySelector('.measurement-head p');
    const lead=heading.textContent;
    const desk=$('table');
    const hint=node('p','order-hint');hint.hidden=true;$('results').append(hint);
    let active=false,controller=null,reference=null,following=false;
    function reset(){
      controller?.abort();controller=null;
      desk.classList.remove('order-side');
      hint.hidden=true;hint.textContent='';
      plot.onpointerdown=plot.onpointermove=plot.onpointerup=plot.onkeydown=plot.onlostpointercapture=null;
      plot.onpointercancel=null;
      plot.setAttribute('viewBox','0 0 820 300');
      plot.setAttribute('aria-label',oldTitle);
      caption.textContent=oldTitle;
    }
    const third=document.getElementById('emf-check');
    function mode(next,compute=true){
      const state=next===true;
      active=state;
      get('whole').setAttribute('aria-pressed',String(!next));
      third.setAttribute('aria-pressed',String(next==='emf'));
      get('map').setAttribute('aria-pressed',String(state));
      get('params').hidden=!state;
      for(const input of get('params').querySelectorAll('input'))input.disabled=!state;
      $('results').toggleAttribute('data-map',state);
      heading.textContent=state?'每行是一段连续旋转的记录。比较亮带的位置，再选中一窗，核对当时的转速、频率与振动幅值。':lead;
      if(state)preview();
      emf.mode(next==='emf');
      if(compute)refresh();
    }
    function setup(record,sample){
      if(record.operation==='emf')mode('emf',false);
      else if(record.operation==='order')mode(true,false);
      emf.setup(record,sample);
      const vibration=sample&&record.source!=='identify';
      reference=vibration?160:null;
      following=vibration;
      get('width').value=sample&&!vibration?2:4;get('max').value=20;
      if(active)preview();
    }
    function preview(){
      const width=get('width').valueAsNumber;
      get('preview').textContent=width>=2&&width<=256&&Number.isInteger(width)?
        '阶次格距 '+fmt(1/width)+' 阶。加长窗口能细分阶次，但会跨越更大的转速范围。':'每窗圈数应为 2 至 256 的整数。';
    }
    get('width').addEventListener('input',preview);
    get('map').onclick=()=>{if(!active)mode(true);};
    get('whole').onclick=()=>{if(active||emf.active)mode(false);};
    third.onclick=()=>{if(!emf.active)mode('emf');};
    mode(location.hash==='#emf-check'?'emf':location.hash==='#order-map',false);
    window.addEventListener('hashchange',()=>{
      if(['#emf-check','#order-map','#order-whole'].includes(location.hash))
        document.getElementById(location.hash.slice(1)).click();
    });
    function render(data,options,unitName){
      const z=core.build(data,{...options,width:get('width').valueAsNumber,maxOrder:get('max').valueAsNumber});
      controller=new AbortController();
      const on=(target,event,fn)=>target.addEventListener(event,fn,{signal:controller.signal});
      const unit=unitName||'通道单位';
      const rpm=z.frames.map(f=>f.rpm);
      const motor=options.kind==='rpm'?'转速列':'累计轴角';
      const overlap=100*(1-z.hop/z.width);
      const names=[['完整窗口',z.n+' 窗'],['每窗转数',z.width+' 圈'],['阶次格距',fmt(z.step)+' 阶'],
        ['相邻重叠',fmt(Math.max(0,overlap))+'%'],['最高显示阶次',fmt(z.maxBin*z.step)+' 阶']];
      $('metrics').replaceChildren(...names.map(([key,value])=>{
        const cell=node('div');cell.append(node('dt','',key),node('dd','',value));return cell;
      }));
      const message=node('span');message.className='measure-reading';
      message.textContent='由'+motor+'划分转角，窗内平均转速幅值 '+fmt(Math.min(...rpm))+' 至 '+fmt(Math.max(...rpm))+' r/min。'+
        (z.masked?'有 '+z.masked+' 窗的高阶区域采样不足，已用斜纹排除。':
          z.maxBin*z.step+z.step<=z.requested?'已按原始转角间隔限制显示范围。':
          z.maximum?'比较同阶幅值时请使用同一窗长和窗函数。':'各窗去均值后均无交流分量。');
      $('summary').replaceChildren('分段阶次图',message);
      drawGrid({z,plot,svg,fmt,desk,caption,legend:$('legend'),hint,on,element:node,unit,
        reference,following,options,send,remember:(hz,locked)=>{reference=hz;following=locked;}});
      $('results').hidden=false;$('export').disabled=false;
      return {result:z,table:()=>core.table(z,unitName)};
    }
    return {reset,setup,render,get active(){return active;}};
  }

  // Live calculations and saved result tables share one peak scale, one set
  // of cursor controls and one rule for the fixed-frequency guide.
  function drawGrid({z,plot,svg,fmt,desk,caption,legend,hint,on,element:node,unit,
                     reference,following,options,send,remember,archive=false}){
    plot.replaceChildren();desk.replaceChildren();desk.classList.add('order-side');
    plot.setAttribute('viewBox','0 0 850 424');
    plot.setAttribute('aria-label','分段阶次峰值，左右键选阶次，上下键选窗口');
    plot.setAttribute('role','slider');plot.tabIndex=0;
    plot.setAttribute('aria-valuemin',1);plot.setAttribute('aria-valuemax',z.n*z.maxBin);
    plot.setAttribute('aria-describedby',legend.id);
    caption.textContent='阶次与窗内转速';
    const text=(x,y,tx,color='#ccdee0',anchor='start')=>svg('text',{x,y,color,'text-anchor':anchor},tx);
    const line=(x,y,X,Y,col,extra={})=>svg('line',{x1:x,y1:y,x2:X,y2:Y,stroke:col,...extra});
    const L=83,R=746,T=53,B=348,w=R-L,h=B-T,sx=w/z.maxBin,sy=h/z.n;
    const x=k=>L+(k-.5)*sx,y=i=>T+(i+.5)*sy;
    const paths=Array(levelCount).fill('');
    const px=round(sx+.21),py=round(sy+.21);
    for(let j=0;j<z.n;j++){
      const f=z.frames[j];
      for(let k=1;k<=f.lastBin;k++){
        const amp=f.bins[k];
        const n=amp&&z.maximum?Math.max(0,1+20*Math.log10(amp/z.maximum)/range):0;
        paths[Math.min(levelCount-1,Math.round(n*(levelCount-1)))]+=
          'M'+round(x(k)-sx/2)+' '+round(y(j)-sy/2)+'h'+px+'v'+py+'h-'+px+'Z';
      }
      if(f.lastBin<z.maxBin){
        const left=L+f.lastBin*sx,oy=T+j*sy;
        svg('rect',{x:left,y:oy,width:R-left,height:sy,fill:'#344a56'});
        let pattern='';
        for(let a=left;a<R;a+=10)pattern+='M'+round(a)+' '+round(oy+sy)+'l'+round(Math.min(8,R-a))+' -'+round(sy);
        svg('path',{d:pattern,stroke:'#637681','stroke-width':1});
      }
    }
    for(const [i,path] of paths.entries())if(path)svg('path',{d:path,fill:shades[i],'shape-rendering':'crispEdges'});
    text(31,35,'圈数');text(839,35,'r/min','#c0d5d8','end');
    text(L,35,'相对峰值 / dB');
    const colorL=L+163,colorW=443,cell=colorW/levelCount;
    for(let i=0;i<levelCount;i++)svg('rect',{x:colorL+i*cell,y:17,width:cell+.4,height:11,fill:shades[i]});
    text(colorL-8,30,'−'+range,'#c0d5d8','end');text(colorL+colorW+9,30,'0','#ffca84');
    const rows=Math.min(7,z.n);
    for(let i=0;i<rows;i++){
      const j=Math.round(i*(z.n-1)/(rows-1)),f=z.frames[j];
      text(L-13,y(j)+5,String(+f.turn.toPrecision(4)),'#b3d3d3','end');
      text(838,y(j)+5,String(+f.rpm.toPrecision(5)),'#b3d3d3','end');
      line(L-6,y(j),L-1,y(j),'#87acb5');
      line(R+1,y(j),R+6,y(j),'#87acb5');
    }
    const stride=[1,2,2.5,5,10,20,25,50,100].find(step=>step>=z.maxBin*z.step/11)||100;
    for(let order=stride;order<=z.maxBin*z.step+1e-10;order+=stride){
      const u=x(order/z.step);
      line(u,T,u,B,'#deffff',{'stroke-opacity':.17,'stroke-dasharray':'3 4'});
      text(u,B+25,String(order),'#cde3e5','middle');
    }
    svg('rect',{x:L,y:T,width:w,height:h,fill:'none',stroke:'#55747c'});
    text((L+R)/2,407,'机械阶次 · 每转重复次数','#cce4e6','middle');
    const guideBack=svg('path',{stroke:'#102332',fill:'none','stroke-width':4,'stroke-opacity':.86,'stroke-dasharray':'7 5'});
    const guide=svg('path',{stroke:'#ffffff',fill:'none','stroke-width':2.1,'stroke-dasharray':'7 5'});
    const rail=line(x(1),T,x(1),B,'#e1f7ea',{'stroke-opacity':.68,'stroke-dasharray':'3 3'});
    const selection=line(L,T,R,T,'#ffe3ad',{'stroke-width':1.4,'stroke-opacity':.92});
    const dot=svg('circle',{cx:x(1),cy:y(0),r:6,stroke:'#f8fafb','stroke-width':2.5,fill:'#12303b'});
    const pin=svg('path',{d:'',fill:'#ffbe7b'});
    legend.textContent='从上到下按采集时间排列。左侧为窗中心累计圈数，右侧为平均转速幅值。拖动十字线或按方向键读数。';
    const point=node('strong','order-point'),where=node('p','order-where'),summary=node('p','order-window');
    const messageGuide=node('p','order-guide');
    const refRow=node('div');refRow.className='order-reference';
    const label=node('label','','参考频率（Hz）'),hz=node('input','order-hz');
    hz.type='number';hz.step='any';hz.min='0';hz.placeholder='选填';hz.value=reference??'';
    label.append(hz);
    const lock=node('label','order-follow'),checkbox=node('input','order-lock');
    checkbox.type='checkbox';checkbox.checked=following;
    lock.append(checkbox,'跟随参考线');refRow.append(label,lock);
    const wrap=node('div','order-wrap');
    const toScope=node('button','order-view','回看本窗波形'),toMax=node('button','order-strongest','本窗最强峰');
    toScope.type=toMax.type='button';
    wrap.append(toMax);
    if(send&&globalThis.MotorRecordTransfer)wrap.append(toScope);
    const mini=document.createElementNS(plot.namespaceURI,'svg');
    mini.id=archive?'archive-order-frame':'order-frame';mini.setAttribute('viewBox','0 0 368 105');mini.setAttribute('role','img');
    mini.setAttribute('aria-label','选中窗口的阶次谱，纵轴为单边峰值');
    desk.append(point,where,summary,mini,refRow,messageGuide,wrap);
    let frame=reference?Math.floor((z.n-1)/2):z.highest;
    let bin=z.frames[frame].peak||1;
    function drawMini(f){
      mini.replaceChildren();
      const draw=(tag,attrs,tx)=>{
        const s=document.createElementNS(plot.namespaceURI,tag);
        for(const [key,v] of Object.entries(attrs))s.setAttribute(key,v);
        if(tx)s.textContent=tx;
        mini.append(s);return s;
      };
      const a=11,b=353,bottom=79;
      const amplitude=f.bins[f.peak]||0;
      const u=k=>a+(k-.5)*(b-a)/z.maxBin;
      const v=k=>bottom-51*f.bins[k]/(amplitude||1);
      draw('path',{d:'M11 79 H353',stroke:'#a9c5c0'});
      let path='';
      for(let k=1;k<=f.lastBin;k++)path+='M'+round(u(k))+' 79V'+round(v(k));
      draw('path',{d:path,stroke:'#268579','stroke-width':clamp(235/z.maxBin,1,6),fill:'none'});
      draw('text',{x:8,y:16},unit?'本窗峰值 / '+unit:'本窗峰值');
      draw('text',{x:354,y:16,'text-anchor':'end'},fmt(amplitude));
      draw('text',{x:8,y:99},'0');
      draw('text',{x:354,y:99,'text-anchor':'end'},fmt(z.maxBin*z.step)+' 阶');
      if(bin<=f.lastBin&&dot.getAttribute('visibility')!=='hidden'){
        draw('path',{d:'M'+u(bin)+' 79V'+v(bin),stroke:'#b9590c','stroke-width':3});
        draw('circle',{cx:u(bin),cy:v(bin),r:4.2,fill:'#b9590c'});
      }
    }
    function over(f){return reference*60/f.rpm/z.step;}
    function setReference(){
      const value=hz.valueAsNumber;
      reference=value>0&&Number.isFinite(value)&&value<=1e12?value:null;
      let path='',start=true,visible=0;
      if(reference)for(let j=0;j<z.n;j++){
        const f=z.frames[j],v=over(f);
        if(v<.5||v>f.lastBin+.5){start=true;continue;}
        path+=(start?'M':'L')+round(x(v))+' '+round(y(j));
        visible++;start=false;
      }
      guide.setAttribute('d',path);guideBack.setAttribute('d',path);
      checkbox.disabled=visible<2;
      if(checkbox.disabled)checkbox.checked=false;
      following=checkbox.checked;remember?.(reference,following);
      const rangeError=!!hz.value&&!reference;
      messageGuide.classList.toggle('order-map-error',rangeError);
      messageGuide.textContent=rangeError?'请填写正的参考频率，或留空。':
        reference?visible>=2?'白色虚线对应固定的 '+fmt(reference)+' Hz。跟随时读最近的阶次格，折算频率会略有偏差。':archive?'参考频率落在可读范围外，请改用其他频率。':'参考频率落在可读范围外，请调整最高阶次或参考频率。':
          '填入固定频率，可与转速同步的分量作对照。';
      hint.hidden=false;
      if(archive){
        hint.textContent=(z.omitted?'原表缺少 '+z.omitted+' 个完整窗口，按原窗号排列。':'')+
          (z.masked?'斜纹区域没有幅值记录。':'')+
          (unit?'幅值单位为 '+unit+'。':'此表未标注幅值单位，请以原信号为准。')+
          '更改窗长或回看时域波形需要原始录波。关闭后保留读表前的记录。';
        return;
      }
      hint.textContent=reference&&visible>=2?'同一阶次始终沿竖直方向延伸。若亮带沿白线弯曲，可回到对应的时域窗口，核对是否有接近 '+fmt(reference)+' Hz 的固定频率成分。':
        '每窗先去均值，再按选定的窗函数计算单边峰值。颜色使用全图同一个参考幅值，换窗后请对照新的幅值刻度。';
    }
    function select(j,k=null,locked=following){
      frame=clamp(j,0,z.n-1);
      const f=z.frames[frame];
      const v=reference?over(f):null;
      const outside=locked&&(v==null||v<.5||v>f.lastBin+.5);
      bin=clamp(locked&&v!=null?Math.round(v):k??bin,1,z.maxBin);
      const u=x(bin),v0=y(frame);
      rail.setAttribute('x1',u);rail.setAttribute('x2',u);
      selection.setAttribute('y1',v0);selection.setAttribute('y2',v0);
      dot.setAttribute('cx',u);dot.setAttribute('cy',v0);
      for(const c of [dot,rail])c.setAttribute('visibility',outside?'hidden':'visible');
      pin.setAttribute('d','M'+(L-11)+' '+(v0-6)+'l9 6 -9 6Z');
      const {order,hz:rawHz,amplitude}=core.at(z,frame,bin);
      toMax.disabled=!f.peak;
      point.textContent=outside?'参考线超出本窗可读范围':fmt(order)+' 阶　'+(amplitude===null?'不可读':unit?fmt(amplitude)+' '+unit:'峰值 '+fmt(amplitude));
      where.textContent='第 '+(frame+1)+' / '+z.n+' 窗 · '+fmt(f.rpm)+' r/min'+
        (outside||amplitude===null?'':' · 约 '+fmt(rawHz)+' Hz');
      summary.textContent=(f.index&&z.omitted?'原窗号 '+f.index+' · ':'')+
        (f.start!=null?fmt(f.start)+' 至 '+fmt(f.end)+' s　':'')+'中心 '+fmt(f.turn)+' 圈';
      plot.setAttribute('aria-valuenow',frame*z.maxBin+bin);
      plot.setAttribute('aria-valuetext',point.textContent+'，'+where.textContent);
      drawMini(f);
    }
    function release(){
      checkbox.checked=false;following=false;remember?.(reference,following);
    }
    function pointer(e){
      const matrix=plot.getScreenCTM();if(!matrix)return;
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
      const inside=p.x>=L&&p.x<=R;
      if(inside)release();
      select(Math.floor((p.y-T)/sy),inside?Math.floor((p.x-L)/sx)+1:bin);
    }
    on(plot,'pointerdown',e=>{
      plot.focus({preventScroll:true});plot.setPointerCapture(e.pointerId);pointer(e);
    });
    on(plot,'pointermove',e=>{if(plot.hasPointerCapture(e.pointerId))pointer(e);});
    on(plot,'keydown',e=>{
      const step=e.shiftKey?10:1;
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
        release();select(frame,bin+(e.key==='ArrowLeft'?-1:1)*step);
      }else{
        const jump={ArrowUp:frame-step,ArrowDown:frame+step,PageUp:frame-10,PageDown:frame+10,Home:0,End:z.n-1};
        if(!Object.hasOwn(jump,e.key))return;
        select(jump[e.key]);
      }
      e.preventDefault();
    });
    on(mini,'click',e=>{
      const u=new DOMPoint(e.clientX,e.clientY).matrixTransform(mini.getScreenCTM().inverse()).x;
      release();select(frame,Math.floor((u-11)*z.maxBin/342)+1);
    });
    on(hz,'input',()=>{setReference();select(frame);});
    on(checkbox,'change',()=>{following=checkbox.checked;remember?.(reference,following);select(frame);});
    on(toMax,'click',()=>{release();select(frame,z.frames[frame].peak);});
    if(send)on(toScope,'click',()=>{
      const f=z.frames[frame];
      send({first:f.first,last:f.last},options.signal,options.shaft);
    });
    setReference();select(frame);
  }
  // Reading an exported map must leave any recording, channel choices,
  // cursor, pinned comparison and re-import mapping intact.
  function openArchive(view,file){
    const z=core.fromView(view);
    if(!z)return false;
    const dialog=node('dialog','order-archive');
    dialog.setAttribute('aria-labelledby','order-archive-title');
    const header=node('header'),titles=node('div');
    titles.append(node('h2','order-archive-title','分段阶次图'),node('p','order-archive-name',file.name));
    const close=node('button','order-archive-close','关闭 ×');
    close.type='button';
    close.addEventListener('click',()=>dialog.close());
    header.append(titles,close);
    const ns='http://www.w3.org/2000/svg',plot=document.createElementNS(ns,'svg');
    const svg=(tag,attrs,tx)=>{
      const s=document.createElementNS(ns,tag);
      for(const [key,v]of Object.entries(attrs))s.setAttribute(key,v);
      if(tx!=null)s.textContent=tx;
      plot.append(s);return s;
    };
    const fmt=value=>String(+value.toPrecision(6));
    const band=node('div','order-archive-band');
    for(const msg of [z.n+' 窗','每窗 '+z.width+' 圈','格距 '+fmt(z.step)+' 阶','最高 '+fmt(z.maxBin*z.step)+' 阶',
      ...(z.direction?[z.direction>0?'正向':'反向']:[])]){
      band.append(node('span','',msg));
    }
    const chart=node('figure'),desk=node('div','order-archive-desk'),body=node('div','order-archive-body');
    const caption=node('figcaption'),legend=node('p','order-archive-legend'),hint=node('p','order-archive-hint');
    plot.id='order-archive-grid';
    chart.append(caption,plot,legend);
    body.append(chart,desk);dialog.append(header,band,body,hint);
    const on=(target,event,fn)=>target.addEventListener(event,fn);
    const element=(tag,id,tx)=>node(tag,id?'archive-'+id:'',tx);
    drawGrid({z,plot,svg,fmt,desk,caption,legend,hint,on,element,unit:z.unit,
      reference:null,following:false,archive:true});
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    dialog.showModal();
    plot.focus({preventScroll:true});
    return true;
  }
  globalThis.OrderMapUI={create,openArchive};
})();
