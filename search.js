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
  const generic=/这篇|原文|本篇|专题|这个|这部分|这里|这|它|那|该|再|的|有没有|还有|有|是否|是|呢|吗|什么|怎么|怎样|如何|能否|我|请问|请|要|想|能|给|一下|看|找|查|对应|相关|展示|部分|过程|讲|介绍|提供|进行|在哪里|在哪|哪里|代码|例程|示例|程序|源码|c99|c|python|实现|原理|动画|演示|公式|计算|算|验证|复测|分析|排查|工作台|工具|[，。？!?,.、\s]/g;
  const navOnly=q=>!q.replace(generic,'');
  const kinds=['principle','formula','demo','code','manual','faq','topic'];
  function intent(q){
    if(/手册|数据表|datasheet|芯片资料|芯片选型/.test(q))return 'manual';
    if(any(q,['代码','例程','示例程序','范例','源码','c','c99','c语言','python','python3','py','code','程序','编程'])||/\.(py|c)\b/.test(q))return 'code';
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
  // All answers remain local, and point at named sections in the released site.
  const compact=s=>norm(s).replace(/[\s「」《》“”"'()、，,。!！?？:：·]/g,'');
  const cleanQuery=s=>compact(s)
    .replace(/^(?:请问|可以|能否|请|麻烦|帮我|想了解|我想知道|我想了解|我想看|能不能|说一说|说说|讲一讲|讲解|讲讲|详细|解释|说明|介绍|一下|有关|关于|什么是|如何理解|怎么理解|为什么)+/,'')
    .replace(/(?:的含义|是什么意思|什么意思|是怎么回事|怎么回事|如何理解|怎么理解|是怎么实现的|在哪里|在哪一节|在哪|怎么做|是什么原因|是什么|呢|吗|吧)+$/,'');
  const sectionId=(slug,n)=>'section:'+slug+':'+(Number.isInteger(n)?'principle-'+n:n);
  const topicSlug=k=>k.startsWith('knowledge:')&&k.slice(10);
  const frameText=s=>compact(s).replace(/([dq])轴/g,'$1').replace(/[−﹣]/g,'-').replace(/(?:微秒|us|μs)/g,'μs')
    .replace(/毫秒/g,'ms').replace(/赫兹/g,'hz').replace(/度(?!数|过|差)/g,'°')
    .replace(/百分之(\d+)/g,'$1%').replace(/毫安/g,'ma').replace(/安培/g,'a')
    .replace(/伏特/g,'v').replace(/转每分钟|转\/分/g,'rpm');
  // Avoid accidental matches such as 0.5 ms in 10.5 ms, or 7.2° in −7.2°.
  const numbers=s=>[...frameText(s).matchAll(/[+-]?\d+(?:\.\d+)?(?:rad\/s|ksa\/s|rpm|μs|ms|khz|hz|°|%|ma|nf|v|a|s|w|点|周期)/g)]
    .map(m=>m[0].replace(/^[+-]?\d+(?:\.\d+)?/,n=>String(Number(n))));
  function matchFrame(frames,q){
    if(!frames?.length)return -1;
    const text=frameText(q);
    const explicit=text.match(/第(\d+)(?:个)?(?:工况|帧|预设)/);
    if(explicit)return +explicit[1]>0&&+explicit[1]<=frames.length?+explicit[1]-1:-1;
    const exact=frames.findIndex(f=>{
      const label=frameText(f.label);
      const start=text.indexOf(label);
      return (label.length>=3||/\d/.test(label))&&start>=0&&
        (!/^\d/.test(label)||!start||!/[+\d\-\.]/.test(text[start-1]));
    });
    if(exact!==-1)return exact;
    const values=numbers(q);
    if(!values.length)return -1;
    const candidates=frames.map((f,i)=>({i,keys:numbers(f.label)}))
      .filter(f=>values.every(n=>f.keys.includes(n)));
    if(candidates.length===1)return candidates[0].i;
    // A partial specification can match several presets. Prefer the most
    // typical example and always include its full label in the answer.
    if(candidates.length && candidates.every(c=>c.keys.length>values.length)){
      return candidates.find(c=>text.includes('发电')&&frames[c.i].label.includes('发电'))?.i??candidates[0].i;
    }
    return -1;
  }
  const headingAliases=[
    ['deadtime',8,/补偿|修正|过零/],
    ['deadtime',9,/最小脉宽|窄脉冲/],
    ['deadtime',5,/六次|六倍|电压失真|不对称/],
    ['deadtime',4,/负向|反向|正向|正负|负电流|正电流|电流.*(?:反|正|负|怎么走|从哪)|续流|二极管|钳位/],
    ['current-loop',4,/离散化|离散积分|积分.*(?:步长|周期)/],
    ['current-loop',6,/抗饱和|抗积分饱和/],
    ['current-loop',7,/振荡|跟不上|响应慢/],
    ['current-loop',3,/整定|怎么调|怎么选|比例|积分增益|积分系数|kp|ki|k_p|k_i|参数|带宽/],
    ['pi',3,/回算|抗积分饱和/],
    ['weakening',2,/为什么|负.*(?:轴|电流)|反电动势|负id|id.*负/],
    ['weakening',4,/怎么选|怎么给|给多少|最优/],
    ['machine-comparison',4,/转差|异步.*为什|为什么.*异步|感应.*负载/],
    ['current-sensing',4,/单电阻|单分流|采样窗/],
    ['spectrum',2,/汉宁|hann|加窗/],
    ['spectrum',4,/频点间隔|分辨率/],
    ['foc',2,/clarke|克拉克/],
    ['foc',3,/park|帕克/],
    ['foc',4,/角度误差|角度偏差/],
    ['svpwm',3,/过调制|调制饱和|线性区/],
    ['svpwm',4,/比较值/]
  ];
  const continuations={
    'deadtime':/换向|正向|反向|正负|负电流|正电流|(?:正|负)的?呢|过零|电流.*(?:反|正|负|从哪|怎么走)|续流|二极管|钳位|六次|六倍|窄脉冲|最小脉宽|上下管|上管|下管|补偿/,
    'current-loop':/比例|积分|kp|ki|k_p|k_i|带宽|整定|参数|怎么调|电压限幅|饱和|跟不上|振荡/,
    'weakening':/负.*(?:轴|电流)|反电动势|退磁|id|iq|d轴|q轴|调速范围|电流余量|电压余量/,
    'foc':/正变换|逆变换|克拉克|帕克|clarke|park|角度偏差|角度误差|转子角|坐标轴/,
    'svpwm':/零矢量|有效矢量|扇区|作用时间|驻留时间|比较值|零序|过调制/,
    'machine-comparison':/负载|转差|同步转速|转子.*跟上/,
    'spectrum':/加窗|窗函数|频点|分辨率|谱峰|泄漏/,
    'pi':/限幅|回算|抗饱和|积分饱和/,
    'current-sensing':/采样窗|单电阻|单分流/,
    'sensorless':/低速|零速|反电动势/
  };
  const focusedAnswer={
    'current-loop:3':'在忽略轴间耦合和延迟的单轴 RL 模型中，按目标角频率 ωc 取 Kp = Lωc、Ki = Rωc。这里 ωc = 2πfc，fc 的单位是 Hz。若实现采用离散积分，还要核对积分系数是否已乘采样周期。',
    'deadtime:4':'以电流从桥臂流向绕组为正。死区内两管都关断，正电流经下管反并联二极管续流，中点靠近负母线。负电流则从绕组经上管反并联二极管流回正母线，中点靠近正母线。',
    'deadtime:8':'正、负相电流让死区内的桥臂中点分别钳在低侧和高侧，造成方向相反的平均电压误差。补偿按电流方向修正电压指令，过零附近还要核对极性判断。补偿不能替代门极互锁。',
    'svpwm:3':'理想两电平逆变器中，最大相电压指令与最小相电压指令之差不能超过直流母线电压。超过时，单靠调整共同偏置已无法同时满足三相占空比约束。'
  };
  // Literal groups are built once from the reviewed workbench vocabulary.
  // A CSV with two *runs* is different from two channels of one recording.
  function captureTarget(question,config){
    if(!config)return '';
    const text=question.normalize('NFKC').toLowerCase().replace(/[\s·_\-／/()、。.!?,，！？:：]/g,'');
    const hits=words=>words.some(s=>text.includes(s));
    if(hits(config.skip)||!config.request.some(groups=>groups.every(hits)))return '';
    return config.rules.find(([, ...groups])=>groups.every(hits))?.[0] || 'plans';
  }
  function chooseDesk(text,config,targets){
    if(!config)return null;
    const query=text.normalize('NFKC').toLowerCase().replace(/[\s·_\-／/()、。.!?,，！？:：]/g,'');
    const hits=words=>words.some(word=>query.includes(word));
    if(hits(config.skip))return null;
    for(const [rank,...groups] of config.rules){
      if(groups.every(hits))return targets.get(rank);
    }
    if(!config.request.some(groups=>groups.every(hits)))return null;
    for(const [rank,desk] of targets)if(hits(desk.words))return desk;
    if(/csv|tsv|录波|日志|导入|记录|通道配置|采集的数据|导进来|导进去|传进来|传上去|放进来|放进去|拖进来|上传数据|采样数据|波形文件|上传文件|打开文件|加载文件|读入文件|读取文件|运行数据|实测数据|示波器数据|调试数据|数据表|选择分析工具|调试工具入口/.test(query))
      return {intake:true};
    return null;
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
  function create(data) {
    const phraseFor=engineeringLookup(data.engineering);
    const {docs,vectors,routes,synonyms,limits}=data;
    const byType=t=>Object.keys(docs).filter(k=>k.startsWith(t+':'));
    const ids=byType('topic'), manual=byType('manual');
    const examples=byType('code');
    function codeFor(q){
      const subject=compact(q);
      let choice='', best=0;
      for(const id of examples){
        const row=docs[id];
        const title=compact(row.title.split(' · ').pop());
        let score=title && subject.includes(title)?800:0;
        for(const term of row.codeTerms||[]){
          if(!has(q,term)&&!has(subject,term))continue;
          score=Math.max(score,/\.(c|py)$/.test(term)?1000:term.length);
        }
        if(score>best){choice=id;best=score}
      }
      return choice;
    }
    const desks=byType('tool').filter(k=>docs[k].deskTerms)
      .sort((a,b)=>docs[a].deskTerms[0]-docs[b].deskTerms[0]);
    const intakeKey='tool:diagnose-records',deskMatch=docs[intakeKey]?.deskMatch;
    const deskTargets=new Map(desks.map(key=>{
      const [rank,...words]=docs[key].deskTerms;
      return [rank,{key,words}];
    }));
    const linkedWork=new Map(Object.entries(docs).filter(([k,row])=>row.deskId||row.caseId||row.deskTerms)
        .map(([k,row])=>[row.url,k]));
    const faults=byType('faq').filter(k=>docs[k].relatedTopic && docs[k].clues?.length>=2);
    function faultFor(q){
      const text=q.replace(/[\s，,。？！?!、]/g,'').replaceAll('启动','起动')
        .replace(/正反向电流(?=响应|阶跃|升降)/g,'正负电流')
        .replace(/是什么(?:原因|引起|导致|情况|问题|故障)|怎么回事|为什么|请问|请帮我|如何排查|怎样排查|怎么排查|怎么处理|怎么办|总是|老是|怎么会|怎么就|偶尔/g,'');
      let best='',score=0;
      for(const key of faults){
        const {clues,keys}=docs[key];
        // The stand-alone index also works without the desktop navigation script.
        const hits=clues.map(group=>group.reduce((n,s)=>text.includes(s)?Math.max(n,s.length):n,0));
        const words=keys.map(norm);
        const specificity=words.reduce((n,t)=>t.length>=3&&t.length<18&&text.includes(t)?Math.max(n,t.length):n,0);
        const scoreHere=global.motorFieldScore?global.motorFieldScore(text,clues,words):
          (hits.every(Boolean)?80+hits.reduce((a,b)=>a+b,0)*3+specificity:0);
        if(scoreHere>score){best=key;score=scoreHere;}
      }
      return best;
    }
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
    const readings=new Map(byType('section').filter(id=>docs[id].reading).map(id=>[compact(docs[id].title),id]));
    const headings=byType('section').filter(k=>/:principle-\d+$/.test(k));
    const methods=new Map();
    for(const id of byType('section').filter(k=>docs[k].method||/:(measurement|loop-bandwidth|load-disturbance)$/.test(k))){
      const m=docs[id];
      for(const term of [m.title,...(m.keys||[])])methods.set(compact(term),id);
    }
    const methodKeys=[...methods.keys()].filter(k=>k.length>=4).sort((a,b)=>b.length-a.length);
    const harmonicIntro=sectionId('spectrum','harmonic-origins'),harmonicLab=sectionId('spectrum','harmonic-lab');
    const harmonicTerms=(docs[harmonicIntro]?.keys||[]).map(compact);
    const sensorIntro=sectionId('hw-current-chain','sensor-principles'),sensorLab=sectionId('hw-current-chain','sensor-lab');
    const sensorResponse=sectionId('hw-current-chain','sensor-response');
    const responseTerms=(docs[sensorResponse]?.keys||[]).map(compact);
    const sensorTerms=(docs[sensorIntro]?.keys||[]).map(compact);
    const pwmIntro=sectionId('current-sensing','pwm-sampling'),pwmMap=sectionId('current-sensing','sampling-map');
    const pwmTerms=(docs[pwmIntro]?.keys||[]).map(compact);
    const headingIndex=new Map(),sectionTerms=new Map(),freq=new Map();
    for(const id of headings){
      const title=compact(docs[id].title);
      headingIndex.set(title,id);
      const terms=features(title);
      for(const term of terms)freq.set(term,(freq.get(term)||0)+1);
      sectionTerms.set(id,{title,terms});
    }
    const fullTitles=new Map(ids.map(id=>[compact(docs[id].title),docs[id].slug]));
    const inlineFor=new Map(),insetsByUrl=new Map();
    for(const id of byType('section')){
      const parent=docs[id].methodId;
      if(!docs[id].inlineMotion||!docs[parent])continue;
      inlineFor.set(parent,id);
      insetsByUrl.set(docs[id].url,parent);insetsByUrl.set(docs[parent].url,parent);
    }
    // 转速恢复图同时解释负载突变和速度环整定。
    const loadSection='section:pi:load-disturbance',speedFigure='section:pi:speed-balance';
    if(docs[loadSection]&&docs[speedFigure]?.inlineMotion){
      inlineFor.set(loadSection,speedFigure);
      insetsByUrl.set(docs[loadSection].url,loadSection);
    }
    const motionTitles=new Map(),motionTerms=new Map();
    for(const id of byType('section')){
      (docs[id].motionTerms||docs[id].inlineMotion)?.forEach((text,i)=>(i?motionTerms:motionTitles).set(compact(text),id));
    }
    function motionFor(text){
      const name=text.replace(/^(?:请问|请|给我|帮我|我想|能否|可以|找一下|看一下|看看|查看|打开|播放一下|播放|看)+/,'')
        .replace(/(?:可以吗|哪里看|在哪里|在哪|呢|吗|吧)$/,'');
      if(motionTitles.has(name))return motionTitles.get(name);
      const key=name.replace(/(?:的)?(?:动画演示|互动演示|交互动画|动态演示|动画|演示|动图|仿真|图)$/,'');
      const topic=key.replace(/^(?:动画演示|演示一下|演示|播放一下|播放)/,'');
      if(topic!==name||/播放|演示/.test(text))return motionTitles.get(topic)||motionTerms.get(topic);
    }
    const drawings=new Map();
    for(const id of byType('section').filter(key=>/:(?:drawing|diagram)-/.test(key))){
      for(const word of docs[id].keys)drawings.set(compact(word).replaceAll('的',''),id);
    }
    function drawingFor(text,previousSlug){
      const suffix=/(?:示意图|原理图|结构图|电路图|接线图|时序图|流程图|框图|插图|配图|图示|图解|图)$/;
      let request=text.replace(/(?:吗|呢|在哪|在哪里|在哪儿|看看|吧|是什么样的)$/,'');
      if(!suffix.test(request))return;
      // Query the full title first. A leading 有 or 一个 can be part of the noun.
      const prefix=/^(?:那|这个|这篇|这张|请问|请|能不能|能否|可以|我想|想|帮我|给我|有没有|有|打开|调出|查看|找一下|找找|看一下|看看|看下|看|画出|画个|绘制|显示一下|画一下|画|展示|显示|来|一张|一幅|一个|个|张|幅|对应的|相关的|它的|的)/;
      while(request){
        const short=request.replace(/图$/,'').replaceAll('的','');
        if(drawings.has(short))return drawings.get(short);
        const subject=request.replace(suffix,'').replaceAll('的','');
        if(!subject){
          const id=sectionId(previousSlug,'drawing-'+previousSlug);
          if(docs[id])return id;
          return;
        }
        if(drawings.has(subject))return drawings.get(subject);
        const next=request.replace(prefix,'');
        if(next===request)return;
        request=next;
      }
    }
    const caseTitles=new Map(faults.map(id=>[compact(docs[id].title),id]));
    const publishedTopics=new Map(additions.filter(a=>docs[a.id].kind==='topic').map(a=>[topicSlug(a.id),a.id]));
    const chipModel=k=>k.substring(7).replace(/-/g,'');
    // A processor can have several documents. Resolve the complete device
    // string first, then the requested type of document or peripheral.
    const chips=new Map(manual.map(k=>[chipModel(k),k]));
    const manualsFor=new Map();
    for(const k of manual){
      for(const name of docs[k].manualTerms?.models||[chipModel(k)]){
        const ids=manualsFor.get(name)||[];
        ids.push(k);
        manualsFor.set(name,ids);
      }
    }
    const knownPrefixes=new Set([...manualsFor.keys()].map(k=>k.match(/^[a-z]+/)?.[0]).filter(Boolean));
    function getModels(q){
      const text=q.replace(/\b(stm|amc|ina|drv|tms|tle|tmcs|tmp|iso|mcp|ad|ucc|ldc|heds|as|rm|sprui|spruj|sprz|acs|maxon)\s+(?=\d)/g,'$1');
      const found=[...text.matchAll(/\b([a-z]{2,9}|f(?=28\d{2}))-?\d[a-z0-9]*(?:-[a-z0-9]+)*\b/g)]
        .filter(m=>knownPrefixes.has(m[1]) || (/手册|数据表|芯片|datasheet/.test(q)&&/\d{2,}/.test(m[0])))
        .map(m=>m[0].replace(/-/g,''));
      if(!found.length && /\b734439\b/.test(text))found.push('734439');
      return [...new Set(found)];
    }
    function resolveManual(part,q){
      const keys=manualsFor.get(part)||[];
      const compactName=q.replace(/\s/g,'');
      return keys.reduce((best,k)=>{
        const terms=docs[k].manualTerms;
        if(!terms)return best||{id:k,score:1};
        const matched=terms.terms.filter(t=>compactName.includes(t));
        const score=terms.order + (matched.length? 50+Math.max(...matched.map(t=>t.length)):0);
        return !best||score>best.score?{id:k,score}:best;
      },null)?.id;
    }
    const equationIndex=new Map();
    for(const id of byType('section')){
      const row=docs[id];
      for(const f of row.equations||[])equationIndex.set(compact(f.title),{...f,slug:row.slug});
    }
    const exactManuals=new Map();
    for(const {id,title} of additions){
      if(docs[id].kind==='manual')for(const code of getModels(title+' 手册'))exactManuals.set(code,id);
    }
    function relevantSection(q,slug){
      const term=cleanQuery(q);
      if(term.length<3 || navOnly(q))return '';
      const target=headingAliases.find(([name,,re])=>name===slug&&re.test(term));
      if(target)return sectionId(slug,target[1]);
      const bag=features(term);
      let best=0,key='';
      for(const [id,{title,terms}] of sectionTerms){
        if(docs[id].slug!==slug)continue;
        if(title.length>=4&&term.includes(title))return id;
        let hit=0,total=0;
        for(const token of bag){
          const w=Math.log(1+headings.length/((freq.get(token)||0)+1));
          total+=w;
          if(terms.has(token))hit+=w;
        }
        const score=hit/Math.max(1,total);
        if(score>=.6 && score>best && hit>7){best=score;key=id;}
      }
      return key;
    }
    // An explicit new subject always takes precedence over a continuation hint.
    function keepsTopic(q,prev,turn){
      if(!bySlug(prev))return false;
      if(navOnly(q))return true;
      const term=compact(q);
      if(Object.entries(extras).some(([s,tags])=>s!==prev&&any(q,tags.split(' ')) &&
         !(prev==='current-loop'&&s==='pi') && !(prev==='svpwm'&&s==='modulation-tradeoffs'&&/过调制/.test(q))))return false;
      if(continuations[prev]?.test(term))return true;
      if(matchFrame(docs[sectionId(prev,'lesson-demo')]?.frames,term)>=0)return true;
      if(turn?.slug===prev&&/^(那|然后|接着|这个|这种|如果|换成|再|它|应该)?(怎么补偿|怎么调|为什么|什么原因|怎么看|什么意思|怎么处理|怎么判断|怎么选|有例子|举个例子|再详细点|多大|怎么算|怎么验证|看波形)(呢|吗)?$/.test(term))return true;
      return false;
    }
    // Match text selected in the reader only within its originating article.
    // Unlike ordinary queries, an excerpt can contain unrelated chip identifiers,
    // units, commands and other topic names, none of which should change context.
    const rowsByTopic=new Map();
    for(const id of byType('section')){
      const slug=docs[id].slug;
      if(!rowsByTopic.has(slug))rowsByTopic.set(slug,[]);
      rowsByTopic.get(slug).push(id);
    }
    function explainSelection(q,slug){
      const selection=q.match(/^请解释(这段话|这个公式的物理意义)\s*:\s*(.+)$/);
      if(!selection)return null;
      const text=compact(selection[2]),article=bySlug(slug);
      const note=docs[publishedTopics.get(slug)];
      const source=article||note;
      const noMatch=()=>({slug:source?slug:'',matched:false,
        answer:'当前页面的选文与知识库版本可能不同。请打开原文核对，或选择一段完整的说明重新提问。',
        links:source?[{label:'查看原文',url:source.url,title:source.title}]:[]});
      if(!text||!source)return noMatch();
      if(note){
        if(!compact(note.title+note.summary+note.body).includes(text))return noMatch();
        return {slug,matched:true,answer:note.summary,
          links:[{label:'已收录补充',url:note.url,title:note.title}]};
      }
      const demo=docs[sectionId(slug,'lesson-demo')];
      const extra=demo?[{label:'动画演示',url:demo.url,title:demo.title}]:[];
      const formulaPage=docs[sectionId(slug,'formulas')];
      const equations=formulaPage?.equations||[];
      const matches=equations.map((f,index)=>({f,index,term:compact(f.title),math:compact(f.alt)}));
      const byFormula=selection[1].startsWith('这个公式');
      const equation=matches.find(({term,math})=>text===term+math||text===math) ||
        matches.find(({term,f})=>text===term||(!byFormula&&text.length>=8&&compact(f.meaning).includes(text))) ||
        (byFormula&&matches.filter(({term})=>text.startsWith(term)).sort((a,b)=>b.term.length-a.term.length)[0]);
      if(equation){
        const {f,index}=equation;
        const url=f.anchor!=='formulas'?formulaPage.url.replace('#formulas','#'+f.anchor):
          formulaPage.url.replace('#formulas','?equation='+index+'#formulas');
        return {slug,matched:true,answer:f.meaning,
          links:[{label:'原文公式',url,title:f.title},...extra]};
      }
      if(byFormula)return noMatch();
      for(const a of additions){
        const e=docs[a.id];
        if(e.slug===slug&&compact(e.title+e.summary+e.body).includes(text)){
          return {slug,matched:true,answer:e.summary,
            links:[{label:'已收录补充',url:e.url,title:e.title}]};
        }
      }
      let best=null,weight=0;
      for(const id of rowsByTopic.get(slug)||[]){
        const row=docs[id];
        const parts=[row.summary,...(row.passages||[])].filter(Boolean);
        const body=compact([row.title,...parts].join(''));
        const score=compact(row.title)===text?5:body.includes(text)?3:
          (text.length>=12&&(body.includes(text.slice(0,12))||body.includes(text.slice(-12))))?1:0;
        if(score>weight){best={row,id,parts};weight=score;}
      }
      if(!best)return noMatch();
      const {id,row,parts}=best;
      const focus=focusedAnswer[slug+':'+id.split(':principle-')[1]];
      const block=parts.find(s=>compact(s).includes(text));
      const sentences=(block||'').split(/(?<=[。！？])/);
      const at=sentences.findIndex(s=>compact(s).includes(text));
      const neighbor=sentences[at+1]||sentences[at-1];
      const context=focus||(at>=0&&neighbor&&neighbor.length>15?neighbor:'')||
        (row.summary&&!text.includes(compact(row.summary))?row.summary:article.summary);
      const links=[{label:'返回原文',title:row.title,url:row.url}];
      if(row.url!==demo?.url)links.push(...extra);
      return {slug,matched:true,answer:context,links};
    }
    function lookup(question,previousSlug='',previousTurn=null){
      const q=norm(question).slice(0,500);
      const make=(slug,answer,paths,matched=true)=>({slug,matched,answer,
        links:paths.filter(([id])=>!!docs[id]).map(([id,label,frame])=>{
          const doc=docs[id],preset=doc.frames?.[frame];
          return {label,url:preset?doc.url.replace('#lesson-demo','?frame='+frame+'#lesson-demo'):doc.url,
            title:preset?doc.title+' · '+preset.label:doc.title};
        })});
      const none=(answer='没有找到足够相关的站内内容。请补充电机类型、运行工况或希望了解的术语，例如“弱磁控制”或“死区内的电流方向”。')=>make('',answer,[],false);
      const detail=(id,also=[])=>{
        const {slug,summary}=docs[id];
        const n=id.split(':principle-')[1];
        return make(slug,focusedAnswer[slug+':'+n]||summary||bySlug(slug).summary,
          [[id,'原理小节'],...also,[sectionId(slug,'lesson-demo'),'动画演示']]);
      };
      const addition=(id,msg)=>{
        const entry=docs[id];
        return make(entry.kind==='topic'?topicSlug(id):entry.slug,msg||entry.summary,[[id,'已收录补充']]);
      };
      if(!q) return none();
      const selected=explainSelection(q,previousSlug);
      if(selected)return selected;
      const terse=compact(q),cleaned=cleanQuery(q);
      // A complete title takes precedence over accidental symptom words in it.
      const drawing=drawingFor(terse,previousSlug);
      if(drawing){
        const {slug,summary}=docs[drawing];
        return make(slug,summary,[[drawing,'原理图解'],[sectionId(slug,'lesson-demo'),'动画演示']]);
      }
      const methodReply=id=>{
        const fig=inlineFor.get(id),paths=[[id,fig?'原理讲解':'测算与核对']];
        if(fig)paths.push([fig,'动画演示']);
        return make(docs[id].slug,docs[id].summary,paths);
      };
      const priorMethod=insetsByUrl.get(previousTurn?.links?.[0]?.url);
      if(priorMethod&&docs[priorMethod].slug===previousSlug){
        const follow=terse.match(/^(?:那|这个|它的|对应的|我想|给我|请|再|打开|看一下|看看|看|播放一下|播放)*(动画|动图|演示|原理|正文|推导|原文|说明)(?:呢|啊|吗)?$/);
        if(follow){
          if(!['动画','动图','演示'].includes(follow[1]))return methodReply(priorMethod);
          const fig=inlineFor.get(priorMethod);
          return make(previousSlug,docs[fig].summary,[[fig,'动画演示'],[priorMethod,'原理讲解']]);
        }
      }
      const motion=motionFor(terse);
      if(motion){
        const {slug,watch,summary}=docs[motion];
        return make(slug,watch||summary,[[motion,'动画演示'],[docs[motion].methodId||sectionId(slug,'steps'),'原理讲解']]);
      }
      const exactCase=caseTitles.get(terse)||caseTitles.get(cleaned);
      if(exactCase){
        const row=docs[exactCase], topic=row.relatedTopic;
        return make(topic,row.summary,[[exactCase,'现象与排查'],[sectionId(topic,'field-case'),'工况分析']]);
      }
      const titled=fullTitles.get(terse);
      if(titled)return make(titled,bySlug(titled).summary,
        [[sectionId(titled,'steps'),'原理小节'],[sectionId(titled,'lesson-demo'),'动画演示']]);
      const name=cleaned.replace(/^(?:公式|请看公式|推导一下公式|演示公式)/,'').replace(/(?:的物理意义|的公式|公式)$/,'');
      const namedEquation=equationIndex.get(name)||equationIndex.get(terse);
      if(namedEquation&&(!headingIndex.has(cleaned)||cleaned!==name)){
        return explainSelection('请解释这个公式的物理意义:'+compact(namedEquation.title),namedEquation.slug);
      }
      const heading=headingIndex.get(terse)||headingIndex.get(cleaned);
      if(heading)return detail(heading);
      const reading=readings.get(terse)||readings.get(cleaned);
      if(reading)return make(docs[reading].slug,docs[reading].summary,[[reading,'正文小节']]);
      if(methods.has(terse)){
        const id=methods.get(terse);
        return methodReply(id);
      }
      const exact=additions.find(a=>compact(a.title)===terse||compact(a.title)===cleaned);
      if(exact)return addition(exact.id);
      const term=phraseFor(q);
      if(term){
        const [,targets,brief]=term;
        const [key,next]=targets,doc=docs[key];
        const slug=doc.relatedTopic||doc.slug;
        const path=id=>{
          const dst=docs[id];
          if(id.startsWith('topic:'))return [sectionId(dst.slug,'steps'),'原理讲解'];
          if(id.startsWith('faq:'))return [id,'故障排查'];
          if(id.startsWith('tool:'))return [id,'分析工具'];
          if(id.startsWith('manual:'))return [id,'原厂资料'];
          if(id.startsWith('code:'))return [id,'代码范例'];
          if(dst.inlineMotion||dst.frames||/:(sampling-map|sensor-lab|harmonic-lab)$/.test(id))return [id,'动画演示'];
          if(dst.method||id.endsWith(':measurement'))return [id,'测算与核对'];
          return [id,'原理小节'];
        };
        const second=next||inlineFor.get(key)||(key.startsWith('topic:')?sectionId(slug,'lesson-demo'):null);
        return make(slug,brief||doc.summary||doc.watch||bySlug(slug)?.summary,
          [path(key),...(second?[path(second)]:[])]);
      }
      const currentTopic=publishedTopics.get(previousSlug);
      if(currentTopic){
        const article=docs[currentTopic];
        if(!article.slug && (navOnly(q)||/^(那|这个|它|再)/.test(q))){
          if(intent(q)&&intent(q)!=='principle')return make(previousSlug,'这篇补充专题还没有对应的配套资源，可先核对正文。',[[currentTopic,'已收录补充']],false);
          return addition(currentTopic);
        }
        if(navOnly(q)&&(!intent(q)||intent(q)==='principle'))return addition(currentTopic);
        previousSlug=article.slug;
      }
      const models=getModels(q);
      if(models.length){
        if(models.length===1&&exactManuals.has(models[0])&&!chips.has(models[0]))
          return addition(exactManuals.get(models[0]));
        const known=[...new Set(models.map(m=>resolveManual(m,q)).filter(Boolean))];
        const missing=models.filter(m=>!manualsFor.has(m));
        if(missing.length===1&&missing[0]==='stm32g4'&&!known.length&&chips.has('stm32g431cb')){
          const id=chips.get('stm32g431cb');
          return make('','当前收录的 STM32G4 系列样例为 STM32G431CB。请先核对完整型号，不同型号的外设与引脚可能有差异。',[[id,'系列示例']],false);
        }
        if(missing.length){
          const part=missing.map(m=>m.toUpperCase()).join('、');
          const answer='未收录 '+part+' 的专用资料。请按完整器件型号查询原厂资料，不要套用同系列其他型号的参数。';
          return {slug:'',matched:false,answer,links:[{url:'guide/implement.html#manuals',title:'已有器件与手册目录',label:'具体实施'}]};
        }
        const answer=known.length===1 ? docs[known[0]].summary : known.map(k=>docs[k].title).join('。')+'。';
        return make('',(answer||docs[known[0]].title)+' 打开原厂资料后，请核对型号和文档版本。',known.map(k=>[k,'原厂资料']));
      }
      const extra=findAddition(q);
      if(extra)return addition(extra);
      for(const [g,note,related] of limits)
        if(all(q,g))return make('',note,related.map(id=>[id,'相关基础']),false);
      if(/(?:手册|数据表|datasheet|芯片资料|芯片选型)/.test(q)){
        const hall=chips.get('tmcs1100');
        if(hall&&/霍尔电流|电流传感器/.test(terse)){
          const shunt=chips.get('ina240');
          if(shunt&&!/霍尔/.test(terse))return make('','可对照霍尔电流传感器与分流电流检测放大器的手册。',[[hall,'霍尔传感器'],[shunt,'分流检测放大器']]);
          return make('',docs[hall].title+'。请核对型号、量程和隔离规格。',[[hall,'原厂资料']]);
        }
        const models=manual.filter(k=>docs[k].title).slice(0,1);
        if(models.length && /(?:[a-z]{2,}\d|芯片|原厂|^手册)/.test(q)){
          const part=docs[models[0]].url.split('#')[0];
          return {answer:'可按芯片型号或器件用途筛选，具体参数应核对相应型号的原厂手册。',slug:'',matched:true,
             links:[{url:part+'#manuals',title:'硬件手册',label:'具体实施'}]};
        }
      }
      const follow = keepsTopic(q,previousSlug,previousTurn);
      const code=any(q,['代码','例程','示例程序','范例','源码','c','c99','c语言','python','python3','py','code','程序','编程'])||/\.(py|c)\b/.test(q);
      if(code){
        const key=codeFor(q);
        if(key)return make(docs[key].slug,docs[key].summary,[[key,'代码范例']]);
      }
      const anim=/动画|演示|动图|交互|仿真/.test(q);
      const verify=/验证|复测|测量与复测|验收/.test(q);
      const formula=/公式|推导|怎么算|如何计算|计算方法|驻留时间|作用时间/.test(q);
      const experiment=/工作台|工具|导入|画图|绘制|画出|画.{0,4}(?:波形|频谱|阶次谱)|怎么看|在哪|哪里看|绘图|测得|分析|查|看.*超调|csv|实测波形/.test(q);
      if(!code&&!anim&&!methods.has(terse)){
        const part=terse.replace(/^(?:那|所以|请|请问|接着|这个问题|这次|我|需要|应该|该|接下来|可以|能|要|帮我)+/,'')
          .replace(/(?:呢|吗|来查|来分析|做分析|处理|做验证|能看|看|分析|查)+$/,'');
        const related=deskMatch?.follow.includes(terse)||deskMatch?.follow.includes(part);
        const previous=linkedWork.get(previousTurn?.links?.[0]?.url);
        const detail=previous&&docs[previous];
        const next=detail?.caseId?docs[detail.caseId]:detail?.deskId?detail:bySlug(previousSlug);
        const task=related&&(detail?.deskTerms?previous:next?.deskId);
        if(task&&docs[task]){
          const note=(task===next?.deskId&&next?.taskNote)||docs[task].summary;
          return make(docs[task].slug,note,[[task,'分析工具']]);
        }
        const found=chooseDesk(q,deskMatch,deskTargets);
        const desk=found?.intake||!found&&related?intakeKey:found?.key;
        if(desk&&docs[desk])return make(docs[desk].slug,docs[desk].summary,[[desk,'分析工具']]);
      }
      if(!code&&!anim&&!verify&&!formula&&!/工作台|工具|导入|材料|画图|绘制|csv|手册|介绍|原理|定义|测算|设计|什么是|是什么(?!原因|引起|导致|情况|问题|故障)/.test(q)){
        const key=faultFor(q);
        if(key){
          const row=docs[key], topic=row.relatedTopic;
          return make(topic,row.summary,[[key,'现象与排查'],[sectionId(topic,'field-case'),'工况分析']]);
        }
      }
      const sv=any(q,['svpwm','空间矢量调制','空间矢量脉宽调制']);
      const dt=/死区|死时/.test(q);
      if(!code&&/谐波/.test(q)&&/工作台|工具|csv|导入|实测波形/.test(q)&&!/谐波减速|谐波传动/.test(q)){
        const desk='tool:analysis-'+(/变速|阶次|随转速/.test(q)?'order-spectrum':'record-spectrum');
        if(docs[desk])return make(docs[desk].slug,docs[desk].summary,[[desk,'分析工具']]);
      }
      if(docs[harmonicIntro]&&docs[harmonicLab]&&!code&&!verify&&!/故障|复测|验证|验收|芯片|工具|工作台|csv|导入|排查|实测|测算|怎么测|如何测|怎么查|如何查|怎么验证|谐波减速|谐波传动|谐波齿轮|滤波器设计|电网|音频|音乐|频谱泄漏|加窗|傅里叶变换|fft/.test(q)){
        const related=previousSlug==='spectrum'&&previousTurn?.links?.some(l=>/#(?:harmonic-origins|harmonic-lab)$/.test(l.url))&&
          /^(?:那|这个|它的|我想看|打开|看一下|看看|看)?(?:动画|演示|动图|原理|正文|成因|阶次|五次|七次|六次)(?:呢|啊|吗)?$/.test(terse);
        const fftPreset=matchFrame(docs[sectionId('spectrum','lesson-demo')]?.frames,terse);
        if(fftPreset<0&&(related||(!methods.has(terse)&&harmonicTerms.some(t=>terse.includes(t))))){
          if(anim||/波形图|示意图|播放/.test(terse))
            return make('spectrum',docs[harmonicLab].summary,[[harmonicLab,'谐波动画']]);
          return make('spectrum',docs[harmonicIntro].summary,[[harmonicIntro,'谐波成因'],[harmonicLab,'谐波动画']]);
        }
      }
      if(docs[sensorIntro]&&docs[sensorLab]&&!code&&!verify){
        const name=terse.replace(/[的-]/g,'');
        const related=previousSlug==='hw-current-chain'&&previousTurn?.links?.some(l=>/#sensor-(?:principles|response|lab)$/.test(l.url))&&
          /^(?:那|这个|它的|我想看|打开|看一下|看看|看)?(?:动画|演示|动图|原理|正文|开环|闭环|分流电阻)(?:呢|啊|吗)?$/.test(terse);
        const dynamic=responseTerms.some(term=>name.includes(term))||
          (related&&previousTurn?.links?.[0]?.url.endsWith('#sensor-response'));
        if((related||dynamic||sensorTerms.some(term=>name.includes(term)))&&
            !/手册|芯片|数据表|datasheet|故障|工具|工作台|csv|公式|推导|标定|线性度|零漂|零点|削顶|饱和|偏移|原码换算|采样窗口|采样点|信号调理电路/.test(name)){
          if(anim||/示意图|播放/.test(name))return make('hw-current-chain',docs[sensorLab].summary,[[sensorLab,'传感器动画']]);
          if(dynamic&&docs[sensorResponse])return make('hw-current-chain',docs[sensorResponse].summary,[[sensorResponse,'建立时间'],[sensorLab,'传感器动画']]);
          if(name.includes('电流采样')&&name.includes('电流传感器')&&docs[pwmIntro])
            return make('hw-current-chain',docs[sensorIntro].summary+'采样还要核对开关状态、有效窗口和 ADC 锁存时刻。',[[sensorIntro,'传感器原理'],[pwmIntro,'采样原理']]);
          return make('hw-current-chain',docs[sensorIntro].summary,[[sensorIntro,'传感器原理'],[sensorLab,'传感器动画']]);
        }
      }
      if(docs[pwmIntro]&&docs[pwmMap]&&!code&&!verify&&!/故障|芯片|工具|工作台|csv/.test(q)){
        const name=terse.replace(/[的-]/g,'');
        const sameMap=previousSlug==='current-sensing'&&previousTurn?.links?.some(l=>/#(?:pwm-sampling|sampling-map)$/.test(l.url))&&
          /^(?:那|这个|它的|我想看|打开|看一下|看看|看)?(?:动画|演示|时序图|原理|正文|采样点|低侧|母线单电阻|相线直测)(?:呢|啊|吗)?$/.test(terse);
        const overview=/^(?:请问|我想看|什么是|讲讲|介绍一下|看看|怎么|如何)?(?:相)?电流采样(?:原理|是什么|怎么做|方法|动画|演示|时序图|怎么采|有哪些方法|在哪个点采样)?$/.test(name);
        const focused=overview||sameMap||pwmTerms.some(term=>name.includes(term))||
          (/电流|低侧|分流|电阻|pwm|adc/.test(name)&&/在哪.{0,5}采样|何时采样|什么时候采样|采样点|采样时刻|采样位置|在哪采|采样时间怎么选|采样在.{0,6}(?:arr|谷值|峰值)/.test(name));
        if(focused&&!/采样窗口怎么算|采样窗口余量|最小矢量时间/.test(name)){
          if(anim||/时序图|波形图|示意图|采样图|播放/.test(name))
            return make('current-sensing',docs[pwmMap].summary,[[pwmMap,'采样时序图']]);
          return make('current-sensing',docs[pwmIntro].summary,[[pwmIntro,'采样原理'],[pwmMap,'采样时序图']]);
        }
      }
      if(!code&&!anim&&methods.size){
        const followMeasure=/^(?:那|这个|它的)?(?:等效时间|死区补偿量|等效死区|这个时间)?(?:怎么测|如何测量|怎么测算|如何反算|怎么反算|怎么试算|测算方法|如何试算|怎么用读数核对)(?:呢|啊|吗)?$/.test(terse);
        const bridge=dt||previousSlug==='deadtime'&&/等效时间|补偿量|怎么测|如何测|如何反算|怎么反算|双频|伏秒/.test(terse);
        const desk='tool:analysis-deadtime';
        if(bridge&&docs[desk]&&/csv|工作台|导入|测算工具|分析工具|测算波形|波形测算|均值表|多频复核|死区记录/.test(terse))
          return make('deadtime',docs[desk].summary,[[desk,'波形工作台']]);
        let method=methods.get(terse)||methods.get(cleaned);
        if(!method&&!/复测|如何验证|怎么验证|故障排查|验收/.test(terse)){
          const terms=terse.replace(/怎么|如何|怎样|的|请问|一下/g,'');
          method=methods.get(methodKeys.find(k=>terse.includes(k)||terms.includes(k)));
          if(!method&&bridge&&/等效|测算|测量|实测|反算|辨识|标定|伏秒|双频|怎么测|如何测|补偿量|补偿时间/.test(terse))
            method=sectionId('deadtime','measurement');
          if(!method&&/电流环/.test(terse)&&/带宽/.test(terse)&&/测|反算|阶跃|上升时间/.test(terse))
            method=sectionId('current-loop','measurement');
          if(!method&&/占空比/.test(terse)&&/还原|反算|倒推/.test(terse)&&/驻留|矢量|svpwm/.test(terse))
            method=sectionId('svpwm','measurement');
          if(!method&&previousSlug&&followMeasure&&!/等效时间|死区/.test(terse))
            method=sectionId(previousSlug,'measurement');
        }
        if(docs[method]&&!(sv&&dt&&method==='section:deadtime:duty-compensation'))return methodReply(method);
      }
      const comparison=/与|区别|对比|比较|和|差别|差异|同一|有何|关系|是不是/.test(q);
      if(!code&&!anim&&!verify){
        if((dt&&(sv||previousSlug==='svpwm'&&/补偿/.test(q))) || (sv && previousSlug==='deadtime'&&/补偿/.test(q))){
          return make('deadtime','SVPWM 确定理想电压矢量的作用时间。加入死区后，桥臂中点在换向期间由电流方向决定，实际平均电压会偏离目标。补偿时要按相电流方向修正电压请求，再核对调制余量和过零附近的判断。',
            [[sectionId('deadtime',8),'补偿原理'],[sectionId('svpwm',3),'调制约束'],[sectionId('deadtime','duty-adjust'),'补偿动画']]);
        }
        if(/弱磁/.test(q)&&/过调制|电压利用率|svpwm/.test(q)){
          return make('weakening','弱磁通过调整 d 轴电流来降低电机所需电压。调制策略决定逆变器如何利用直流母线提供电压。超过线性调制范围后，电压指令与实际输出不再线性对应，不能把过调制当作弱磁。',[[sectionId('weakening',2),'弱磁电压模型'],[sectionId('svpwm',3),'调制范围']]);
        }
        if(comparison&&/mpc|预测控制/.test(q)&&/pi\b|比例积分/.test(q)){
          return make('mpc','电流 PI 由当前误差和误差积分计算输出，遇到电压限幅时还需处理积分饱和。模型预测控制用模型估计候选输入的后果，在约束内比较跟踪误差与输入代价。',[[sectionId('mpc',2),'预测控制'],[sectionId('current-loop',3),'电流 PI']]);
        }
        if(comparison&&/clarke|克拉克/.test(q)&&/park|帕克/.test(q)){
          return make('foc','Clarke 变换把三相量投影到静止的 αβ 平面。Park 变换再用电角度把这两个分量投影到旋转的 dq 坐标轴上。前者改变表示维度，后者改变观察方向。',[[sectionId('foc',2),'Clarke 变换'],[sectionId('foc',3),'Park 变换'],[sectionId('foc','lesson-demo'),'动画演示']]);
        }
        if(sv&&/单分流|单电阻|采样窗口|采样窗/.test(q)){
          return make('current-sensing','SVPWM 的有效矢量持续时间随扇区和参考角改变。单分流重构要求有效矢量内有足够长的稳定采样窗口，需同时核对开关暂态、信号建立和采样时刻。',[[sectionId('current-sensing',4),'有效采样窗'],[sectionId('svpwm','formulas'),'矢量作用时间']]);
        }
      }
      if(!code&&!anim&&!verify&&!formula){
        if(!/原理|理论|推导|定义/.test(q)){
          let id='';
          if(/阶次|随转速|变速.{0,6}振动/.test(q)&&experiment)id='order-spectrum';
          else if(/三相电流|负序|正序|三相不平衡/.test(q)&&(/负序|正序|不平衡|分析|检查/.test(q)||experiment))id='phase-current';
          else if(/超调|上升时间|调节时间|阶跃/.test(q)&&experiment)id='step-response';
          else if(/频谱|频率|谐波|fft|傅里叶|开关纹波|谱峰/.test(q)&&experiment)id='record-spectrum';
          else if(/波形|csv|示波器|游标|多通道/.test(q)&&experiment)id='index';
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
      const direct=fullTitles.get(terse)||fullTitles.get(cleaned);
      if(!direct&&!follow&&(first.score<.21 || navOnly(q))) return none();
      let slug=direct || (follow?previousSlug:first.slug);
      if(!direct&&!follow){
        const explicit=ids.map(k=>docs[k]).find(t=>terse.includes(compact(t.title)));
        if(explicit)slug=explicit.slug;
        else if(dt&&!/死区.*(?:驱动器|门极电阻)/.test(q))slug='deadtime';
        else if(/电流环|电流pi|电流闭环/.test(terse))slug='current-loop';
        else if(/弱磁/.test(q))slug='weakening';
        else if(/clarke|克拉克|帕克|park/.test(q))slug='foc';
        else if(/过调制/.test(q))slug='svpwm';
      }
      const t=bySlug(slug), summary=t.summary;
      const section=(name,label)=>[sectionId(slug,name),label];
      const start=section('steps','原理讲解'),demo=section('lesson-demo','动画演示');
      const pointing=(turn)=>turn?.slug===slug?turn?.links?.find(l=>l.url?.includes('#principle-')):null;
      const last=pointing(previousTurn);
      const previousHeading=last&&headings.find(k=>docs[k].url===last.url);
      const related=relevantSection(q,slug) || (follow&&previousHeading&&!navOnly(q)?previousHeading:'');
      const near=related?[related,'原理小节']:start;
      if(code){
        const id=docs['code:'+slug]?'code:'+slug:examples.find(k=>docs[k].slug===slug);
        return docs[id]?make(slug,docs[id].summary,[[id,'代码范例']]):
          make(slug,'当前专题没有单独的配套代码。可先查看原理与动画中的计算条件。',[near,demo],false);
      }
      const frames=docs[demo[0]]?.frames;
      const frame=matchFrame(frames,terse.replace(compact(t.title),""));
      if(frame>=0)demo.push(frame);
      if(frame>=0 && (anim||(!verify&&!formula&&(follow||numbers(q).length||/工况|预设|角度|扇区|占空比|帧|换成|改成|设为/.test(q))))){
        const f=frames[frame];
        return make(slug,'工况「'+f.label+'」。'+f.note,[demo,near]);
      }
      if(anim){
        if(frames?.length && (numbers(q).length||/第\d+(?:个)?(?:工况|帧|预设)/.test(q)))
          return make(slug,'没有与这组参数完全对应的预设，打开后可先比较现有工况。'+summary,[demo,near],false);
        return make(slug,summary,[demo,near]);
      }
      if(verify)return make(slug,summary,[['verify:'+slug,'测量与复测'],near]);
      if(formula){
        const note=related&&focusedAnswer[slug+':'+related.split(':principle-')[1]];
        return make(slug,note||summary,[section('formulas','公式与符号'),...(related?[near]:[]),demo]);
      }
      if(/排查|故障|怎么测|注意事项/.test(q))return make(slug,summary,[['verify:'+slug,'测量与复测'],near]);
      if(!direct&&related)return detail(related);
      if(follow&&previousTurn?.question&&/^(?:那|它|这|这个)?(?:怎么处理|怎么办|如何处理|怎么验证|怎么判断|看波形)/.test(q))
        return make(slug,summary,[['verify:'+slug,'测量与复测'],near]);
      return make(slug,summary,[start,demo]);
    }
    // The verified fault cue is separate from free-form output. Its only URL
    // and all decision criteria come from the same reviewed FAQ as the lesson.
    const hub='tool:diagnose-faq';
    const intake=new Map((docs[hub]?.intake||[]).flatMap(group=>group.terms.map(s=>[s,group])));
    const briefQuestion=s=>compact(s).replace(/^(?:请问|请|帮我看看|为什么|怎么排查|如何排查|如何处理|怎么处理)/,'')
      .replace(/(?:怎么回事|怎么办|怎么查|如何查|怎么排查|如何排查|怎么处理|如何处理|怎么解决|是什么原因|什么原因|是什么问题|的原因|怎么判断|呢|啊)+$/,'');
    const faultUrls=new Map(faults.map(id=>[docs[id].url,id]));
    const fieldFollow=/^(?:那|再|然后|这个|它|这类问题|这种情况|具体|请|要|我该|应该|该|现场|实际|上机|的|如何|怎么|怎样|有哪些|有什么|常见|做|去|来|看|先|从哪|从哪里|一步步|有什么办法|给我|帮我)*(?:故障排查|排查|排故|排障|故障|故障案例|常见问题|查什么|检查|查|处理|解决|办|查原因|看哪些波形|看什么波形|看哪些量|测哪几个量|实操|操作|调试|调试技巧|复测|验证)(?:的|呢|一下|吗|啊|步骤|方法|建议|思路|流程|问题|办法|有哪些|怎么查|怎么判断|怎么排查)*$/u;
    const checkWords=/故障|排障|排故|排查|怎么查|如何查|怎样查|怎么处理|怎么解决|先查什么|常见问题|查原因/;
    const benchWords=/实操|调试技巧|调试步骤|现场验证|上机验证|实际怎么测|如何调试|怎么调试|怎么操作|实测方法|看哪些波形|看什么波形|看哪些量|测哪几个量/;
    function ask(question,previousSlug='',previousTurn=null){
      const q=norm(question).slice(0,500);
      let short=compact(q);
      // Only a complete title plus a short action may replace conversation context.
      // For example, "故障保护" is part of a title, not a request to diagnose.
      for(const [title,slug] of fullTitles){
        if(!short.startsWith(title)||short.length===title.length)continue;
        const suffix=short.slice(title.length);
        if(suffix.length<=36&&fieldFollow.test(suffix)){
          previousSlug=slug;previousTurn=null;short=suffix;break;
        }
      }
      const follow=short.length<=36&&fieldFollow.test(short);
      const bench=benchWords.test(short)||follow&&/调试|操作/.test(short);
      const named=compact(q);
      const targeted=!!phraseFor(q)||!!drawingFor(named,previousSlug)||!!motionFor(named)||/^请解释(?:这段话|这个公式的物理意义)/.test(q)||[named,cleanQuery(q)].some(key=>
        fullTitles.has(key)||methods.has(key)||readings.has(key)||headingIndex.has(key)||equationIndex.has(key));
      const checking=follow||(!targeted&&checkWords.test(short));
      const prev=bySlug(previousSlug);
      const oldCase=previousTurn?.slug===previousSlug&&previousTurn?.troubleshooting?.id;
      const prior=prev?.caseIds?.includes(oldCase)||docs[oldCase]?.relatedTopic===previousSlug?oldCase:'';
      const link=(id,label)=>({title:docs[id].title,url:docs[id].url,label});
      const plans=deskMatch?.capture;
      let plan=captureTarget(q,plans);
      if(plan){
        if(plan==='plans'&&previousSlug&&short.length<=36){
          const first=linkedWork.get(previousTurn?.links?.[0]?.url);
          const item=docs[first];
          const desk=item?.deskTerms?first:(item?.deskId||prev?.deskId);
          const fromDesk=first?.startsWith('tool:capture-')?first.slice(13):plans.desk[desk];
          plan=(item?.deskTerms||item?.deskId&&!first?.startsWith('topic:')?fromDesk:null)||
            plans.topic[previousSlug]||fromDesk||plan;
        }
        const id='tool:capture-'+plan;
        const row=docs[id];
        if(row)return {slug:row.slug,matched:true,answer:row.summary,links:[link(id,'采集与测量')]};
      }
      if(follow&&prev&&previousTurn?.slug===previousSlug){
        const origin=docs[linkedWork.get(previousTurn.links?.[0]?.url)];
        const desk=origin?.sectionCheck&&origin.slug===previousSlug&&origin.deskId;
        if(desk&&docs[desk])return {slug:docs[desk].slug,matched:true,answer:docs[desk].summary,links:[link(desk,'分析工具')]};
      }
      const topicFree=/^(?:请|帮我|我想|先|找一下|看看|查看|打开|查找|如何|怎么|怎样|做|进行|排查)*(?:电机|电机驱动|驱动器)?(?:故障|常见问题)(?:诊断|排查|分析|案例|手册|列表|问答|怎么查|怎么排查|如何排查|怎么办|有哪些|呢)*$/;
      if((follow&&!prev)||(!follow&&topicFree.test(short))){
        return {slug:'',matched:true,answer:docs[hub].summary,links:[link(hub,'故障排查')]};
      }
      if(!previousSlug&&previousTurn?.links?.[0]?.url===docs[hub]?.url&&previousTurn?.question){
        const old=intake.get(briefQuestion(previousTurn.question));
        if(old){
          const brief=s=>s.replace(/^(?:是在|发生在|出现在|主要在|只有|就是|是|在)+|(?:的时候|出现的|发生的|报的|时|啊|呢|的)+$/g,'');
          const literal=old.followups.findIndex(choices=>choices.includes(short));
          if(literal>=0)return ask(docs[old.cases[literal]].title);
          const term=brief(short);
          const possible=old.cases.filter((id,i)=>term&&old.followups[i].some(t=>brief(t)===term));
          if(possible.length===1)return ask(docs[possible[0]].title);
        }
      }
      const group=intake.get(briefQuestion(short));
      if(group)return {slug:'',matched:true,answer:group.answer,links:[link(hub,'故障排查'),
        ...group.cases.map(id=>link(id,'对照工况'))]};
      let entry=follow?{matched:true,slug:previousSlug,answer:prev.summary,links:[]}:
        lookup(question,previousSlug,previousTurn);
      if(!entry.matched||!entry.slug||!bySlug(entry.slug))return entry;
      const first=entry.links[0]||{};
      if(/(?:^|\/)(?:analysis\/|lab\/|guide\/(?:implement|note-))/.test(first.url)||
         /手册|代码|资料|工具|已收录补充/.test(first.label||''))return entry;
      const section=linkedWork.get(first.url);
      if(docs[section]?.sectionCheck&&docs[section].slug===entry.slug){
        entry.troubleshooting={id:section,url:first.url,...docs[section].sectionCheck};
        return entry;
      }
      const explicit=faultUrls.get(first.url);
      const primary=bySlug(entry.slug);
      if(!explicit&&!targeted&&!follow&&(checking||bench)&&!keepsTopic(q,previousSlug,previousTurn)
          &&!faultFor(q)&&rank(q)[0].score<.40){
        return {slug:'',matched:false,links:[],answer:'还不能把这个问题对应到可靠的站内案例。可以补充故障前后的转速、电流、报警信息或测量位置。'};
      }
      const specific=docs[section]?.caseId;
      const clue=explicit||specific||(follow?prior:!targeted&&faultFor(q));
      const id=(clue && (explicit||primary.caseIds?.includes(clue)||docs[clue]?.relatedTopic===entry.slug))
        ?clue:primary.caseIds?.[0];
      const row=docs[id];
      if(!row?.quickCheck||!row?.quickVerify)return entry;
      const verify=/验证|复测|验收/.test(short);
      const practice=sectionId(entry.slug,'bench-check');
      const rec='verify:'+entry.slug;
      const caseLink=link(id,'故障排查');
      if(bench&&!targeted&&docs[practice]?.summary&&!explicit){
        entry.answer=docs[practice].summary;
        entry.links=[link(practice,'调试与核对'),...(docs[rec]?[link(rec,'测量与复测')]:[])];
      }else if((checking||verify&&follow)&&!explicit&&
               !/动画|演示|公式|原理|手册|代码|怎么测算|测算方法/.test(short)){
        const alone=follow&&verify;
        entry.answer=alone?(docs[practice]?.summary||row.summary):row.summary;
        entry.links=alone&&docs[rec]?[link(rec,'测量与复测'),link(practice,'调试与核对')]:
          [caseLink,...(docs[practice]?[link(practice,'调试与核对')]:[])];
      }else if(verify&&!explicit&&first.url===docs[rec]?.url&&docs[practice]?.summary){
        entry.answer=docs[practice].summary;
      }
      entry.troubleshooting={id,title:row.title,url:row.url,check:row.quickCheck,verify:row.quickVerify};
      return entry;
    }
    function suggest(turn){
      const q=norm(turn.question);
      const best=rank(q)[0];
      const slug=docs[publishedTopics.get(turn.slug)]?.slug || (bySlug(turn.slug)?turn.slug:(!navOnly(q)&&best?.score>=.55?best.slug:'unassigned'));
      const hints={'故障排查':'faq','调试与核对':'principle','现象与排查':'faq','测量与复测':'faq','分析工具':'faq','原厂资料':'manual','代码范例':'code','动画演示':'demo','公式与符号':'formula','原文公式':'formula','系列示例':'manual','原理小节':'principle'};
      const first=turn.links?.[0];
      const hit=additions.find(a=>docs[a.id].url===first?.url);
      const kind=(hit&&docs[hit.id].kind)||hints[first?.label]||intent(q)||(slug==='unassigned'?'topic':'principle');
      return {topic:slug,kind};
    }
    return {ask,rank,suggest,title:slug=>bySlug(slug)?.title||docs[publishedTopics.get(slug)]?.title||''};
  }
  global.MotorSearch={create,issueDraft,issueUrl};
  if(typeof module!=='undefined')module.exports=global.MotorSearch;
})(typeof window==='undefined'?globalThis:window);
