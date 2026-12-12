'use strict';
(() => {
  const lesson = document.querySelector('.lesson-layout');
  const search = document.querySelector('#resource-search');
  if (lesson) {
    const title = lesson.querySelector('h1').textContent.trim();
    const slug = document.querySelector('[data-topic-demo][data-lesson]')?.dataset.lesson ||
      location.pathname.split('/').filter(Boolean).pop().replace(/\.html$/i, '');
    try {localStorage.setItem('motor.lastLesson', JSON.stringify({slug,title}));} catch {}
    const ask = document.querySelector('.ask-top');
    if (ask) {
      ask.title = '围绕本篇向百宝箱提问';
      ask.addEventListener('click', () => {
        try {
          sessionStorage.setItem('motor.contextId','topic:' + slug);
          sessionStorage.setItem('motor.contextTitle',title);
        } catch {}
      });
    }
    const progress = document.createElement('div');
    progress.className = 'reading-progress';
    progress.setAttribute('aria-hidden','true');
    document.body.append(progress);
    function update() {
      progress.style.transform = 'scaleX(' + Math.min(1,scrollY / Math.max(1,document.documentElement.scrollHeight-innerHeight)) + ')';
    }
    window.addEventListener('scroll',update,{passive:true});
    window.addEventListener('resize',update);
    update();
  }
  const desk = document.querySelector('.module-implement, .module-diagnose');
  if (!desk) return;
  const tabs = [...desk.querySelectorAll('.desk-links a')].map(a => ({a, section:document.getElementById(a.hash.slice(1))}));
  const normalize = text => text.normalize('NFKC').toLowerCase().trim().replaceAll('启动','起动');
  const current = () => tabs.find(t => !t.section.hidden);
  const show = chosen => {
    for (const tab of tabs) {
      const visible = tab === chosen;
      tab.section.hidden = !visible;
      if (visible) {
        tab.a.setAttribute('aria-current','true');
        if (tab.section.tagName === 'DETAILS') tab.section.open = true;
      } else tab.a.removeAttribute('aria-current');
    }
  };
  const focusTop = () => window.scrollTo({top:0,behavior:'instant'});
  const resetSearch = () => {
    if(search?.value) {search.value='';search.dispatchEvent(new Event('input'));}
  };
  const verify = document.getElementById('topic-verification');
  let cleanVerify = () => {};
  if(verify){
    const wrapper = document.createElement('div');
    wrapper.className='desk-search verify-query';
    wrapper.innerHTML='<label for="verify-search">查找复测专题</label><input id="verify-search" type="search" placeholder="搜索复测专题，如采样或 SVPWM" autocomplete="off"><output aria-live="polite"></output>';
    verify.querySelector('p').after(wrapper);
    const field=wrapper.querySelector('input');
    const records=[...verify.querySelectorAll('.topic-verification')].map(el=>({el,text:normalize(el.firstElementChild.textContent+' '+el.id.slice(7))}));
    const filter=()=>{
      const terms=normalize(field.value).split(/\s+/);
      let count=0;
      for(const {el,text} of records) {
        el.hidden=!terms.every(t=>text.includes(t));
        if(!el.hidden) count++;
      }
      for(const group of verify.querySelectorAll('.topic-verification-group')) group.hidden=!group.querySelector('.topic-verification:not([hidden])');
      wrapper.querySelector('output').textContent=count?count+' 篇':'未匹配';
    };
    cleanVerify=()=>{field.value='';filter();};
    field.addEventListener('input',filter);
    field.addEventListener('keydown',e=>{if(e.key==='Escape')cleanVerify();});
    filter();
  }
  function reveal(initiated=false) {
    let anchor;
    try {anchor=decodeURIComponent(location.hash.slice(1));} catch{anchor='';}
    const target=anchor && document.getElementById(anchor);
    const tab=target && tabs.find(it=>it.section.contains(target));
    if (tab || !target) show(tab || tabs[0]);
    if (target && tab && target!==tab.section) {
      if(search && (target.closest('[hidden]') || desk.classList.contains('no-results')))resetSearch();
      if(target.id.startsWith('verify-'))cleanVerify();
      const faq=document.getElementById('faq-search');
      if(faq && target.id.startsWith('qa-') && faq.value){faq.value='';faq.dispatchEvent(new Event('input'));}
      for (let p=target;p&&p!==desk;p=p.parentElement) if(p.tagName==='DETAILS') p.open=true;
      requestAnimationFrame(()=>target.scrollIntoView({block:'start',behavior:'instant'}));
    } else if (tab || initiated) {
      // Plain category switches stay at the directory, unlike a link to a particular entry.
      focusTop();requestAnimationFrame(focusTop);
    }
  }
  desk.classList.add('desk-ready');
  for (const tab of tabs) {
    tab.a.addEventListener('click',e=>{
      if(e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      e.preventDefault();
      if(tab.a.querySelector('span')?.textContent==='0') resetSearch();
      if(tab.a.hash!==location.hash)history.pushState(null,'',tab.a.hash);
      reveal(true);
    });
  }
  if (search) {
    const output=document.getElementById('resource-count');
    const empty=desk.querySelector('.desk-empty');
    const aliases={'code-foc':'坐标变换 clarke park','code-weakening':'弱磁控制','code-pi':'电流环 调节器','code-timing':'采样 时序','code-spectrum':'fft 频谱','code-dob':'扰动观测器'};
    const groups=[...desk.querySelectorAll('.code-case-group,.manual-reference-group')].map(group=>({
      group, title:normalize(group.querySelector('h3').textContent),
      entries:[...group.querySelectorAll('details.code-case,tbody tr,.platform-manual-list li')].map(el=>({
        el, text:normalize((el.querySelector('summary')||el).textContent+' '+(aliases[el.id]||'')+' '+el.id+(el.classList.contains('code-case')?' C99 python 代码 示例':' 手册'))
      }))
    }));
    function filter(){
      const terms=normalize(search.value).split(/\s+/).filter(Boolean);
      for(const {group,title,entries} of groups){
        let visible=0;
        for(const {el,text} of entries){
          el.hidden=!terms.every(t=>text.includes(t)||title.includes(t));
          if(!el.hidden)visible++;
        }
        group.hidden=!visible;
      }
      const counts=tabs.map(({section,a})=>{
        const count=section.querySelectorAll('.code-case:not([hidden]),tbody tr:not([hidden]),.platform-manual-list li:not([hidden])').length;
        a.querySelector('span').textContent=count;
        return count;
      });
      const total=counts[0]+counts[1];
      output.textContent=terms.length?total+' 项':'';
      empty.hidden=total>0;
      desk.classList.toggle('is-filtered',terms.length>0);
      desk.classList.toggle('no-results',!total);
      if(!terms.length){
        const target=document.getElementById(location.hash.slice(1));
        show(tabs.find(t=>target && t.section.contains(target))||tabs[0]);
      } else if(total && !counts[tabs.indexOf(current())]) show(tabs[counts[0]?0:1]);
    }
    search.parentElement.hidden=false;
    search.addEventListener('input',filter);
    search.addEventListener('keydown',e=>{if(e.key==='Escape')resetSearch();});
    filter();
  }
  // The entire instrument row is an ordinary link. Preserve text selection and native link gestures.
  for(const link of desk.querySelectorAll('.analysis-tool-row')){
    link.closest('tr').addEventListener('click',e=>{
      if(e.target.closest('a')||e.button!==0||window.getSelection()?.toString())return;
      if(e.ctrlKey||e.metaKey)window.open(link.href,'_blank','noopener');else link.click();
    });
  }
  window.addEventListener('hashchange',()=>reveal(true));
  window.addEventListener('pageshow',e=>{if(e.persisted && search)search.dispatchEvent(new Event('input'));});
  reveal();
})();
