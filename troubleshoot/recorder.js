/* Interactive time cursor shared by the two synthetic recorder views.
   Plot geometry is in viewBox units. All reported sample times are integer ms. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  window.makeTraceCursor=({left,right,segments,traces,read})=>{
    const svg=el('trace'), range=el('cursor'), play=el('play'), jump=el('jump');
    const total=Number(range.max), panel=svg.closest('.trace-window');
    let position=0, eventAt=null, frame=0, previous=null, stamp, leader, vertical, dots, held=null, fresh=true;
    const clamp=t=>Math.min(total,Math.max(0,t));
    const x=t=>left+(right-left)*t/total;
    function pause(){
      if(frame)cancelAnimationFrame(frame);
      frame=0;previous=null;
      play.setAttribute('aria-pressed','false');
      play.textContent=fresh||position===0?'从头慢放':position>=total?'重播录波':'继续慢放';
    }
    function update(){
      const t=Math.round(position), px=x(t), sample=read(t);
      range.value=t;
      range.setAttribute('aria-valuetext',t+' 毫秒');
      el('time').textContent=t+' ms';
      vertical.setAttribute('transform','translate('+px+' 0)');
      // Keep the stamp clear of the first ordinate label and the right frame.
      const labelAt=Math.max(124,Math.min(right-20,px));
      stamp.setAttribute('transform','translate('+labelAt+' 13)');
      leader.setAttribute('d','M'+px+' 24V13H'+labelAt);
      stamp.lastElementChild.textContent=t+' ms';
      traces.forEach(([key,projection],i)=>{
        const y=sample[key];
        if(y==null){ dots[i].setAttribute('visibility','hidden');return; }
        dots[i].removeAttribute('visibility');
        dots[i].setAttribute('cy',projection(y));
      });
    }
    function seek(t){
      fresh=false;
      position=Math.round(clamp(t));
      pause();
      update();
    }
    function reset(markup,initial,trigger){
      eventAt=trigger;
      position=initial;
      fresh=true;pause();
      jump.disabled=eventAt===null;
      // Static traces survive the entire replay. Only the markers and numbers move.
      svg.innerHTML=markup+'<g data-probe-line><path stroke="white" stroke-width="1.25" d="'+segments.map(([a,b])=>'M0 '+a+'V'+b).join(' ')+'"/>'+
        traces.map(([key,,color],i)=>'<circle data-sample="'+key+'" r="'+(i===0?5.1:4.1)+'" fill="'+color+'" stroke="#071822" stroke-width="1.55"/>').join('')+
        '</g><path data-probe-leader stroke="#ddf6f1" fill="none"/><g data-probe-stamp><rect x="-35" y="-10" width="70" height="20" rx="4" fill="#ddf6f1"/><text y="4.5" text-anchor="middle" fill="#0c3035" font-size="13" font-weight="700"></text></g>';
      vertical=svg.querySelector('[data-probe-line]');
      stamp=svg.querySelector('[data-probe-stamp]');
      leader=svg.querySelector('[data-probe-leader]');
      dots=vertical.querySelectorAll('circle');
      update();
    }
    function step(now){
      if(!frame)return;
      const dt=previous===null?0:Math.min(60,Math.max(0,now-previous));
      previous=now;
      const near=eventAt!==null && Math.abs(eventAt-position)<=20;
      const next=clamp(position+dt*(near ? .018 : total/5800));
      // Do not skip the first acquired sample after a between-sample threshold crossing.
      const edge=eventAt===null?Infinity:Math.ceil(eventAt-1e-9);
      const last=Math.round(position);
      position=position<edge&&next>edge?edge:next;
      if(Math.round(position)!==last)update();
      if(position>=total)pause();
      else frame=requestAnimationFrame(step);
    }
    play.addEventListener('click',()=>{
      if(frame){pause();return;}
      if(fresh||position>=total){position=0;update();}
      fresh=false;
      play.textContent='暂停';
      play.setAttribute('aria-pressed','true');
      frame=requestAnimationFrame(step);
    });
    range.addEventListener('input',()=>seek(Number(range.value)));
    range.addEventListener('pointerdown',pause);
    jump.addEventListener('click',()=>{if(eventAt!==null)seek(Math.ceil(eventAt-1e-9));});
    function point(e){
      const pt=svg.createSVGPoint(),matrix=svg.getScreenCTM();
      if(!matrix)return;
      pt.x=e.clientX;pt.y=e.clientY;
      const local=pt.matrixTransform(matrix.inverse());
      seek((local.x-left)*total/(right-left));
    }
    svg.addEventListener('pointerdown',e=>{
      if(e.button!==0||held!==null)return;
      held=e.pointerId;
      svg.setPointerCapture(held);
      panel.focus({preventScroll:true});point(e);
    });
    svg.addEventListener('pointermove',e=>{if(e.pointerId===held)point(e);});
    svg.addEventListener('pointerup',e=>{if(e.pointerId===held){point(e);held=null;}});
    for(const type of ['pointercancel','lostpointercapture']){
      svg.addEventListener(type,e=>{if(e.pointerId===held)held=null;});
    }
    panel.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      const d=e.shiftKey?10:1, t=Math.round(position);
      const to={ArrowLeft:t-d,ArrowRight:t+d,Home:0,End:total}[e.key];
      if(typeof to==='number'){e.preventDefault();seek(to);}
      if(e.key===' '){e.preventDefault();if(!e.repeat)play.click();}
    });
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
    return {reset};
  };
})();
