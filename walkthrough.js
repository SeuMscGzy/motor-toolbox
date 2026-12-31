/* Guided states use the existing public widget controls, never a second simulation. */
(function (root) {
  'use strict';
  const get = (doc, sel) => doc.querySelector(sel);
  const read = (el, type) => ({ input: () => el.value, check: () => el.checked, press: () => el.getAttribute('aria-pressed') === 'true' })[type]();
  function comparable(actual, expected) {
    return typeof expected === 'boolean' ? actual === expected : String(actual) === String(expected);
  }
  function controlsMatch(doc, actions) {
    return actions.every(([sel,type,expected],i) => {
      if(type==='action'||type==='setup'||actions.slice(i+1).some(([later,kind])=>later===sel&&kind===type))return true;
      const el=get(doc,sel);
      return el && (type==='input'&&typeof expected==='number'&&el.type==='range'?Number(read(el,type))===expected:comparable(read(el,type),expected));
    });
  }
  function applyState(doc, actions) {
    for (const [sel,type,expected,event='input'] of actions) {
      const el=get(doc,sel);
      if (!el) return false;
      if(type==='action') el.click();
      else if (type==='press') {
        if (!comparable(read(el,type),expected)) el.click();
      } else {
        if (type==='check') el.checked=expected; else el.value=String(expected);
        el.dispatchEvent(new doc.defaultView.Event(event,{bubbles:true}));
      }
    }
    return controlsMatch(doc,actions);
  }
  // In desktop experiments keep the real next / previous controls
  // with the measured quantity. No cloned controls, second state or hash change.
  function attachReadout(doc,wrap,nav){
    const win=doc.defaultView;
    if(!nav||!doc.documentElement?.hasAttribute?.('data-laboratory'))return;
    const embedded=doc.documentElement.classList.contains('experiment-embed');
    if(!embedded&&win.self!==win.top)return;
    const bar=embedded?null:doc.querySelector('.site-shell');
    const lead=doc.createElement('div'),name=doc.createElement('b'),note=doc.createElement('p');
    lead.className='walk-reading';
    lead.append(name,note);
    const back=doc.createElement('button');
    back.type='button';
    back.textContent='回看讲解';
    back.className='walk-back';
    back.title='回到当前步骤的详细讲解（Esc）';
    nav.prepend(lead);
    nav.append(back);
    const desktop=()=>win.innerWidth>=960&&win.innerHeight>=540;
    let active=false,point=null,frame=null;
    function hide(){
      if(!active)return;
      active=false;
      nav.classList.remove('walk-follow');
      point=null;
    }
    function restore(){
      hide();
      wrap.scrollIntoView({behavior:'instant',block:'start'});
      frame?.querySelector('summary')?.focus({preventScroll:true});
    }
    back.addEventListener('click',restore);
    win.addEventListener('keydown',e=>{
      if(!active||e.key!=='Escape'||e.defaultPrevented||doc.querySelector('dialog[open]'))return;
      e.preventDefault();restore();
    });
    function check(){
      if(!active)return;
      if(!desktop()||!point?.isConnected){ hide();return; }
      const area=point.getBoundingClientRect();
      if(area.bottom < (bar?.offsetHeight||0)-2 || area.top>win.innerHeight+36 ||
         wrap.getBoundingClientRect().top > (bar?.offsetHeight||0)-8) hide();
    }
    win.addEventListener('scroll',check,{passive:true});
    win.addEventListener('resize',check);
    return {hide,go(node,step,observation){
      if(!desktop()||!node||!step||!node.getClientRects().length)return false;
      frame=step;point=node;
      name.textContent=step.querySelector('summary').textContent;
      note.textContent=observation;
      active=true;
      nav.classList.add('walk-follow');
      const top=nav.getBoundingClientRect().bottom+14;
      const rect=node.getBoundingClientRect();
      const ideal=rect.top-Math.max(0,(win.innerHeight+top-rect.height)/2);
      // If a waveform is taller than the useful height, expose its top first.
      const delta=Math.max(wrap.getBoundingClientRect().bottom-top+10,
                           rect.height>win.innerHeight-top?rect.top-top:ideal);
      win.scrollBy({top:delta,behavior:'instant'});
      return true;
    }};
  }
  function mount(doc, cfg) {
    const wrap=doc.querySelector('[data-walk="'+cfg.id+'"]');
    if (!wrap) return;
    const getLocal=(attr)=>wrap.querySelector('[data-walk-'+attr+']');
    const buttons=[...wrap.querySelectorAll('[data-walk-step]')];
    if (buttons.length!==cfg.steps.length) throw Error('Walkthrough steps and navigation disagree: '+cfg.id);
    wrap.classList.add("walk-ready");
    const frames=[...wrap.querySelectorAll("[data-walk-frame]")];
    let current=-1, applying=false, highlight=null, openedByGuide=null;
    const out=getLocal('out'), target=getLocal('target');
    const nav=wrap.querySelector('[data-walk-nav]');
    const prev=nav&&getLocal('prev'), next=nav&&getLocal('next'), progress=nav&&getLocal('progress');
    const tracker=attachReadout(doc,wrap,nav);
    const inspect=()=>tracker?.go(highlight,frames[current],out.textContent);
    if(tracker)target.addEventListener('click',e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&inspect())e.preventDefault()});
    function updateNav() {
      if(!nav || !prev || !next || !progress)return;
      prev.disabled=current<=0;
      next.disabled=current===cfg.steps.length-1;
      next.textContent=current<0?'开始演示':'下一步';
      progress.textContent=current<0?'共 '+cfg.steps.length+' 步':'第 '+(current+1)+' / '+cfg.steps.length+' 步';
      nav.hidden=false;
    }
    for (const frame of frames) frame.querySelector?.('summary')?.addEventListener('click',()=>{
      if(openedByGuide===frame)openedByGuide=null;
    });
    if(prev&&next){
      prev.addEventListener('click',()=>{if(current>0){set(current-1);inspect();}});
      next.addEventListener('click',()=>{if(current<cfg.steps.length-1){set(current+1);inspect();}});
      updateNav();
    }
    function clear() {
      tracker?.hide();
      if(highlight)highlight.classList.remove('walk-focus');
      highlight=null;
    }
    function set(i) {
      if(!Number.isInteger(i)||!cfg.steps[i])return;
      clear();
      const step=cfg.steps[i];
      applying=true;
      let ok=false;
      try {ok=applyState(doc,step.actions);} finally {applying=false;}
      current=ok?i:-1;
      updateNav();
      buttons.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===current)));
      const previouslyOpen=frames[current]?.open===true;
      const sameAuto=openedByGuide===frames[current];
      frames.forEach((frame,k)=>{frame.open=k===current;});
      openedByGuide=(!previouslyOpen||sameAuto)?frames[current]:null;
      out.textContent=ok?step.note:'当前步骤加载失败。可重新选一步或直接操作工作台。';
      highlight=ok?get(doc,step.highlight):null;
      if(highlight) {
        highlight.classList.add('walk-focus');
        target.href=step.highlight;
        target.hidden=false;
      } else target.hidden=true;
    }
    function release(e) {
      if(applying||current<0||!e.target||typeof e.target.closest!=='function')return;
      if(!cfg.watch.some(sel=>e.target.closest(sel)))return;
      if(e.type==='pointerdown'&&!e.target.closest('#ps-structure'))return;
      if(e.type!=='pointerdown'&&e.target.id!=='ps-zero'&&!cfg.force?.some(sel=>e.target.closest(sel))&&controlsMatch(doc,cfg.steps[current].actions))return;
      if(openedByGuide)openedByGuide.open=false;
      openedByGuide=null;
      current=-1;updateNav();clear();target.hidden=true;
      buttons.forEach(b=>b.setAttribute('aria-pressed','false'));
      out.textContent='已切换为自由探索。要恢复预设工况，可再次开始演示或选步骤。';
    }
    buttons.forEach((b,i)=>b.addEventListener('click',()=>set(i)));
    for(const k of ['input','change','click','pointerdown'])doc.addEventListener(k,release);
    let beforePrint=null;
    doc.defaultView?.addEventListener?.('beforeprint',()=>{
      if(beforePrint)return;
      beforePrint=frames.map(f=>f.open);
      frames.forEach(f=>{f.open=true;});
    });
    doc.defaultView?.addEventListener?.('afterprint',()=>{
      if(!beforePrint)return;
      frames.forEach((f,i)=>{f.open=beforePrint[i];});
      beforePrint=null;
    });
    return {set};
  }
  if (typeof module==='object'&&module.exports) module.exports={mount,applyState,controlsMatch};
  else root.MotorWalkthrough={mount};
})(globalThis);
