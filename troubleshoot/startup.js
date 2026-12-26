(function(){
'use strict';
const profiles=[
 {id:'normal',label:'A · 正常接管',event:750,eventName:'进入闭环',answer:'到 600 ms 时，独立测速已接近 300 r/min。把游标从 749 ms 移到 750 ms，两条速度曲线仍然相近。角差曲线在接管时结束，是因为控制器已切换参考角。电流和转速都没有突然改变。',next:'将状态切换、角度有效标志、d、q 轴电流给定和积分状态放在同一条时间轴上，复查切换前后的连续性。换一组负载或初始位置再比较，一条平滑的速度曲线只反映这一工况。'},
 {id:'mismatch',label:'B · 接管后掉速',event:750,eventName:'切入闭环（随后掉速）',answer:'直到 750 ms，转子仍能跟上开环给定。切入闭环后，独立转速开始下降，电流反而升高。与记录 A 相比，交接前两种参考角相差更大。这个差值包含负载角，仅凭这一项还无法判定观测器是否失锁。',next:'核对方向、极对数和零位偏置，再查看交接前估计角能否稳定跟踪。保留相同负载，在离线模型中分别检查交接时的电流给定与积分状态。强制角差为零或抬高限流值都可能掩盖真正的原因。'},
 {id:'overcurrent',label:'C · 接管前过流',event:430,eventName:'首故障：硬件过流锁存',answer:'在 420 ms 和 430 ms 处分别读数，电流包络从 2.60 A 升到 10.00 A。430 ms 时硬件锁存，驱动停止。这比计划接管早了 320 ms。此时角度估计尚未有效，也就无法用角差解释这次停机。',next:'保存首次故障码和锁存前的高速录波。停机后电流很快衰减，单独看末端读数会漏掉峰值。涉及硬件过流时停止重复复位试车，由合格人员按设备厂家的隔离与验电程序检查功率级、电机和接线。'}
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
const $=id=>document.getElementById(id);let r;
const X=v=>64+660*v/1000,Y=v=>134-v*.28,A=v=>240-v*.6,I=v=>414-v*10;
const cursor=window.makeTraceCursor({
 left:64,right:724,segments:[[24,142],[190,281],[311,417]],
 traces:[['planned',Y,'#92a6b7'],['speed',Y,'#79dec5'],['delta',A,'#baa5ff'],['current',I,'#e8b27c']],
 read(t){
   const q=r.sample(t);
   $('state').textContent=q.state;
   $('startup-plan').textContent=q.planned.toFixed(1)+' rpm';
   $('startup-speed').textContent=q.speed.toFixed(1)+' rpm';
   $('startup-angle').textContent=q.angleValid?q.delta.toFixed(1)+'°':t>=750&&!q.trip?'已接管':'估计无效';
   $('startup-current').textContent=q.current.toFixed(2)+' A';
   $('startup-fault').textContent=q.trip?'已锁存':'未触发';
   return q;
 }
});
function choose(i){
 r=record(i);$('answer').hidden=true;$('reveal').textContent='查看判读依据';
 $('reveal').setAttribute('aria-expanded','false');
 [...$('tabs').children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
 $('event').textContent=r.event+' ms · '+r.eventName;
 cursor.reset(plot(),0,r.event);
}
function plot(){
 let s='<g fill="#aabfce" font-size="12" font-family="sans-serif">';
 for(const [title,ys,vals,fy] of [['转速 / rpm',20,[0,150,300],Y],['接管前电角差 / °',177,[-60,0,60],A],['电流包络 / A',299,[0,5,10],I]]){s+='<text x="12" y="'+ys+'">'+title+'</text>';for(const v of vals)s+='<path stroke="#2b4354" d="M64 '+fy(v)+'H724"/><text x="57" y="'+(fy(v)+4)+'" text-anchor="end">'+v+'</text>';}
 for(let v=0;v<=1000;v+=200)s+='<text x="'+X(v)+'" y="438" text-anchor="middle">'+v+'</text>';s+='<text x="665" y="461">时间 / ms</text></g>';
 for(const [key,fy,color,dash] of [['planned',Y,'#92a6b7','5 4'],['speed',Y,'#65e4d1',''],['delta',A,'#baa5ff',''],['current',I,'#ffa88c','']]){let path='',active=false;for(const row of r.rows){if(row[key]===null){active=false;continue;}path+=(active?'L':'M')+X(row.t).toFixed(2)+' '+fy(row[key]).toFixed(2);active=true;}s+='<path fill="none" stroke="'+color+'" stroke-width="2.3" stroke-dasharray="'+dash+'" d="'+path+'"/>';}
 s+='<path stroke="#638296" stroke-dasharray="3 5" d="M'+X(750)+' 24V417"/><path stroke="#ffb779" stroke-dasharray="6 4" d="M'+X(r.event)+' 24V417"/>';
 return s;
}
profiles.forEach((p,i)=>{
 const b=document.createElement('button');
 b.className='ghost';b.textContent=p.label;b.onclick=()=>choose(i);$('tabs').append(b);
});
$('reveal').onclick=()=>{
 $('answer').hidden=!$('answer').hidden;
 $('reveal').textContent=$('answer').hidden?'查看判读依据':'收起判读依据';
 $('reveal').setAttribute('aria-expanded',String(!$('answer').hidden));
 $('diagnosis').textContent=r.answer;$('next').textContent=r.next;
};
choose(0);
})();
