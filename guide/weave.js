'use strict';
for (const box of document.querySelectorAll('[data-weave-frame]')) {
  const toggle=box.querySelector('[data-weave-toggle]');
  const slot=box.querySelector('[data-weave-slot]');
  toggle.hidden=false;
  toggle.addEventListener('click',()=>{
    const opening=slot.hidden;
    if(opening && !slot.firstElementChild) slot.append(box.querySelector('template').content.cloneNode(true));
    if(!opening){
      const child=slot.querySelector('iframe').contentWindow;
      if(child) child.postMessage({type:'motor-weave-pause'},location.protocol==='file:'?'*':location.origin);
    }
    slot.hidden=!opening;
    toggle.setAttribute('aria-expanded',String(opening));
    toggle.textContent=opening?'收起实验 ↑':'在本页展开实验 ↓';
  });
}
