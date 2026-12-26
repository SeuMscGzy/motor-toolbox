'use strict';
(() => {
  // Keep each numeric reading together without changing the underlying text,
  // formula markup, copy/paste contents or the site's searchable strings.
  function groupReadings(body){
    if (!body || !document.createTreeWalker) return;
    const unit=/(?<![\w.])[+−-]?\d+(?:,\d{3})*(?:\.\d+)? (?:r\/min|rpm|rad\/s²?|[mk]?N·m|kg·m²|J\/K|K\/W|°C|[µμmnkM]?(?:V\/A|A\/[µμm]?s|V\/[µμm]?s|Wb|Hz|Sa\/s|[AVWJHFsΩmKC]))(?![a-zA-Z0-9])/g;
    const reader=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
    const rows=[];
    while(reader.nextNode()){
      const n=reader.currentNode, owner=n.parentElement;
      if(!owner || !/\d /.test(n.data) || !owner.closest('p,h1,h2,h3,h4,li,summary,figcaption,td,dd,dt')) continue;
      if(owner.closest('.lesson-symbol,.reading-unit,pre,code,script,style,svg,textarea,button,noscript,[contenteditable]'))continue;
      const hits=Array.from(n.data.matchAll(unit));
      if(hits.length)rows.push([n,hits]);
    }
    for(const [n,hits] of rows){
      const fragment=document.createDocumentFragment();
      let start=0;
      for(const match of hits){
        const value=document.createElement('bdi');
        value.className='reading-unit';value.dir='ltr';value.textContent=match[0];
        fragment.append(n.data.slice(start,match.index),value);
        start=match.index+match[0].length;
      }
      fragment.append(n.data.slice(start));
      n.replaceWith(fragment);
    }
  }
  if (document.createTreeWalker) {
    window.motorReadingUnits=groupReadings;
    const prepare=()=>groupReadings(document.querySelector('main'));
    if (document.readyState!=='complete') document.addEventListener('DOMContentLoaded',prepare,{once:true});
    else prepare();
  }
  const bar = document.querySelector('header[data-site]');
  if (!bar || window.self !== window.top || typeof HTMLDialogElement === 'undefined') return;
  const launch = bar.querySelector('.site-find');
  const root = new URL(bar.dataset.site, location.href);
  const url = path => new URL(path, root).href;
  let dialog, field, list, status, loading, index, choice = 0;
  const label = {topic:'原理', code:'代码', manual:'手册', faq:'故障问答', tool:'分析工具'};
  const normalize = s => s.normalize('NFKC').toLowerCase().replaceAll('启动','起动').replace(/[\s·_\-／/()]/g,'');
  const home = [
    ['原理','永磁同步电机与感应电机的工作原理','guide/machine-comparison.html'],
    ['动画','死区期间的电流方向','guide/deadtime.html#lesson-demo'],
    ['代码','SVPWM 三相占空比','guide/implement.html#code-svpwm'],
    ['分析工具','傅里叶频谱（FFT）','analysis/record-spectrum.html'],
    ['故障问答','按现象排查故障','guide/diagnose.html#faq']
  ];
  function getIndex() {
    if (loading) return loading;
    loading = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = url('finder-data.js');
      script.onload = () => {
        const sections={passage:'小节',frame:'工况',equation:'公式',method:'测算',timing:'原理',diagram:'动画'};
        const topics=new Map(window.motorFinder.filter(row=>row[0]==='topic'&&!row[6]).map(row=>[row[3],row[1]]));
        index = window.motorFinder.map(([type,title,path,slug,aliases,formula,section]) => {
          if(Object.hasOwn(sections,section)){
            const [key,...terms]=['method','timing','diagram'].includes(section)?aliases.split(' '):[aliases];
            const parent=topics.get(key)||key;
            return {inline:true,title:normalize(title),parent:normalize(parent+key),section,path,
              terms:terms.map(normalize),
              badge:sections[section],display:title+' · '+parent};
          }
          const key = normalize(slug);
          const display = type==='code' && !section ? title.split(' · ').pop() : title;
          const hint = type==='topic' ? '原理 教程' : type==='code' ? '示例 范例 程序 源码' : '';
          return {type,display,path,slug,key,formula,section,title:normalize(display),aliases:normalize([aliases,label[type],hint].join(' '))};
        });
        resolve();
      };
      script.onerror = () => { script.remove();loading=null;reject(new Error('index')); };
      document.head.append(script);
    });
    return loading;
  }
  function find(raw) {
    const intent = /动画|演示|动图/.test(raw) ? '动画' : /复测|测量与复测|验证/.test(raw) ? '复测' : /公式|推导/.test(raw) ? '公式' : '';
    const tokens = raw.toLowerCase().replace(/测量与复测|复测|验证|动画|演示|动图|公式|推导|看一下|在哪[儿里]?|怎么走|有没有|想看|请问|打开|怎么|为什么|[?？。！]|一下/g,' ')
      .replace(/(手册|源码|代码|示例|范例|故障|原理|程序|[a-z0-9][a-z0-9._-]*)/gi,' $1 ').split(/[\s的]+/).map(normalize).filter(Boolean);
    if(!intent && !tokens.length) return [];
    const matches=[];
    const literal=normalize(raw).replace(/[?？。！]/g,'');
    const brief=literal.replace(/^(?:请问|我想看|打开|查找|请解释一下|请解释)/,'');
    const harmonicDesk=/谐波/.test(brief)&&/工具|csv|导入|工作台|实测波形/.test(brief)&&!/代码|手册|谐波减速|谐波传动/.test(brief)
      ? (/阶次|随转速|变速/.test(brief)?'analysis/order-spectrum.html':'analysis/record-spectrum.html'):'';
    for(const item of index) {
      if(harmonicDesk&&item.path===harmonicDesk){
        matches.push({row:[label[item.type],item.display,item.path],score:1e6});
        continue;
      }
      if(item.inline){
        if(item.section==='timing'||item.section==='diagram'){
          if(item.path.includes('#sensor-')&&/tmcs\d|ina\d|芯片|手册|工作台|标定|零漂|零点|饱和|偏移|采样点|采样窗口|原码换算/.test(brief))continue;
          if(item.path.endsWith('#sensor-principles')&&/传感器.*(?:建立时间|响应时间)|采样建立时间/.test(brief))continue;
          if(item.path.includes('#harmonic-')&&/谐波减速|谐波传动|频谱泄漏|加窗|实测|测算|怎么测/.test(brief))continue;
          const diagram=intent==='动画'||/时序图|波形图|示意图|采样图/.test(brief);
          const name=brief.replace(/的|怎么|如何|怎样|请问|一下|-/g,'');
          if((!intent||intent==='动画')&&!/工具|csv|代码|手册|导入|工作台/.test(brief)&&
             (item.terms.some(t=>name.includes(t))||item.path.includes('current-sensing.html#')&&/^(?:相)?电流采样$/.test(name))){
            matches.push({row:[item.badge,item.display,item.path],score:diagram===(item.section==='diagram')?(item.path.includes('#harmonic-')&&/成因|形成|产生|原因|为什么/.test(brief)?95e3:8e4):7e4});
            continue;
          }
        }
        if(item.section==='method'&&!intent){
          const clean=brief.replace(/的|怎么|如何|怎样|请问|一下/g,'');
          const exactMethod=item.terms.some(s=>s===brief||s===clean||s.length>=4&&(clean.includes(s)||brief.includes(s)));
          if(exactMethod&&!/工具|csv|工作台|代码|导入/.test(brief)){
            matches.push({row:[item.badge,item.display,item.path],score:9e4});
            continue;
          }
        }
        const exact=item.title===literal || item.title===brief;
        const wanted=['frame','diagram'].includes(item.section)?'动画':item.section==='equation'?'公式':'';
        if(!exact && ((intent&&intent!==wanted)||!tokens.length||
          !tokens.every(t=>item.title.includes(t)||item.parent.includes(t))||
          !tokens.some(t=>item.title.includes(t)&&!item.parent.includes(t)))) continue;
        const coverage=tokens.reduce((n,t)=>n+(item.title.includes(t)?t.length:0),0);
        const score=exact ? 1e5 : (intent===wanted&&intent?34:2)+Math.min(80,coverage*6);
        matches.push({row:[item.badge,item.display,item.path],score});
        continue;
      }
      const exact = item.title===normalize(raw);
      if (item.section && exact) {
        matches.push({row:[label[item.type],item.display,item.path],score:1e6});
        continue;
      }
      if (intent && item.section &&
          !(intent==='动画' && item.section==='demo' || intent==='公式' && item.section==='formula')) continue;
      if (intent && item.type!=='topic' || intent==='公式' && !item.formula) continue;
      let score=0;
      for(const term of tokens) {
        const value = item.key===term ? 110 : item.title===term ? 100 : item.title.startsWith(term) ? 72 :
          item.title.includes(term) ? 54 : item.aliases.includes(term) ? 25 : 0;
        if(!value){score=-1;break;}
        score+=value;
      }
      if (score<0) continue;
      const path = item.section ? item.path : intent==='动画' ? item.path+'#lesson-demo' : intent==='复测' ? 'guide/diagnose.html#verify-'+item.slug :
        intent==='公式' ? item.path+'#formulas' : item.path;
      matches.push({row:[intent||label[item.type],item.display,path],score:exact?2e5:score+(item.type==='topic'?3:0)});
    }
    return matches.sort((a,b)=>b.score-a.score).slice(0,10).map(it=>it.row);
  }
  function choose(n,scroll) {
    const links=list.children;
    if(!links.length){field.removeAttribute('aria-activedescendant');return;}
    choice=(n+links.length)%links.length;
    for(const a of links) a.setAttribute('aria-selected',String(a===links[choice]));
    field.setAttribute('aria-activedescendant',links[choice].id);
    if(scroll) links[choice].scrollIntoView({block:'nearest'});
  }
  function display() {
    const query = field.value.trim();
    const matches = query ? (index ? find(query) : []) : home;
    status.textContent = !query ? '常用入口' : !index ? '正在载入站内索引…' :
      matches.length ? '最相关的结果' : '没有匹配的内容，试试专题名、文件名或器件型号。';
    list.replaceChildren();
    if(query && !matches.length && index) matches.push(location.protocol==='file:' ?
      ['专题检索','按现象和别名深度检索','guide/request.html?q='+encodeURIComponent(query)] :
      ['问百宝箱','把这个问题交给小箱','assistant.html']);
    matches.forEach(([kind,title,path],n)=>{
      const a=document.createElement('a'), badge=document.createElement('span');
      a.href=url(path);a.id='mt-result-'+n;a.setAttribute('role','option');a.tabIndex=-1;
      badge.textContent=kind;a.append(badge,document.createTextNode(title));
      a.addEventListener('pointermove',()=>{if(choice!==n)choose(n,false);});
      a.addEventListener('click',event=>{
        if(event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
        if(kind==='问百宝箱'){
          try { sessionStorage.removeItem('motor.contextId'); sessionStorage.removeItem('motor.contextTitle');
            sessionStorage.setItem('motor.pendingQuestion',query); } catch {a.href+='#q='+encodeURIComponent(query);}
        }
        dialog.close();
        if (a.href===location.href && a.hash) {
          if(a.search && ['#lesson-demo','#formulas'].includes(a.hash))event.preventDefault();
          // An already-active fragment does not emit hashchange on its own.
          window.dispatchEvent(new HashChangeEvent('hashchange',{oldURL:a.href,newURL:a.href}));
        }
      });
      list.append(a);
    });
    list.scrollTop=0;choose(0,false);
  }
  function setup() {
    dialog=document.createElement('dialog');
    dialog.className='motor-finder'; dialog.setAttribute('aria-label','站内搜索');
    dialog.innerHTML='<div class="finder-top"><input type="search" maxlength="120" placeholder="搜索小节、公式、动画、代码、手册或工具" aria-label="搜索全站" role="combobox" aria-controls="mt-options" aria-autocomplete="list" aria-expanded="true" autocomplete="off"><button type="button" aria-label="关闭搜索">Esc</button></div><p class="finder-message" role="status"></p><div class="finder-items" role="listbox" id="mt-options" aria-label="搜索结果"></div><div class="finder-help"><span>站内检索</span>↑ ↓ 选择　 Enter 打开　 Esc 关闭</div>';
    dialog.firstChild.prepend(launch.querySelector('svg').cloneNode(true));
    document.body.append(dialog);
    field=dialog.querySelector('input');list=dialog.querySelector('.finder-items');status=dialog.querySelector('.finder-message');
    dialog.querySelector('button').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('click',e=>{
      const r=dialog.getBoundingClientRect();
      if(e.target===dialog && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();
    });
    dialog.addEventListener('keydown',e=>{
      if(e.isComposing)return;
      e.stopPropagation();
      if(e.key==='Escape'){e.preventDefault();dialog.close();return;}
      if(e.target!==field)return;
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();choose(choice+(e.key==='ArrowDown'?1:-1),true);}
      if(e.key==='Enter'){e.preventDefault();list.children[choice]?.click();}
    });
    field.addEventListener('input',display);
  }
  function open(value=''){
    if(!dialog)setup();
    if(!dialog.open)dialog.showModal();
    field.value=value;field.focus();display();
    getIndex().then(display,()=>{status.textContent='站内索引加载失败，请检查网络连接后刷新页面。';});
  }
  launch.hidden=false;
  launch.addEventListener('click',()=>open());
  document.addEventListener('keydown',e=>{
    if(e.isComposing||e.repeat||!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=='k'||document.querySelector('dialog[open]'))return;
    e.preventDefault();open();
  });
  if(location.protocol==='file:' && document.querySelector('#home-ask')){
    document.querySelector('.ask-quick').addEventListener('submit',e=>{
      const query=document.querySelector('#home-ask').value.trim();
      if(!query)return;
      e.preventDefault();open(query);
    });
  }
})();
