(function(){
'use strict';
const profiles=[
 {id:'normal',label:'A / 平稳接管',event:750,eventName:'进入闭环',answer:'接管前，独立转速已跟随开环给定；交接前的估计角与开环参考角接近。接管后没有新增的速度偏离或硬件锁存。这里只说明该组合成记录自洽，不代表真实设备已经验证。',next:'保存本次状态迁移、估计有效标志及 dq 给定；换用已有的不同负载与初始位置记录复查。还要看积分状态和转矩给定在接管时是否连续，不能只凭一条平滑速度曲线验收。'},
 {id:'mismatch',label:'B / 接管时掉速',event:750,eventName:'切入闭环（随后掉速）',answer:'750 ms 之前转子已跟随，但交接前两角尚未对齐；切入闭环之后，转速才开始下降。应优先排查交接条件和角度链，而不是判为开环阶段从未转起来。两角差不是实际角度误差；本图只能提示排查方向，不能由大角差独自证明观测器失锁。',next:'先核对角度方向、极对数、偏置及估计稳定窗，再查 dq 给定和积分状态交接。在离线模型中一次只改一项，检查掉速是否仍紧跟切换；角差包含负载角，不能把强行压到零作为通用目标。不要用增加电流限值掩盖问题。'},
 {id:'overcurrent',label:'C / 接管前过流锁存',event:430,eventName:'首故障：硬件过流锁存',answer:'420–430 ms 已出现电流尖峰，430 ms 硬件锁存并停止驱动，远早于计划的 750 ms 接管。停机后电流接近零并不能推翻此前的过流。角度在此阶段未被确认有效，不适合据此诊断无感接管。',next:'保存首故障与故障前高速记录，停止重复复位试车。由合格人员按厂家隔离与验电程序检查功率级、电机和接线；这段合成记录不能定位具体损坏部件。'}
];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=x=>((x+180)%360+360)%360-180;
function record(index){
 const p=Number.isInteger(index)?profiles[index]:null; if(!p)throw new RangeError('Unknown replay profile');
 function sample(t){
  if(!Number.isFinite(t))throw new TypeError('Time must be finite milliseconds');
  t=clamp(t,0,1000); const planned=300*clamp((t-100)/500,0,1),trip=p.id==='overcurrent'&&t>=430;
  const rampSpeed=x=>Math.max(0,300*clamp((x-100)/500,0,1)-7*(1-Math.exp(-Math.max(0,x-100)/60)));
  const stableSpeed=x=>rampSpeed(600)+3*(1-Math.exp(-(x-600)/90));
  let speed=t<600?rampSpeed(t):stableSpeed(t);
  if(p.id==='mismatch'&&t>=750)speed=stableSpeed(750)*Math.exp(-(t-750)/155);
  if(p.id==='overcurrent'&&t>=430)speed=rampSpeed(430)*Math.exp(-(t-430)/110);
  let current=t<100?1.2:t<600?2.6:1.8;
  if(p.id==='mismatch'&&t>=750)current=1.8+2.7*(1-Math.exp(-(t-750)/35));
  if(p.id==='overcurrent'&&t>=420&&t<430)current=2.6+(t-420)*.74;
  if(trip)current=10*Math.exp(-(t-430)/4);
  const angleValid=t>=500&&t<750&&!trip&&speed>100;
  const delta=angleValid?wrap(p.id==='mismatch'?58+7*Math.sin((t-500)/35):4+2*Math.sin((t-500)/45)):null;
  const state=trip?'故障锁存':t<100?'对齐':t<600?'开环爬升':t<750?'稳定观察':'闭环';
  return {t,planned,speed,current,delta,angleValid,trip,state};
 }
 return {...p,sample,rows:Array.from({length:1001},(_,t)=>sample(t))};
}
if(typeof module!=='undefined'&&module.exports){module.exports={record,wrap};return;}
const $=id=>document.getElementById(id);let r,playing=false,last=0,frame,playTime=0;
function pause(){playing=false;cancelAnimationFrame(frame);$('play').textContent='播放时间光标';}
function choose(i){pause();r=record(i);$('cursor').value=0;$('answer').hidden=true;$('reveal').textContent='揭晓判读与下一步';[...$('tabs').children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));$('event').textContent=r.event+' ms · '+r.eventName;draw();}
function draw(){
 const t=Number($('cursor').value),q=r.sample(t),X=v=>64+660*v/1000,Y=v=>134-v*.28,A=v=>240-v*.6,I=v=>392-v*10;
 let s='<g fill="#aabfce" font-size="12" font-family="sans-serif">';
 for(const [title,ys,vals,fy] of [['转速 / rpm',20,[0,150,300],Y],['交接前角差 / °电',177,[-60,0,60],A],['电流包络 / A',304,[0,5,10],I]]){s+='<text x="12" y="'+ys+'">'+title+'</text>';for(const v of vals)s+='<path stroke="#2b4354" d="M64 '+fy(v)+'H724"/><text x="57" y="'+(fy(v)+4)+'" text-anchor="end">'+v+'</text>';}
 for(let v=0;v<=1000;v+=200)s+='<text x="'+X(v)+'" y="431" text-anchor="middle">'+v+'</text>';s+='<text x="665" y="456">时间 / ms</text></g>';
 for(const [key,fy,color,dash] of [['planned',Y,'#92a6b7','5 4'],['speed',Y,'#65e4d1',''],['delta',A,'#baa5ff',''],['current',I,'#ffa88c','']]){let path='',active=false;for(const row of r.rows){if(row[key]===null){active=false;continue;}path+=(active?'L':'M')+X(row.t).toFixed(2)+' '+fy(row[key]).toFixed(2);active=true;}s+='<path fill="none" stroke="'+color+'" stroke-width="2.3" stroke-dasharray="'+dash+'" d="'+path+'"/>';}
 s+='<path stroke="#638296" stroke-dasharray="3 5" d="M'+X(750)+' 24V400"/><path stroke="#ffb779" stroke-dasharray="6 4" d="M'+X(r.event)+' 24V400"/><path stroke="#fff" stroke-width="1.2" d="M'+X(t)+' 24V400"/>';
 $('trace').innerHTML=s;$('time').textContent=t+' ms';$('state').textContent=q.state;$('readout').textContent='计划转速 '+q.planned.toFixed(1)+' rpm\n独立转速 '+q.speed.toFixed(1)+' rpm\n角差 '+(q.angleValid?q.delta.toFixed(1)+' °电':(t>=750&&!q.trip?'交接后 / 不展示':'无效 / 不判读'))+'\n电流包络 '+q.current.toFixed(2)+' A\n硬件锁存 '+(q.trip?'1 / 已触发':'0 / 未触发');
}
profiles.forEach((p,i)=>{const b=document.createElement('button');b.className='ghost';b.textContent=p.label;b.onclick=()=>choose(i);$('tabs').append(b);});
$('cursor').oninput=()=>{pause();draw();};$('jump').onclick=()=>{pause();$('cursor').value=r.event;draw();};$('reveal').onclick=()=>{$('answer').hidden=!$('answer').hidden;$('reveal').textContent=$('answer').hidden?'揭晓判读与下一步':'收起判读';$('diagnosis').textContent=r.answer;$('next').textContent=r.next;};
function step(now){if(!playing)return;const dt=last?Math.min(80,now-last):0;last=now;playTime=Math.min(1000,playTime+dt*.2);$('cursor').value=Math.round(playTime);draw();if(Number($('cursor').value)>=1000)pause();else frame=requestAnimationFrame(step);}
$('play').onclick=()=>{if(playing){pause();return;}if(Number($('cursor').value)>=1000)$('cursor').value=0;playing=true;playTime=Number($('cursor').value);last=0;$('play').textContent='暂停';frame=requestAnimationFrame(step);};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});choose(0);
})();
