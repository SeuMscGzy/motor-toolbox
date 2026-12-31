'use strict';
(() => {
  const form = document.querySelector('.ask-quick');
  const input = form.querySelector('#home-ask');
  for (const button of document.querySelectorAll('.suggestions button')) {
    button.addEventListener('click', () => {
      input.value = button.textContent;
      form.requestSubmit();
    });
  }
  form.addEventListener('submit', event => {
    const question = input.value.trim();
    if (!question) {
      event.preventDefault();
      input.focus();
      return;
    }
    try {
      sessionStorage.removeItem('motor.contextId');
      sessionStorage.removeItem('motor.contextTitle');
      sessionStorage.setItem('motor.pendingQuestion',question);
      event.preventDefault();
      location.assign(form.action);
    } catch {
      // Never append the question to an HTTP request when storage is blocked.
      event.preventDefault();
      location.assign(form.action+'#q='+encodeURIComponent(question));
    }
  });
  function showLastLesson() {
    let last = document.getElementById('resume');
    last.hidden=true;
    try {
      const {slug,title,at,focus} = JSON.parse(localStorage.getItem('motor.lastLesson') || '{}');
      if (typeof slug!=='string'||!/^[a-z0-9-]+$/.test(slug)||typeof title!=='string'||!title) return;
      const suffix=/^\?(?:frame=\d+#lesson-demo|equation=\d+#formulas)$/.test(focus)?focus:
        at&&/^[\w-]+$/.test(at)?'#'+at:'';
      if (last.tagName !== 'A') {
        const a = document.createElement('a');
        a.id = 'resume';
        last.replaceWith(a);
        last = a;
      }
      last.href = new URL('guide/'+slug+'.html'+suffix,form.action).href;
      last.textContent='继续阅读　'+title.split('：')[0]+'  →';
      last.hidden=false;
    } catch { /* Reading is available without browser storage. */ }
  }
  window.addEventListener('pageshow',showLastLesson);
  window.addEventListener('storage',e=>{if(!e.key||e.key==='motor.lastLesson')showLastLesson();});
})();

// The 24 slots stay fixed. Track one right-hand rotor magnet through a pole pair.
(() => {
  const byId = id => document.getElementById(id);
  const slide = byId('plate-angle'), play = byId('plate-play');
  if (!slide || !play || !byId('ipm-rotor')) return;
  const poleLabels=byId('ipm-rotor').querySelectorAll('.ipm-polarity');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const spin = (name, degrees) => byId(name).setAttribute('transform','rotate('+(-degrees)+')');
  const point = (angle, r) => [r*Math.cos(angle*Math.PI/180),-r*Math.sin(angle*Math.PI/180)];
  const arc = (name, angle, radius) => {
    let path = 'M'+radius+' 0';
    for (let a=0; a<angle; a+=90) {
      path += ' A'+radius+' '+radius+' 0 0 0 '+point(Math.min(a+90,angle),radius).map(v=>v.toFixed(3)).join(' ');
    }
    byId(name).setAttribute('d',path);
  };
  function position(degrees,playing=false) {
    const a = Math.round(degrees*2)/2, e = 4*a;
    slide.value = String(a);
    slide.style.setProperty('--rotor-frac',(a/90*100)+'%');
    slide.setAttribute('aria-valuetext','机械角 '+a+' 度，电角度 '+e+' 度');
    if(!playing)slide.title='机械角 '+a+'°，电角度 '+e+'°';
    const rotorAngle=playing?degrees:a;
    spin('ipm-rotor',rotorAngle);
    // Counter-rotate the text alone. N and S follow the same rotor poles.
    for(const label of poleLabels)label.setAttribute('transform','rotate('+rotorAngle+')');
    spin('ipm-m-hand',rotorAngle);
    spin('ipm-e-hand',4*rotorAngle);
    spin('ipm-marker',rotorAngle);
    byId('ipm-m').textContent = a+'°';
    byId('ipm-e').textContent = e+'°';
    byId('plate-m').textContent = a+'°';
    byId('plate-e').textContent = e+'°';
    arc('ipm-angle',rotorAngle,180);
    arc('ipm-m-arc',rotorAngle,24);
    arc('ipm-e-arc',4*rotorAngle,24);
    const [x,y]=point(rotorAngle,1);
    const mx=277+74*x-19*y, my=195+74*y+19*x;
    byId('leaders').setAttribute('d','M186 106 126 46H22M'+mx.toFixed(2)+' '+my.toFixed(2)+' 416 54H518M290 204 430 331H520M185 232 110 322H28');
  }
  let frame=0;
  const playState = active => {
    const label=active?'暂停转子':reduce.matches?(slide.valueAsNumber===90?'回到起点':'转到下一个 45° 刻度'):slide.valueAsNumber===90?'重播一个电周期':'转动四对极转子';
    play.setAttribute('aria-label',label);
    play.title=label;
    play.querySelector('path').setAttribute('d',active?'M3 2H6V14H3ZM10 2H13V14H10Z':'M4 2 14 8 4 14Z');
  };
  function pause(){
    cancelAnimationFrame(frame);
    if(frame)position(slide.valueAsNumber);
    frame=0;
    playState(false);
  }
  play.addEventListener('click',()=>{
    if (frame) return pause();
    if (reduce.matches) {
      position(slide.valueAsNumber===90 ? 0 : slide.valueAsNumber<45 ? 45 : 90);
      playState(false);
      return;
    }
    if (slide.valueAsNumber===90) position(0);
    const start = slide.valueAsNumber;
    const t0=performance.now();
    function tick(time) {
      let progress=Math.max(0,time-t0)/60;
      if (start<45 && progress>=45-start) progress=Math.max(45-start,progress-11);
      const angle=Math.min(90,start+progress);
      position(angle,true);
      if (angle<90) frame=requestAnimationFrame(tick);
      else pause();
    }
    playState(true);
    frame=requestAnimationFrame(tick);
  });
  // Match the unrotated rotor coordinate system at every scale, including
  // letterboxed SVGs. The rim is absolute. Grab the shaft at any angle to
  // rotate it relatively, unwrapping the pointer as it crosses the seam.
  const drawing=byId('ipm-rotor').ownerSVGElement;
  const zones=Array.from(drawing.querySelectorAll('[data-turn]'));
  for(const zone of zones){
    zone.addEventListener('pointerdown',event=>{
      if(!event.isPrimary||event.button!==0)return;
      const rim=zone.dataset.turn==='arc';
      function direction(evt) {
        const ctm=zone.getScreenCTM();
        if(!ctm)return null;
        const at=new DOMPoint(evt.clientX,evt.clientY).matrixTransform(ctm.inverse());
        return Math.hypot(at.x,at.y)<18 ? null : Math.atan2(-at.y,at.x)*180/Math.PI;
      }
      event.preventDefault();
      pause();
      slide.focus({preventScroll:true});
      const id=event.pointerId;
      let a=slide.valueAsNumber,previous=direction(event);
      drawing.classList.add('turning');
      function turn(e){
        if(e.pointerId!==id)return;
        const angle=direction(e);
        if(angle===null){previous=null;return;}
        if(rim){
          // Use the nearest endpoint outside the 90° arc.
          a=angle < -135 ? 90 : angle;
        }else if(previous!==null){
          a+=(angle-previous+540)%360-180;
        }
        previous=angle;
        a=Math.min(90,Math.max(0,a));
        const tick=22.5*Math.round(a/22.5);
        position(Math.abs(a-tick)<1?tick:a);
        playState(false);
      }
      function finish(e){
        if(e.pointerId!==id)return;
        if(e.type==='pointerup')turn(e);
        for(const type of ['pointerup','pointercancel','lostpointercapture'])zone.removeEventListener(type,finish);
        zone.removeEventListener('pointermove',turn);
        drawing.classList.remove('turning');
        if(zone.hasPointerCapture(id))zone.releasePointerCapture(id);
      }
      zone.setPointerCapture(id);
      zone.addEventListener('pointermove',turn);
      for(const type of ['pointerup','pointercancel','lostpointercapture'])zone.addEventListener(type,finish);
      if(rim)turn(event);
    });
  }
  drawing.classList.add('can-turn');
  slide.addEventListener('pointerdown',pause);
  slide.addEventListener('input',()=>{const chosen=slide.valueAsNumber;pause();position(chosen);playState(false);});
  document.addEventListener('visibilitychange',()=>{if(document.hidden) pause();});
  reduce.addEventListener?.('change',pause);
  slide.closest('.plate-controls').hidden = false;
  document.querySelector('.plate-static').hidden = true;
  position(slide.valueAsNumber);
  playState(false);
})();
