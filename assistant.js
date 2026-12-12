'use strict';
(() => {
  const $ = id => document.getElementById('ask-' + id);
  const field=$('question'), result=$('result'), memory=$('memory');
  const prefKey='motor.assistant.remember', historyKey='motor.public.threads.v1';
  const generic=[
    ['原理学习','死区里电流怎么走？我想看动画。'],
    ['具体实施','哪里有 SVPWM 的 C 示例？'],
    ['分析工具','如何分析三相电流不平衡？'],
    ['原理学习','SVPWM 怎么算两个有效矢量的作用时间？'],
    ['具体实施','在哪里查 STM32G4 的手册？'],
    ['分析工具','减速时母线电压升高，如何确认是否有回馈？']
  ];
  const inLesson=[['原理','这部分的原理是什么？'],['动画','我想看动画。'],['复测','如何验证？']];
  function take(key) {
    try {
      const value=sessionStorage.getItem(key);
      sessionStorage.removeItem(key);
      return value;
    } catch {return '';}
  }
  function readPref(){try{return localStorage.getItem(prefKey)!=='off';}catch{return false;}}
  function saved(){
    try {
      const rows=JSON.parse(localStorage.getItem(historyKey)||'[]');
      return rows.filter(t=>typeof t?.id==='string' && Array.isArray(t.turns) && t.turns.length &&
        t.turns.every(turn=>typeof turn?.question==='string' && typeof turn?.answer==='string' && Array.isArray(turn.links)))
        .slice(0,12);
    } catch {return [];}
  }
  function fresh(){return {id:Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'), turns:[]};}
  let canStore = true;
  try {localStorage.setItem(prefKey, readPref()?'on':'off');} catch {canStore=false;}
  let remember=canStore&&readPref(),threads=saved(),current=fresh();
  let revision="",engine,context=null,busy=false,group=0,sequence=0;
  function storeTurn(turn){
    turn.temporary=!remember;
    current.turns.push(turn);
    current.turns=current.turns.slice(-20);
    threads=[current,...threads.filter(t=>t.id!==current.id)].slice(0,12);
    if(!remember)return;
    const row={id:current.id,turns:current.turns.filter(t=>!t.temporary)};
    const records=[row,...saved().filter(t=>t.id!==row.id)].slice(0,12);
    try {localStorage.setItem(historyKey,JSON.stringify(records));}
    catch {remember=false;turn.temporary=true;canStore=false;}
  }
  function node(tag,txt='',cls=''){
    const e=document.createElement(tag);e.textContent=txt;e.className=cls;return e;
  }
  function action(run,cls=''){
    const b=node('button','',cls);b.type='button';b.addEventListener('click',run);return b;
  }
  function updateField(text){
    if(typeof text==='string')field.value=text.slice(0,500);
    field.style.height='auto';field.style.height=field.scrollHeight+'px';
    $('submit').disabled=busy||!engine||!field.value.trim();
    $('counter').textContent=field.value.length+' / 500';
    $('counter').hidden=field.value.length<400;
  }
  function paintHistory(){
    $('memory-state').textContent=remember?'保存至本机':'临时对话';
    const list=$('history');list.replaceChildren();
    if(!threads.length)list.append(node('p','提问后可在这里继续对话。'));
    for(const thread of threads){
      const b=action(()=>{if(thread.id!==current.id)select(thread);});
      b.title=thread.turns[0].question;
      b.append(node('span',b.title),node('small',thread.turns.length+' 问'));
      if(thread.id===current.id)b.setAttribute('aria-current','true');
      list.append(b);
    }
  }
  function paintContext(next){
    context=next;
    $('context').hidden=!next;
    $('context-label').textContent=next?'关联专题　'+next.title:'';
    $('greeting').textContent=next?'想深入了解本篇的哪一部分？':'想了解哪个电机问题？';
    $('examples').replaceChildren();
    field.placeholder=next?'继续提问，或输入新专题…':'例如，为什么电机高速运行时转矩会下降？';
    const choices=next?inLesson:generic.slice(group,group+3);
    for(const [kind,text] of choices){
      const b=action(()=>{updateField(text);ask();},'ask-example');
      b.append(node('span',kind),node('span',text));$('examples').append(b);
    }
    document.getElementById('agent-mascot').disabled=!!next;
    document.getElementById('agent-mascot').title=next?'':'换一组提问示例';
    document.getElementById('agent-speech-text').textContent=next?'下一问将参考你正在阅读的专题，也可以随时取消关联。':'输入术语或描述运行现象，查看简要说明和相关章节。';
  }
  function showTurns(has){
    $('workspace').classList.toggle('has-turns',has);
    $('welcome').hidden=has;$('examples').hidden=has;result.hidden=!has;
    $('latest').hidden=true;
  }
  function topic(turn){
    if(!turn?.slug || !/^[a-z0-9-]+$/.test(turn.slug))return null;
    const title=engine?.title?.(turn.slug)||turn.links[0]?.title;
    return title?{slug:turn.slug,title}:null;
  }
  function card(link,first){
    if(typeof link?.url!=='string'|| !link.title)return null;
    let url;
    try{url=new URL(link.url,location.href);}catch{return null;}
    if(!/^https?:$/.test(url.protocol)||url.origin!==location.origin||url.username||url.password)return null;
    const a=node('a','','ask-link '+(first?'ask-link-primary':'ask-link-secondary'));
    a.href=url.href;a.rel='noopener noreferrer';a.target='_blank';
    a.append(node('span',link.label||'查看详情','ask-link-label'),node('span',link.title,'ask-link-title'),node('span','↗','ask-link-arrow'));
    return a;
  }
  const proposal=$('proposal'), draft=$('draft'), consent=$('consent'), submit=$('github');
  const review=()=>{
    const fields={};
    for(const id of ['topic','kind','subject','content','source'])fields[id]=$(id).value;
    const idea=window.MotorSearch.issueDraft(fields);
    if($('gap').checked)idea.body=idea.body.replace('\n\n## 建议内容','\n反馈：知识缺口\n\n## 建议内容');
    return idea;
  };
  function preview(){
    const idea=review();
    $('output').textContent=idea.title+'\n\n'+idea.body;
    submit.disabled=!consent.checked||!$('subject').value.trim()||!$('content').value.trim();
    return idea;
  }
  function propose(turn){
    draft.reset();
    sent=false;
    $('draft-notice').textContent='';
    const hint=engine?.suggest(turn)||{topic:'unassigned',kind:'topic'};
    $('topic').replaceChildren(new Option('未归类','unassigned'));
    for(const item of engine?.rank('')||[])$('topic').add(new Option(item.title,item.slug));
    $('topic').value=hint.topic;
    $('kind').value=hint.kind;
    $('gap').checked=!turn.matched;
    preview();
    proposal.showModal();
    proposal.scrollTop=0;
    $('subject').focus({preventScroll:true});
  }
  let sent=false;
  draft.addEventListener('input',event=>{
    sent=false;
    if(event.target!==consent)consent.checked=false;
    $('draft-notice').textContent='';
    preview();
  });
  draft.addEventListener('submit',event=>{
    event.preventDefault();
    const idea=preview();
    if(submit.disabled||!draft.checkValidity())return;
    if(/^\s*(?:##\s|(?:专题|类别)[:：])/m.test($('content').value)){
      $('draft-notice').textContent='建议内容中请勿重复填写栏目标题、专题或类别。';
      return;
    }
    const href=window.MotorSearch.issueUrl(idea,consent.checked);
    if(!href)return;
    if(href.length>7400){
      $('draft-notice').textContent='预填网址太长，请精简建议内容或参考依据。';
      return;
    }
    sent=true;
    window.open(href,'_blank','noopener,noreferrer');
    consent.checked=false;
    preview();
    $('draft-notice').textContent='请在 GitHub 页面核对并提交。若没有打开，请允许本站弹出窗口后重试。';
  });
  function leave(ev) {
    if (!sent && ['subject','content','source'].some(key=>$(key).value.trim()) &&
        !window.confirm('建议还没有提交。要放弃已经填写的文字吗？')){ ev.preventDefault();return; }
    proposal.close();
  }
  proposal.addEventListener('cancel',leave);
  proposal.querySelector('.ask-dialog-header').onsubmit=ev=>{ev.preventDefault();leave(ev)};
  $('cancel').onclick=leave;
  proposal.addEventListener('close',()=>{
    draft.reset();
    $('output').textContent='';
    submit.disabled=true;
  });
  function render(turn){
    const article=node('article','','ask-turn');
    article.append(node('h3',turn.question));
    const box=node('div','','ask-answer'),head=node('div','','ask-answer-head');
    const icon=node('img');icon.src='./agent-mascot.svg';icon.alt='';
    head.append(icon,node('strong','电机百宝箱'),node('span',turn.matched?'站内简答':'相关资料'));
    if(revision && turn.revision!==revision){
      const again=action(()=>{updateField(turn.question);ask()},'ask-propose');
      again.textContent='用新版知识库重新检索';
      head.lastElementChild.textContent='历史记录';
      box.append(head,node('p','知识库已更新。旧回答和链接可能过时，请重新检索。','ask-answer-text'),again);
      article.append(box);result.append(article);return article;
    }
    const links=node('div','','ask-links');
    for(const link of turn.links.slice(0,3)){
      const a=card(link,!links.childElementCount);if(a)links.append(a);
    }
    box.append(head,node('p',turn.answer,'ask-answer-text'),links);
    const offer=action(()=>propose(turn),'ask-propose');
    offer.setAttribute('aria-haspopup','dialog');
    offer.textContent=turn.matched?'建议补充':'建议补充这个问题';
    box.append(offer);
    article.append(box);result.append(article);
    return article;
  }
  function idle(){
    busy=false;$('submit').firstChild.nodeValue='发送';$('drop-context').disabled=false;
    updateField();result.setAttribute('aria-busy','false');
  }
  function latest(){
    result.scrollTop=result.scrollHeight;$('latest').hidden=true;
  }
  function latestRelevant(){
    const valid=t=>t.slug && t.revision===revision;
    return current.turns.slice().reverse().find(valid);
  }
  function select(thread,initial=null){
    sequence++;current=thread;
    showTurns(!!thread.turns.length);result.replaceChildren();
    thread.turns.forEach(render);
    paintContext(initial||topic(latestRelevant()));
    paintHistory();updateField('');idle();latest();field.focus({preventScroll:true});
  }
  async function ask(){
    const question=field.value.trim();
    if(!question||busy||!engine)return;
    const seq=++sequence;
    busy=true;$('submit').disabled=true;$('drop-context').disabled=true;
    $('submit').firstChild.nodeValue='检索中';result.setAttribute('aria-busy','true');
    try{
      const prior=latestRelevant();
      let answer=engine.ask(question,context?.slug||'',context && prior?.slug===context.slug ? prior : null);
      if(typeof window.motorEnhance==='function'){
        try {
          const extra=await window.motorEnhance(answer,question,engine);
          if(extra?.answer&&Array.isArray(extra.links))answer=extra;
        } catch { /* 继续显示已完成的站内检索结果。 */ }
      }
      if(seq!==sequence)return;
      const turn={question,revision,answer:answer.answer||'请试用其他关键词。',slug:answer.slug||'',links:answer.links||[],matched:!!answer.matched};
      storeTurn(turn);paintHistory();showTurns(true);
      const article=render(turn);
      if(result.children.length>20)result.firstElementChild.remove();
      if(field.value.trim()===question)updateField('');
      paintContext(topic(turn)||(!turn.matched?context:null));$('hint').textContent='Enter 发送，Shift + Enter 换行';
      result.scrollTop+=article.getBoundingClientRect().top-result.getBoundingClientRect().top;
      field.focus({preventScroll:true});
    }catch{
      if(seq===sequence)$('hint').textContent='本次检索未完成，请重试或使用专题检索。';
    }finally{if(seq===sequence)idle();}
  }
  field.addEventListener('input',()=>updateField());
  field.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();ask();}
  });
  $('form').addEventListener('submit',e=>{e.preventDefault();ask();});
  $('drop-context').onclick=()=>{paintContext(null);field.focus();};
  document.getElementById('agent-mascot').onclick=()=>{group=group===0?3:0;paintContext(null);};
  $('new').onclick=()=>select(fresh());
  result.onscroll=()=>{$('latest').hidden=result.scrollHeight-result.scrollTop-result.clientHeight<72;};
  $('latest').onclick=latest;
  $('manage').onclick=()=>{
    $('confirm').hidden=true;$('clear').hidden=false;
    $('clear').disabled=!threads.length&&!saved().length;
    $('remember').checked=remember;$('remember').disabled=!canStore;
    $('memory-info').textContent='已在此浏览器保存 '+saved().length+' 组对话。';
    $('memory-notice').textContent=canStore?'':'当前浏览器无法保存新记录。';
    memory.showModal();
  };
  $('remember').onchange=()=>{
    try{localStorage.setItem(prefKey,$('remember').checked?'on':'off');remember=$('remember').checked;}
    catch{$('remember').checked=remember;$('memory-notice').textContent='浏览器无法修改此设置。';}
    paintHistory();
  };
  $('clear').onclick=()=>{$('confirm').hidden=false;$('clear').hidden=true;$('keep').focus();};
  $('keep').onclick=()=>{$('confirm').hidden=true;$('clear').hidden=false;$('clear').focus();};
  $('confirm-clear').onclick=()=>{
    try{localStorage.removeItem(historyKey);}
    catch{if(saved().length){$('memory-notice').textContent='未能清除本机记录，请检查浏览器存储设置。';return;}}
    threads=[];memory.close();select(fresh());
  };
  window.addEventListener('storage',e=>{
    if(e.key===prefKey){remember=e.newValue!=='off';$('remember').checked=remember;paintHistory();}
    if((e.key===historyKey||e.key===null)&&!e.newValue){threads=[];select(fresh());}
  });
  function enter(){
    const url=new URL(location.href);
    const pending=take('motor.pendingQuestion')||url.searchParams.get('q')||new URLSearchParams(url.hash.slice(1)).get('q');
    const slug=(take('motor.contextId')||'').replace(/^topic:/,'');
    const title=take('motor.contextTitle');
    if(pending)history.replaceState(null,'',url.pathname);
    const start=/^[a-z0-9-]+$/.test(slug)?{slug,title:title||'当前专题'}:null;
    select(start||pending||!remember?fresh():threads[0]||fresh(),start);
    if(pending){updateField(pending);if(engine)ask();}
    return pending;
  }
  window.addEventListener('hashchange',()=>{if(location.hash.startsWith('#q='))enter();});
  async function setup(){
    const badge=$('model-badge');
    try{
      const response=await fetch('./index-public.json',{cache:'no-cache'});
      if(!response.ok)throw new Error('index');
      const data=await response.json();
      revision=data.revision||'base';
      engine=window.MotorSearch.create(data);
      badge.textContent='站内知识检索';badge.dataset.tone='ok';
      updateField();
      enter();
    }catch{
      enter();
      badge.textContent='索引不可用';badge.dataset.tone='warn';
      $('unavailable').hidden=false;
    }
  }
  $('reload').onclick=()=>location.reload();
  setup();
})();
