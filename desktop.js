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
  // An SVG can fail before the deferred desktop script has executed. Handle
  // both the initial markup and images that arrive later in an assistant turn.
  const pendingPictures=new WeakSet();
  function recoverPicture(img){
    if(!img?.matches?.('img.math-picture,img.ask-drawing') || !img.isConnected ||
       !img.complete || img.naturalWidth || pendingPictures.has(img))return;
    const file=new URL(img.src,location.href);
    if(file.origin!==location.origin || !/\/guide\/(?:formula|drawings)\/[\w-]+\.svg$/i.test(file.pathname))return;
    if(/^https?:$/.test(file.protocol) && !file.searchParams.has('reload')){
      pendingPictures.add(img);
      const failed=img.src;
      setTimeout(()=>{
        pendingPictures.delete(img);
        if(!img.isConnected || img.src!==failed || img.naturalWidth)return;
        file.searchParams.set('reload','1');
        img.src=file.href;
      },320);
      return;
    }
    pendingPictures.add(img);
    // Leave the original alt text available for formula selection and lookup.
    if(img.classList.contains('ask-drawing')){img.remove();return;}
    const note=document.createElement('span');
    note.textContent=file.protocol==='file:'?'公式图缺失，请检查解压目录。':'公式图暂时无法载入，请稍后刷新。';
    note.setAttribute('role','status');
    img.style.display='none';
    img.after(note);
    img.addEventListener('load',()=>{
      img.style.removeProperty('display');note.remove();pendingPictures.delete(img);
    },{once:true});
  }
  document.addEventListener('error',event=>recoverPicture(event.target),true);
  document.querySelectorAll('img.math-picture,img.ask-drawing').forEach(recoverPicture);
  // Match a symptom *and* its operating condition. Each clue is a group of
  // literal alternatives. Use only the compact index, never page contents.
  function fieldScore(raw, clues, aliases) {
    const q=raw.normalize('NFKC').toLowerCase().replace(/[\s，,。．？！?!、]/g,'').replaceAll('启动','起动')
      .replace(/正反向电流(?=响应|阶跃|升降)/g,'正负电流')
      .replace(/是什么(?:原因|引起|导致|情况|问题|故障)|怎么回事|为什么|请问|请帮我|如何排查|怎样排查|怎么排查|怎么处理|怎么办|总是|老是|怎么会|怎么就|偶尔/g,'');
    if(q.length<2 || /手册|源码|代码|工作台|公式|推导|复测|动画|原理|定义|教程|测算|是什么|什么是|csv|导入|绘制|工具|设计|仿真|示例/.test(q))return 0;
    const hits=(clues||[]).map(group=>group.reduce((len,t)=>q.includes(t)?Math.max(len,t.length):len,0));
    const full=hits.length>=2 && hits.every(Boolean);
    // A name or formula on its own should lead to the lesson. A short but
    // distinctive symptom such as "缺相" can still be the best search term.
    const alias=aliases.reduce((len,t)=>t.length>=2 && t.length>len && q.includes(t) &&
      (t.length>2||q===t||/^(?:不转|啸叫|乱跳|缺相|过压|过热|过流|欠压|发烫|削顶|掉速|失步|共振|跳闸)$/.test(t)) &&
      /无力|过[压温流热载]|不转|失败|掉速|起动抖|抖动|不起来|起不来|失步|没|不对|啸叫|缺相|误报|欠压|不动|报警|发热|发烫|削顶|过冲|超调|失真|振荡|震荡|不稳|抖一下|畸变|乱跳|不生效|跳闸|异响|跑不|反了|反着|带不动|不平衡|不响应|漂移|不准|毛刺|故障码|饱和|上不去|丢波|抖不转|偏大|不一致|不收敛|震动|共振/.test(t)?t.length:len,0);
    // Prefer a condition-specific phrase, e.g. “过零速度跳变”, over a general “编码器跳变”.
    const specificity=full?aliases.reduce((n,t)=>t.length>=3&&t.length<18&&q.includes(t)?Math.max(n,t.length):n,0):0;
    return (full?80+hits.reduce((a,b)=>a+b,0)*3+specificity:0)+(alias?25+alias*4:0);
  }
  window.motorFieldScore=fieldScore;
  const bar = document.querySelector('header[data-site]');
  if (!bar || window.self !== window.top || typeof HTMLDialogElement === 'undefined') return;
  const launch = bar.querySelector('.site-find');
  const root = new URL(bar.dataset.site, location.href);
  const url = path => new URL(path, root).href;
  let deskConfig,deskIndex,intakePath,phraseFor,itemsByPath;
  let dialog, field, list, status, loading, index, choice = 0;
  let deferredChoice=0, deferredEnter=false;
  function cancelPending(){deferredChoice=0;deferredEnter=false;}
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
        if(!Array.isArray(window.motorFinder)){
          script.remove();loading=null;reject(new Error('index format'));return;
        }
        const sections={passage:'小节',frame:'工况',equation:'公式',method:'测算',timing:'原理',diagram:'动画',drawing:'图解',motion:'动画'};
        const topics=new Map(window.motorFinder.filter(row=>row[0]==='topic'&&!row[6]).map(row=>[row[3],row[1]]));
        const records=window.motorFinder.find(row=>row[8]?.rules);
        deskConfig=records?.[8];intakePath=records?.[2];
        phraseFor=engineeringLookup(records?.[9]);
        deskIndex=new Map(window.motorFinder.filter(([type,,,,,,,clues])=>type==='tool'&&clues)
          .sort((a,b)=>a[7][0]-b[7][0]).map(row=>[row[7][0],{path:row[2],words:row[7].slice(1)}]));
        index = window.motorFinder.map(([type,title,path,slug,aliases,formula,section,clues]) => {
          if(Object.hasOwn(sections,section)){
            const [key,...terms]=['method','timing','diagram','drawing','motion'].includes(section)?aliases.split(' '):[aliases];
            const parent=topics.get(key)||key;
            return {inline:true,title:normalize(title),parent:normalize(parent+key),section,path,
              terms:terms.map(t=>section==='drawing'?normalize(t).replace(/[《》「」、,，！!?？:“”"']/g,''):normalize(t)),
              badge:path.endsWith('#field-case')?'工况分析':sections[section],display:title+' · '+parent};
          }
          const key = normalize(slug);
          const display = type==='code' && !section ? title.split(' · ').pop() : title;
          const hint = type==='topic' ? '原理 教程' : type==='code' ? '示例 范例 程序 源码' : '';
          const vocabulary=type==='faq'?aliases.split(' ').map(normalize):null;
          return {type,display,path,slug,key,formula,section,clues,vocabulary,title:normalize(display),aliases:normalize([aliases,label[type],hint].join(' '))};
        });
        itemsByPath=new Map(index.map(item=>[item.path,item]));
        resolve();
      };
      script.onerror = () => { script.remove();loading=null;reject(new Error('index')); };
      document.head.append(script);
    });
    return loading;
  }
  // Literal groups are built once from the reviewed workbench vocabulary.
  // A CSV with two *runs* is different from two channels of one recording.
  function chooseDesk(text,config,targets){
    if(!config)return null;
    const query=text.normalize('NFKC').toLowerCase().replace(/[\s·_\-／/()、。.!?,，！？:：]/g,'');
    const hits=words=>words.some(word=>query.includes(word));
    if(hits(config.skip))return null;
    for(const [rank,...groups] of config.rules){
      if(groups.every(hits))return targets.get(rank);
    }
    if(config.follow.includes(query.replace(/^(请问|请|应该|该|那|然后|我|要|可以)+/,'')))return {intake:true};
    if(!config.request.some(groups=>groups.every(hits)))return null;
    for(const [rank,desk] of targets)if(hits(desk.words))return desk;
    if(/csv|tsv|录波|日志|导入|记录|通道配置|采集的数据|导进来|导进去|传进来|传上去|放进来|放进去|拖进来|上传数据|采样数据|波形文件|上传文件|打开文件|加载文件|读入文件|读取文件|运行数据|实测数据|示波器数据|调试数据|数据表|选择分析工具|调试工具入口/.test(query))
      return {intake:true};
    return null;
  }
  function captureTarget(question,config){
    if(!config)return '';
    const text=question.normalize('NFKC').toLowerCase().replace(/[\s·_\-／/()、。.!?,，！？:：]/g,'');
    const hits=words=>words.some(s=>text.includes(s));
    if(hits(config.skip)||!config.request.some(groups=>groups.every(hits)))return '';
    return config.rules.find(([, ...groups])=>groups.every(hits))?.[0] || 'plans';
  }
  function analysisRoute(query) {
    const plan=captureTarget(query,deskConfig?.capture);
    if(plan)return 'guide/diagnose.html#capture-'+plan;
    const result=chooseDesk(query,deskConfig,deskIndex);
    return result?.intake?intakePath:result?.path;
  }
  // Prefer exact names. A qualified question must match every reviewed group
  // within one clause and must not include a different task (e.g. a log file).
  function engineeringLookup(config){
    if(!config?.rows)return ()=>null;
    const {rows,prefix,suffix,filler}=config,terms=new Map();
    for(const row of rows)for(const key of row[0])terms.set(key,row);
    return input=>{
      let text=input.normalize('NFKC').toLowerCase().replaceAll('启动','起动')
        .replace(/[\s「」《》“”"'、，,。!！?？:：·]/g,'');
      const original=text;
      for(let turn=0;turn<6&&text;turn++){
        const hit=terms.get(text);
        if(hit)return hit;
        const head=prefix.find(v=>text.startsWith(v)),tail=suffix.find(v=>text.endsWith(v));
        if(!head&&!tail)break;
        text=text.slice(head?.length||0,text.length-(tail?.length||0));
      }
      if(!text)return null;
      for(const word of filler)text=text.replaceAll(word,'');
      const exact=terms.get(text);
      if(exact)return exact;
      if(!config.qualified||original.length>64||/[；;。！？!?].*[^；;。！？!?\s]/.test(input.trim().replace(/\s/g,"")))return null;
      const hits=group=>group.some(word=>original.includes(word));
      if(hits(config.exclude))return null;
      const match=config.qualified.find(([,skip,...cells])=>!hits(skip)&&cells.every(hits));
      return match?rows[match[0]]:null;
    };
  }
  function find(raw) {
    // A playback request belongs to the figure, even when the question
    // also contains all the words of the corresponding explanation.
    const match=!/播放/.test(raw)&&phraseFor?.(raw);
    if(match){
      const hits=match[1].map(path=>itemsByPath.get(path)).filter(Boolean);
      if(hits.length)return hits.map(item=>{
        const run=item.type==='code'&&match[2];
        return [item.badge||label[item.type],item.display+(run?' · '+run:''),
          run?item.path.replace('#','?run='+encodeURIComponent(run)+'#'):item.path];
      });
    }
    const practice=/(?:怎么|如何|怎样)?(?:实操|调试步骤|调试技巧|上机调试|现场调试)|怎么调试|如何调试|怎样调试/;
    const intent = /动画|演示|动图/.test(raw) ? '动画' : practice.test(raw) ? '调试' : /复测|测量与复测|验证/.test(raw) ? '复测' : /公式|推导/.test(raw) ? '公式' : '';
    const tokens = raw.toLowerCase().replace(practice,' ').replace(/测量与复测|复测|验证|动画|演示|动图|公式|推导|看一下|在哪[儿里]?|怎么走|有没有|想看|请问|打开|怎么|为什么|[?？。！]|一下/g,' ')
      .replace(/(手册|源码|代码|示例|范例|故障|原理|程序|[a-z0-9][a-z0-9._-]*)/gi,' $1 ').split(/[\s的]+/).map(normalize).filter(Boolean);
    if(!intent && !tokens.length) return [];
    const matches=[];
    const wantsCode=/代码|源码|例程|范例|示例程序|程序|编程|(?:^|[^a-z0-9])(?:python3?|c99|c|py|code)(?![a-z0-9])/i.test(raw);
    const literal=normalize(raw).replace(/[?？。！]/g,'');
    const brief=literal.replace(/^(?:请问|我想看|打开|查找|请解释一下|请解释)/,'');
    // Keep intent words such as “我想看” and “打开” until the task rules have run.
    const analysisDesk=(!intent||intent==='复测')&&(analysisRoute(raw)||brief!==literal&&analysisRoute(brief));
    // Keep the position-delay chapter, its field diagnosis and its
    // verification sheet distinct. A recording still goes to angle fitting.
    if(!analysisDesk&&!wantsCode&&(!intent||intent==='复测')&&
       /^(?:我想知道|请|能否|想问|关于)?(?:转子)?(?:位置|角度|电角度|编码器|旋变)(?:的)?(?:信号|采样|反馈|读数)?(?:存在|有|的)?(?:延迟|延时|时延|滞后)(?:该|要|应该)?(?:怎么|如何|怎样)?(?:办|查|排查|复测|验证)(?:呢|吗)?$/.test(brief)){
      const topic=itemsByPath.get('guide/angle-delay.html');
      const fault=itemsByPath.get('guide/diagnose.html#qa-reverse-torque');
      if(topic&&fault){
        const overview=['原理',topic.display,topic.path+'#steps'];
        const check=[label.faq,fault.display,fault.path];
        const verify=['复测',topic.display,'guide/diagnose.html#verify-'+topic.slug];
        return intent==='复测'?[verify,overview]:/怎么办|如何办/.test(brief)?[overview,check]:[check,overview];
      }
    }
    const hardware=raw.normalize('NFKC').toLowerCase()
      .replace(/\b(stm|amc|ina|drv|tms|tle|tmcs|tmp|iso|mcp|ad|ucc|ldc|heds|as|rm|sprui|spruj|sprz|acs|maxon)\s+(?=\d)/g,'$1');
    const models=new Set((hardware.match(/\b(?:[a-z]{1,10}-?\d[a-z0-9]*(?:-[a-z0-9]+)*|734439)\b/g)||[]).map(t=>t.replaceAll('-','')));
    const animation=brief.replace(/[《》「」、,，！!?？:“”"']/g,'')
      .replace(/^(?:请问|请|给我|帮我|我想|能否|可以|找一下|看一下|看看|查看|打开|播放一下|播放|演示一下|演示|看)+/,'')
      .replace(/(?:可以吗|哪里看|在哪里|在哪|呢|吗|吧)$/,'');
    const subject=animation.replace(/(?:的)?(?:动画演示|互动演示|交互动画|动态演示|动画|演示|动图|仿真|图)$/,'');
    const drawing=[];
    let picture=brief.replace(/[《》「」、,，！!?？:“”"']/g,'').replace(/(?:吗|呢|在哪|在哪里|在哪儿|看看|吧|是什么样的)$/,'');
    const suffix=/(?:示意图|原理图|结构图|电路图|接线图|时序图|流程图|框图|插图|配图|图示|图解|图)$/;
    if(suffix.test(picture)){
      // Keep longer matches such as 有效值 and 一个编码器计数 before dropping polite words.
      const prefix=/^(?:那|这个|这篇|这张|请问|请|能不能|能否|可以|我想|想|帮我|给我|有没有|有|打开|调出|查看|找一下|找找|看一下|看看|看下|看|画出|画个|绘制|显示一下|画一下|画|展示|显示|来|一张|一幅|一个|个|张|幅|对应的|相关的|它的|的)/;
      while(picture){
        drawing.push(picture.replace(suffix,'').replaceAll('的',''),picture.replace(/图$/,'').replaceAll('的',''));
        const next=picture.replace(prefix,'');
        if(next===picture)break;
        picture=next;
      }
    }
    for(const item of index) {
      if(item.section==='passage'&&(item.title===literal||item.title===brief)){
        matches.push({row:[item.badge,item.display,item.path],score:2.3e6});
        continue;
      }
      const spec=item.type==='manual'&&item.clues;
      if(spec?.models?.some(model=>models.has(model))){
        const names=spec.terms.filter(word=>literal.includes(word));
        const rank=spec.order+(names.length?50+Math.max(...names.map(word=>word.length)):0);
        matches.push({row:[label.manual,item.display,item.path],score:1.5e6+rank});
        continue;
      }
      if(wantsCode && item.type==='code' && item.clues){
        let score=literal.includes(item.title)?800:0;
        for(const alias of item.clues){
          const term=normalize(alias);
          if(!literal.includes(term))continue;
          if(/^[a-z]+$/.test(term)&&!tokens.includes(term))continue;
          score=Math.max(score,/\.(?:c|py)$/i.test(alias)?1000:term.length);
        }
        if(score){
          matches.push({row:[label.code,item.display,item.path],score:2e6+score});
          continue;
        }
      }
      if(analysisDesk&&item.path===analysisDesk){
        matches.push({row:[label[item.type],item.display,item.path],score:1e6});
        continue;
      }
      if(item.path.startsWith('guide/diagnose.html#capture-'))continue;
      if(item.inline){
        if(item.section==='motion'){
          const name=item.title.replace(/[《》「」、,，！!?？:“”"']/g,'');
          if(animation===name||(subject!==animation||/播放|演示/.test(brief))&&(subject===name||item.terms.includes(subject))){
            matches.push({row:[item.badge,item.display,item.path],score:6e5});
          }
          continue;
        }
        if(item.section==='drawing'){
          if(item.title===literal || drawing.some(s=>item.terms.includes(s)))
            matches.push({row:[item.badge,item.display,item.path],score:1.5e6});
          continue;
        }
        if(item.section==='timing'||item.section==='diagram'){
          if(item.path.includes('#sensor-')&&/tmcs\d|ina\d|芯片|手册|工作台|标定|零漂|零点|饱和|偏移|采样点|采样窗口|原码换算/.test(brief))continue;
          if(item.path.endsWith('#sensor-principles')&&/传感器.*(?:建立时间|响应时间)|采样建立时间/.test(brief))continue;
          if(item.path.includes('#harmonic-')&&/谐波减速|谐波传动|频谱泄漏|加窗|实测|测算|怎么测/.test(brief))continue;
          const diagram=intent==='动画'||/时序图|波形图|示意图|采样图/.test(brief);
          const name=brief.replace(/的|怎么|如何|怎样|请问|一下|-/g,'');
          if((!intent||intent==='动画')&&!/工具|csv|代码|手册|导入|工作台/.test(brief)&&
             (item.terms.some(t=>name.includes(t)||brief.includes(t))||item.path.includes('current-sensing.html#')&&/^(?:相)?电流采样$/.test(name))){
            matches.push({row:[item.badge,item.display,item.path],score:diagram===(item.section==='diagram')?(item.path.includes('#harmonic-')&&/成因|形成|产生|原因|为什么/.test(brief)?95e3:8e4):7e4});
            continue;
          }
        }
        if(item.section==='method'&&!intent){
          const clean=brief.replace(/的|怎么|如何|怎样|请问|一下/g,'');
          const specificity=item.terms.reduce((score,s)=>Math.max(score,
            s===brief||s===clean?100+s.length:s.length>=4&&(clean.includes(s)||brief.includes(s))?s.length:0),0);
          if(specificity&&!/工具|csv|工作台|代码|导入/.test(brief)){
            matches.push({row:[item.badge,item.display,item.path],score:9e4+specificity});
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
      if(item.type==='faq'&&!intent&&item.clues){
        const evidence=fieldScore(raw,item.clues,item.vocabulary);
        if(evidence){
          matches.push({row:[label.faq,item.display,item.path],score:95e3+evidence});
          continue;
        }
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
        intent==='公式' ? item.path+'#formulas' : intent==='调试' ? item.path+'#bench-check' : item.path;
      matches.push({row:[intent||label[item.type],item.display,path],score:exact?2e5:score+(item.type==='topic'?3:0)});
    }
    const seen=new Set();
    return matches.sort((a,b)=>b.score-a.score).filter(({row})=>{
      if(seen.has(row[2]))return false;
      seen.add(row[2]);return true;
    }).slice(0,10).map(it=>it.row);
  }
  function choose(n,scroll) {
    const links=list.children;
    if(!links.length){field.removeAttribute('aria-activedescendant');return;}
    choice=((n%links.length)+links.length)%links.length;
    for(const a of links) a.setAttribute('aria-selected',String(a===links[choice]));
    field.setAttribute('aria-activedescendant',links[choice].id);
    if(scroll) links[choice].scrollIntoView({block:'nearest'});
  }
  // Keep user input out of innerHTML and regular expressions. Highlight only
  // text that really occurs in this title. Aliases can match a different word.
  const finderMarks={
    topic:'M3.5 4.5c3-.8 5.8-.5 8.5 1.3 2.7-1.8 5.5-2.1 8.5-1.3v14c-3-.8-5.8-.6-8.5 1.2-2.7-1.8-5.5-2-8.5-1.2z M12 6v13',
    demo:'M4 4h16v16H4z M10 8.5l5.5 3.5-5.5 3.5z',
    drawing:'M3 4.5h18v15H3z M3 15l4.5-4 4.5 5 4.5-4.5 4.5 4.5 M15 8.5h.15',
    code:'m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16',
    manual:'M6 2.5h8.5L19 7v14H6z M14 3v5h5 M9 12h7 M9 16h5',
    tool:'M2.5 12H7l3.4-8 3.9 16L17 12h4.5',
    faq:'M12 2a10 10 0 1 1-10 10A10 10 0 0 1 12 2 M9.2 9a2.85 2.85 0 1 1 4.4 2.3q-1.6.9-1.6 2.5 M12 17h.1',
    formula:'M5 6h14M5 12h14M5 18h14M8 4v4M16 10v4M12 16v4'
  };
  const kinds={动画:'demo',图解:'drawing',代码:'code',手册:'manual',分析工具:'tool',故障问答:'faq',问小箱:'faq',公式:'formula',测算:'formula',调试:'tool',复测:'tool'};
  function titleParts(anchor,kind,title,raw){
    const type=kinds[kind]||'topic', badge=document.createElement('span');
    const text=document.createElement('span'), ns='http://www.w3.org/2000/svg';
    const icon=document.createElementNS(ns,'svg'),line=document.createElementNS(ns,'path');
    line.setAttribute('d',finderMarks[type]);
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    icon.append(line);
    badge.className='result-kind';badge.append(icon,kind);
    anchor.dataset.kind=type;
    text.className='result-name';
    const low=title.toLowerCase();
    const terms=raw.toLowerCase().split(/[\s,，、.()（）？?]+|(?:怎么|如何|有关|示例|手册|代码|动画|公式| or |的)/g)
      .filter(t=>t.length>1).sort((a,b)=>b.length-a.length);
    const term=terms.find(t=>low.includes(t));
    if(term){
      const i=low.indexOf(term),mark=document.createElement('mark');
      mark.textContent=title.slice(i,i+term.length);
      text.append(title.slice(0,i),mark,title.slice(i+term.length));
    }else text.textContent=title;
    anchor.append(badge,text);
  }
  function display() {
    const query = field.value.trim();
    const matches = query ? (index ? find(query) : []) : home;
    status.textContent = !query ? '常用入口' : !index ? '正在载入站内索引…' :
      matches.length ? '站内直达' : '没有找到匹配项。可以换用故障现象、专题名或器件型号。';
    list.replaceChildren();
    list.setAttribute('aria-busy',String(!!query && !index));
    if(query && !matches.length && index) matches.push(['问小箱','把这个问题交给小箱','assistant.html']);
    matches.forEach(([kind,title,path],n)=>{
      const a=document.createElement('a');
      a.href=url(path);a.id='mt-result-'+n;a.setAttribute('role','option');a.tabIndex=-1;
      titleParts(a,kind,title,query);
      if(kind==='问小箱')a.href+='#q='+encodeURIComponent(query);
      a.addEventListener('pointermove',()=>{if(choice!==n)choose(n,false);});
      a.addEventListener('click',event=>{
        if(event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
        if(kind==='问小箱'){
          try { sessionStorage.removeItem('motor.contextId'); sessionStorage.removeItem('motor.contextTitle');
            sessionStorage.setItem('motor.pendingQuestion',query);
            a.href=url(path);
          } catch { /* The fragment is readable without sessionStorage. */ }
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
    dialog.innerHTML='<div class="finder-top"><input type="search" maxlength="120" placeholder="搜索原理、动画、代码、手册或调试问题" aria-label="搜索全站" role="combobox" aria-controls="mt-options" aria-autocomplete="list" aria-expanded="true" autocomplete="off"><button type="button" aria-label="关闭搜索">Esc</button></div><p class="finder-message" role="status"></p><div class="finder-items" role="listbox" id="mt-options" aria-label="搜索结果"></div><div class="finder-help"><span>站内检索</span>↑ ↓ 选择　 Enter 打开　 Esc 关闭</div>';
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
      if(!index && loading && field.value.trim() && ['ArrowUp','ArrowDown','Enter'].includes(e.key)){
        e.preventDefault();
        if(e.key==='Enter')deferredEnter=true;
        else deferredChoice+=e.key==='ArrowDown'?1:-1;
        status.textContent=deferredEnter?'正在载入索引，检索完成后打开所选结果…':'正在载入索引，已记下方向键操作…';
        return;
      }
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();choose(choice+(e.key==='ArrowDown'?1:-1),true);}
      if(e.key==='Enter'){e.preventDefault();list.children[choice]?.click();}
    });
    field.addEventListener('input',e=>{cancelPending();if(!e.isComposing)display();});
    field.addEventListener('compositionend',display);
    dialog.addEventListener('close',cancelPending);
  }
  function open(value=''){
    if(!dialog)setup();
    if(!dialog.open)dialog.showModal();
    cancelPending();
    field.value=value;field.focus();if(value)field.select();display();
    if(!index)getIndex().then(()=>{
      if(!dialog.open)return;
      display();
      if(deferredChoice)choose(deferredChoice,true);
      if(deferredEnter)list.children[choice]?.click();
      cancelPending();
    },()=>{cancelPending();list.setAttribute('aria-busy','false');
      status.textContent='未能载入站内索引。请重新打开搜索，离线使用时请确认文件已解压完整。';});
  }
  const warm=()=>getIndex().catch(()=>{});
  launch.addEventListener('pointerenter',warm,{once:true});
  // The same cold-start queue covers file: and HTTP. Reading or following a
  // legacy redirect needs neither the 200 KiB index nor its parsed objects.
  launch.addEventListener('focus',warm,{once:true});
  launch.hidden=false;
  // Only chapter filters can seed a global lookup. Keep logs, uploaded file
  // names, assistant drafts and other arbitrary form values outside the index.
  const scopes=new Map([
    ['route-search','#route-results > p'],['resource-search','.desk-empty'],
    ['faq-search','.faq-empty'],['verify-search','.verify-empty'],
    ['article-search','[data-empty-search]'],['tri-search','#tri-empty']
  ]);
  function fromFilter(input){
    return input && scopes.has(input.id) ? input.value.trim().slice(0,120) : '';
  }
  function attachFallback(){
    for(const [id,selector] of scopes){
      const local=document.getElementById(id), message=document.querySelector(selector);
      if(!local||!message||message.querySelector('.mt-expand-search'))continue;
      const action=document.createElement('button');
      action.type='button';action.className='mt-expand-search';action.textContent='搜索全站 ↵';
      action.setAttribute('aria-haspopup','dialog');
      const offer=()=>{
        const query=fromFilter(local);
        if(!query||message.hidden||!message.getClientRects().length)return;
        open(query);
      };
      if(id==='faq-search'){
        // Stay in the FAQ when the current category alone hid the match.
        const button=message.querySelector('button');
        if(button){
          button.dataset.canExpand='1';
          button.addEventListener('click',event=>{
            if(!button.classList.contains('mt-expand-search'))return;
            event.preventDefault();
            offer();
          },true);
          continue;
        }
      }
      action.onclick=offer;
      message.append(action);
      local.addEventListener('keydown',e=>{
        if(e.key!=='Enter'||e.isComposing||e.keyCode===229||e.defaultPrevented||
          !fromFilter(local)||message.hidden||!message.getClientRects().length)return;
        e.preventDefault();offer();
      });
    }
  }
  // The verification filter is built by library.js after this deferred script.
  if(document.readyState==='complete')attachFallback();
  else document.addEventListener('DOMContentLoaded',attachFallback,{once:true});
  launch.addEventListener('click',()=>open());
  document.addEventListener('keydown',e=>{
    if(e.isComposing||e.repeat||!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=='k'||document.querySelector('dialog[open]'))return;
    e.preventDefault();open(fromFilter(e.target));
  });
  // Offer direct local results without taking the Enter key away from 小箱.
  function suggestOnHome(input) {
    const panel=document.createElement('div');
    panel.id='home-matches';panel.hidden=true;
    panel.setAttribute('role','listbox');panel.setAttribute('aria-label','站内直达');
    input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');
    input.setAttribute('aria-controls',panel.id);input.setAttribute('aria-expanded','false');
    document.body.append(panel);
    let picked=-1, revision=0, waiting=false, pendingKeys=[], confirm=false;
    function hide(){
      waiting=false;pendingKeys=[];confirm=false;
      panel.removeAttribute('aria-busy');
      revision++;picked=-1;panel.hidden=true;input.setAttribute('aria-expanded','false');
      input.removeAttribute('aria-activedescendant');
    }
    const position=()=>{
      if(panel.hidden)return;
      const r=input.closest('.query').getBoundingClientRect();
      if(r.bottom<65 || r.top>innerHeight){hide();return;}
      panel.style.left=r.left+'px';panel.style.width=r.width+'px';
      const below=innerHeight-r.bottom-16,above=r.top-bar.offsetHeight-16;
      const up=below<panel.scrollHeight+4 && above>below;
      panel.style.maxHeight=Math.max(70,up?above:below)+'px';
      panel.style.top=(up?r.top-7-panel.offsetHeight:r.bottom+7)+'px';
    };
    function select(i) {
      const rows=panel.children;
      picked=((i%rows.length)+rows.length)%rows.length;
      for(let j=0;j<rows.length;j++)rows[j].setAttribute('aria-selected',String(j===picked));
      input.setAttribute('aria-activedescendant',rows[picked].id);
      rows[picked].scrollIntoView({block:'nearest'});
    }
    async function update(){
      hide();
      const key=revision, q=input.value.trim();
      if(!q)return;
      waiting=true;
      panel.setAttribute('aria-busy','true');
      let ready=true;
      try{await getIndex();}catch{ready=false;}
      if(key!==revision || document.activeElement!==input || q!==input.value.trim())return;
      waiting=false;
      panel.removeAttribute('aria-busy');
      const rows=ready?find(q).slice(0,3):[];
      panel.replaceChildren();
      if(!rows.length){
        if(confirm)input.form.requestSubmit();
        return;
      }
      rows.forEach(([kind,title,path],n)=>{
        const a=document.createElement('a');
        a.href=url(path);a.id='home-hit-'+n;a.tabIndex=-1;
        a.setAttribute('role','option');a.setAttribute('aria-selected','false');
        titleParts(a,kind,title,q);panel.append(a);
        a.addEventListener('pointerdown',e=>{if(e.button===0)e.preventDefault();});
        a.addEventListener('click',hide);
      });
      panel.hidden=false;panel.scrollTop=0;
      input.setAttribute('aria-expanded','true');position();
      if(panel.hidden)return;
      for(const step of pendingKeys)select(picked<0?(step===1?0:-1):picked+step);
      if(confirm&&picked>=0)panel.children[picked].click();
    }
    input.addEventListener('compositionstart',hide);
    input.addEventListener('input',e=>{if(!e.isComposing)update();});
    input.addEventListener('compositionend',update);
    input.addEventListener('focus',update);
    input.addEventListener('click',()=>{if(panel.hidden)update();});
    input.addEventListener('blur',hide);
    input.form.addEventListener('submit',hide);
    input.addEventListener('keydown',e=>{
      if(e.isComposing||e.keyCode===229)return;
      if(e.key==='Escape'&&(waiting||!panel.hidden)){e.preventDefault();hide();return;}
      // Enter alone asks the assistant. After explicit arrow navigation it
      // chooses a link, even while the local index is still being loaded.
      if(waiting){
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          e.preventDefault();
          if(!confirm)pendingKeys.push(e.key==='ArrowDown'?1:-1);
        }else if(e.key==='Enter'&&pendingKeys.length){
          e.preventDefault();confirm=true;
        }
        return;
      }
      if(panel.hidden)return;
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();select(e.key==='ArrowDown'?picked+1:picked<0?-1:picked-1);
      }
      if(e.key==='Enter'&&picked>=0){e.preventDefault();panel.children[picked].click();}
    });
    window.addEventListener('scroll',position,{passive:true});
    window.addEventListener('resize',position);
    window.addEventListener('pageshow',hide);
  }
  const homeInput=document.querySelector('#home-ask');
  if(homeInput)suggestOnHome(homeInput);
})();
