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
    if (history.state?.motorStage) history.replaceState({...history.state,motorStage:null}, '');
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
  // A return from an article should restore the open chapter without
  // appending a hash or an extra entry to the browser's history.
  const returnStage = stages.find(stage => stage.id === history.state?.motorStage);
  if (returnStage && !location.hash) returnStage.open = true;
  map.addEventListener('click', event => {
    const target=event.target.closest('.route-chapters a');
    if (!target || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const active=target.closest('details[name="study-route"]');
    if (active) history.replaceState({...history.state,motorStage:active.id}, '');
  });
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
    const compact = text=>normalizeSearch(text||'').replace(/[\s，。、？！：:·,.!?（）()“”《》]/g,'');
    const topics = [...map.querySelectorAll('.route-panel .route-chapters a')].map(link => ({
      slug: link.pathname.split('/').pop().replace(/\.html$/,''),
      drawing: compact(link.dataset.diagram),
      examples: JSON.parse(link.dataset.figures||'[]').map(([key,name,...terms])=>({
        key,name,terms:[name,...terms].map(compact)
      })),
      motion: compact(link.dataset.animation),
      labels: {
        drawing: (link.dataset.diagramKeys||'').split('|').filter(Boolean).map(compact),
        motion: (link.dataset.motionKeys||'').split(' ').filter(Boolean).map(compact)
      },
      link,
      name: normalizeSearch(link.querySelector('strong').textContent),
      methods: normalizeSearch([link.dataset.measure,link.dataset.terms].join(' ')),
      terms: normalizeSearch([link.title, link.dataset.keywords, link.querySelector('strong').textContent,link.querySelector('span').textContent,link.dataset.motionKeys,(link.dataset.diagramKeys||'').replaceAll('|',' ')].join(' '))
    }));
    const list = results.querySelector('ul');
    function filter() {
      const terms = normalizeSearch(search.value).split(' ').filter(Boolean);
      list.replaceChildren();
      results.hidden = terms.length === 0;
      map.classList.toggle('is-searching', !results.hidden);
      if (terms.length) {
        const phrase=terms.join('').replace(/的|怎么|如何|怎样|请问|一下/g,'');
        const isMethod=topic=>phrase.length>=3&&topic.methods.split(' ').some(key=>{
          const term=key.replace(/的/g,'');
          return term===phrase||term.length>=4&&phrase.includes(term);
        });
        const sampling=topic=>topic.link.getAttribute('href')==='./current-sensing.html'&&
          /^(?:相)?电流采样(?:原理|方法|动画|演示)?$|中心对齐|边沿对齐|电流采样点|电流采样时刻|电流采样在哪|低侧采样|三电阻采样|双电阻采样|采样时序图|adc触发/.test(phrase);
        const response=/传感器建立时间|电流传感器响应时间|电流采样过早|电流采样太早|采样建立时间|滤波器建立时间|adc锁存时刻|半格误差|半个lsb建立时间/.test(phrase);
        const sensor=topic=>topic.link.getAttribute('href')==='./hw-current-chain.html'&&
          (response||/电流传感器|开环霍尔|闭环霍尔|霍尔电流|开尔文|分流电阻|补偿式霍尔|磁平衡式|电流互感器|电流钳|罗氏线圈|电流采样电路|rogowski|电流采样硬件/.test(phrase))&&
          !/零点|漂移|标定|饱和|原码|采样点|信号调理电路/.test(phrase);
        const harmonics=topic=>topic.link.getAttribute('href')==='./spectrum.html'&&
          /谐波|极弧系数|磁极宽度|短距线圈|线圈跨距|短距系数|铁芯饱和|正负增益|采样不对称|pwm边带|载波边带|三倍次|六次转矩|五次七次|5次7次/.test(phrase)&&
          !/谐波减速|谐波传动|频谱泄漏|加窗|工作台/.test(phrase)&&
          (!isMethod(topic)||/动画|演示|交互|成因|产生|形成|为什么|原因/.test(phrase));
        // Resolve an explicit request for a figure or a demonstration before a broad
        // text search. Keep bare topic names at the start of the lesson.
        const raw=compact(search.value);
        const key=raw.replace(/^(?:请|帮我|打开|看看|看一下|显示|我想看|找一下|画出|查看)+/,'');
        const type=/(?:动画|动态演示|演示|动图|仿真)$/.test(key)?'motion':/(?:插图|示意图|原理图|波形图|结构图|图解|图)$/.test(key)?'drawing':'';
        const baseKey=key.replace(/(?:的)?(?:动画演示|动态演示|互动演示|动画|演示|仿真|动图|插图|示意图|原理图|结构图|波形图|图解|图)$/,'');
        const visuals=new Map(),ranking=new Map(),illustrations=new Map();
        for(const t of topics){
          // Approved text-only lessons have no built-in figure or animation target.
          if(!t.drawing||!t.motion)continue;
          const example=t.examples.find(d=>compact(d.name)===key||type==='drawing'&&d.terms.includes(baseKey));
          if(example){
            visuals.set(t,'drawing');ranking.set(t,76);illustrations.set(t,example);
            continue;
          }
          const direct=raw===t.drawing||key===t.drawing?'drawing':raw===t.motion||key===t.motion?'motion':'';
          const primary=t.labels[type]?.includes(baseKey)||t[type]===baseKey||compact(t.name)===baseKey||t.slug===baseKey;
          const termsMatch=t[type]&&matchesSearchTerm(t[type],baseKey);
          const partial=type&&baseKey.length>=2&&(
            matchesSearchTerm(compact(t.name),baseKey)
          );
          const score=direct?70:type&&baseKey.length>=2?(primary?60:termsMatch?53:partial?39:0):0;
          if(score){
            visuals.set(t,direct||type);
            ranking.set(t,score);
          }
        }
        const normal=t=>terms.every(term => matchesSearchTerm(t.terms+' '+t.methods,term));
        const matches = topics.filter(topic => visuals.has(topic)||harmonics(topic)||sensor(topic)||sampling(topic)||isMethod(topic)||normal(topic));
        const priority = topic => (ranking.get(topic)||(harmonics(topic)?49:isMethod(topic)?47:sensor(topic)||sampling(topic)?46:0))+terms.filter(term => topic.name.includes(term)).length;
        matches.sort((a,b) => priority(b) - priority(a));
        for (const topic of matches) {
          const {link}=topic;
          const row = link.parentElement.cloneNode(true);
          row.querySelector('strong').removeAttribute('id');
          const kind=visuals.get(topic);
          if(kind==='drawing'||(kind==='motion'&&(
            ranking.get(topic)===70||!(harmonics(topic)||sensor(topic)||sampling(topic))
          ))){
            const motion=kind==='motion',target=row.querySelector('a'),desc=row.querySelector('span');
            const extra=illustrations.get(topic);
            target.hash=extra?'diagram-'+extra.key:motion?'lesson-demo':'drawing-'+topic.slug;
            target.dataset.kind=kind;
            desc.dataset.label=motion?'动画':'插图';
            desc.textContent=extra?extra.name:motion?link.dataset.animation:link.dataset.diagram;
          }else if(harmonics(topic)){
            const diagram=/动画|演示|交互|仿真|波形图|示意图/.test(phrase);
            row.querySelector('a').hash=diagram?'harmonic-lab':'harmonic-origins';
            row.querySelector('span').textContent=diagram?'谐波成因与阶次动画':'电机谐波的成因、阶次与相序';
          }else if(sensor(topic)&&!isMethod(topic)){
            const diagram=/动画|演示|交互|仿真|示意图/.test(phrase);
            row.querySelector('a').hash=diagram?'sensor-lab':response?'sensor-response':'sensor-principles';
            row.querySelector('span').textContent=diagram?'电流传感器与 ADC 锁存时刻动画':response?'采样建立时间与动态测量误差':'电流传感器的原理与选型';
          }else if(sampling(topic)&&!isMethod(topic)){
            const diagram=/时序图|波形图|动画|演示|交互/.test(phrase);
            row.querySelector('a').hash=diagram?'sampling-map':'pwm-sampling';
            row.querySelector('span').textContent=diagram?'中心对齐 PWM 与电流采样时序图':'中心对齐 PWM 与电流采样时刻';
          }else if(isMethod(topic)||!terms.every(term=>matchesSearchTerm(topic.terms,term))){
            const target=row.querySelector('a');
            target.hash='measurement';
            row.querySelector('span').textContent=link.dataset.measure;
          }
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
    // The results remain normal document links. Down/Up enter or leave
    // the list like a contents page. A fresh query always starts at the top.
    function jumpToResult(index) {
      const row=list.children[index];
      if(!row)return;
      const link=row.querySelector('a');
      link.focus({preventScroll:true});
      link.scrollIntoView({block:'nearest'});
    }
    search.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();resetFilter();
        return;
      }
      if (results.hidden || !list.children.length) return;
      if (event.key==='ArrowDown'||event.key==='ArrowUp') {
        event.preventDefault();
        jumpToResult(event.key==='ArrowDown'?0:list.children.length-1);
      }
      if (event.key==='Enter') {
        event.preventDefault();
        list.querySelector('a').click();
      }
    });
    list.addEventListener('keydown',event=>{
      const here=event.target.closest('li');
      if(event.isComposing||!here)return;
      const index=Array.prototype.indexOf.call(list.children,here);
      if (event.key==='Escape' || (event.key==='ArrowUp'&&index===0)){
        event.preventDefault();search.focus();
        if(event.key==='Escape')resetFilter();
        return;
      }
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        event.preventDefault();
        jumpToResult(index+(event.key==='ArrowDown'?1:-1));
      }
    });
    for (const stage of stages) {
      stage.querySelector('summary').addEventListener('click', event => {
        if (!results.hidden && stage.open) event.preventDefault();
        resetFilter();
        if (desktop.matches && map.getBoundingClientRect().top < 69){
          requestAnimationFrame(()=>map.scrollIntoView({block:'start'}));
        }
      });
    }
    window.addEventListener('hashchange', resetFilter);
    window.addEventListener('pageshow', filter);
  }
  map.classList.add('route-ready');
  refresh();

  const flow=map.querySelector('.route-signal');
  const account=flow.querySelector('#route-flow-readout');
  const summary=account.textContent;
  function describeSignal(anchor){
    const active=anchor?.closest('[data-flow]');
    account.textContent=active ? active.dataset.flow : summary;
    flow.classList.toggle('show-flow',!!active);
  }
  flow.addEventListener('pointerover',event=>describeSignal(event.target));
  flow.addEventListener('pointerleave',()=>describeSignal(document.activeElement));
  flow.addEventListener('focusin',event=>describeSignal(event.target));
  flow.addEventListener('focusout',event=>describeSignal(event.relatedTarget));

  const speed = document.getElementById('route-rpm');
  const set = (id, text) => { document.getElementById(id).textContent = text; };
  function signed(number, places) {
    return (number < 0 ? '−' : number > 0 ? '+' : '') + Math.abs(number).toFixed(places);
  }
  const plot=document.querySelector('.route-current-chart');
  const marker=document.getElementById('route-point'), guides=document.getElementById('route-guides');
  const phaseError = rpm=>-360*(4*rpm/60)*50e-6;
  const dCurrent = angle=>10*Math.sin(angle*Math.PI/180);
  const xAt = rpm=>135+88*rpm/6000, yAt = id=>87-40*id;
  if(plot){
    document.getElementById('route-curve').setAttribute('d',Array.from({length:121},(_,j)=>{
      const rpm=(j-60)*100;
      return (j?'L':'M')+xAt(rpm)+' '+yAt(dCurrent(phaseError(rpm)));
    }).join(' '));
    function track(event){
      const ctm=plot.getScreenCTM();
      if(!ctm)return;
      const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(ctm.inverse());
      speed.value=Math.round((point.x-135)*60/88)*100;
      compare();
    }
    plot.addEventListener('pointerdown',event=>{
      if(event.button!==0||!event.isPrimary)return;
      event.preventDefault();speed.focus({preventScroll:true});plot.setPointerCapture(event.pointerId);track(event);
    });
    plot.addEventListener('pointermove',event=>{if(plot.hasPointerCapture(event.pointerId))track(event);});
    plot.addEventListener('pointerup',event=>{if(plot.hasPointerCapture(event.pointerId)){track(event);plot.releasePointerCapture(event.pointerId);}});
  }
  function compare() {
    const rpm = speed.valueAsNumber;
    const delta = phaseError(rpm);
    const rad = delta * Math.PI / 180;
    const id = dCurrent(delta);
    if(marker){
      marker.setAttribute('transform','translate('+xAt(rpm)+' '+yAt(id)+')');
      guides.setAttribute('d','M135 '+yAt(id)+'H'+xAt(rpm)+'V87');
    }
    map.style.setProperty('--speed-pos', ((rpm / 6000 + 1) * 50) + '%');
    speed.setAttribute('aria-valuetext', signed(rpm,0) + ' 转每分钟');
    set('route-speed', signed(rpm,0) + ' r/min');
    set('route-delta', signed(delta,2) + '°');
    set('route-id', signed(id,3) + ' A');
    set('route-iq', (10 * Math.cos(rad)).toFixed(3) + ' A');
    const direction = rpm > 0 ? '落后' : '超前';
    const foot = document.getElementById('route-foot');
    if (foot) {
      // Fixed q vector of length 103. Project onto d' = (cos δ, −sin δ) in SVG coordinates.
      const x=114 + 103*Math.sin(rad)*Math.cos(rad);
      const y=139 - 103*Math.sin(rad)**2;
      document.getElementById('route-old-axes').setAttribute('transform','rotate('+(-delta)+' 114 139)');
      document.getElementById('route-drop').setAttribute('d','M114 36L'+x+' '+y);
      document.getElementById('route-d-projection').setAttribute('d','M114 139L'+x+' '+y);
      foot.setAttribute('cx',x);
      foot.setAttribute('cy',y);
      const orientation = rpm===0 ? '两套坐标轴重合' : '旧 d 轴向'+(rpm>0?'下':'上')+'偏了 '+Math.abs(delta).toFixed(2)+'°';
      set('route-axis-label',orientation);
      set('route-axis-desc',orientation+'。10 A 的电流沿实际 q 轴，在旧 d 轴上的投影为 '+signed(id,3)+' A。');
    }
    set('route-explain', rpm === 0
      ? '转子静止时，两次采样之间的电角度不变。电流仍与 d 轴垂直，因此直轴读数回到 0 A，交轴读数为 10 A。'
      : '这 50 µs 内，转子'+(rpm>0?'正转':'反转')+(Math.abs(delta)/4).toFixed(2)+'°。四对极电机的电角度变化量是机械角的 4 倍。旧 d 轴'+direction+'实际 d 轴 '+Math.abs(delta).toFixed(2)+'°，因此直轴读数为 10 × sin(' + signed(delta,2) + '°) ≈ '+signed(id,3)+' A。');
  }
  speed.closest('.route-speed').hidden = false;
  speed.addEventListener('input', compare);
  compare();
})();
