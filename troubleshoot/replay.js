(function(){
'use strict';
const cases=[
['基准：未触发',.02,45,'净注入能量还没有用尽电压余量','同样的减速段内，净回馈为 25 W，220 ms 只增加 5.5 J。20 mF 电容从 48 V 到 56 V 可多存 8.32 J，因此没有达到保护线。'],
['记录 A：回馈变大',.02,100,'先比较功率，再解释电压上升','电容仍为 20 mF，净回馈却从 25 W 升到 80 W。观察 80 ms 附近：功率先跳变，电压随后上升。该例并不需要电容变小就会触发。'],
['记录 B：电容变小',.01,45,'相同净功率下，较小电容更早到达保护线','回馈和吸收与基准完全相同，但 10 mF 电容从 48 V 到 56 V 的余量仅有 4.16 J。比较同一净功率下的 V² 斜率，而不是只看跳闸时间。'],
['记录 C：输入侧先扰动',.02,0,'输入侧先注入，过压早于计划减速','40 ms 起输入侧出现合成扰动；在计划 80 ms 的减速请求之前，母线已触顶并停机。回馈功率始终为零。碰到同样的过压码，应先同步核对输入侧和回馈支路，而不是先改制动斜坡。']];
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
function choose(i){idx=i;current=record(i);$('cursor').value=i===3?60:200;[...$('tabs').children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));$('context').textContent='录波配置：'+(current.C*1000)+' mF　/　'+(current.supply?'输入侧增量注入 260 W（减速前）':'回馈平台 '+current.P+' W')+'　/　吸收上限 20 W';$('event').textContent=current.trip===null?'未触发过压':current.trip.toFixed(1)+' ms 触发过压';$('jump').disabled=current.trip===null;$('headline').textContent=cases[i][3];$('explain').textContent=cases[i][4];draw();}
function draw(){let r=current,t=Number($('cursor').value),q=r.sample(t);const X=t=>62+650*t/400,Y=v=>148-(v-46)*11,W=p=>276-p*.32;
let s='<g font-size="14" font-family="sans-serif" fill="#bcd0dd"><text x="10" y="18">电压 / V</text><text x="10" y="177">功率 / W</text>';
for(const [vals,y] of [[[48,52,56],Y],[[0,130,260],W]])for(const val of vals){let yy=y(val);s+='<path stroke="#32485a" d="M62 '+yy+'h650"/><text x="54" y="'+(yy+5)+'" text-anchor="end">'+val+'</text>';}
for(let k=0;k<=400;k+=100)s+='<text x="'+X(k)+'" y="303" text-anchor="middle">'+k+'</text>';s+='<text x="619" y="334">时间 / ms</text></g>';
for(const [key,yy,col,dash] of [['v',Y,'#65e4d1',''],['pin',W,'#ffa88c',''],['pout',W,'#dbe7f0','5 4'],...(r.supply?[['grid',W,'#c8b4ff','8 4']]:[])]){let path='',prev;for(const row of r.rows){if(key!=='v'&&prev!==undefined&&prev!==row[key])path+='L'+X(row.t)+' '+yy(prev);path+=(path?'L':'M')+X(row.t)+' '+yy(row[key]);prev=row[key];}s+='<path fill="none" stroke="'+col+'" stroke-width="2.5" stroke-dasharray="'+dash+'" d="'+path+'"/>';}
s+='<path stroke="#d7a495" stroke-dasharray="3 5" d="M62 '+Y(56)+'h650"/>';
s+='<path stroke="#7cb3a5" stroke-dasharray="3 5" opacity=".75" d="M'+X(80)+' 22V279"/>';
if(r.trip!==null)s+='<path stroke="#ff9c70" stroke-width="2.5" stroke-dasharray="6 4" d="M'+X(r.trip)+' 22V279"/>';
s+='<path stroke="white" d="M'+X(t)+' 22V279"/><circle cx="'+X(t)+'" cy="'+Y(q.v)+'" r="4" fill="#fff"/>';
$('trace').innerHTML=s;$('time').textContent=t+' ms';$('readout').innerHTML='<p>母线 '+q.v.toFixed(2)+' V</p><p>回馈 '+q.pin+' W</p><p>输入侧增量注入 '+q.grid+' W</p><p>吸收 '+q.pout+' W</p><p>电容净功率 '+q.net+' W</p><p>增储 '+(q.E-r.C*48**2/2).toFixed(2)+' J</p>';}
cases.forEach((item,i)=>{let b=document.createElement('button');b.className='ghost';b.textContent=item[0];b.onclick=()=>choose(i);$('tabs').append(b);});$('cursor').oninput=draw;
$('save-csv').onclick=()=>{
 const url=URL.createObjectURL(new Blob([csv(current)],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='synthetic-bus-record-'+idx+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
};$('jump').onclick=()=>{$('cursor').value=Math.ceil(current.trip-1e-9);draw();};$('trace').onclick=e=>{let svg=$('trace'),pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;let local=pt.matrixTransform(svg.getScreenCTM().inverse());$('cursor').value=Math.max(0,Math.min(400,Math.round((local.x-62)*400/650)));draw();};choose(1);
})();
