/* View state shared by the file, local-service and Pages editions.
   No conversation is saved or transmitted here. Suggestions only edit the field. */
(function(root){
  'use strict';
  const choices=[
    [
      ['原理学习','死区里上下管都关了，电流从哪里走？','principle'],
      ['具体实施','哪里有 SVPWM 的 C 语言示例？','code'],
      ['分析工具','两次调参的波形，怎么对齐比较？','tool'],
    ],[
      ['原理学习','中心对齐 PWM 的采样点怎么选？','principle'],
      ['具体实施','有没有电流环的 Python 示例？','code'],
      ['故障排查','减速时母线过压，先查哪里？','tool'],
    ],[
      ['原理学习','谐波的阶次是怎么来的？我想看动画。','principle'],
      ['具体实施','在哪里查 STM32G4 的原厂手册？','code'],
      ['分析工具','电压阶跃记录能用哪个工具算电感？','tool'],
    ],[
      ['原理学习','为什么转速升高后转矩会下降？','principle'],
      ['具体实施','有故障录波的 C 和 Python 代码吗？','code'],
      ['故障排查','电机空载能转，带上负载就停，怎么查？','tool'],
    ]
  ];
  const related=[
    ['原理','这部分的原理是什么？','principle'],
    ['动画','我想看动画。','code'],
    ['排查','怎么排查？','tool']
  ];
  const glyphs={
    principle:'M12 6Q7 2 2 5v14q5-3 10 1 5-4 10-1V5q-5-3-10 1v14M5 9q2-1 4 0m6 0q2-1 4 0',
    code:'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
    tool:'M2 13h4l3-9 5 16 3-11 2 4h3',
    copy:'M8 8h12v13H8zM5 16H3V3h12v2'
  };
  const get=id=>document.getElementById('ask-'+id);
  function icon(name){
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    const stroke=document.createElementNS(ns,'path');
    stroke.setAttribute('d',glyphs[name]);svg.append(stroke);
    return svg;
  }
  async function copy(text){
    try{await navigator.clipboard.writeText(text);return;}catch{}
    const previous=document.activeElement;
    const area=document.createElement('textarea');
    area.className='ask-sr';area.readOnly=true;area.value=text;
    document.body.append(area);area.focus({preventScroll:true});area.select();
    try{if(!document.execCommand('copy'))throw Error('copy');}
    finally{area.remove();previous?.focus?.({preventScroll:true});}
  }
  function addCopy(box){
    const head=box.querySelector('.ask-answer-head');
    if(!head||head.querySelector('.ask-copy'))return;
    const button=document.createElement('button'),label=document.createElement('span');
    button.type='button';button.className='ask-copy';
    button.title='复制本条回答及站内出处';button.setAttribute('aria-label',button.title);
    label.setAttribute('aria-live','polite');label.textContent='复制';
    button.append(icon('copy'),label);head.append(button);
    let reset;
    button.addEventListener('click',async()=>{
      const lines=[box.querySelector('.ask-answer-text')?.innerText];
      const check=box.querySelector('.ask-check');
      if(check)lines.push(check.innerText);
      // Copy only the anchors that have already passed the answer renderer.
      const urls=new Set();
      for(const a of box.querySelectorAll('.ask-links a, .ask-check h4 a')){
        const u=new URL(a.href);
        if(u.origin!==location.origin||u.protocol!==location.protocol||u.search||
            !/\/(?:guide|analysis|lab)\/[a-z0-9-]+\.html$/.test(u.pathname)||urls.has(a.href))continue;
        urls.add(a.href);
        const title=a.querySelector('.ask-link-title')?.innerText||a.innerText;
        const path=u.protocol==='file:'?u.pathname.split('/').slice(-2).join('/')+u.hash:a.href;
        lines.push(title+'　'+path);
      }
      try{await copy(lines.filter(Boolean).join('\n\n'));label.textContent='已复制';}
      catch{label.textContent='请手动复制';}
      clearTimeout(reset);reset=setTimeout(()=>{label.textContent='复制';},2200);
    });
  }
  function create(update){
    let page=0,context=false,suggested='';
    const result=get('result'),field=get('question'),samples=get('examples'),list=get('starters');
    const latest=get('latest'),privacy=document.querySelector('.ask-privacy');
    function draw(){
      get('shuffle').hidden=context;
      const group=context?related:choices[page];
      const buttons=group.map(([label,text,key])=>{
        const b=document.createElement('button'),title=document.createElement('span'),value=document.createElement('span');
        b.type='button';b.className='ask-example';b.title='填入提问框，确认后再发送';
        title.append(icon(key),label);value.textContent=text;
        b.append(title,value);
        b.addEventListener('click',()=>{
          if(field.readOnly||field.getAttribute('aria-busy')==='true')return;
          if(field.value.trim()&&field.value!==suggested){
            // Preserve a question that the reader has begun editing.
            field.focus({preventScroll:true});
            return;
          }
          suggested=text;
          update(text);
          field.focus({preventScroll:true});
          field.setSelectionRange(text.length,text.length);
        });
        return b;
      });
      list.replaceChildren(...buttons);
      changed();
    }
    function changed(){
      if(samples.hidden)return;
      const edited=Boolean(field.value.trim()&&field.value!==suggested);
      for(const b of list.children)b.disabled=edited;
      if(!edited&&!field.value)suggested='';
      const tip=samples.querySelector('.ask-starter-head span');
      const text=edited?'清空提问框后可选用示例':'选一个问题，修改后发送';
      if(tip.textContent!==text)tip.textContent=text;
    }
    get('shuffle').onclick=()=>{page=(page+1)%choices.length;draw();};
    function starters(visible,related=false){
      context=!!related;
      samples.hidden=!visible;
      if(visible)draw();
    }
    const following=()=>result.scrollHeight-result.clientHeight-result.scrollTop<60;
    const refresh=()=>{latest.hidden=result.hidden||following();};
    const observer=new ResizeObserver(refresh);observer.observe(result);
    new MutationObserver(entries=>{
      for(const item of entries){
        for(const node of item.addedNodes)if(node.nodeType===1)observer.observe(node);
        for(const node of item.removedNodes)if(node.nodeType===1)observer.unobserve(node);
      }
      refresh();
    }).observe(result,{childList:true,attributes:true,attributeFilter:['hidden']});
    result.addEventListener('scroll',refresh,{passive:true});
    latest.addEventListener('click',()=>{
      result.scrollTop=result.scrollHeight;refresh();result.focus({preventScroll:true});
    });
    document.addEventListener('pointerdown',e=>{
      if(privacy.open&&!privacy.contains(e.target))privacy.open=false;
    });
    privacy.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&privacy.open){privacy.open=false;privacy.querySelector('summary').focus({preventScroll:true});}
    });
    return {starters,changed,following,addCopy};
  }
  root.MotorAskView={create};
})(globalThis);
