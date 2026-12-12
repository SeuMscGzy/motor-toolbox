'use strict';
(() => {
  function graphLinks() {
    const picker = document.getElementById('learn-node');
    const target = document.getElementById('knowledge-links');
    const source = document.getElementById('knowledge-links-data');
    if (!picker || !target || !source) return;
    const links = JSON.parse(source.textContent);
    const labels = {verify:'复测',code:'代码',manual:'手册',faq:'排查',tool:'工具',
      principle:'原理',formula:'公式',demo:'动画'};
    function refresh() {
      const rows=links[picker.value] || [];
      target.replaceChildren();
      target.hidden=!rows.length;
      if (!rows.length) return;
      const heading=document.createElement('h4');
      heading.textContent='相关内容与验证';
      const list=document.createElement('ul');
      for (const [kind,title,href] of rows) {
        const li=document.createElement('li');
        const tag=document.createElement('small');
        tag.textContent=labels[kind] || '参阅';
        const link=document.createElement('a');
        link.href=href;
        link.append(tag,document.createTextNode(title));
        li.append(link);
        list.append(li);
      }
      target.append(heading,list);
    }
    picker.addEventListener('change',refresh);
    refresh();
  }
  // Wait for learning.js to select the chapter specified by the incoming URL.
  if (document.readyState==='loading' || document.readyState==='interactive') {
    document.addEventListener('DOMContentLoaded',graphLinks,{once:true});
  } else graphLinks();
  // The built-in controls map frame order to slider positions, including non-linear cases.
  const buttons = document.querySelectorAll('#visual-demo [data-demo-jump]');
  const presets = document.querySelectorAll('[data-knowledge-preset]');
  function applyPreset(control, focus) {
    const target = buttons[Number(control.dataset.knowledgePreset)];
    if (!target || target.disabled) return;
    target.click();
    if (focus) {
      const demo = document.getElementById('visual-demo');
      demo.scrollIntoView({block: 'start'});
      const slider = demo.querySelector('input[type="range"], select');
      if (slider) slider.focus({preventScroll: true});
    }
  }
  for (const control of presets) {
    control.addEventListener('click', () => applyPreset(control, true));
  }
  function reveal() {
    const note = document.getElementById(location.hash.slice(1));
    if (!note || !note.hasAttribute('data-knowledge')) return;
    const preset = note.querySelector('[data-knowledge-preset]');
    if (preset) applyPreset(preset, false);
    const search = document.getElementById('faq-search');
    if (search && search.value && note.dataset.knowledge === 'faq') {
      search.value = '';
      search.dispatchEvent(new Event('input'));
    }
    if (note.tagName === 'DETAILS') note.open = true;
    requestAnimationFrame(() => note.scrollIntoView({block: 'start', behavior: 'instant'}));
  }
  window.addEventListener('hashchange', reveal);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', reveal);
  else reveal();
})();
