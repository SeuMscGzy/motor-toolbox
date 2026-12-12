/* Presentation controls only; the simulation and export are provided by app.js. */
(() => {
  'use strict';
  const button = document.getElementById('p-full');
  if (!button || !document.fullscreenEnabled || !document.documentElement.requestFullscreen) return;
  const sync = () => {
    button.textContent = document.fullscreenElement ? '退出全屏' : '全屏投影';
  };
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      button.textContent = '按 F11 全屏';
    }
  });
  document.addEventListener('fullscreenchange', sync);
})();

/* Manual presenter cues. Reuse the actual preset buttons: no second model,
   timers, automatic download, global keyboard interception or hidden state. */
(() => {
  'use strict';
  const director = document.querySelector('[data-present-director]');
  const cue = document.getElementById('p-cue');
  const reset = document.getElementById('p-reset');
  const phases = [...document.querySelectorAll('[data-present-phase]')];
  const baseline = document.querySelector('[data-limit-value="65"]');
  const relaxed = document.querySelector('[data-limit-value="85"]');
  if (!director || !cue || !reset || !baseline || !relaxed || phases.length !== 3) return;
  const messages = [
    '01 / 提出假设：指出 4 s 给定下降沿。在 ±0.65 工况，误差已反向，普通 PI 仍输出 +0.65，条件积分则输出 −0.65。下一拍转速才开始分离。',
    '02 / 改变条件：比较放宽限幅后的两组 IAE。观察 4–6 s 阴影窗口，说明差异随约束变化；窗口误差更小，不等于所有工况都更优。',
    '03 / 留下证据：读出当前限幅与两组 IAE，再点击「下载当前工况 CSV」。501 个采样点可独立复算，C / Python 专用源码可复现本例。'
  ];
  function select(index, applyPreset) {
    if (!Number.isInteger(index) || index < 0 || index >= messages.length) return;
    if (applyPreset && index < 2) (index === 0 ? baseline : relaxed).click();
    phases.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    cue.textContent = messages[index];
  }
  phases.forEach(button => button.addEventListener('click', () => select(Number(button.dataset.presentPhase), true)));
  reset.addEventListener('click', () => select(0, true));
  // Initial page load already draws the baseline through app.js.
  select(0, false);
  director.hidden = false;
})();
