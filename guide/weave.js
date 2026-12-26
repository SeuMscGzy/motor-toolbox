'use strict';
// Load each local instrument as it comes into view. Retain its settings
// offscreen, but stop playback and never ship a recording to the parent.
(()=>{
  const frames=[...document.querySelectorAll('[data-weave-frame]')];
  if(!frames.length)return;
  const mount=box=>{
    const slot=box.querySelector('[data-weave-slot]');
    if(!slot.firstElementChild)slot.append(box.querySelector('template').content.cloneNode(true));
  };
  if(!('IntersectionObserver' in window)){frames.forEach(mount);return;}
  const observer=new IntersectionObserver(items=>{
    for(const item of items){
      if(item.isIntersecting)mount(item.target);
      else {
        const child=item.target.querySelector('iframe')?.contentWindow;
        child?.postMessage({type:'motor-weave-pause'},location.protocol==='file:'?'*':location.origin);
      }
    }
  },{rootMargin:'120px 0px'});
  frames.forEach(box=>observer.observe(box));
})();
