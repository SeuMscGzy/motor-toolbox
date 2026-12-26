(() => {
'use strict';
const data=globalThis.MotorTroubleCases||[], $=id=>document.getElementById(id);
const root=$('tri-cases'), tags=$('tri-categories'), search=$('tri-search'), status=$('tri-count'), empty=$('tri-empty');
const norm=v=>String(v).normalize('NFKC').toLowerCase().replaceAll('启动','起动').trim();
const node=(type,text,cls)=>{const e=document.createElement(type);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
const cats=['全部',...new Set(data.map(c=>c.category))];
const makeLink=({title,url},external=false)=>{const a=node('a',title+' ↗');a.href=url;if(external){a.target='_blank';a.rel='noopener noreferrer';}return a;};
const format=v=>Number(v.toPrecision(6)).toLocaleString('zh-CN',{maximumSignificantDigits:6});
let active=cats[0];
const slugs=new Map();
const aliases={
 'startup-handoff':'启动 起动 不转 起不来 交接 切换 失步',
 'low-speed-order':'低速抖动 转速抖 振动 齿槽转矩 噪声',
 'encoder-angle-map':'相序 对齐 极对数 电角度 零位 扭矩 转矩',
 'can-command-not-applied':'收到了不执行 上位机 通信 超时',
 'pwm-update-deadline':'中断超时 截止时间 周期抖动 偶发一拍',
 'fft-alias-clock':'频谱 谐波 混叠 伪峰',
 'accel-current':'加速 报警 过流 过电流 过载',
 'decel-bus':'减速 刹车 制动 回馈 回生 过压 过电压',
 'enable-undervoltage':'上电 母线掉电 欠压 低电压 预充',
 'thermal-retrip':'发烫 过温 发热 降额 热保护 冷机',
 'adc-window':'单电阻 电流缺测 ADC 采样窗',
 'sense-flat-top':'传感器饱和 钳位 削顶 平顶 电流采集',
 'sense-zero':'ADC 零漂 偏置 正负不对称',
 'encoder-rollover':'编码器 跨零 过零 速度尖峰 解绕 unwrap',
 'speed-voltage-ceiling':'高速转矩下降 弱磁 基速 电压饱和 限压',
 'critical-speed-vibration':'异响 机械振动 共振 阶次 轴承 不平衡'
};
const searchable=c=>norm([c.title,c.summary,c.category,c.id,(aliases[c.id]||''),(c.tags||[]).join(' '),c.signals.map(s=>s.label).join(' '),c.causes.map(s=>s.name+' '+s.evidence).join(' '),c.checks.join(' '),c.fixes.join(' '),c.verify.join(' ')].join(' '));
// Every row owns its scale. Keep the same nodes so the marker can move
// between readings without moving the axis, label, zero or adjacent rows.
const ranges=signals=>{
 const rows=node('div',null,'tri-bars');
 const updates=signals.map(s=>{
  const row=node('div',null,'tri-bar'),rail=node('span',null,'tri-rail'),fill=node('i',null,'tri-fill');
  const value=node('output',null,'tri-reading'),change=node('span',null,'tri-change');
  const origin=s.min<=0&&s.max>=0?0:s.min, total=s.max-s.min, status=s.unit==='位'||s.unit==='0/1';
  const states={
    '运行许可':['未许可','已许可'],'硬件跳闸锁存':['未锁存','已锁存'],'主接触器辅助反馈':['未确认','已确认'],
    '输出封锁':['未封锁','已封锁'],'完整状态解码：已使能':['未使能','已使能']
  }[s.label];
  const pct=v=>100*(v-s.min)/total+'%';
  const mark=node('i',null,'tri-mark'),before=node('i',null,'tri-before');
  rail.setAttribute('aria-hidden','true');
  rail.append(fill,mark,before,node('span',format(s.min),'tri-lo'),node('span',format(s.max),'tri-hi'));
  if(s.min<0&&s.max>0){
    const zero=node('span','0','tri-zero');
    zero.style.setProperty('--pos',pct(0));rail.append(zero);
  }
  value.title='显示轴：'+format(s.min)+' 至 '+format(s.max)+' '+s.unit;
  row.append(node('span',s.label,'tri-signal'),rail,change,value);rows.append(row);
  return (current,prior)=>{
    const has=prior!==undefined;
    fill.style.setProperty('--tri-start',pct(Math.min(origin,current)));
    fill.style.setProperty('--tri-width',100*Math.abs(current-origin)/total+'%');
    mark.style.setProperty('--pos',pct(current));
    before.hidden=!has;
    if(has)before.style.setProperty('--pos',pct(prior));
    const delta=current-prior, unit=s.unit==='%'?' 个百分点':' '+s.unit;
    const diff=!has?'—':delta===0?'相同':status?format(prior)+' → '+format(current):(delta>0?'+':'')+format(delta)+unit;
    change.textContent=diff;
    change.dataset.direction=!has||delta===0?'none':delta>0?'up':'down';
    change.title=has?'上一工况为 '+format(prior)+' '+(states?.[prior]||s.unit):'切换工况后显示变化量';
    value.textContent=states?format(current)+' · '+states[current]:format(current)+' '+s.unit;
    value.setAttribute('aria-label',s.label+'：'+value.textContent+'。'+value.title+(has?'。'+change.title:''));
  };
 });
 return {rows,update:(current,prior)=>updates.forEach((fn,i)=>fn(current[i],prior?.[i]))};
};
const createDemo=c=>{
 const box=node('section',null,'tri-demo');
 box.append(node('p',c.demo.question,'tri-task'));
 const steps=node('div',null,'tri-steps');
 steps.setAttribute('role','group');steps.setAttribute('aria-label','切换合成工况，可用左右方向键');
 const stage=node('div',null,'tri-stage'), note=node('p',null,'tri-state-note');
 const title=node('div',null,'tri-state-title'),here=node('span'),there=node('span');
 title.setAttribute('role','status');title.append(here,there);
 const chart=node('div',null,'tri-chart'),scale=ranges(c.signals);
 const head=node('div',null,'tri-columns');
 head.append(node('span','测量信号'),node('span','各行标尺独立'),node('span','与上次之差'),node('span','当前读数'));
 chart.append(head,scale.rows);
 const reveal=node('button','查看判读依据','tri-reveal');reveal.type='button';reveal.setAttribute('aria-expanded','false');
 note.id=c.id+'-interpret';reveal.setAttribute('aria-controls',note.id);note.hidden=true;
 reveal.addEventListener('click',()=>{
  note.hidden=!note.hidden;
  reveal.setAttribute('aria-expanded',String(!note.hidden));reveal.textContent=note.hidden?'查看判读依据':'收起判读';
  if(!note.hidden)note.scrollIntoView({block:'nearest'});
 });
 const buttons=c.demo.states.map((f,i)=>{
  const b=node('button',(i+1)+'. '+f.label,'tri-step');b.type='button';
  b.addEventListener('click',()=>select(i));return b;
 });
 let current=-1,prior=-1;
 const select=i=>{
  if(i!==current){prior=current;current=i;}
  const f=c.demo.states[i],previous=c.demo.states[prior];
  buttons.forEach((b,j)=>{b.setAttribute('aria-pressed',String(i===j));b.tabIndex=i===j?0:-1;});
  here.textContent=f.label;
  there.textContent=previous?'上次为“'+previous.label+'”':'用左右方向键切换工况';
  there.dataset.prior=String(!!previous);
  scale.update(f.values,previous?.values);note.textContent=f.note;note.hidden=true;
  reveal.setAttribute('aria-expanded','false');reveal.textContent='查看判读依据';
 };
 steps.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return;
  const n=buttons.length,i={ArrowRight:(current+1)%n,ArrowLeft:(current+n-1)%n,Home:0,End:n-1}[e.key];
  if(!Number.isInteger(i))return;
  e.preventDefault();select(i);buttons[i].focus();
 });
 steps.append(...buttons);stage.append(title,chart,reveal,note);
 box.append(steps,stage,node('small','数据为教学示例。标尺范围只用于对照读数，不能作为实机验收标准。','tri-chart-note'));select(0);return box;
};

const exportChecklist=c=>{
 const numbered=xs=>xs.map((line,i)=>(i+1)+'. '+line).join('\r\n');
 const text=[
   '电机百宝箱｜问题复盘工作单', c.title, '',
   '设备/版本：______　异常时刻：______　转速/负载/温度：______',
   '批准的运行与保护范围：______　原始记录、时间基、单位：______',
   '第一次异常的信号或事件：______　采样时刻及时间分辨率：______',
   '', '候选原因与区分证据',numbered(c.causes.map(x=>x.name+'：'+x.evidence)),
   '', '需要核对的记录',numbered(c.checks), '异常与正常对照的原文件、通道、时间范围及读数（含单位）：______',
   '', '按已证实分支处理',numbered(c.fixes), '我的处理、批准和版本差异：______',
   '', '变更后复验',numbered(c.verify), '本机判据（允许偏差、动作时限或阈值，注明单位与依据）：______', '改变的一项、保持不变的工况、复测原文件及结果：______', '判定：通过 / 失败 / 证据不足　依据：______',
   '', '此工作单是排查提示，不是安全放行或现场操作指令。'
 ].join('\r\n');
 const url=URL.createObjectURL(new Blob(['﻿',text],{type:'text/plain;charset=utf-8'}));
 const a=node('a');a.href=url;a.download='motor-check-'+c.id+'.txt';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),3500);
};

