'use strict';

(() => {
  const field=document.getElementById('faq-search');
  if(!field)return;
  const aside=field.closest('.faq-search'), list=document.getElementById('faq-results');
  const count=document.getElementById('faq-search-count'),empty=list.querySelector('.faq-empty');
  const groups=[...list.querySelectorAll('.faq-group')];
  const hint=list.querySelector('.faq-intake'), intake=new Map();
  function symptom(s){
    return normalize(s).replace(/[\s，,。!！?？、]/g,'')
      .replace(/^(?:请问|请|帮我看看|为什么|怎么排查|如何排查|如何处理|怎么处理)/,'')
      .replace(/(?:怎么回事|怎么办|怎么查|如何查|怎么排查|如何排查|怎么处理|如何处理|怎么解决|是什么原因|什么原因|是什么问题|的原因|怎么判断|呢|啊)+$/,'');
  }
  const normalize=t=>t.normalize('NFKC').toLowerCase().replaceAll('启动','起动');
  for(const [terms,links,answer] of JSON.parse(hint?.dataset.intake||'[]')){
    for(const term of terms)intake.set(symptom(term),{links,answer});
  }
  const items=[...list.querySelectorAll('.faq-item')].map(item=>{
    const heading=item.querySelector('summary');
    const tags=normalize(item.dataset.terms||'');
    const cues=heading?.querySelector('[data-cues]')?.dataset.cues||'';
    return {item,heading,group:item.closest('.faq-group'),terms:tags.split(/\s+/).filter(Boolean),
      clues:(item.dataset.clues||'').split('|').filter(Boolean).map(s=>s.split(' ')),
      short:normalize([heading?.textContent,cues,tags].join(' ')),full:normalize(item.textContent)};
  });
  const buttons=[null,...groups].map(group=>{
    const button=document.createElement('button'), total=document.createElement('span');
    button.type='button';button.append(group?group.querySelector('h3').textContent:'全部问题',total);
    aside.querySelector('.faq-filters').append(button);
    button.addEventListener('click',()=>{ category=group;filter(true); });
    return {button,total,group};
  });
  for(const row of items){
    const title=row.heading.querySelector('span').firstChild;
    row.original=title.textContent;
    row.name=normalize(row.original);
    row.title=document.createElement('span');
    row.title.className='faq-title';
    title.replaceWith(row.title);
    row.title.textContent=row.original;
  }
  const indexed=groups.map(group=>({group,children:items.filter(r=>r.group===group)}));
  function rank(nodes,parent) {
    // Maintain native tab order. Returning to an empty query restores the printed order.
    const ordered=[...nodes].sort((a,b)=>b.score-a.score);
    let prev=parent===list?hint:parent.querySelector(':scope > h3');
    for(const row of ordered){
      const node=row.item||row.group, anchor=prev?prev.nextElementSibling:parent.firstElementChild;
      if(anchor!==node)parent.insertBefore(node,anchor);
      prev=node;
    }
  }
  function highlight(row,words) {
    const marks=[];
    for(const term of words){
      if(term.length<2)continue;
      const at=row.name.indexOf(term);
      if(at>=0)marks.push([at,at+term.length]);
    }
    const key=marks.join('|');
    if(key===row.rendered)return;
    row.rendered=key;
    // The mapped headings contain no compatibility expansions. Never replace
    // content if normalisation changed offsets in a future title.
    if(!marks.length||row.name.length!==row.original.length){row.title.textContent=row.original;return;}
    const frag=document.createDocumentFragment();
    let next=0;
    for(const [start,end] of marks.sort((a,b)=>a[0]-b[0]||b[1]-a[1])){
      if(start<next)continue;
      const mark=document.createElement('mark');
      mark.textContent=row.original.slice(start,end);
      frag.append(row.original.slice(next,start),mark);next=end;
    }
    frag.append(row.original.slice(next));row.title.replaceChildren(frag);
  }
  let category=null, best=null;
  function filter(initiated=false) {
    const raw=normalize(field.value).trim(), words=raw.split(/\s+/);
    const prompt=intake.get(symptom(raw));
    let visible=0;
    const matches=[];
    const counts=new Map(buttons.map(t=>[t.group,0]));
    best=null;
    for(const row of items){
      const {item,group,terms,clues,short,full}=row;
      const choice=prompt?.links.indexOf(item.id)??-1;
      const score=!raw?1:row.name===raw?500:choice>=0?480-choice:(window.motorFieldScore?.(raw,clues,terms)||0) ||
        (words.every(w=>row.name.includes(w))?18:words.every(w=>short.includes(w))?15:
         words.every(w=>short.includes(w)||full.includes(w))?2:0);
      row.score=score;
      highlight(row,words);
      item.removeAttribute('data-best');
      if(score){counts.set(group,counts.get(group)+1);counts.set(null,counts.get(null)+1);}
      item.hidden=!score || !!category&&category!==group;
      if(!item.hidden){
        visible++;
        matches.push(row);
      }
    }
    for(const row of indexed){
      row.score=Math.max(...row.children.map(r=>r.score));
      rank(row.children,row.group);
    }
    rank(indexed,list);
    best=matches.sort((a,b)=>b.score-a.score)[0];
    if(raw&&best)best.item.setAttribute('data-best','');
    for(const {group,button,total} of buttons){
      button.setAttribute('aria-pressed',String(category===group));
      total.textContent=String(counts.get(group));
      button.disabled=!!group && category!==group && !counts.get(group);
      if(group)group.hidden=counts.get(group)===0 || !!category&&category!==group;
    }
    if(hint){
      const answer=prompt&&matches.some(row=>prompt.links.includes(row.item.id))?prompt.answer:'';
      hint.hidden=!answer;
      if(hint.textContent!==answer)hint.textContent=answer;
    }
    empty.hidden=visible>0;
    empty.firstChild.textContent=category&&counts.get(null)?'当前分类没有匹配项，其他分类有 '+counts.get(null)+' 条。':'暂未找到对应记录。可把工况和现象一起输入，例如“加速过流”或“低速抖动”。';
    const fallback=empty.querySelector('button');
    const other=!!category&&counts.get(null)>0;
    const expand=!!fallback.dataset.canExpand&&!!raw&&!other&&!visible;
    fallback.classList.toggle('mt-expand-search',expand);
    if(expand)fallback.setAttribute('aria-haspopup','dialog');
    else fallback.removeAttribute('aria-haspopup');
    fallback.textContent=other?'查看其他分类':expand?'搜索全站 ↵':'显示全部问题';
    count.value=visible?visible+' 条':'未匹配';
    if(initiated){
      if(location.hash.startsWith('#qa-'))history.replaceState(null,'','#faq');
      if(list.getBoundingClientRect().top<115)list.scrollIntoView({block:'start',behavior:'instant'});
    }
  }
  aside.hidden=false;
  field.addEventListener('input',e=>{if(!e.isComposing)filter(true);});
  field.addEventListener('compositionend',()=>filter(true));
  function reset(){category=null;field.value='';filter(true);field.focus({preventScroll:true});}
  field.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();reset();}
    if(e.key==='ArrowDown'&&best){
      e.preventDefault();best.heading.focus();return;
    }
    if(e.key==='Enter'&&!best&&!empty.hidden){
      e.preventDefault();empty.querySelector('button').click();return;
    }
    if(e.key==='Enter'&&best){
      e.preventDefault();
      best.item.open=true;
      best.heading.focus({preventScroll:true});
      history.replaceState(null,'','#'+best.item.id);
      best.item.scrollIntoView({block:'start',behavior:'instant'});
    }
  });
  empty.querySelector('button').addEventListener('click',event=>{
    if(event.defaultPrevented)return;
    if(category&&buttons[0].total.textContent!=='0'){
      category=null;filter(true);field.focus({preventScroll:true});
    }else reset();
  });
  for(const {item,heading} of items){
    // Native details keep keyboard support and allow two causes to be read together.
    heading.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
      if(!['ArrowDown','ArrowUp','Home','End','Escape'].includes(e.key))return;
      e.preventDefault();
      if(e.key==='Escape'){field.focus();return;}
      const shown=[...list.querySelectorAll('.faq-item:not([hidden]) > summary')];
      const next=e.key==='Home'?0:e.key==='End'?shown.length-1:shown.indexOf(heading)+(e.key==='ArrowDown'?1:-1);
      const n=next<0?field:shown[Math.min(next,shown.length-1)];
      n.focus({preventScroll:true});n.scrollIntoView({block:'nearest',behavior:'instant'});
    });
    heading.addEventListener('click',()=>requestAnimationFrame(()=>{
      if(item.open)history.replaceState(null,'','#'+item.id);
      else if(location.hash==='#'+item.id)history.replaceState(null,'','#faq');
    }));
  }
  function recover(){
    if(!/^#qa-/.test(location.hash))return;
    const item=document.getElementById(location.hash.slice(1));
    if(!item)return;
    category=null;field.value='';filter();
    item.open=true;
    requestAnimationFrame(()=>item.scrollIntoView({block:'start',behavior:'instant'}));
  }
  window.addEventListener('hashchange',recover);
  window.addEventListener('popstate',recover);
  filter();recover();

  // Switch explanations without erasing any competing readings. The original
  // table and the complete notes remain available for printing or no-script use.
  for(const figure of list.querySelectorAll('.case-compare')){
    const cells=[...figure.querySelectorAll('thead th')].slice(1);
    const lines=[...figure.querySelectorAll('li')];
    const columns=cells.map((_,i)=>[...figure.querySelectorAll('tr>*:nth-child('+(i+2)+')')]);
    const controls=cells.map((th,i)=>{
      const b=document.createElement('button');
      b.type='button';b.textContent=th.textContent;b.setAttribute('aria-controls',lines[i].id=figure.closest('details').id+'-read-'+i);
      b.addEventListener('click',()=>select(i));
      b.addEventListener('keydown',e=>{
        if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
        e.preventDefault();
        const next=e.key==='Home'?0:e.key==='End'?cells.length-1:(i+(e.key==='ArrowRight'?1:-1)+cells.length)%cells.length;
        select(next);controls[next].focus({preventScroll:true});
      });
      th.replaceChildren(b);return b;
    });
    function select(active){
      controls.forEach((b,j)=>{
        b.setAttribute('aria-pressed',String(j===active));
        lines[j].hidden=j!==active;
        for(const cell of columns[j])cell.classList.toggle('is-reading',j===active);
      });
    }
    figure.classList.add('interactive');
    figure.querySelector('tbody').addEventListener('click',e=>{
      const cell=e.target.closest('td');
      if(cell)select(cell.cellIndex-1);
    });
    select(0);
  }
})();
