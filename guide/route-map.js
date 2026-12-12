'use strict';
(() => {
  const map = document.querySelector('#study-outline');
  if (!map) return;
  const stages = [...map.querySelectorAll('details[name="study-route"]')];
  const desktop = window.matchMedia('(min-width: 960px)');
  const overview = map.querySelector('.route-feedback');
  const search = document.getElementById('route-search');
  const results = document.getElementById('route-results');
  const activeStage = () => stages.find(stage => stage.open);
  const setHeight = () => {
    const panel = results && !results.hidden ? null : activeStage()?.querySelector('.route-panel');
    const height = panel && desktop.matches ? panel.offsetHeight : 0;
    map.style.setProperty('--panel-height', height + 'px');
  };
  const resize = new ResizeObserver(setHeight);
  function refresh() {
    map.classList.toggle('has-stage', !!activeStage());
    setHeight();
  }
  function showOverview(stage) {
    stage.open = false;
    stage.querySelector('summary').focus({preventScroll:true});
    refresh();
    const anchor = document.getElementById(location.hash.slice(1));
    if (anchor && stage.contains(anchor)) {
      const url = new URL(location.href);
      url.hash = '';
      history.replaceState(history.state, '', url.href);
    }
    if (overview.getBoundingClientRect().top < 60 || !desktop.matches) {
      overview.scrollIntoView({block:'start'});
    }
  }
  for (const stage of stages) {
    resize.observe(stage.querySelector('.route-panel'));
    stage.addEventListener('toggle', () => {
      if (stage.open) {
        for (const other of stages) if (stage !== other) other.open = false;
      }
      refresh();
    });
    const close = stage.querySelector('[data-back-overview]');
    close.hidden = false;
    close.addEventListener('click', () => showOverview(stage));
  }
  desktop.addEventListener('change', refresh);
  if (search && results) {
    const topics = [...map.querySelectorAll('.route-panel .route-chapters a')].map(link => ({
      link,
      name: normalizeSearch(link.querySelector('strong').textContent),
      terms: normalizeSearch([link.title, link.dataset.keywords, link.textContent].join(' '))
    }));
    const list = results.querySelector('ul');
    function filter() {
      const terms = normalizeSearch(search.value).split(' ').filter(Boolean);
      list.replaceChildren();
      results.hidden = terms.length === 0;
      map.classList.toggle('is-searching', !results.hidden);
      if (terms.length) {
        const matches = topics.filter(topic => terms.every(term => matchesSearchTerm(topic.terms,term)));
        const priority = topic => terms.filter(term => topic.name.includes(term)).length;
        matches.sort((a,b) => priority(b) - priority(a));
        for (const {link} of matches) {
          const row = link.parentElement.cloneNode(true);
          row.querySelector('strong').removeAttribute('id');
          list.append(row);
        }
        results.querySelector('h2').textContent = matches.length ? '找到 ' + matches.length + ' 篇专题' : '没找到相关专题';
        results.querySelector('p').hidden = matches.length > 0;
      }
      refresh();
    }
    function resetFilter() {
      if (search.value) {
        search.value = '';
        filter();
      }
    }
    search.closest('label').hidden = false;
    search.addEventListener('input', filter);
    search.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Escape') resetFilter();
      if (event.key === 'Enter' && list.children.length === 1) list.querySelector('a').click();
    });
    for (const stage of stages) {
      stage.querySelector('summary').addEventListener('click', event => {
        if (!results.hidden && stage.open) event.preventDefault();
        resetFilter();
      });
    }
    window.addEventListener('hashchange', resetFilter);
    window.addEventListener('pageshow', filter);
  }
  map.classList.add('route-ready');
  refresh();

  const speed = document.getElementById('route-rpm');
  const set = (id, text) => { document.getElementById(id).textContent = text; };
  function signed(number, places) {
    return (number < 0 ? '−' : number > 0 ? '+' : '') + Math.abs(number).toFixed(places);
  }
  function compare() {
    const rpm = speed.valueAsNumber;
    const frequency = 4 * rpm / 60;
    const delta = -360 * frequency * 50e-6;
    const rad = delta * Math.PI / 180;
    const id = 10 * Math.sin(rad);
    const projection = id / (10 * Math.sin(7.2 * Math.PI / 180));
    map.style.setProperty('--projection-width', Math.abs(projection) * 50 + '%');
    map.style.setProperty('--projection-start', 50 + Math.min(0, projection) * 50 + '%');
    map.style.setProperty('--speed-pos', ((rpm / 6000 + 1) * 50) + '%');
    speed.setAttribute('aria-valuetext', signed(rpm,0) + ' 转每分钟');
    set('route-speed', signed(rpm,0) + ' rpm');
    set('route-delta', signed(delta,2) + '°');
    set('route-id', signed(id,3) + ' A');
    set('route-iq', (10 * Math.cos(rad)).toFixed(3) + ' A');
    const direction = rpm > 0 ? '滞后于' : '超前';
    set('route-explain', rpm === 0
      ? '转子静止时，两次采样之间的电角度不变，直轴电流为零，交轴电流仍为 10 A。'
      : '采样得到的转子电角度' + direction + '电流采样时的实际电角度 ' + Math.abs(delta).toFixed(2) + '°。将 10 A 的电流矢量投影到计算坐标系，所得直轴分量为 10 A × sin(' + signed(delta,2) + '°)。');
  }
  speed.closest('.route-speed').hidden = false;
  speed.addEventListener('input', compare);
  compare();
})();
