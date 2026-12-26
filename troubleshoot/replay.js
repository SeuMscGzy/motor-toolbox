(function(){
'use strict';
const cases=[
['基准 · 未过压',.02,45,'回馈功率超过吸收功率，为什么仍未过压？','80 ms 至 300 ms，回馈功率为 45 W，吸收支路带走 20 W。剩下的 25 W 持续 220 ms，给电容增加 5.50 J。20 mF 电容从 48 V 升到 56 V 需要 8.32 J，因此在回馈结束时还留有余量。'],
['A · 回馈功率增大',.02,100,'电容没变，过压为何提前到 184 ms？','净功率从基准记录的 25 W 增至 80 W。电容吸收同样的 8.32 J 只需 104 ms。从 80 ms 开始算起，恰好在 184 ms 触及保护线。把游标移回 80 ms，可见功率已经阶跃，电压仍连续。'],
['B · 电容减小',.01,45,'功率相同，电容减半会怎样？','与基准记录相比，净功率仍为 25 W，电容却从 20 mF 减到 10 mF。相同电压区间只能多存 4.16 J，用时 166.4 ms。再加上减速前的 80 ms，保护在 246.4 ms 触发。此时电压平方随时间上升的斜率是基准记录的两倍。'],
['C · 输入侧扰动',.02,0,'减速请求尚未发出，母线为什么已经过压？','40 ms 时，输入侧额外注入 260 W，扣除吸收支路的 20 W，净功率为 240 W。8.32 J 的储能余量仅够维持约 34.7 ms。保护发生在 74.7 ms，早于预定的 80 ms 减速时刻，电机回馈功率始终为零。']];
function record(id){
if(!Number.isInteger(id)||id<0||id>=cases.length)throw new RangeError('unknown replay record');
const [,C,P]=cases[id],supply=id===3,begin=supply?40:80,injected=supply?260:P,draw=20,base=.5*C*48**2,limit=.5*C*56**2;
let trip=begin+1000*(limit-base)/(injected-draw);
if(trip>300)trip=null;
const stop=trip===null?300:trip,dumpDone=stop+(stop-begin)*(injected-draw)/draw;
function sample(t){
if(!Number.isFinite(t)||t<0)throw new RangeError('time must be finite and nonnegative');
const run=Math.max(0,Math.min(t,stop)-begin),decay=Math.max(0,t-stop);
const E=Math.max(base,base+(run*(injected-draw)-decay*draw)/1000);
const active=t>=begin&&t<stop,pin=active?P:0,grid=active&&supply?injected:0,pout=t>=begin&&t<dumpDone?draw:0;
return {t,v:Math.sqrt(2*E/C),pin,grid,pout,net:pin+grid-pout,E};}
return {C,P,supply,begin,stop,dumpDone,trip,sample,rows:Array.from(new Set([...Array.from({length:401},(_,k)=>k),...(trip===null?[]:[trip])])).sort((a,b)=>a-b).map(sample)};}
function csv(r){
const header='time_s,bus_V,regen_W,supply_increment_W,absorption_W,net_W,capacitor_energy_J,trip_latched';
const lines=Array.from({length:401},(_,t)=>{const q=r.sample(t);return [(t/1000).toFixed(3),q.v.toFixed(6),q.pin,q.grid,q.pout,q.net,q.E.toFixed(6),r.trip!==null&&t>=r.trip?1:0].join(',');});
return [header,...lines].join('\n')+'\n';
}
if(typeof module!=='undefined'&&module.exports){module.exports={record,csv};return;}
const $=s=>document.getElementById(s);let current,idx;
const X=t=>62+650*t/400,Y=v=>148-(v-46)*11,W=p=>276-p*.32;
const cursor=window.makeTraceCursor({
 left:62,right:712,segments:[[24,148],[187,279]],
 traces:[['v',Y,'#79dec5'],['pin',W,'#e8b27c'],['pout',W,'#dbe7f0'],['grid',W,'#c8b4ff']],
 read(t){
   const q=current.sample(t);
   const added=q.E-current.C*48**2/2, budget=current.C*(56**2-48**2)/2;
   $('bus-level').value=Math.min(1,Math.max(0,added/budget));
   $('bus-added').textContent=added.toFixed(2)+' J / '+budget.toFixed(2)+' J';
   $('bus-voltage').textContent=q.v.toFixed(2)+' V';
   $('bus-return').textContent=q.pin+' W';
   $('bus-feed').textContent=q.grid+' W';
   $('bus-absorb').textContent=q.pout+' W';
   $('bus-net').textContent=(q.net>0?'+':'')+q.net+' W';
   return current.supply?q:{...q,grid:null};
 }
});
function choose(i){
 idx=i;current=record(i);
 [...$('tabs').children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
 $('context').textContent='母线电容 '+(current.C*1000)+' mF　/　'+(current.supply?'输入侧增量功率 260 W（减速前）':'回馈功率 '+current.P+' W')+'　/　吸收功率上限 20 W';
 $('event').textContent=current.trip===null?'未触发过压':current.trip.toFixed(1)+' ms 触发过压';
 $('headline').textContent=cases[i][3];$('explain').textContent=cases[i][4];
 cursor.reset(plot(current),i===3?60:200,current.trip);
}
function plot(r){
let s='<g font-size="14" font-family="sans-serif" fill="#bcd0dd"><text x="10" y="18">电压 / V</text><text x="10" y="177">功率 / W</text>';
for(const [vals,y] of [[[48,52,56],Y],[[0,130,260],W]])for(const val of vals){let yy=y(val);s+='<path stroke="#32485a" d="M62 '+yy+'h650"/><text x="54" y="'+(yy+5)+'" text-anchor="end">'+val+'</text>';}
for(let k=0;k<=400;k+=100)s+='<text x="'+X(k)+'" y="303" text-anchor="middle">'+k+'</text>';s+='<text x="619" y="334">时间 / ms</text></g>';
for(const [key,yy,col,dash] of [['v',Y,'#65e4d1',''],['pin',W,'#ffa88c',''],['pout',W,'#dbe7f0','5 4'],...(r.supply?[['grid',W,'#c8b4ff','8 4']]:[])]){let path='',prev;for(const row of r.rows){if(key!=='v'&&prev!==undefined&&prev!==row[key])path+='L'+X(row.t)+' '+yy(prev);path+=(path?'L':'M')+X(row.t)+' '+yy(row[key]);prev=row[key];}s+='<path fill="none" stroke="'+col+'" stroke-width="2.5" stroke-dasharray="'+dash+'" d="'+path+'"/>';}
s+='<path stroke="#d7a495" stroke-dasharray="3 5" d="M62 '+Y(56)+'h650"/>';
s+='<path stroke="#7cb3a5" stroke-dasharray="3 5" opacity=".75" d="M'+X(80)+' 22V279"/>';
if(r.trip!==null)s+='<path stroke="#ff9c70" stroke-width="2.5" stroke-dasharray="6 4" d="M'+X(r.trip)+' 22V279"/>';
 return s;
}
cases.forEach((item,i)=>{
 const b=document.createElement('button');
 b.className='ghost';b.textContent=item[0];b.onclick=()=>choose(i);$('tabs').append(b);
});
$('save-csv').onclick=()=>{
 const url=URL.createObjectURL(new Blob([csv(current)],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='synthetic-bus-record-'+idx+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
choose(1);
})();
