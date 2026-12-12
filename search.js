/* Public read-only assistant. No network, credentials, model service or private history. */
(function(global) {
  'use strict';
  const norm = v=>String(v||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  function has(q,term) {
    const w=norm(term);
    if(!w) return false;
    if(!/^[a-z0-9]/.test(w)) return q.includes(w);
    for(let i=q.indexOf(w);i!==-1;i=q.indexOf(w,i+1)){
      if((i===0||!/[a-z0-9]/.test(q[i-1]))&&(!/[a-z0-9]$/.test(w)||i+w.length===q.length||!/[a-z0-9]/.test(q[i+w.length])))return true;
    }
    return false;
  }
  const any=(q,terms)=>terms.some(w=>has(q,w));
  const all=(q,groups)=>groups.length && groups.every(g=>any(q,g));
  const extras={
    'machine-comparison':'感应电机 异步电机 同步电机 同步转速 转差率 永磁同步电机 感应异步电机 旋转磁场 转子跟随 同步和异步 同步与异步 异步与同步 转子磁场 电机分类 旋转原理 电机的原理 电机工作原理',
    'motor-model':'数学模型 转矩方程 功率平衡 磁链方程',
    'deadtime':'死区 续流 反并联二极管 桥臂直通 二极管续流',
    'current-sensing':'单电阻 单分流 电流重构 相电流重构',
    'hw-aux-io':'终端电阻 终端匹配',
    'hw-position':'旋变接线 正余弦信号',
    'hw-inverter':'逆变器 导通损耗 开关损耗',
    'hw-motor':'星形连接 星形接法 三角形接法 三角接法',
    'hw-dc-link':'预充电 母线电容',
    'thermal-duty':'间歇工作制',
    'thermal':'电机温度 电机发热 温度升高 温升模型',
    'commissioning':'启动故障 启动失败 无法起动 无法启动 启动不了 起不来',
    'hw-protection':'过流保护 欠压保护 保护时间',
    'encoder-resolver':'编码器计数 解码算法 电角度换算',
    'sample-pair':'双采样',
    'angle-delay':'角度延迟',
    'modulation-tradeoffs':'电压利用率 母线利用率 spwm dpwm',
    'foc':'foc park clarke 坐标变换 磁场定向控制 dq变换 abc到dq abc转dq 坐标系变换 dq坐标',
    'pi':'pi 积分饱和 抗积分饱和',
    'pid':'pid 微分滤波',
    'sensorless':'无感控制 无位置传感器 无感估算',
    'svpwm':'svpwm 空间矢量 驻留时间 零矢量 有效矢量',
    'weakening':'弱磁 弱磁控制 负直轴电流',
    'regeneration':'再生制动 回馈制动 能量回收',
    'timing':'采样时序 pwm时序 写入时刻',
    'spectrum':'傅里叶变换 谐波 频谱 频谱泄漏',
    'state':'状态机 故障锁存',
    'can':'can总线 can通信',
    'fixed-point':'q15 定点数',
    'selection':'电机选型'
  };
  const problems=[
    ['decel-bus','regeneration',/减速|降速|制动|刹车|停车/,/过压|回馈|电压升|母线/],
    ['speed-voltage-ceiling','weakening',/高速|高转速|转速高/,/没劲|无力|没力|带不动|掉速|掉扭矩|掉转矩|转矩下降|力矩不足/],
    ['encoder-rollover','encoder-resolver',/编码器|测速|转速|速度/,/过零|跨零|回绕|零位|回卷/,/尖峰|突变|跳|反向|不稳/],
    ['startup-handoff','sensorless',/起动|启动|切闭环/,/失败|掉速|跟不上/],
    ['enable-undervoltage','commissioning',/使能|预充/,/欠压|电压低|塌|掉压/],
    ['adc-window','current-sensing',/扇区/,/采样|电流/,/跳|异常|不准/],
    ['sense-flat-top','hw-current-chain',/采样|电流/,/削顶|平顶/],
    ['sense-zero','current-sensing',/零电流|没电流/,/读数|偏|漂|误差/],
    ['thermal-retrip','thermal-duty',/重复|越来越早|越快/,/热|温/],
    ['critical-speed-vibration','spectrum',/某段|特定|某个|某一/,/振动|共振|抖/],
    ['accel-current','hw-protection',/加速/,/过流/],
    ['can-command-not-applied','can',/can|报文/,/没生效|不动|无效/],
    ['low-speed-order','filter',/低速/,/抖|顿|爬行/],
    ['pwm-update-deadline','timing',/pwm/,/少更新|晚一拍|错过/]
  ];
  const generic=/这个|这部分|这里|这|它|那|该|再|的|有没有|还有|有|是否|是|呢|吗|什么|怎么|怎样|如何|能否|我|请问|请|要|想|能|给|一下|看|找|查|对应|相关|展示|部分|过程|讲|介绍|提供|进行|在哪里|在哪|哪里|代码|例程|示例|程序|源码|c99|c|python|实现|原理|动画|演示|公式|计算|算|验证|复测|分析|排查|工作台|工具|[，。？!?,.、\s]/g;
  const navOnly=q=>!q.replace(generic,'');
  const kinds=['principle','formula','demo','code','manual','faq','topic'];
  function intent(q){
    if(/手册|数据表|datasheet|芯片资料|芯片选型/.test(q))return 'manual';
    if(any(q,['代码','例程','示例程序','源码','c','c99','c语言','python','py','code','程序','编程'])||/\.(py|c)\b/.test(q))return 'code';
    if(/动画|演示|动图|交互|仿真/.test(q))return 'demo';
    if(/验证|复测|测量与复测|验收/.test(q))return 'faq';
    if(/公式|推导|怎么算|如何计算|计算方法|驻留时间|作用时间/.test(q))return 'formula';
    if(/排查|故障|怎么测|注意事项|异常|报错/.test(q))return 'faq';
    if(/原理|理论|定义/.test(q))return 'principle';
    return '';
  }
  // Only explicitly edited fields are included. No question, conversation or page URL.
  function issueDraft({topic,kind,subject,content,source}){
    if(!kinds.includes(kind)||!/^[a-z0-9-]+$/.test(topic))throw new Error('请检查专题和类别。');
    const title='[知识建议] '+subject.trim();
    const body=['专题：'+topic,'类别：'+kind,'','## 建议内容',content.trim(),'','## 参考依据',source.trim()||'暂无'].join('\n');
    return {title,body};
  }
  function issueUrl(draft,consent){
    if(consent!==true)return '';
    const url=new URL('https://github.com/SeuMscGzy/motor-toolbox/issues/new');
    url.searchParams.set('title',draft.title);
    url.searchParams.set('body',draft.body);
    return url.href;
  }
  const features=q=>{
    const words=new Set();
    for(const match of q.matchAll(/[a-z0-9]+|[\u3400-\u9fff]+/g)) {
      const s=match[0];
      if(/^\w/.test(s)) words.add(s);
      else for(const n of [2,3])for(let i=0;i+n<=s.length;i++)words.add(s.slice(i,i+n));
    }
    return words;
  };
  function create(data) {
    const {docs,vectors,routes,synonyms,limits}=data;
    const byType=t=>Object.keys(docs).filter(k=>k.startsWith(t+':'));
    const ids=byType('topic'), manual=byType('manual');
    const topics=ids.map(k=>docs[k]), bySlug=s=>docs['topic:'+s];
    const additions=byType('knowledge').map(id=>({
      id, title:norm(docs[id].title), text:norm(docs[id].summary+' '+docs[id].body)
    }));
    function findAddition(q){
      const cleaned=q.replace(/[？?。!！]+$/,'').trim();
      const exact=additions.find(a=>a.title===cleaned);
      if(exact)return exact.id;
      if(navOnly(q)||/工作台|导入|绘制|分析工具|复测|验收/.test(q))return '';
      const type=intent(q);
      const term=cleaned.replace(/^(?:请问|请介绍|介绍一下|我想了解|什么是|怎么理解|如何理解|为什么|请解释|有没有|请|关于|怎样|如何|怎么|想看|我想看)+/,'')
        .replace(/(?:的)?(?:动画|演示|公式|代码|手册|是什么|怎么回事|怎么做|吗|呢)$/,'').trim();
      let best='',score=0;
      for(const {id,title,text} of additions){
        if(type&&type!==docs[id].kind)continue;
        let value=0;
        if(title.length>=4&&has(cleaned,title))value=100+title.length;
        else if(term.length>=4&&has(title,term))value=60+term.length/title.length;
        else if(term.length>=6&&has(text,term))value=30;
        if(value>score){best=id;score=value;}
      }
      return best;
    }
    const keys=topics.map(t=>[t.slug,[...new Set([...t.keys,...(extras[t.slug]||'').split(' '),t.title])].filter(x=>x.length>1)]);
    function rank(question){
      const q=norm(question).slice(0,500);
      const words=features(q), score=new Map(topics.map(t=>[t.slug,0]));
      const add=(slug,w)=>{if(score.has(slug))score.set(slug,score.get(slug)+w)};
      const aliases=synonyms.filter(g=>any(q,g)).flat().map(norm);
      for(const token of words){
        const list=vectors[token];
        if(Array.isArray(list))for(const [slug,wt] of list) add(slug,wt);
      }
      for(const [slug,tags] of keys){
        let best=0;
        for(const tag of tags){
          const strength=0.34+Math.min(tag.length,8)*.13;
          if(has(q,tag))best=Math.max(best,strength);
          else if(aliases.includes(norm(tag)))best=Math.max(best,strength*.49);
        }
        add(slug,best);
      }
      for(const [g,ex,target] of routes)
        if(all(q,g)&&!any(q,ex)&&docs[target])add(docs[target].slug,.97);
      if(/转子/.test(q)&&/磁场|同步|转差/.test(q))add('machine-comparison',1);
      if(/^(电机|电动机|马达|电机原理|什么是电机)[?。]?$|(?:电机|马达).{0,5}(?:会转|转起来)/.test(q))add('machine-comparison',1);
      if(/(?:abc|αβ).{0,5}dq|dq.{0,5}(?:abc|αβ)/.test(q))add('foc',2);
      if(/svpwm/.test(q)&&/(?:spwm|利用率)/.test(q))add('modulation-tradeoffs',4);
      if(has(q,'svpwm')&&!/spwm|利用率/.test(q))add('svpwm',2);
      return topics.map(({slug,title})=>({slug,title,score:score.get(slug)})).sort((a,b)=>b.score-a.score);
    }
    function ask(question,previousSlug=''){
      const q=norm(question).slice(0,500);
      const make=(slug,answer,paths,matched=true)=>({slug,matched,answer,
        links:paths.filter(([id])=>!!docs[id]).map(([id,label])=>({label,url:docs[id].url,title:docs[id].title}))});
      const none=(answer='没有找到足够相关的站内内容。请补充电机类型、运行工况或希望了解的术语，例如“弱磁控制”或“死区内的电流方向”。')=>make('',answer,[],false);
      if(!q) return none();
      const extra=findAddition(q);
      if(extra){
        const entry=docs[extra];
        return make(entry.slug,entry.summary,[[extra,'已收录补充']]);
      }
      for(const [g,note,related] of limits)
        if(all(q,g))return make('',note,related.map(id=>[id,'相关基础']),false);
      for(const id of manual){
        const a=id.split(':')[1],part=q.replace(/[^a-z0-9]/g,'');
        if(part.includes(a.replace(/-/g,''))||(a==='stm32g431cb'&&/stm32g4/.test(q)))
          return make(docs[id].slug,docs[id].title+'。请从器件条目打开原厂资料，并核对具体型号与修订版本。',[[id,'原厂资料']]);
      }
      if(/(?:手册|数据表|datasheet|芯片资料|芯片选型)/.test(q)){
        const models=manual.filter(k=>docs[k].title).slice(0,1);
        if(models.length && /(?:[a-z]{2,}\d|芯片|原厂|^手册)/.test(q)){
          const part=docs[models[0]].url.split('#')[0];
          return {answer:'可按芯片型号或器件用途筛选，具体参数应核对相应型号的原厂手册。',slug:'',matched:true,
             links:[{url:part+'#manuals',title:'硬件手册',label:'具体实施'}]};
        }
      }
      const follow=!!bySlug(previousSlug)&&navOnly(q);
      const code=any(q,['代码','例程','示例程序','源码','c','c99','c语言','python','py','code','程序','编程'])||/\.(py|c)\b/.test(q);
      const anim=/动画|演示|动图|交互|仿真/.test(q);
      const verify=/验证|复测|测量与复测|验收/.test(q);
      const formula=/公式|推导|怎么算|如何计算|计算方法|驻留时间|作用时间/.test(q);
      const experiment=/工作台|工具|导入|画图|绘制|怎么看|在哪|绘图|测得|分析|怎么看|查|看.*超调/.test(q);
      if(!code&&!anim&&!verify&&!formula){
        if(!/原理|理论|推导|定义/.test(q)){
          let id='';
          if(/三相电流|负序|正序|三相不平衡/.test(q)&&/负序|正序|不平衡|分析|检查/.test(q))id='phase-current';
          else if(/阶次|随转速变化|变速.{0,6}振动/.test(q)&&experiment)id='order-spectrum';
          else if(/超调|上升时间|调节时间|阶跃/.test(q)&&experiment)id='step-response';
          else if(/频谱|频率|谐波|fft|傅里叶|开关纹波/.test(q)&&experiment)id='record-spectrum';
          else if(/波形|csv|示波器/.test(q)&&experiment)id='index';
          if(id){const k='tool:analysis-'+id;return make(docs[k].slug,docs[k].summary,[[k,'分析工具']])}
        }
        for(const [id,slug,...patterns] of problems){
          if(patterns.every(re=>re.test(q))){
            const k='faq:qa-'+id;
            return make(slug,docs[k].summary,[[k,'现象与排查'],['section:'+slug+':steps','相关原理']]);
          }
        }
      }
      if(!follow&&/^(?:分析工具|工具|工作台|波形|画图|示波器|波形绘制)$/.test(q))
        return make('signal-workflow',docs['tool:analysis-index'].summary,[['tool:analysis-index','分析工具']]);
      const first=rank(q)[0];
      if(!follow&&(first.score<.21 || navOnly(q))) return none();
      const slug=follow?previousSlug:first.slug;
      const t=bySlug(slug), summary=t.summary;
      const section=(name,label)=>['section:'+slug+':'+name,label];
      const start=section('steps','原理讲解'),demo=section('lesson-demo','动画演示');
      if(code){
        const id='code:'+slug;
        return docs[id]?make(slug,'本例提供 C 和 Python 两种实现，可对照输入、计算过程和输出结果。',[[id,'代码范例'],start]):
          make(slug,'当前专题没有单独的配套代码。可先查看原理与动画中的计算条件。',[start,demo]);
      }
      if(anim)return make(slug,summary,[demo,start]);
      if(verify)return make(slug,summary,[['verify:'+slug,'测量与复测'],start]);
      if(formula)return make(slug,summary,[section('formulas','公式与符号'),demo]);
      if(/排查|故障|怎么测|注意事项/.test(q))return make(slug,summary,[['verify:'+slug,'测量与复测'],start]);
      return make(slug,summary,[start,demo]);
    }
    function suggest(turn){
      const q=norm(turn.question);
      const best=rank(q)[0];
      const slug=bySlug(turn.slug)?turn.slug:(!navOnly(q)&&best?.score>=.55?best.slug:'unassigned');
      const hints={'现象与排查':'faq','测量与复测':'faq','分析工具':'faq','原厂资料':'manual','代码范例':'code','动画演示':'demo','公式与符号':'formula'};
      const first=turn.links?.[0];
      const hit=additions.find(a=>docs[a.id].url===first?.url);
      const kind=(hit&&docs[hit.id].kind)||hints[first?.label]||intent(q)||(slug==='unassigned'?'topic':'principle');
      return {topic:slug,kind};
    }
    return {ask,rank,suggest,title:slug=>bySlug(slug)?.title||''};
  }
  global.MotorSearch={create,issueDraft,issueUrl};
  if(typeof module!=='undefined')module.exports=global.MotorSearch;
})(typeof window==='undefined'?globalThis:window);
