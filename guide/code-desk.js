/* Implementation desk. Runs on file://, with the same source text used by
   the visible listing, single-file downloads and the optional paired ZIP. */
(function (host) {
  'use strict';

  // ZIP store mode. Keep the small text sources byte-for-byte UTF-8 and
  // require a flat name. Nothing is fetched, executed or saved by the desk.
  function bundle(files) {
    const enc = new TextEncoder(), names = new Set(), data = [], directory = [];
    let offset = 0, dirSize = 0;
    function block(n) {
      const bytes = new Uint8Array(n), view = new DataView(bytes.buffer);
      return {bytes, u16:(p,v)=>view.setUint16(p,v,true), u32:(p,v)=>view.setUint32(p,v,true)};
    }
    if (!files.length || files.length > 32) throw Error('Invalid file count');
    for (const [path, text] of files) {
      if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,120}$/.test(path) ||
          !text || names.has(path.toLowerCase())) throw Error('Invalid source name or body');
      names.add(path.toLowerCase());
      const name = enc.encode(path), content = enc.encode(text);
      if (content.length > 4*1024*1024) throw Error('Source too long');
      let crc = 0xffffffff;
      for (const b of content) {
        crc ^= b;
        for (let k=0; k<8; ++k) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
      }
      const local = block(30), central = block(46);
      local.u32(0,0x04034b50);
      local.u16(4,20);
      local.u16(6,0x800);
      local.u16(12,33); // Fixed DOS date (1980-01-01).
      local.u32(14,~crc);
      local.u32(18,content.length);
      local.u32(22,content.length);
      local.u16(26,name.length);
      central.u32(0,0x02014b50);
      central.u16(4,20);
      central.bytes.set(local.bytes.subarray(4),6);
      central.u32(42,offset);
      data.push(local.bytes,name,content);
      directory.push(central.bytes,name);
      offset += 30 + name.length + content.length;
      dirSize += 46 + name.length;
    }
    const end = block(22);
    end.u32(0,0x06054b50);
    end.u16(8,files.length);
    end.u16(10,files.length);
    end.u32(12,dirSize);
    end.u32(16,offset);
    return new Blob([...data,...directory,end.bytes],{type:'application/zip'});
  }

  // Display-only formatting of the vetted command lines embedded at build
  // time. The desk never sends them to a shell or invokes local programs.
  function commandFor(line,terminal){
    if(terminal!=='PowerShell')return line;
    const compiled=line.match(/^(?:gcc|cc) (.+) -o ([a-z0-9_]+)$/i);
    if(compiled)return 'gcc '+compiled[1]+' -o '+compiled[2]+'.exe';
    return line.replace(/^python3 /,'python ')
      .replace(/^\.\/([a-z0-9_]+)(?= |$)/i,(_,name)=>'.\\'+name+'.exe')
      // These numeric CSV traces use ASCII headers. Explicit encoding
      // also keeps the old Windows PowerShell redirection default out.
      .replace(/ > ([a-z0-9_]+\.csv)$/i,' | Set-Content -Encoding ascii $1');
  }
  function commandList(lines,terminal,flag=''){
    return lines.filter(s=>!flag||!s.includes(' > ')||s.split(/\s+/).includes(flag))
      .map(s=>commandFor(s,terminal));
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = {bundle,commandList};
  if (!host.document) return;
  const doc = host.document, library=doc.getElementById('examples');
  if (!library || !library.closest('.module-implement')) return;
  const el=(tag,cls,text='')=>{
    const node=doc.createElement(tag);
    node.className=cls;
    node.textContent=text;
    if(tag==='button')node.type='button';
    return node;
  };
  const launchers=[];
  let terminal='Bash';
  function commandControls(card,grid,tools){
    const presets=JSON.parse(card.querySelector(':scope > summary').dataset.runs||'{}');
    const panels=Array.from(grid.querySelectorAll('.language-panel'),panel=>{
      const code=panel.querySelector(':scope > .code pre code');
      return {code,name:panel.querySelector('.language-head').textContent.trim(),
        lines:code.textContent.trimEnd().split(/\r?\n/)};
    });
    function field(label,name,options){
      const group=el('label','command-field'),select=el('select','command-'+name);
      group.append(el('span','',label),select);tools.append(group);
      for(const [value,title] of options)select.add(new Option(title,value));
      return select;
    }
    const term=field('终端','shell',[['Bash','Bash'],['PowerShell','PowerShell']]);
    const entries=Object.entries(presets);
    const run=entries.length?field('工况','run',[...entries,['','全部工况']]):null;
    if(run&&location.hash==='#'+card.id){
      const flag=new URLSearchParams(location.search).get('run');
      if(flag&&Object.hasOwn(presets,flag))run.value=flag;
    }
    function render(){
      term.value=terminal;
      const flag=run?.value||'';
      for(const {code,lines} of panels){
        const view=commandList(lines,terminal,flag);
        const cells=[];
        for(const s of view){
          if(cells.length)cells.push('\n');
          cells.push(el('span','',s));
        }
        code.replaceChildren(...cells);
        const pre=code.parentElement;
        pre.scrollTop=0;pre.scrollLeft=0;
        pre.setAttribute('aria-label',[terminal,presets[flag],'运行命令'].filter(Boolean).join(' · '));
        const button=pre.parentElement.querySelector('.copy');
        if(button?.dataset.label)button.textContent=button.dataset.label;
      }
    }
    launchers.push(render);
    term.addEventListener('change',()=>{
      terminal=term.value;
      for(const refresh of launchers)refresh();
    });
    function syncRun(){
      if(!run||location.hash!=='#'+card.id)return;
      const target=new URL(location.href);
      if(!target.searchParams.has('run'))return;
      if(run.value)target.searchParams.set('run',run.value);
      else target.searchParams.delete('run');
      try{history.replaceState(history.state,'',target.href);}catch{}
    }
    run?.addEventListener('change',()=>{render();syncRun();});
    if(run)card.addEventListener('locate-run',event=>{
      const flag=event.detail;
      if(!Object.hasOwn(presets,flag))return;
      run.value=flag;render();syncRun();
      run.focus({preventScroll:true});
    });
    render();
    return ()=>panels.map(({lines,name})=>{
      const body=['# '+name+' · '+terminal];
      for(const line of lines){
        const key=line.split(/\s+/).find(s=>Object.hasOwn(presets,s));
        if(key)body.push('# '+presets[key]);
        body.push(commandFor(line,terminal));
      }
      return body.join('\n');
    });
  }

  function savePair(card,commands) {
    const files=[];
    for(const link of card.querySelectorAll('a[download][data-source-id]')) {
      const source=doc.getElementById(link.dataset.sourceId);
      if(!source || !card.contains(source))throw Error('Missing preview');
      files.push([link.download,(source.content??source).textContent]);
    }
    // Keep all paired runs in commands.txt, even in single-language mode.
    if(commands.length)files.push(['commands.txt',commands.join('\n\n')+'\n']);
    const a=doc.createElement('a');
    a.download=card.id.slice(5)+'.zip';
    a.href=URL.createObjectURL(bundle(files));
    doc.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }

  // Index declarations once. No wrapper is written into the source text:
  // inline copy, ZIP export and the Compiler still see the same source bytes.
  function scan(detail){
    const code=detail.querySelector('pre code'),head=detail.querySelector('.code-head');
    if(!code||!head)return null;
    const lines=[...code.children],python=code.id.endsWith('.py');
    const source=lines.map(row=>row.textContent).join('\n');
    const pattern=python?/^[ \t]*def[ \t]+([a-zA-Z_]\w*)[ \t]*\(/gm:
      /^(?:(?:static|inline|const|unsigned|signed|long) +)*\w+[ *]+([a-zA-Z_]\w*)\s*\([^;{}]*?\)\s*\{/gm;
    const points=[];
    let line=0,offset=0;
    for(const item of source.matchAll(pattern)){
      while(line<lines.length&&offset<item.index)offset+=lines[line++].textContent.length+1;
      if(line<lines.length)points.push({line,name:item[1]});
    }
    if(!points.length)return null;
    return {detail,points,lines,head,pre:code.parentElement,peer:null};
  }
  function navigate(card,grid){
    const sources=[...grid.querySelectorAll('details.code-preview')].map(scan).filter(Boolean);
    const methods=[...new Set(sources.flatMap(s=>s.points.map(p=>p.name)))];
    const title=card.querySelector(':scope > summary');
    title.dataset.functions=methods.join(' ');
    const primary=[...grid.children].map(panel=>sources.find(s=>panel.contains(s.detail)));
    if(primary.every(Boolean)){
      primary[0].peer=primary[1];
      primary[1].peer=primary[0];
    }
    const paired=()=>!grid.classList.contains('is-single');
    const clear=s=>{
      s.current?.classList.remove('function-here');
      s.pre.style.removeProperty('padding-bottom');
      s.current=null;
      if(s.selector)s.selector.selectedIndex=0;
    };
    function mark(s,point){
      clear(s);s.detail.open=true;
      ensure(s);
      const at=point?.line??-1;
      s.selector.value=String(at);
      s.pre.scrollTop=0;s.pre.scrollLeft=0;
      if(point){
        s.current=s.lines[at];s.current.classList.add('function-here');
      }
    }
    function locate(s,point,focus=false){
      mark(s,point);
      const together=[s];
      if(paired()&&s.peer){
        const counterpart=point?s.peer.points.filter(p=>p.name===point.name):[];
        if(!point||counterpart.length===1&&s.points.filter(p=>p.name===point.name).length===1){
          mark(s.peer,counterpart[0]);together.push(s.peer);
        }else clear(s.peer);
      }
      // Align declarations even when the two source files wrap differently.
      // Add only the tail room that is missing for a function near EOF.
      if(point){
        const fit=together.map(({current,pre})=>{
          const y=current.getBoundingClientRect().top-pre.getBoundingClientRect().top;
          return {pre,y,rest:pre.scrollHeight-pre.clientHeight};
        });
        const anchor=Math.min(58,...fit.map(v=>v.y));
        for(const {pre,y,rest} of fit){
          if(y-anchor>rest)pre.style.paddingBottom=(Math.ceil(y-anchor-rest)+16)+'px';
          pre.scrollTop=Math.round(y-anchor);
        }
      }
      const bounds=s.detail.getBoundingClientRect();
      const tabs=card.closest('.module-implement')?.querySelector('.desk-links');
      const top=(tabs?.offsetHeight||48)+(doc.querySelector('.site-shell')?.offsetHeight||68)+10;
      if(bounds.top<top||bounds.top>top+42)window.scrollBy({top:bounds.top-top,behavior:'instant'});
      if(focus)s.selector.focus({preventScroll:true});
    }
    function ensure(s){
      if(s.selector)return;
      const {head,points}=s;
      const selector=el('select','function-list');
      selector.setAttribute('aria-label',head.querySelector('b').textContent+' 定位函数');
      selector.title='双栏时同步定位两份文件中的同名函数';
      const first=el('option','','定位函数 · '+points.length);
      first.value='';first.disabled=true;
      selector.append(first,new Option('文件开头','-1'));
      for(const {line,name} of points)selector.add(new Option('L'+(line+1)+'　'+name+'()',String(line)));
      selector.selectedIndex=0;
      s.selector=selector;
      head.prepend(selector);
      selector.addEventListener('change',()=>locate(s,points.find(p=>p.line===Number(selector.value))));
    }
    for(const s of sources){
      s.detail.addEventListener('toggle',()=>{if(s.detail.open)ensure(s);});
      if(s.detail.open)ensure(s);
      if(!s.peer)continue;
      const summary=s.detail.querySelector('summary');
      summary.addEventListener('click',e=>{
        if(e.defaultPrevented||e.target.closest('a,button')||!paired())return;
        s.peer.detail.open=!s.detail.open;
      });
    }
    card.addEventListener('locate-function',e=>{
      const found=[];
      for(const s of sources){
        for(const point of s.points)if(point.name.toLowerCase()===e.detail)found.push({s,point});
      }
      if(!found.length)return;
      if(found.some(r=>r.s.detail.closest('.language-panel').hidden))
        card.querySelector('[data-mode="pair"]').click();
      const {s,point}=found[0];
      requestAnimationFrame(()=>locate(s,point,true));
    });
    return {sync(previous){
      if(!paired())return;
      const active=previous==='python'?primary[1]:primary[0];
      const s=active?.detail.open?active:primary.find(v=>v?.detail.open);
      if(s?.peer){
        s.peer.detail.open=true;ensure(s.peer);
        const point=s.points.find(p=>s.current===s.lines[p.line]);
        if(point)locate(s,point);
      }
    }};
  }

  function enhance(card) {
    const grid=card.querySelector(':scope > .language-grid');
    if(!grid || grid.querySelectorAll('.language-panel').length!==2)return;
    const code=navigate(card,grid);
    const tools=el('div','source-actions'), modes=el('div','source-modes');
    modes.setAttribute('role','group');
    modes.setAttribute('aria-label','源码显示方式');
    for(const [mode,title] of [['pair','双栏对照'],['c','C99'],['python','Python']]){
      const button=el('button','',title);
      button.dataset.mode=mode;
      button.setAttribute('aria-pressed', String(mode==='pair'));
      modes.append(button);
    }
    function change(mode) {
      const previous=grid.dataset.mode;
      grid.dataset.mode=mode;
      grid.classList.toggle('is-single',mode!=='pair');
      for(const b of modes.children)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
      for(const panel of grid.children){
        panel.hidden=mode!=='pair' && panel.dataset.codeLanguage!==mode;
      }
      code.sync(previous);
    }
    modes.addEventListener('click',e=>{
      if(e.target.dataset.mode)change(e.target.dataset.mode);
    });
    const get=el('button','case-zip','整组下载 .zip');
    const status=el('span','case-status');
    status.setAttribute('role','status');
    tools.append(modes);
    const commands=commandControls(card,grid,tools);
    get.title='整组源码与当前终端的全部命令';
    tools.append(status,get);
    grid.before(tools);
    let restore;
    get.addEventListener('click',()=>{
      clearTimeout(restore);
      try {
        savePair(card,commands());
        status.textContent='';
        get.textContent='已生成 .zip';
      } catch {
        status.textContent='未能打包，请分别下载源码';
      }
      restore=setTimeout(()=>{status.textContent='';get.textContent='整组下载 .zip';},2800);
    });
    function checkHash(){
      const target=doc.getElementById(location.hash.slice(1));
      if(target && grid.contains(target) && target.closest('.language-panel[hidden]'))change('pair');
    }
    card.addEventListener('show-source',checkHash);
  }

  function directory(shelf,manual=false){
    if(!shelf)return;
    const groupSelector=manual?'.manual-reference-group':'.code-case-group';
    const rows=manual?'tbody tr,.platform-manual-list li':'details.code-case';
    const groups=[...shelf.querySelectorAll(':scope > '+groupSelector)];
    if(!groups.length)return;
    const label=manual?'手册':'范例';
    const rail=el('nav','example-directory'), heading=el('div','directory-label',label+'目录');
    const contents=el('div','example-list');
    rail.setAttribute('aria-label',manual?'按用途定位原厂手册':'按开发环节定位范例');
    rail.append(heading);
    const links=groups.map((group,i)=>{
      const title=group.querySelector('h3 > span')||group.querySelector('h3');
      const button=el('button','directory-link');
      const number=el('span','directory-number',String(i+1).padStart(2,'0'));
      const count=el('span','directory-count');
      count.setAttribute('aria-hidden','true');
      button.append(number,el('span','directory-name',title.textContent),count);
      title.tabIndex=-1;
      const cards=[...group.querySelectorAll(rows)];
      if(!manual)for(const card of cards)enhance(card);
      button.addEventListener('click',()=>{
        if(manual && group.id){
          try{history.replaceState(history.state,'','#'+group.id)}catch{}
        }
        title.focus({preventScroll:true});
        group.scrollIntoView({block:'start',behavior:'instant'});
        schedule();
      });
      rail.append(button);
      contents.append(group);
      return {button,group,count,cards};
    });
    const setup=shelf.querySelector(manual?':scope > p':'.code-environment');
    if(setup)contents.prepend(setup);
    shelf.append(rail,contents);
    shelf.classList.add('has-directory');
    const input=doc.getElementById('resource-search');
    let frame=0;
    function highlight(){
      frame=0;
      if(shelf.hidden)return;
      let active;
      const y=rail.getBoundingClientRect().top+50;
      for(const link of links){
        if(link.group.hidden)continue;
        if(!active || link.group.getBoundingClientRect().top<=y)active=link;
      }
      if(host.scrollY+host.innerHeight>=doc.documentElement.scrollHeight-2)
        active=links.filter(row=>!row.group.hidden).pop();
      for(const link of links){
        if(link===active)link.button.setAttribute('aria-current','location');
        else link.button.removeAttribute('aria-current');
      }
    }
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(highlight)};
    function refresh(){
      let matches=0;
      for(const {group,button,count,cards} of links){
        const n=cards.filter(card=>!card.hidden).length;
        count.textContent=String(n);
        button.hidden=group.hidden;
        matches+=n;
      }
      heading.textContent=input?.value.trim()?'匹配'+label+' · '+matches:label+'目录';
      schedule();
    }
    input?.addEventListener('input',()=>requestAnimationFrame(refresh));
    host.addEventListener('scroll',schedule,{passive:true});
    host.addEventListener('resize',schedule);
    host.addEventListener('hashchange',schedule);
    shelf.addEventListener('toggle',schedule,true);
    if('ResizeObserver' in host)new ResizeObserver(schedule).observe(shelf);
    requestAnimationFrame(refresh);
  }
  directory(library);
  directory(doc.getElementById('manuals'),true);
  host.addEventListener('hashchange',()=>{
    doc.getElementById(location.hash.slice(1))?.closest('.code-case')?.dispatchEvent(new Event('show-source'));
  });

  // Keep a directly copied address tied to the source a reader actually opened.
  library.addEventListener('click',e=>{
    const summary=e.target.closest('.code-case > summary');
    if(!summary || e.button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)return;
    const card=summary.parentElement;
    requestAnimationFrame(()=>{
      const hash='#'+card.id;
      if(card.open || location.hash===hash){
        const target=new URL(location.href);
        if(location.hash!==hash||!card.open)target.searchParams.delete('run');
        target.hash=card.open?hash:'#examples';
        try{history.replaceState(history.state,'',target.href)}catch{}
      }
    });
  });
})(globalThis);
