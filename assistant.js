'use strict';
(() => {
  const $ = id => document.getElementById('ask-' + id);
  const field=$('question'), result=$('result'), memory=$('memory');
  const runtime=window.MotorAgent, mode=$('mode');
  let controller=null,hasModel=false,preparing=true;
  const intelligent=()=>!!runtime&&mode.value==='agent';
  const validWiki=link=>/^https:\/\/zh\.wikipedia\.org\/\?curid=\d+$/.test(link?.url);
  function updateMode(){
    const agent=intelligent();
    $('model-badge').textContent=agent?runtime.label+(hasModel?' · 已缓存':' · 浏览器运行'):'站内知识检索';
    $('model-badge').dataset.tone=engine?'ok':'warn';
    $('index-badge').textContent=agent?(hasModel?'本机推理 · 回答可能有误，请核对资料。':
      '首次发送需下载模型（'+runtime.sizeLabel+'），在此浏览器缓存。'):'只查询已收录内容，不调用模型。';
    $('wiki').hidden=!agent;
    $('hint').textContent=agent?'Enter 发送，Shift + Enter 换行':'Enter 检索，Shift + Enter 换行';
    if(!busy)$('submit').firstChild.nodeValue=agent?'发送':'检索';
  }
  const prefKey='motor.assistant.remember', historyKey='motor.public.threads.v1';
  const view=MotorAskView.create(updateField);
  const drafts=new WeakMap();
  const modeKey='motor.assistant.mode';
  try{if(sessionStorage.getItem(modeKey)==='lookup')mode.value='lookup';}catch{}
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
  let revision="",engine,docs,context=null,busy=false,sequence=0;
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
    $('submit').disabled=!busy&&((!preparing&&!engine&&!intelligent())||!field.value.trim());
    $('counter').textContent=field.value.length+' / 500';
    $('counter').hidden=field.value.length<400;
    view.changed();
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
    $('greeting').textContent=next?'想接着了解哪一部分？':'有什么电机问题想问我？';
    field.placeholder=next?'例如，动画里应该对照哪两个量？':current.turns.length?
      '继续追问，或直接输入另一个问题…':'例如，电机空载能转，加上负载就停，先查哪里？';
    view.starters(!current.turns.length&&!busy,next);
    document.getElementById('agent-speech-text').textContent=next?
      '我会结合当前专题回答。要问别的问题，可以先移除关联。':
      '描述你看到的现象，或说出要找的资料。我会给出简答，附上对应的页面。';
  }
  function showTurns(has){
    $('workspace').classList.toggle('has-turns',has);
    $('welcome').hidden=has;$('examples').hidden=has;result.hidden=!has;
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
    $('use-answer').hidden=!turn.generated;
    $('use-answer').onclick=()=>{
      if(['subject','content','source'].some(k=>$(k).value.trim())&&!confirm('用本轮回答替换刚才填写的草稿？'))return;
      $('subject').value=(topic(turn)?.title||'专题补充建议').slice(0,64);
      $('content').value=turn.answer.slice(0,440);
      $('source').value=turn.sources?.find(validWiki)?.url||'浏览器模型辅助整理，待核实';
      $('consent').checked=false;sent=false;preview();
      $('draft-notice').textContent='请先核实内容并删去私人信息。'+(turn.answer.length>440?'已截取前 440 字。':'');
      $('content').focus();
    };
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
  function render(turn,temporary=false){
    const article=node('article','','ask-turn');
    article.append(node('h3',turn.question));
    const box=node('div','','ask-answer'),head=node('div','','ask-answer-head');
    const icon=node('img');icon.src='./agent-mascot.svg';icon.alt='';
    const kind=turn.generated?({search:'查阅百宝箱',direct:'模型回答',calculate:'使用计算器',wiki:'查阅百科'}[turn.tool]||'模型回答'):
      turn.matched?'站内简答':'站内检索';
    head.append(icon,node('strong','小箱'),node('span',kind));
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
    box.append(head,node('p',turn.answer,'ask-answer-text'));
    if(!temporary)window.appendMotorCheck?.(box,turn);
    if(turn.generated&&turn.evidence){
      const more=node('details','','ask-evidence');
      more.append(node('summary','查看站内依据'),node('p',turn.evidence));box.append(more);
    }
    for(const ref of (turn.sources||[]).filter(validWiki)){
      const a=node('a','维基百科 · '+ref.title+' ↗','ask-plain');
      a.href=ref.url;a.target='_blank';a.rel='noopener noreferrer';box.append(a);
    }
    box.append(links);
    if(temporary){article.append(box);result.append(article);return article;}
    view.addCopy(box);
    const offer=action(()=>propose(turn),'ask-propose');
    offer.setAttribute('aria-haspopup','dialog');
    offer.textContent=turn.matched?'建议补充':'建议补充这个问题';
    box.append(offer);
    if(!turn.generated&&runtime){
      const retry=action(()=>{if(busy)return;mode.value='agent';updateMode();updateField(turn.question);ask()},'ask-propose');
      retry.textContent='让小箱回答';box.append(retry);
    }
    article.append(box);result.append(article);
    return article;
  }
  function idle(){
    busy=false;controller=null;$('submit').firstChild.nodeValue=intelligent()?'发送':'检索';$('drop-context').disabled=false;
    field.readOnly=false;mode.disabled=!runtime;$('wiki').disabled=false;
    $('submit').classList.remove('is-running');
    updateField();result.setAttribute('aria-busy','false');
  }
  function latest(){
    const row=result.lastElementChild;
    if(row)result.scrollTop+=row.getBoundingClientRect().top-result.getBoundingClientRect().top;
  }
  function latestRelevant(){
    const valid=t=>t.slug && t.revision===revision;
    return current.turns.slice().reverse().find(valid);
  }
  function select(thread,initial=null,keepInput=false){
    if(thread!==current&&current.turns.length&&!busy)drafts.set(current,field.value);
    controller?.abort();$('hint').textContent=intelligent()?'Enter 发送，Shift + Enter 换行':'Enter 检索，Shift + Enter 换行';
    busy=false;
    sequence++;current=thread;
    showTurns(!!thread.turns.length);result.replaceChildren();
    thread.turns.forEach(turn=>render(turn));
    paintContext(initial||topic(latestRelevant()));
    paintHistory();if(!keepInput)updateField(drafts.get(thread)||'');idle();latest();field.focus({preventScroll:true});
  }
  async function ask({external='',lookup=false}={}){
    const question=field.value.trim();
    if(!question||busy)return;
    if(preparing){
      // An explicit send during startup belongs only to this question and mode.
      const selected=mode.value;
      $('hint').textContent='正在载入站内索引，准备好后发送。';
      await ready;
      if(busy||selected!==mode.value||field.value.trim()!==question)return;
    }
    if(!engine&&!intelligent())return;
    const useModel=intelligent()&&!lookup;
    const seq=++sequence;
    busy=true;$('drop-context').disabled=true;mode.disabled=true;$('wiki').disabled=true;
    controller=new AbortController();const {signal}=controller;
    field.readOnly=true;$('submit').disabled=false;$('submit').classList.add('is-running');
    $('submit').firstChild.nodeValue='停止';result.setAttribute('aria-busy','true');
    let pending,notice='',follow=true,held=null;
    try{
      const prior=latestRelevant();
      const last=current.turns.at(-1);
      const intake=last?.revision===revision&&last.links?.[0]?.url==='guide/diagnose.html#faq'?last:null;
      const find=q=>engine?.ask(q,context?.slug||'',context?(prior?.slug===context.slug?prior:null):intake)||
        {matched:false,links:[],answer:'站内索引暂时不可用。'};
      const initial=find(question);
      if(lookup&&intelligent()&&!initial.matched&&!initial.links?.length){
        initial.answer='这个问题可以交给小箱。点击「让小箱回答」，首次使用会下载本机模型。';
      }
      let answer=initial;
      if(useModel){
        showTurns(true);
        pending=render({...initial,question,revision,answer:initial.matched?initial.answer:'正在准备回答…'},true);
        const body=pending.querySelector('.ask-answer-text'),status=pending.querySelector('.ask-answer-head span');
        status.textContent=initial.matched?'先看站内简答':'本机推理';
        latest();
        try{
          answer=await runtime.run({question,external,initial,signal,
            history:current.turns.filter(t=>t.revision===revision&&(t.generated||t.matched)),
            search:engine?async term=>term===question?initial:engine.ask(term):undefined,
            read:docs?(entry,section)=>{
              const slug=entry.slug;
              const doc=docs['section:'+slug+':'+section];
              if(!doc?.passages)return '';
              const link=entry.links?.[0]?.url||'';
              const focus=link.split('#')[1];
              const exact=focus&&docs['section:'+slug+':'+focus];
              if(section==='steps'&&exact?.summary&&exact.summary!==entry.answer)return exact.summary;
              if(section==='steps'&&!/背景|定义|基础|什么是/.test(question))return '';
              return doc.passages.slice(0,2).join(' ').slice(0,230).replace(/[^。！？]*$/,'');
            }:undefined,
            onStatus:text=>{if(seq===sequence)$('hint').textContent=text},
            onToken:text=>{
              if(seq!==sequence||signal.aborted)return;
              const readAlong=view.following();
              status.textContent='正在生成';body.textContent=text;
              if(readAlong)result.scrollTop=result.scrollHeight;
            }
          });
          if(seq!==sequence||signal.aborted)return;
          hasModel=await runtime.cached();if(seq!==sequence||signal.aborted)return;
          updateMode();if(!answer.cacheSaved&&answer.tool!=='calculate')notice='模型已运行，当前浏览器未能保存模型文件。';
        }catch(err){
          if(seq!==sequence)return;
          notice=signal.aborted?'本次已停止。':err.message||'本次模型调用失败，请重试。';
          if(!initial.matched||signal.aborted){
            pending.remove();showTurns(!!current.turns.length);$('hint').textContent=notice;return;
          }
          answer=initial;
        }
        follow=view.following();
        if(!follow)held={row:Array.from(result.children).find(node=>node.getBoundingClientRect().bottom>result.getBoundingClientRect().top),position:result.scrollTop};
        pending.remove();
      }
      if(seq!==sequence)return;
      const turn={question,revision,answer:answer.answer||'请试用其他关键词。',slug:answer.slug||'',links:answer.links||[],matched:!!answer.matched,
        troubleshooting:answer.troubleshooting,tool:answer.tool,generated:!!answer.generated,sources:answer.sources,evidence:answer.evidence};
      storeTurn(turn);paintHistory();showTurns(true);
      const article=render(turn);
      if(result.children.length>20)result.firstElementChild.remove();
      if(field.value.trim()===question)updateField('');
      paintContext(topic(turn)||(!turn.generated&&!turn.matched?context:null));
      $('hint').textContent=notice||'Enter 发送，Shift + Enter 换行';
      if(follow){
        result.scrollTop+=article.getBoundingClientRect().top-result.getBoundingClientRect().top;
        field.focus({preventScroll:true});
      }else if(held?.row?.isConnected){
        result.scrollTop=held.position;
      }
    }catch{
      pending?.remove();if(seq===sequence){showTurns(!!current.turns.length);$('hint').textContent='本轮未完成，请重试。'}
    }finally{if(seq===sequence)idle();}
  }
  field.addEventListener('input',()=>updateField());
  field.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();ask();}
  });
  $('form').addEventListener('submit',e=>{e.preventDefault();if(busy)controller?.abort();else ask();});
  mode.onchange=()=>{
    try{sessionStorage.setItem(modeKey,mode.value);}catch{}
    updateMode();paintContext(context);updateField();field.focus({preventScroll:true});
  };
  $('wiki').onclick=()=>{
    if(busy)return;
    const term=prompt('仅将你填写的关键词发给中文维基百科，供本轮查阅。最多 64 字，请勿输入私人信息。','')?.trim();
    if(!term)return;
    if(term.length>64){$('hint').textContent='请将关键词缩短到 64 字以内。';return}
    if(!field.value.trim())updateField('请介绍一下'+term);
    ask({external:term});
  };
  $('drop-context').onclick=()=>{paintContext(null);field.focus();};
  $('new').onclick=()=>select(fresh());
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
  function enter(keepInput=false){
    const url=new URL(location.href);
    const pending=take('motor.pendingQuestion')||url.searchParams.get('q')||new URLSearchParams(url.hash.slice(1)).get('q');
    const slug=(take('motor.contextId')||'').replace(/^topic:/,'');
    const title=take('motor.contextTitle');
    if(pending)history.replaceState(null,'',url.pathname);
    const start=/^[a-z0-9-]+$/.test(slug)?{slug,title:title||'当前专题'}:null;
    select(start||pending||!remember?fresh():threads[0]||fresh(),start,keepInput);
    if(pending&&!keepInput){updateField(pending);if(engine)ask({lookup:!hasModel});}
    return pending;
  }
  window.addEventListener('hashchange',()=>{if(!preparing&&location.hash.startsWith('#q='))enter();});
  async function setup(){
    if(!runtime){mode.value='lookup';mode.disabled=true}
    try{
      const response=await fetch('./index-public.json',{cache:'no-cache'});
      if(!response.ok)throw new Error('index');
      const data=await response.json();
      docs=data.docs;
      revision=data.revision||'base';
      engine=window.MotorSearch.create(data);
    }catch{
      $('unavailable').hidden=false;
    }
    hasModel=await runtime?.cached()||false;
    // The reader can start typing before the index and model cache are ready.
    preparing=false;
    updateMode();enter(!!field.value.trim());
  }
  $('reload').onclick=()=>location.reload();
  const ready=setup();
})();
