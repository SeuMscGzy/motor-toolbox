'use strict';
(() => {
  const form = document.querySelector('.ask-quick');
  const input = form.elements.q;
  const offline = location.protocol === 'file:';
  if (offline) {
    input.placeholder = '查找原理、动画、代码或工具';
    const examples = document.querySelectorAll('.suggestions button');
    examples[0].textContent = '死区动画';
    examples[1].textContent = 'SVPWM 代码';
    form.querySelector('button').textContent = '查找 →';
    form.action = './guide/request.html';
  }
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
    if (offline) return;
    try {
      sessionStorage.removeItem('motor.contextId');
      sessionStorage.removeItem('motor.contextTitle');
      sessionStorage.setItem('motor.pendingQuestion',question);
      event.preventDefault();
      location.assign(form.action);
    } catch {
      event.preventDefault();
      location.assign(form.action + '#q=' + encodeURIComponent(question));
    }
  });
  function showLastLesson() {
    try {
      const {slug,title,at} = JSON.parse(localStorage.getItem('motor.lastLesson') || '{}');
      if (!/^[a-z0-9-]+$/.test(slug) || !title) return;
      const last = document.getElementById('resume');
      last.href = './guide/' + slug + '.html' + (at && /^[\w-]+$/.test(at)?'#'+at:'');
      last.textContent = '继续阅读　' + title.split('：')[0] + '  →';
      last.hidden = false;
    } catch { /* Reading is available without browser storage. */ }
  }
  window.addEventListener('pageshow',showLastLesson);
})();

// The 24 slots stay fixed. Track one right-hand rotor magnet through a pole pair.
(() => {
  const byId = id => document.getElementById(id);
  const slide = byId('plate-angle'), play = byId('plate-play');
  if (!slide || !play || !byId('ipm-rotor')) return;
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
  function position(degrees) {
    const a = Math.round(degrees*2)/2, e = 4*a;
    slide.value = String(a);
    slide.style.setProperty('--rotor-frac',(a/90*100)+'%');
    slide.setAttribute('aria-valuetext','机械角 '+a+' 度，电角度 '+e+' 度');
    spin('ipm-rotor',a);
    spin('ipm-m-hand',a);
    spin('ipm-e-hand',e);
    spin('ipm-marker',a);
    byId('ipm-m').textContent = a+'°';
    byId('ipm-e').textContent = e+'°';
    arc('ipm-angle',a,180);
    arc('ipm-m-arc',a,24);
    arc('ipm-e-arc',e,24);
    const [x,y]=point(a,1);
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
      position(angle);
      if (angle<90) frame=requestAnimationFrame(tick);
      else pause();
    }
    playState(true);
    frame=requestAnimationFrame(tick);
  });
  slide.addEventListener('pointerdown',pause);
  slide.addEventListener('input',()=>{pause();position(slide.valueAsNumber);});
  document.addEventListener('visibilitychange',()=>{if(document.hidden) pause();});
  reduce.addEventListener?.('change',pause);
  slide.closest('.plate-controls').hidden = false;
  document.querySelector('.plate-static').hidden = true;
  position(slide.valueAsNumber);
  playState(false);
})();
