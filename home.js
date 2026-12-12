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
