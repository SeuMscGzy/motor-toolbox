/* Local-only display control. It does not alter the simulation or chart data. */
(() => {
  'use strict';
  for (const button of document.querySelectorAll('[data-phone-chart-toggle]')) {
    const viewport = document.getElementById(button.getAttribute('aria-controls'));
    const status = document.getElementById(button.getAttribute('aria-describedby'));
    if (!viewport || !status) continue;
    viewport.setAttribute('data-phone-chart', '');
    button.hidden = false;
    if (button.parentElement) button.parentElement.hidden = false;
    button.addEventListener('click', () => {
      const detail = button.getAttribute('aria-pressed') !== 'true';
      viewport.toggleAttribute('data-phone-detail', detail);
      if (!detail) viewport.scrollLeft = 0;
      button.setAttribute('aria-pressed', String(detail));
      status.textContent = detail ? '细看模式：可左右滑动波形。' : '全图模式：一屏查看整条波形。';
    });
  }
})();