const createCase=(c,i)=>{
 const card=node('article',null,'tri-card');card.id=c.id;
 const detail=node('details',null,'tri-detail'), summary=node('summary'), copy=node('div',null,'tri-card-copy');
 const meta=node('span',c.category+' / '+String(i+1).padStart(2,'0'),'tri-card-tag');
 copy.append(meta,node('h2',c.title));
 const toggle=node('span','＋','tri-toggle');toggle.setAttribute('aria-hidden','true');
 summary.append(copy,toggle);
 const body=node('div',null,'tri-body');
 const question=node('p',null,'tri-case-question');
 question.append(makeLink({title:'查阅原因、处理方法与复测步骤',url:'../guide/diagnose.html#qa-'+c.id}));
 const refs=node('details',null,'tri-sources');
 refs.append(node('summary','参考资料与相关页面'),...c.sources.map(l=>makeLink(l,true)),...c.related.map(l=>makeLink(l)));
 const deep=node('a','本案例链接 #' ,'tri-permalink');deep.href='#'+c.id;
 const tools=node('div',null,'tri-card-tools'), checklist=node('button','下载复盘工作单 ↓','tri-reveal');
 checklist.type='button';checklist.addEventListener('click',()=>exportChecklist(c));tools.append(checklist,deep);
 const demo=createDemo(c), sections=new Map();
 for(const [el,key] of [[demo,'demo'],[question,'evidence'],[refs,'sources'],[tools,'worksheet']]){
  el.id=c.id+'-'+key;sections.set(el.id,el);
 }
 checklist.setAttribute('aria-label','下载“'+c.title+'”复盘工作单');
 deep.setAttribute('aria-label','定位“'+c.title+'”案例');
 tools.append(question);body.append(demo,tools,refs);
 detail.append(summary,body);card.append(detail);return {card,detail,sections,keywords:searchable(c),name:norm(c.title),
   terms:(c.tags||[]).map(norm),clues:(c.clues||[]).map(s=>norm(s).split(' '))};
};
data.forEach((c,i)=>{const entry=createCase(c,i);entry.case=c;slugs.set(c.id,entry);root.append(entry.card);});
const filters=cats.map(c=>{
 const b=node('button',c,'tri-chip');b.type='button';b.dataset.category=c;
 b.addEventListener('click',()=>{active=c;filter();});
 tags.append(b);return b;
});
let best=null;
function filter() {
 const raw=norm(search.value), words=raw.split(/\s+/).filter(Boolean);
 const counts=new Map(cats.map(c=>[c,0]));
 const entries=[...slugs.values()];
 for(const entry of entries){
   const {case:c,keywords,card,clues,terms,name}=entry;
   const score=!raw?1:raw===name?500:(window.motorFieldScore?.(raw,clues,terms)||0)||
     (words.every(t=>name.includes(t))?18:words.every(t=>terms.some(k=>k.includes(t)))?15:
      words.every(t=>keywords.includes(t))?2:0);
   entry.score=score;
   card.hidden=!score||active!==cats[0]&&c.category!==active;
   if(score){
     counts.set(cats[0],counts.get(cats[0])+1);
     counts.set(c.category,counts.get(c.category)+1);
   }
 }
 // Sort from the original file order, including when clearing the query.
 entries.sort((a,b)=>b.score-a.score);
 best=entries.find(e=>!e.card.hidden);
 entries.forEach(({card},i)=>{
  card.dataset.match=raw&&card===best?.card?'first':'';
  if(root.children[i]!==card)root.insertBefore(card,root.children[i]);
 });
 filters.forEach(b=>{
   const cat=b.dataset.category;
   b.setAttribute('aria-pressed',String(cat===active));
   b.disabled=cat!==cats[0]&&cat!==active&&!counts.get(cat);
   b.textContent=cat+' '+counts.get(cat);
 });
 const n=counts.get(active);
 status.textContent='显示 '+n+' / '+data.length+' 个案例'+(raw&&best?'，按回车查看第一项':'');
 if(empty)empty.hidden=n!==0;
}
function reset(){search.value='';active=cats[0];filter();search.focus();}
search.addEventListener('input',filter);
search.addEventListener('keydown',e=>{
 if(e.isComposing||e.keyCode===229)return;
 if(e.key==='Escape'){e.preventDefault();reset();}
 if(e.key==='Enter'&&best){
   e.preventDefault();
   if(location.hash==='#'+best.card.id)openHash();
   else location.hash=best.card.id;
   best.detail.children[0].focus({preventScroll:true});
 }
});
$('tri-reset').addEventListener('click',reset);
function openHash(){
 let id=location.hash.slice(1)||new URLSearchParams(location.search).get('case')||'';
 try{id=decodeURIComponent(id);}catch{}
 const target=slugs.get(id)||[...slugs.values()].find(entry=>entry.sections.has(id));if(!target)return;
 if(target.card.hidden){search.value='';active=cats[0];filter();}
 target.detail.open=true;
 const section=target.sections.get(id);
 if(section?.tagName==='DETAILS')section.open=true;
 requestAnimationFrame(()=>(section||target.card).scrollIntoView({block:'start'}));
}
window.addEventListener('hashchange',openHash);
if($('tri-total'))$('tri-total').textContent=data.length;
filter();openHash();
})();
