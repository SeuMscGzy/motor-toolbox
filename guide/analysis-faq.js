'use strict';

const field = document.getElementById('faq-search');
const count = document.getElementById('faq-search-count');
const groups = [...document.querySelectorAll('.faq-group')];
const items = groups.flatMap(group => [...group.querySelectorAll('.faq-item')]);
const normalize = text => text.normalize('NFKC').toLowerCase().replaceAll('启动', '起动');
const searchable = new Map(items.map(item => [item, normalize(item.textContent)]));
field.closest('.faq-search').hidden = false;

function filterQuestions() {
  const words = normalize(field.value).trim().split(/\s+/).filter(Boolean);
  let visible = 0;
  for (const item of items) {
    item.hidden = !words.every(word => searchable.get(item).includes(word));
    if (!item.hidden) visible++;
  }
  for (const group of groups) group.hidden = !group.querySelector('.faq-item:not([hidden])');
  count.value = visible ? visible + ' 条' : '未匹配';
}

field.addEventListener('input', filterQuestions);
field.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    field.value = '';
    filterQuestions();
  }
});
window.addEventListener('hashchange', () => {
  if (/^#qa-[a-z0-9-]+$/.test(location.hash) && field.value) {
    field.value = '';
    filterQuestions();
    document.getElementById(location.hash.slice(1))?.scrollIntoView({block:'start'});
  }
});
filterQuestions();
