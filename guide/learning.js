(function () {
  'use strict';
  const select = document.getElementById('learn-node');
  const output = document.getElementById('learn-edges');
  const live = document.getElementById('learn-focus-status');
  const data = document.getElementById('learning-nodes');
  const phaseLinks = document.getElementById('learn-phase-links');
  if (!select || !output || !live || !data || !phaseLinks) return;
  const nodes = JSON.parse(data.textContent);
  const has = (id) => Object.prototype.hasOwnProperty.call(nodes, id);
  function element(tag, name, message) {
    const node = document.createElement(tag);
    if (name) node.className = name;
    if (message) node.textContent = message;
    return node;
  }
  function column(columnClass, title, ids, empty) {
    const section = element('section', 'learn-focus-column ' + columnClass);
    section.append(element('h4', '', title));
    if (!ids.length) {
      section.append(element('p', 'learn-focus-empty', empty));
      return section;
    }
    const list = element('ul', 'learn-focus-list');
    for (const id of ids) {
      const item = nodes[id];
      const li = element('li');
      const a = element('a','learn-topic');
      a.href = './' + id + '.html';
      const label = element('span', '', item.title);
      a.append(element('span', 'learn-tag is-' + item.domain, item.label), label);
      li.append(a);
      list.append(li);
    }
    section.append(list);
    return section;
  }
  function render() {
    const id = select.value;
    if (!has(id)) return;
    const node = nodes[id];
    output.replaceChildren(
      column('learn-in','建议先修',node.before,'可从本专题直接开始。'),
      column('learn-active','当前专题',[id],''),
      column('learn-out','应用与回查',node.after,'可在正文查看实践与复测方向。')
    );
    phaseLinks.replaceChildren();
    for (const [key, title] of node.stages) {
      const link = element('a', '', title);
      link.href = '#stage-' + key;
      phaseLinks.append(link);
    }
    live.textContent = '已选中' + node.title;
  }
  const requested = new URLSearchParams(window.location.search).get('topic');
  if (has(requested)) select.value = requested;
  select.addEventListener('change', () => {
    render();
    const url = new URL(window.location.href);
    url.searchParams.set('topic', select.value);
    url.hash = 'focus-graph';
    window.history.replaceState(null, '', url.href);
  });
  select.closest('[data-learn-ui]').hidden = false;
  render();
  const stageLinks = Array.from(document.querySelectorAll('.development-steps a'));
  const panels = Array.from(document.querySelectorAll('[data-stage-panel]'));
  const desktopBoard = window.matchMedia('(min-width: 951px)');
  function showStage(active) {
    for (const stage of panels) stage.hidden = stage !== active;
    for (const link of stageLinks) {
      if (link.hash === '#' + active.id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    active.open = true;
  }
  function revealTarget() {
    const key = window.location.hash.slice(1);
    const target = document.getElementById(key);
    if (!target) {
      if (!key && panels.length) showStage(panels[0]);
      return;
    }
    let revealed = false;
    if (panels.includes(target)) {
      revealed = target.hidden || !target.open;
      showStage(target);
    }
    const level = target.closest('.learn-level');
    if (key.startsWith('level-') && level) {
      const list = level.querySelector('details');
      if (list && !list.open) { list.open = true; revealed = true; }
    }
    for (let disclosure = target.closest('details'); disclosure; disclosure = disclosure.parentElement.closest('details')) {
      if (!disclosure.open) { disclosure.open = true; revealed = true; }
    }
    if (revealed) requestAnimationFrame(() => target.scrollIntoView({block:'nearest'}));
  }
  if (panels.length && !panels.some(stage => '#' + stage.id === window.location.hash)) showStage(panels[0]);
  for (const [i,link] of stageLinks.entries()) {
    link.addEventListener('keydown',event=>{
      if (!desktopBoard.matches || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const targets = {ArrowUp:Math.max(0,i-1),ArrowDown:Math.min(stageLinks.length-1,i+1),Home:0,End:stageLinks.length-1};
      if (!Object.hasOwn(targets,event.key)) return;
      event.preventDefault();
      const next=stageLinks[targets[event.key]];
      next.focus({preventScroll:true});
      next.click();
    });
    link.addEventListener('click', event => {
      if (!desktopBoard.matches || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = document.getElementById(link.hash.slice(1));
      if (!target) return;
      showStage(target);
      if (link.hash !== window.location.hash) {
        try { window.history.pushState(null, '', link.hash); }
        catch { return; }
      }
      event.preventDefault();
    });
  }
  window.addEventListener('hashchange', revealTarget);
  document.addEventListener('click', event => {
    const sameAnchor = event.target.closest('a[href^="#"]');
    if (sameAnchor && sameAnchor.hash === window.location.hash) revealTarget();
  });
  revealTarget();
})();
