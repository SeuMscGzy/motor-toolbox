'use strict';
(() => {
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
