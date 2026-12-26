/* Optional offline instrument embed. Normal pages remain untouched. */
(function () {
  'use strict';
  if (new URLSearchParams(window.location.search).get('embed') !== '1') return;
  const html = document.documentElement;
  html.classList.add('experiment-embed');
  html.dataset.embedExperiment = window.location.pathname.split('/').filter(Boolean).pop().replace(/\.html$/, '');
  function init() {
    const main = document.querySelector('main');
    if (!main || document.querySelector('.experiment-embed-bar')) return;
    const bar = document.createElement('div');
    bar.className = 'experiment-embed-bar';
    const copy = document.createElement('div');
    const title = document.createElement('h1');
    title.textContent = document.title.split(' · ')[0];
    const note = document.createElement('p');
    note.textContent = '在实验内向下滚动可查看各项读数';
    copy.appendChild(title); copy.appendChild(note);
    bar.appendChild(copy);
    main.prepend(bar);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

// Pause local visual playback when the experiment leaves the viewport, keeping the user input intact.
if (new URLSearchParams(window.location.search).get('embed')==='1' && window.self!==window.parent) {
  window.addEventListener('message',event=>{
    if (event.source!==window.parent || event.data?.type!=='motor-weave-pause' ||
        (window.location.protocol==='file:' ? event.origin!=='null' : event.origin!==window.location.origin)) return;
    for (const button of document.querySelectorAll('button')) {
      if (!button.disabled && /^(?:Ⅱ\s*)?暂停(?:扫描|光标)?$/.test(button.textContent.trim())) button.click();
    }
  });
}
