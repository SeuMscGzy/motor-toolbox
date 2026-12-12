(() => {
  'use strict';
  const root = document.getElementById('motor-cover');
  if (!root) return;
  const get = selector => root.querySelector(selector);
  const controls = get('.motor-controls');
  const toggle = get('.motor-toggle');
  const slider = get('#motor-angle');
  const slow = get('.motor-slow');
  const stops = get('.motor-stops');
  const stopButtons = [...stops.querySelectorAll('[data-motor-stop]')];
  const cursor = get('[data-motor-cursor]');
  const waveform = get('.motor-signal');
  const dots = [...root.querySelectorAll('[data-motor-dot]')];
  const values = [...root.querySelectorAll('[data-current]')];
  const reading = get('.motor-reading');
  const rotor = get('[data-motor-rotor]');
  const field = get('[data-motor-field]');
  const n = get('[data-motor-n]');
  const s = get('[data-motor-s]');
  const coils = Array.from(root.querySelectorAll('[data-motor-phase]'));
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let angle = 32, running = !motion.matches, inView = true, frame = 0, last = null, playbackRate = 1;

  function render() {
    const theta = angle * Math.PI / 180;
    // Sinusoidal balanced currents on axes 120 degrees apart.
    // Their vector sum points along theta; rotor lags by a fixed illustrative angle.
    const currents = [0,1,2].map(i => Math.cos(theta - i * 2*Math.PI/3));
    for (const coil of coils) coil.setAttribute('opacity', (.17 + .83*Math.abs(currents[coil.dataset.motorPhase])).toFixed(3));
    const cx = (8 + 184*angle/360).toFixed(2);
    cursor.setAttribute('d', 'M' + cx + ' 5v44');
    for (let i = 0; i < currents.length; i++) {
      const v = currents[i], value = (Math.abs(v) < .005 ? '' : v < 0 ? '−' : '+') + Math.abs(v).toFixed(2);
      if (values[i].textContent !== value) values[i].textContent = value;
      const row=values[i].parentElement;
      row.style.setProperty('--current-start',(50+50*Math.min(v,0)).toFixed(1)+'%');
      row.style.setProperty('--current-end',(50+50*Math.max(v,0)).toFixed(1)+'%');
      dots[i].setAttribute('cx', cx);
      dots[i].setAttribute('cy', (27 - 17*v).toFixed(2));
    }
    const shaft = angle - 20;
    rotor.setAttribute('transform', 'rotate(' + shaft.toFixed(2) + ')');
    field.setAttribute('transform', 'rotate(' + angle.toFixed(2) + ')');
    const x = 56*Math.cos(shaft*Math.PI/180), y = 56*Math.sin(shaft*Math.PI/180);
    n.setAttribute('x', x.toFixed(2)); n.setAttribute('y', y.toFixed(2));
    s.setAttribute('x', (-x).toFixed(2)); s.setAttribute('y', (-y).toFixed(2));
    const display = Math.round(angle);
    slider.value = display;
    reading.textContent = String(display).padStart(3,'0') + '°';
  }
  function tick(now) {
    frame = 0;
    if (!running || !inView || document.hidden) return;
    if (last !== null) angle = (angle + Math.min(55, now - last)*.078*playbackRate) % 360;
    last = now;
    render();
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    stopButtons.forEach(b => b.setAttribute('aria-pressed', String(!running && angle === Number(b.dataset.motorStop))));
    controls.dataset.playing = String(running);
    get('[data-motor-label]').textContent = running ? '暂停' : '播放';
    if (frame) cancelAnimationFrame(frame);
    frame = 0; last = null;
    if (running && inView && !document.hidden) frame = requestAnimationFrame(tick);
  }
  toggle.addEventListener('click', () => { running = !running; sync(); });
  slow.addEventListener('click', () => {
    playbackRate = playbackRate === 1 ? .5 : 1;
    slow.setAttribute('aria-pressed', String(playbackRate === .5));
  });
  slider.addEventListener('focus', () => { if (running) { running = false; sync(); } });
  slider.addEventListener('input', () => { running = false; angle = Number(slider.value); render(); sync(); });
  function setWaveAngle(event) {
    const transform=waveform.getScreenCTM();
    if (!transform) return;
    const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(transform.inverse());
    angle=Math.max(0,Math.min(360,Math.round(360*(point.x-8)/184)));
    render();
  }
  waveform.addEventListener('pointerdown',event=>{
    if (!event.isPrimary || event.button!==0) return;
    event.preventDefault();
    running=false;
    slider.focus({preventScroll:true});
    waveform.setPointerCapture(event.pointerId);
    setWaveAngle(event);
    sync();
  });
  waveform.addEventListener('pointermove',event=>{
    if (waveform.hasPointerCapture(event.pointerId)) {setWaveAngle(event);sync();}
  });
  waveform.addEventListener('pointerup',event=>{
    if (!waveform.hasPointerCapture(event.pointerId)) return;
    setWaveAngle(event);
    waveform.releasePointerCapture(event.pointerId);
    sync();
  });
  stopButtons.forEach(b => b.addEventListener('click', () => { running = false; angle = Number(b.dataset.motorStop); render(); sync(); }));
  motion.addEventListener?.('change', e => { if (e.matches) { running = false; sync(); } });
  document.addEventListener('visibilitychange', sync);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (inView !== entry.isIntersecting) { inView = entry.isIntersecting; sync(); }
    }).observe(root);
  }
  controls.hidden = false;
  stops.hidden = false;
  render(); sync();
})();
