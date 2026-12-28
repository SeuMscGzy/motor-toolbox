'use strict';
(() => {
  const lesson = document.querySelector('.lesson-layout');
  const search = document.querySelector('#resource-search');
  if (lesson) {
    const title = lesson.querySelector('h1').textContent.trim();
    const slug = document.querySelector('[data-topic-demo][data-lesson]')?.dataset.lesson ||
      location.pathname.split('/').filter(Boolean).pop().replace(/\.html$/i, '');
    try {if(!location.pathname.includes('/preview/'))localStorage.setItem('motor.lastLesson', JSON.stringify({slug,title}));} catch {}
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
    const records=[...verify.querySelectorAll('.topic-verification')].map(el=>({
      el,text:normalize([el.firstElementChild.textContent,el.id.slice(7),el.dataset.terms,
        ...Array.from(el.querySelectorAll('.case-evidence dt'),node=>node.textContent)].join(' '))
    }));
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


// Reading controls share one menu. No progress leaves the browser.
(() => {
  const q=(s,root=document)=>root.querySelector(s), qa=(s,root=document)=>Array.from(root.querySelectorAll(s));
  const main=q('.lesson-layout main'), route=q('.module-learn'), key='motor.reading.v2';
  if(!main&&!route)return;
  const demoMode=location.pathname.includes('/preview/');
  let memory={};
  const get=()=>{try{return demoMode?memory:JSON.parse(localStorage.getItem(key)||'{}')||{}}catch{return memory}};
  function set(next) {
    memory=next;
    try{ if(!demoMode)localStorage.setItem(key,JSON.stringify(next));return true }catch{return false}
  }
  function el(tag,text='',cls='') {
    const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;
  }
  const button=(label,run)=>{const b=el('button',label);b.type='button';b.onclick=run;return b};
  function showSaved(){
    const slot=q('#study-shelf');
    if(!slot)return;
    const state=get(),all=new Map(),chapters=new Map(),start=q('.route-hero .module-start',route);
    for(const a of qa('.route-stages .route-chapters a',route)) {
      const id=a.pathname.split('/').pop().replace(/\.html$/,'');
      chapters.set(id,a);
      if(Object.hasOwn(state,id)&&state[id]&&typeof state[id]==='object')all.set(id,a);
      a.toggleAttribute('data-done',!!state[id]?.done);
      a.removeAttribute('data-resume');
    }
    const saved=[...all.keys()].filter(k=>state[k].saved),done=[...all.keys()].filter(k=>state[k].done);
    const last=[...all.keys()].sort((a,b)=>state[b].time-state[a].time)[0];
    slot.replaceChildren();
    slot.hidden=!last;
    slot.append(el('summary','我的学习记录　·　收藏 '+saved.length+'　已掌握 '+done.length));
    const suffix=(id,anchor)=>{
      const detail=state[id]?.focus;
      if(/^\?(?:frame=\d+#lesson-demo|equation=\d+#formulas)$/.test(detail))return detail;
      return anchor&&/^[\w-]+$/.test(anchor)?'#'+anchor:'';
    };
    const open=(id,text,anchor='')=>{
      const a=el('a',text);
      a.href='./'+id+'.html'+suffix(id,anchor);return a;
    };
    if(start && chapters.size){
      const following=last&&state[last].done&&chapters.has(state[last].next)?state[last].next:'';
      const id=following||last||chapters.keys().next().value;
      const a=chapters.get(id);
      const suffixHere=following?'':suffix(id,state[id]?.at);
      const destination=a.getAttribute('href');
      start.setAttribute('href',suffixHere?destination.split('#')[0]+suffixHere:destination);
      q('span',start).textContent=following?'继续学习下一篇':last?'接着上次读':'从第一篇开始';
      q('strong',start).textContent=q('strong',a).textContent;
      if(last)a.toggleAttribute('data-resume',true);
    }
    for(const stage of qa('.route-stages details[name="study-route"]',route)){
      const summary=q('summary',stage), count=qa('a[data-done]',stage).length;
      q('small',summary)?.remove();
      if(!count)continue;
      const total=qa('.route-chapters a',stage).length;
      const score=el('small',count+'/'+total);
      score.setAttribute('aria-label','已掌握 '+count+' 篇，共 '+total+' 篇');
      summary.append(score);
    }
    for(const [items,label] of [[saved,'我的收藏'],[done,'已掌握']]){
      if(!items.length)continue;
      const row=el('div','','shelf-row');row.append(el('strong',label));
      for(const id of items) row.append(open(id,q("strong",all.get(id)).textContent,state[id].at));
      slot.append(row);
    }
    slot.append(el('p','在文章上方打开「本篇目录」，可收藏文章或标记已掌握。记录只保存在当前浏览器。'));
    if(last)slot.append(button('清除学习记录',()=>{
      if(confirm('清除本浏览器中所有阅读位置、收藏和已掌握标记？')){
        set({});try{localStorage.removeItem('motor.lastLesson')}catch{}showSaved();
      }
    }));
  }
  if(route) {
    const slot=el('details','','study-shelf');slot.id='study-shelf';
    q('.route-hero',route)?.after(slot);
    showSaved();window.addEventListener('pageshow',showSaved);window.addEventListener('storage',showSaved);return;
  }
  const slug=location.pathname.split('/').filter(Boolean).pop().replace(/\.html$/,'');
  if(!/^[a-z0-9_-]+$/.test(slug))return;
  const title=q('h1',main)?.textContent.trim()||document.title;
  const next=q('[rel=next]',main)?.pathname.split('/').pop()?.replace(/\.html$/,'');
  const remember=patch=>{
    const state=get();
    state[slug]={...state[slug],title,next,time:Date.now(),...patch};
    const stored=set(state);
    try{if(!demoMode)localStorage.setItem('motor.lastLesson',JSON.stringify({slug,title,at:state[slug].at||'',focus:state[slug].focus||''}))}catch{}
    return stored;
  };
  const headings=[];
  for(const node of qa('.lesson-prose h3, .weave-step[id], [data-knowledge][id],#sampling-map,#sensor-lab,#harmonic-lab,#bench-check,#contrast,#lesson-demo,#diagnosis,#field-case,#check,#further-lab,#technical-detail,#io,#limits,#knowledge-links,#references,article h2',main)){
    if(node.closest('#harmonic-lab,#sensor-lab')&&!node.matches('#harmonic-lab,#sensor-lab'))continue;
    if(node.closest('[data-knowledge]')!==node&&node.closest('[data-knowledge]'))continue;
    if(!node.id)node.id='read-'+(headings.length+1);
    const label=node.id==='sensor-lab'?'传感器与锁存时刻动画':node.id==='harmonic-lab'?'谐波成因与阶次动画':node.id==='sampling-map'?'PWM 采样时序图':node.id==='contrast'?'工况对照':node.id==='lesson-demo'?(q('#harmonic-lab',main)?'频谱泄漏动画':q('#sensor-lab',main)?'零点与量程动画':'动画验证'):node.id==='bench-check'?'调试方法 · '+q('h2',node).textContent.trim():(q('h3,h2,summary',node)||node).textContent.trim();
    if(label)headings.push({node,label});
  }
  // Keep the drawing in its paragraph. The viewer reuses the inline vector paths offline.
  function enableDrawing(figure,title) {
    const original=q('svg',figure), strong=q('figcaption strong',figure);
    if(!original||!strong||typeof window.HTMLDialogElement!=='function')return;
    const trigger=button(title,open);
    trigger.className='drawing-open';
    trigger.title='放大插图';
    trigger.setAttribute('aria-label','放大插图，'+title);
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.append(el('span','','drawing-lens'));
    strong.replaceChildren(trigger);
    original.classList.add('drawing-expandable');
    original.addEventListener('click',()=>{
      if(window.getSelection()?.isCollapsed!==false)open();
    });
    function open() {
      if(q('.drawing-viewer[open]'))return;
      const dialog=el('dialog','','drawing-viewer');
      dialog.setAttribute('aria-label',title);
      const head=el('div','','drawing-bar'), stage=el('div','','drawing-window');
      const tip=el('span','滚轮缩放 · 拖动平移','drawing-tip');
      const close=button('关闭',()=>dialog.close());
      close.setAttribute('aria-label','关闭插图');close.title='关闭插图（Esc）';
      const toggle=button('放大细节',()=>zoom(scale>1?1:2));
      toggle.title='加减键缩放，按 0 查看全图';
      head.append(el('strong',title),tip,toggle,close);
      const description=q('figcaption',figure).cloneNode(true);
      q('strong',description).remove();
      const caption=el('p',description.textContent.trim(),'drawing-caption');
      const picture=original.cloneNode(true);
      // These in-document drawings contain only a labelled title, with no external references.
      picture.classList.remove('drawing-expandable');
      q('title',picture)?.remove();
      picture.removeAttribute('aria-labelledby');picture.removeAttribute('aria-describedby');
      picture.setAttribute('aria-label',title);
      const {width:w,height:h}=picture.viewBox.baseVal;
      stage.style.setProperty('--drawing-ratio',w/h);
      stage.append(picture);dialog.append(head,stage,caption);
      document.body.append(dialog);
      let scale=1,x=0,y=0,hold=null;
      const limit=(n,bound)=>Math.min(bound,Math.max(-bound,n));
      function draw(){
        const {width,height}=stage.getBoundingClientRect();
        x=limit(x,(scale-1)*width/2);y=limit(y,(scale-1)*height/2);
        // Set the SVG viewport dimensions directly. Fine lines and labels stay sharp at any zoom.
        Object.assign(picture.style,{width:width*scale+'px',height:height*scale+'px',
          left:(width*(1-scale)/2+x)+'px',top:(height*(1-scale)/2+y)+'px'});
        stage.classList.toggle('magnified',scale>1);
        const label=scale>1?'查看全图':'放大细节';
        if(toggle.textContent!==label)toggle.textContent=label;
      }
      function zoom(next,px=0,py=0){
        next=Math.max(1,Math.min(4,next));
        x=px+(x-px)*next/scale;y=py+(y-py)*next/scale;
        scale=next;draw();
      }
      function zoomAt(e,next){
        const r=stage.getBoundingClientRect();
        zoom(next,e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
      }
      stage.addEventListener('wheel',e=>{
        if(e.ctrlKey||e.metaKey||!e.deltaY)return;
        e.preventDefault();
        if(!hold)zoomAt(e,scale*Math.exp(-limit(e.deltaY*(e.deltaMode?16:1),120)*.0025));
      },{passive:false});
      stage.addEventListener('pointerdown',e=>{
        if(e.button!==0||!e.isPrimary)return;
        hold={id:e.pointerId,sx:e.clientX,sy:e.clientY,x,y,moved:false};
        stage.setPointerCapture(e.pointerId);
        stage.classList.add('holding');
      });
      stage.addEventListener('pointermove',e=>{
        if(hold?.id!==e.pointerId)return;
        const dx=e.clientX-hold.sx,dy=e.clientY-hold.sy;
        if(!hold.moved&&Math.hypot(dx,dy)<4)return;
        hold.moved=true;x=hold.x+dx;y=hold.y+dy;draw();
      });
      function release(e) {
        if(hold?.id!==e.pointerId)return;
        if(!hold.moved&&e.type==='pointerup')zoomAt(e,scale>1?1:2);
        hold=null;stage.classList.remove('holding');
      }
      for(const type of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(type,release);
      dialog.addEventListener('keydown',e=>{
        if(e.altKey||e.metaKey||e.ctrlKey)return;
        if(e.key==='+'||e.key==='=')zoom(scale*1.25);
        else if(e.key==='-')zoom(scale/1.25);
        else if(e.key==='0')zoom(1);
        else if(scale>1&&/^Arrow(Left|Right|Up|Down)$/.test(e.key)){
          x+=(e.key==='ArrowLeft'?1:e.key==='ArrowRight'?-1:0)*64;
          y+=(e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0)*64;
          draw();
        }else return;
        e.preventDefault();e.stopPropagation();
      });
      dialog.addEventListener('click',e=>{
        if(e.target!==dialog)return;
        const r=dialog.getBoundingClientRect();
        if(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)dialog.close();
      });
      const leave=()=>dialog.close();
      window.addEventListener('hashchange',leave);
      window.addEventListener('resize',draw);
      dialog.addEventListener('close',()=>{
        window.removeEventListener('hashchange',leave);
        window.removeEventListener('resize',draw);
        dialog.remove();
        trigger.focus({preventScroll:true});
      },{once:true});
      dialog.showModal();draw();
    }
  }

  // Add figures after numbering headings. Published read-N deep links must not move.
  for(const node of qa('.lesson-prose .engineering-figure[id]',main)){
    const label=q('figcaption strong',node)?.textContent;
    if(!label)continue;
    enableDrawing(node,label);
    const next=headings.findIndex(row=>node.compareDocumentPosition(row.node)&Node.DOCUMENT_POSITION_FOLLOWING);
    headings.splice(next<0?headings.length:next,0,{node,label});
  }
  if(!headings.length)headings.push({node:main,label:title});
  const menu=el('dialog','','read-menu');
  menu.setAttribute('aria-label','本篇目录与学习记录');
  const head=el('div','','read-row read-top');
  const name=el('div','','read-name');
  name.append(el('span','本篇目录'),el('strong',title));
  const closeMenu=button('关闭',()=>menu.close());
  closeMenu.setAttribute('aria-label','关闭目录');
  const records=el('div','','read-row read-choices'),feedback=el('span','','read-feedback');
  feedback.setAttribute('role','status');
  function display(){
    for(const [field,yes,no] of [['saved','已收藏','收藏本篇'],['done','已掌握','标记已掌握']]){
      const b=button('',()=>{
        const to=!get()[slug]?.[field],stored=remember({...readingPosition(),[field]:to});update();
        feedback.textContent=stored?'已更新本机记录':'浏览器未允许持久保存。';
      });
      function update(){
        const value=!!get()[slug]?.[field];
        b.textContent=value?'✓ '+yes:no;b.setAttribute('aria-pressed',String(value));
      }
      update();records.append(b);
    }
  }
  display();
  records.append(closeMenu);head.append(name,records);
  menu.append(head);
  const body=el('nav');body.setAttribute('aria-label','跳到本篇小节');
  const outline=el('div','','read-column read-outline'),practice=el('div','','read-column read-practice');
  outline.setAttribute('role','group');outline.setAttribute('aria-label','原理与测算');
  practice.setAttribute('role','group');practice.setAttribute('aria-label','动画、排查与延伸阅读');
  outline.append(el('div','原理与测算','read-group'));
  practice.append(el('div','工况与动画','read-group'));
  body.append(outline,practice);
  const foot=el('div','','read-row read-foot');
  foot.append(el('p','选中正文或点击公式，可以就地向小箱提问。','read-hint'),feedback);
  menu.append(body,foot);
  main.addEventListener('lesson:compare',event=>{
    const section=event.target.closest('#lesson-demo');
    if(section){event.preventDefault();positionLesson(section);}
  });
  const chapterAnchor=node=>node?.matches(':is(#measurement,#pwm-sampling,#sensor-principles,#sensor-response,#harmonic-origins) > h3:first-child')?node.parentElement.id:(node?.id||'');
  // Preserve the full instructions in normal reading order. On a direct link
  // start at the earliest complete paragraph that still leaves room for the plot
  // and controls. Do not move the page when the user subsequently drags a slider.
  function positionLesson(target,frame=false){
    let start=target;
    if(target.id==='lesson-demo' && matchMedia('(min-width:1000px)').matches){
      const desk=q('.demo-desk',target);
      const card=q('.topic-demo',target);
      const margin=(q('.site-shell')?.offsetHeight||68)+10;
      if(card&&desk&&!card.closest('dialog')){
        const bottom=desk.getBoundingClientRect().bottom;
        const candidates=[target,q('#demo-setup',target),q('#weave-title',target)];
        start=(!frame&&candidates.find(el=>el&&bottom-el.getBoundingClientRect().top<=innerHeight-margin-(el===target?22:8)))||card;
      }
    }
    // The three extended experiments each expose a different last reading.
    // Keep the ADC values, the timing margin or the spectrum in the same view.
    const board=q(':scope > :is(#cs-board,#pwm-board,#hx-board)',target);
    if(board&&board.offsetHeight&&matchMedia('(min-width:1000px)').matches){
      const margin=(q('.site-shell')?.offsetHeight||68)+10;
      const last=q('.cs-numbers,.pwm-out-head,#hx-bins',board);
      const lead=q('.cs-prose,.pwm-intro,.hx-lede',target);
      const bottom=(last||board).getBoundingClientRect().bottom;
      const fits=el=>el&&bottom-el.getBoundingClientRect().top<=innerHeight-margin-(el===target?22:8);
      if(!fits(target)){
        const top=(fits(lead)?lead:board).getBoundingClientRect().top;
        window.scrollBy({top:top-margin,behavior:'instant'});
        return;
      }
    }
    start.scrollIntoView({block:'start',behavior:'instant'});
  }
  let sectionCount=0;
  for(const {node,label} of headings){
    const a=el('a',label), sectionURL=new URL(location.href);
    // A formula or preset only belongs to the link that selected it.
    sectionURL.searchParams.delete('frame');sectionURL.searchParams.delete('equation');
    const anchor=chapterAnchor(node);
    sectionURL.hash=anchor;
    a.href=sectionURL.search===location.search?'#'+anchor:sectionURL.href;
    const inProse=node.matches('.lesson-prose h3,.lesson-prose .engineering-figure');
    const column=inProse?outline:practice;
    if(node.matches('.lesson-prose h3'))a.dataset.order=String(++sectionCount).padStart(2,'0');
    if(node.matches('.engineering-figure')){a.className='read-figure';a.dataset.order='图';}
    if(node.id==='lesson-demo'){
      a.textContent=q('h2',node)?.textContent.trim().replace(/^动画验证/,'')||label;
      a.className='read-motion';
    }
    if(node.id==='contrast'&&q('h2',node))a.textContent='工况对照 · '+q('h2',node).textContent.trim();
    if(node.id==='diagnosis'){
      column.append(el('div','现场问题','read-group'));
      a.textContent=q('h3',node)?.textContent.trim()||label;
    }
    if(node.id==='technical-detail')column.append(el('div','进阶分析','read-group'));
    if(node.id==='io')column.append(el('div','数据与资料','read-group'));
    if(node.classList.contains('weave-step')||node.id==='field-case')a.className='read-sub';
    if(node.id==='harmonic-lab'||node.id==='sensor-lab'||node.id==='sampling-map')a.className='read-motion';
    a.onclick=ev=>{
      if(ev.button!==0||ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.altKey)return;
      menu.close();
      if(location.protocol==='file:'&&a.search!==location.search)return;
      ev.preventDefault();
      for(let p=node.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
      history.replaceState(history.state,'',a.href);positionLesson(node);
      node.setAttribute('tabindex','-1');node.focus({preventScroll:true});
    };
    column.append(a);
  }
  // Alternate destinations belong to the directory. All explanatory text stays in the article.
  const destinations=q('[data-lesson-destinations]',main);
  if(destinations){
    const seen=new Set([q('a[rel="next"]',main)?.href]);
    const links=qa('a[href]',destinations).filter(a=>{
      if(seen.has(a.href))return false;
      seen.add(a.href);return true;
    });
    if(links.length)practice.append(el('div','站内关联','read-group'),...links);
    destinations.remove();
  }
  if(!q('a',outline))outline.remove();
  if(!q('#lesson-demo',main))practice.firstElementChild.textContent='本篇内容';
  function indicateOverflow(column){
    column.toggleAttribute('data-more-above',column.scrollTop>1);
    column.toggleAttribute('data-more-below',column.scrollTop+column.clientHeight<column.scrollHeight-1);
  }
  for(const column of [outline,practice]){
    column.addEventListener('scroll',()=>indicateOverflow(column),{passive:true});
    if('ResizeObserver' in window)new ResizeObserver(()=>indicateOverflow(column)).observe(column);
  }
  const panel=button('本篇目录',()=>{
    const active=memoryPoint();
    for(const a of qa('a',body)){
      if(a.hash==='#'+active)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');
    }
    menu.showModal();
    for(const column of [outline,practice]){
      const current=q('[aria-current]',column);
      const y=current?current.offsetTop-column.offsetTop:0;
      column.scrollTop=y&&y+current.offsetHeight>column.clientHeight-30?Math.max(0,y-column.clientHeight*.34):0;
      indicateOverflow(column);
    }
  });
  panel.setAttribute('aria-haspopup','dialog');panel.className='read-open';
  q('.site-actions')?.prepend(panel);
  document.body.append(menu);
  menu.addEventListener('click',e=>{
    if(e.target!==menu)return;
    const r=menu.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)menu.close();
  });
  function memoryPoint(){
    const chosen=q('#field-case:target',main);
    if(chosen){
      const rect=chosen.getBoundingClientRect();
      if(rect.top<innerHeight*.75 && rect.bottom>innerHeight*.18)return 'field-case';
    }
    const active=[...headings].reverse().find(({node})=>node.getClientRects().length&&node.getBoundingClientRect().top<innerHeight*.4);
    return chapterAnchor(active?.node);
  }
  // Keep the stable chapter as fallback. Only an authored case or a formula
  // gets an exact link. Never copy query strings or free text into history.
  const equations=qa('figure.principle-equation',main);
  const jumpList=qa('#visual-demo [data-demo-jump]',main);
  function readingPosition(){
    const at=memoryPoint();
    let focus='';
    if(at==='lesson-demo'){
      const index=jumpList.findIndex(el=>el.hasAttribute('aria-current'));
      const box=q('#demo-range',main);
      const initial=box?.querySelector('option[selected]')?.value??box?.defaultValue;
      if(index>=0&&(box?.value!==initial||new URLSearchParams(location.search).has('frame')))
        focus='?frame='+index+'#lesson-demo';
    }else{
      const line=innerHeight/2;
      const index=equations.findIndex(el=>{
        const box=el.getBoundingClientRect();
        return box.height>0 && box.top<=line && box.bottom>=line;
      });
      if(index>=0)focus='?equation='+(equations[index].dataset.equationIndex??index)+'#formulas';
    }
    return {at,focus};
  }
  let timer=0;
  remember({at:location.hash.slice(1)||'',focus:''});
  const storePosition=()=>remember(readingPosition());
  const deferredStore=()=>{clearTimeout(timer);timer=setTimeout(storePosition,500);};
  window.addEventListener('scroll',deferredStore,{passive:true});
  q('#lesson-demo',main)?.addEventListener('change',deferredStore);
  window.addEventListener('pagehide',()=>{clearTimeout(timer);storePosition()});
  function activateLink(){
    const params=new URLSearchParams(location.search);
    const frame=params.get('frame'),eq=params.get('equation'),hash=location.hash;
    if((!hash||hash==='#lesson-demo')&&/^\d+$/.test(frame)){
      const jump=jumpList[Number(frame)];
      if(jump){
        jump.click();
        requestAnimationFrame(()=>positionLesson(q('#lesson-demo'),true));
      }
    }else if(['#lesson-demo','#sensor-lab','#sampling-map','#harmonic-lab'].includes(hash)&&q(hash)){
      requestAnimationFrame(()=>{if(location.hash===hash)positionLesson(q(hash))});
    }else if((!hash||hash==='#formulas')&&/^\d+$/.test(eq)){
      const target=equations.find((el,i)=>Number(el.dataset.equationIndex??i)===Number(eq));
      if(!target)return;
      for(let p=target.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
      requestAnimationFrame(()=>{target.scrollIntoView({block:'center'});target.focus({preventScroll:true})});
    }
  }
  if(document.readyState==='complete')activateLink();else window.addEventListener('load',activateLink,{once:true});
  window.addEventListener('hashchange',activateLink);
  let question='',placedAt=0;
  const ask=button('问小箱 ↗',()=>{
    if(!question)return;
    const a=q('a.ask-top');
    try {
      sessionStorage.setItem('motor.pendingQuestion',question);
      sessionStorage.setItem('motor.contextId','topic:'+slug);
      sessionStorage.setItem('motor.contextTitle',title);
      location.assign(a?.href||'../assistant.html');
    }catch{
      location.assign((a?.href||'../assistant.html')+'#q='+encodeURIComponent(question));
    }
  });
  ask.className='ask-selection';ask.hidden=true;document.body.append(ask);
  function place(rect){
    placedAt=window.scrollY;ask.hidden=false;
    ask.style.left=Math.min(innerWidth-132,Math.max(10,rect.right-70))+'px';
    ask.style.top=Math.max(76,Math.min(innerHeight-52,rect.top-49))+'px';
  }
  function selected(){
    const sel=window.getSelection();
    if(!sel||sel.isCollapsed||!sel.rangeCount||!main.contains(sel.anchorNode)||!main.contains(sel.focusNode))return;
    const text=String(sel).trim().replace(/\s+/g,' ');
    if(text.length<2)return;
    const range=sel.getRangeAt(0);
    const found=sel.anchorNode.parentElement?.closest('figure.principle-equation');
    question=(found?'请解释这个公式的物理意义：':'请解释这段话：')+text.slice(0,390);
    place(range.getBoundingClientRect());
  }
  main.addEventListener('mouseup',ev=>{
    const figure=ev.target.closest('figure.principle-equation');
    if(figure&&window.getSelection()?.isCollapsed){
      question='请解释这个公式的物理意义：'+(q('.equation-name',figure)?.textContent||'')+' '+(q('img',figure)?.alt||'');
      place(figure.getBoundingClientRect());
    }else selected();
  });
  for(const figure of qa('figure.principle-equation',main)){
    figure.tabIndex=0;figure.title='点击公式，向小箱提问';
    figure.addEventListener('keydown',ev=>{
      if(ev.key==='Enter'){ev.preventDefault();figure.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}))}
    });
  }
  main.addEventListener('keyup',ev=>{if(ev.shiftKey)selected()});
  document.addEventListener('pointerdown',ev=>{if(!ask.contains(ev.target))ask.hidden=true});
  document.addEventListener('keydown',ev=>{if(ev.key==='Escape')ask.hidden=true});
  window.addEventListener('scroll',()=>{if(Math.abs(window.scrollY-placedAt)>20)ask.hidden=true},{passive:true});
})();
