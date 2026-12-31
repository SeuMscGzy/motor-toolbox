/* Motor Toolbox: mathematical teaching models, no sensor I/O or device-specific timing. */
(function(){
"use strict";
const TAU=2*Math.PI,R=Math.PI/180,OPT_BITS=4,MAG_BITS=12,PPR=8;
const colors=["#6de3ed","#ffa6c4","#f9ca71","#b9e89e"];
const wrap=(x,period=360)=>((x%period)+period)%period;
const circ=(x)=>wrap(x+180)-180;
const elec=(t,p,z)=>wrap(t*p+z);
const positive=(x)=>x>=0?1:0;
const sector=(t)=>Math.floor(wrap(t)/60);
function hall(t,f){
  // Decode each ideal 60° sector using interior values, not float sin() at its edge.
  const h=[0,-120,120].map((ph)=>positive(Math.sin((sector(t)*60+30+ph)*R)));
  if(f==="swap") [h[0],h[1]]=[h[1],h[0]];
  if(f==="stuck") h[0]=0;
  return h.join("");
}
const hallIndex=new Map(Array.from({length:6},(_,i)=>[hall(60*i+30,"normal"),i]));
function count(t){return Math.floor(t*(PPR*4)/360+1e-10);}
function abz(t,f){
  const [a,b]=["00","10","11","01"][wrap(count(t),4)].split("").map(Number);
  return [f==="swap"?b:a,f==="swap"?a:b,Number(wrap(t)<360/(PPR*4))];
}
const abStep=(last,next)=>{
  const states=["00","10","11","01"], i=states.indexOf(last),j=states.indexOf(next);
  if(i<0||j<0)return null;
  const d=wrap(j-i,4);return d===1?1:d===3?-1:d===0?0:null;
};
const q=(t,bits)=>Math.floor(wrap(t)/(360/(2**bits)));
const gray=(n)=>n^(n>>1);
function ungray(g){let n=g;for(let h=g>>1;h>0;h>>=1)n^=h;return n;}
const fmt=(x,d=1)=>Math.abs(x)<.5*10**-d ? (0).toFixed(d)+"°":x.toFixed(d)+"°";
function sc(t,f){
  const s=Math.sin(t*R),c=Math.cos(t*R);
  return [s*(f==="gain"?1.25:1), f==="swap"?-c:c];
}
function analogDecode(t,f){const [s,c]=sc(t,f);return wrap(Math.atan2(s,c)/R);}
function gcd(a,b){return b?gcd(b,a%b):a;}
function resolver(t,p,z,f,cycles=1){
 const phase=wrap(cycles*t), [s,c]=sc(phase,f), decoded=analogDecode(phase,f);
 const error=circ(decoded-phase), branches=Array.from({length:cycles},(_,k)=>(decoded+360*k)/cycles);
 // First R/gcd(R,p) branches give unique electrical angles. Avoid deduplicating floats.
 const elecSolutions=cycles/gcd(cycles,p), candidates=branches.slice(0,elecSolutions).map(a=>elec(a,p,z));
 return {phase,s,c,decoded,error,branches,elecSolutions,candidates,elecError:circ(p*error/cycles)};
}
function sensorData(id,t,p,z,f,origin=0,dir=1,cycles=1){
 const te=elec(t,p,z);let read,note,label="3 / 传感器解码",tail="4 / 电角残差",err,labelPlot;
 if(id==="resolver"){
   const r=resolver(t,p,z,f,cycles);
   read=fmt(r.decoded)+(cycles===1?"":" / "+cycles+" 解");
   label=cycles===1?"3 / 旋变机械角":"3 / 单轨感测相位";
   err=r.elecSolutions===1?fmt(r.elecError):"电角不唯一";
   labelPlot="解调包络、载波与残差";
   note=f==="gain"?"单路增益误差：机械一圈重复 "+(2*cycles)+" 次；数的是感测角残差，不是电流谐波。":f==="swap"?"仅 COS 对调差分极性。θ̂ᵣ ≈ 180° − θᵣ，不是固定偏置。":"差分次级含载波；这里理想同步解调后用 atan2(SIN,COS)，实机常用跟踪型 RDC。";
   if(cycles>1)note+=" 单圈机械候选："+r.branches.map(x=>fmt(x)).join("、")+"；电机电角有 "+r.elecSolutions+" 种候选："+r.candidates.map(x=>fmt(x)).join("、")+"。";

 }else if(id==="hall"){
   const h=hall(te,f),idx=hallIndex.get(h);
   read=h+(idx===undefined?" / 非法":" / 扇区 "+(idx+1));err=idx===undefined?"不可用":fmt(circ(60*idx+30-te));label="3 / H1·H2·H3";tail="4 / 扇区中心残差";labelPlot="三路电平 · 机械角轴";
   note=f==="normal"?"这是固定的教学相序表：每电圈六扇区。若用扇区中心估角，理想静态量化误差约 ±30° 电角；边沿间隔还会随速度变化。实际换相码序要实测标定。":f==="swap"?"H1/H2 互换后仍可能一直是合法码，不能只查 000/111；核对正向序列、真实轴方向与相序。":"H1 被固定为 0；某些角仍会碰巧得到合法码。静止且显示合法不代表霍尔全部健康。";
 }else if(id==="abz"){
   const sign=f==="swap"?-1:1,delta=sign*(count(t)-count(origin)),inc=delta*360/(4*PPR);
   read=(delta>=0?"+":"")+delta+" cnt";label="3 / 相对计数 · x4";tail="4 / 相对机械角";err=fmt(inc);labelPlot="A、B、Z · 机械角轴";
   note="演示 "+PPR+" PPR，即每圈 "+(PPR*4)+" 个 x4 边沿计数。相对原点："+fmt(wrap(origin))+"。正向 A 领先 B；调换 A/B 反转计数符号。Z 是重复索引，示意不自动复位。";
 }else if(id==="magnetic"){
   const shifted=t-(f==="delay"?12*dir:0);
   const estim=f==="ecc"?shifted+3*Math.sin(shifted*R):shifted;
   const code=q(estim,MAG_BITS),a=code*360/(2**MAG_BITS);
   read=fmt(a)+" / "+code;err=fmt(circ(elec(a,p,z)-te));label="3 / 机械角 · "+MAG_BITS+" bit";labelPlot="等效正交感测量";
   note=f==="delay"?"匀速示意的读数滞后 12°（相对当前运动方向）。真实角滞后近似 −ω·Δt；这里用于观察差值，不是芯片时延。":f==="ecc"?"用 +3°·sin(θₘ) 人工注入一次/圈误差。真实偏心和杂散场的阶次、幅值依磁铁、间隙和器件而变。":"两路磁感经补偿和解算，输出量化数字角。本例是 "+MAG_BITS+" bit；资料中的 AS5047P 是 14 bit，不能把示例分辨率当成器件规格。";
 }else if(id==="optical"){
   const n=q(t,OPT_BITS),g=gray(n),value=f==="stuck"?(g&~1):g;
   const decoded=ungray(value),a=decoded*360/(2**OPT_BITS);
   read=value.toString(2).padStart(OPT_BITS,"0")+" / "+fmt(a);err=fmt(circ(elec(a,p,z)-te));label="3 / 读码 G3…G0";labelPlot="四位 Gray 教学码道";
   note=f==="stuck"?"让最低位码道强制为 0。当该位原本应为 1 时，多转角会报到相邻或其他错误码；码字合法不代表读头光路完整。":"每机械圈 16 个格，码字是当前格索引，不依赖历史计数。逐邻格仅一位变化是 Gray 码性质，实际光学绝对编码不必使用这种多码道。";
 }else{
   const cycles=f==="multi"?3:1;
   const a=analogDecode(cycles*t,f),rot=cycles===1?a:NaN;
   read=fmt(a)+(cycles===1?"":" / 3 解");err=cycles===1?fmt(circ(elec(rot,p,z)-te)):"机械角不唯一";label="3 / 感测周期相位";labelPlot="解调正交量 · 机械角轴";
   note=f==="multi"?"三周期轨一圈有三个等价角：" + [0,1,2].map(k=>fmt((a+360*k)/3)).join("、")+"。需要粗角轨或经验证的周期判别，不能直接除以 3 当作唯一绝对角。":f==="gain"?"正交一路增益不等，理想圆轨迹变椭圆，atan2 角误差出现两倍感测周期分量。":"用导电靶片改变发射与接收线圈的耦合。画的是同步解调后的归一化 S/C，不是高频载波；单周期轨在模型内可给单圈机械角。";
 }
 return {te,read,err,note,label,tail,labelPlot};
}
const config={
 resolver:{
   title:"旋变：把轴角写到高频载波幅值里",
   intro:"旋转变压器不是三路电源线。常见六线结构为三对：一对励磁，两对差分输出。运动改变磁耦合；即使转子停住，只要励磁有效，输出仍编码所在角度。",
   parts:[["励磁绕组","EXC+ / EXC− 接励磁驱动，两端形成规定的交流励磁。具体励磁频率、幅值和驱动阻抗查型号。"],["正交次级","SIN+ / SIN− 和 COS+ / COS− 分别接差分接收或 RDC，不把负端随意并到地。屏蔽和外壳是否独立连接按接口规范。"],["同步解调 / RDC","示意包络 S = A sin θᵣ、C = A cos θᵣ，A 是归一化幅值。实际 SIN/COS 瞬时量还乘同相载波，不能把未经解调的 ADC 数直接当包络。"]],
   check:"先断开动力并按规程隔离。无针脚表时，仅做无源通断/电阻判断线对，不能靠颜色、阻值或连通性断定 EXC、SIN、COS 角色和极性，也不盲加励磁。按原厂端子定义核实；在允许的安全工况先查励磁、再看正交包络和幅值平方和、慢转核对方向与零偏。RDC 故障时即使寄存器有数，角也可能不可信。",
   try:"在 45° 机械角切换 SIN 增益偏差，再看 0°、90°。角误差不是每处同样大；扫一整圈可看到重复规律。",
   faults:[["normal","理想信号"],["gain","SIN 增益偏高 25%"],["swap","COS 差分极性对调"]] },
 hall:{
   title:"三路霍尔：先报出你在哪个电角扇区",
   intro:"磁极转过霍尔锁存器时，磁场翻转使输出改变。对常见 120° 电角安装，三路数字状态每电周期轮换六个合法组合。这里磁极位置按 p 对变化。",
   parts:[["转子磁极","N/S 交替绕轴，电角由 p 和换相零偏共同确定。120° 电角布局不等同于 120° 机械角。"],["三个数字锁存器","分别得到 H1、H2、H3，模型忽略迟滞、阈值漂移与开漏接线细节。"],["扇区 / 边沿","相序表把码映射成扇区；可基于边沿时间估速、对扇区内角插值，但低速、启停和突变时不能当作独立测角。"]],
   check:"断动力或受限低能量条件下慢转，记录 H1/H2/H3 的边沿和旋转方向；检查 000/111、跳状态、边沿持续时间异常。六步换相信号表须与本机相序、传感器极性一起确认。",
   try:"选 p=4，慢慢拖过 90° 机械角；数一数状态切换。再换 H1/H2，你会发现状态仍可能合法但对应位置变了。",
   faults:[["normal","理想信号"],["swap","H1 / H2 接反"],["stuck","H1 卡在低电平"]] },
 abz:{
   title:"增量式 ABZ：数边沿，而不是读绝对位置",
   intro:"旋转码盘或磁栅产生两组相差四分之一信号周期的数字脉冲。A/B 的先后给方向，每次合法状态变化代表一个增量；Z 是索引，并非第三路可连续测角的通道。",
   parts:[["周期栅格","示意 8 PPR 即每圈 A 有 8 个完整周期；x4 每圈 32 计数。型号数据表中的 PPR/CPR 名称不统一。"],["AB 两通道","本图正向 00→10→11→01→00，反转或互换 A/B 使方向反转；对角跳变一般提示漏采样或噪声。"],["计数器 / Z","上电只知当前位置的 A/B 电平和相对计数；见到已校准的索引后，才可按协议建立参考。不自动用 Z 清零可保留多圈计数。"]],
   check:"核对输入电平与差分接收、去毛刺、边沿速率、Z 有效宽度以及 Z 和 AB 相位。先验证 +一圈净计数、−一圈返回、跨零连续，再做速度估计。00→11 不能判符号；但漏掉整组边沿甚至可回到原码，合法状态并不能证明计数无损。",
   try:"将机械角调到 37°，点击「当前计数清零」，再正向拖到 90° 读相对计数。反转时注意符号。互换 A/B 后，即使正转也会显示负计数。",
   faults:[["normal","理想信号"],["swap","A / B 交换"]] },
 magnetic:{
   title:"磁绝对编码器：读旋转磁场方向",
   intro:"一枚径向磁化的轴端磁铁，配合固定磁感芯片，可在静止时提供相对传感器零位的单圈绝对角。不同芯片的磁场处理、精度、响应和数据接口不同。",
   parts:[["轴端磁铁","N/S 随轴转，磁铁尺寸、磁化方向、安装同心度和气隙必须符合具体器件应用说明。"],["磁感前端","可使用霍尔阵列或磁阻等方案，对磁场分量做放大与补偿；图上画等效归一化正交量。"],["量化 / 数字接口","示意先求 atan2，再量化为数字码。绝对单圈不意味着知道转过几圈，也不意味着对准电机 d 轴。"]],
   check:"先查磁场强度和状态位，再慢扫整圈比较独立参考角。偏心算例同一轴角反转后误差不反号；延迟算例会反号。偏心、铁磁件和磁场杂散要独立排除。记录角采样和接口到达时刻，避免把读取延迟全归为安装零偏。",
   try:"在理想与机械一次/圈误差之间切换，比较 90°、270° 的残差符号；再把极对数改为 1 与 8，对比电角放大。",
   faults:[["normal","理想信号"],["ecc","示意偏心角误差"],["delay","示意恒定转速下角滞后"]] },
 optical:{
   title:"光学绝对编码器：将每个位置写进码盘",
   intro:"本例用四条同心 Gray 码道演示：LED 照射码盘，读头同时观察当前位置的透/遮组合。不用计数历史就能判定当前格。工业方案也可用单条伪随机尺度和图像插值，不限于这个教学模型。",
   parts:[["透/遮码盘","本例把一机械圈分为 16 个扇格，当前扇格索引 n 用 g = n ⊕ (n≫1) 转成 4 位 Gray 码。"],["光源与光电读头","四条轨同时或近同步被读取。Gray 邻格一位变化用来缓解边界多位不同步，不保证没有坏码、跳码或延迟。"],["解码 / 帧","Gray 反解到 n，再给出量化角 n·360°/16。实机也可能输出厂商定义的串行帧、校验字段和状态位。"]],
   check:"核对光路污染、码盘偏心与间隙、接口接地和状态位。先做低速整圈、跨零前后的码序与展开角单调性，再比较反转和温升工况。卡低后有效帧也可长期给出错误位置；需要独立参考。",
   try:"从约 22° 轻微拖到 23°，看码字只变一位。再选最低位卡低并展宽一整圈，会有部分位置受影响而非全程失效。",
   faults:[["normal","理想 Gray 码"],["stuck","最低码位卡低"]] },
 inductive:{
   title:"PCB 电感式：让导电靶片改变线圈耦合",
   intro:"固定 PCB 通过发射线圈建立交变磁场。旋转导电靶片中的涡流改变接收耦合，两组空间正交接收量经同步解调给出相位；单圈唯一性取决于轨道周期数。",
   parts:[["TX 线圈","固定 PCB 上的发射图形激励交变磁场，不需要像旋变那样让传统绕线式次级变压器跨越同一机械结构。"],["导电靶片 / RX","靶片相对线圈转动，改变检测信号；本图圆弧只是示意，设计需验证线圈、靶片形状、间隙、偏心和 EMC。"],["前端 / 多轨判别","本例只展示一个感测轨。多周期式要配粗轨或可消歧结构；例如两轨组合必须证明可在整圈唯一解码。"]],
   check:"优先实测气隙变化、错位时的正交幅值与跟踪质量，不只看数字角打印。多轨配置需分别验证两轨周期计数和断电重启定位；单轨幅值、周期和 CRC 都正常也无法消除三个候选。",
   try:"切到单轨三周期，拖到 25°、145°、265°，比较三处相同的传感器相位：它们不能仅靠当前这一轨区分。",
   faults:[["normal","单周期正交轨"],["gain","单周期 SIN 增益偏高"],["multi","单轨三周期 / 角歧义"]] }
};
const cGrid="#344a60", cText="#eaf4fc", cMuted="#bdcddd";
function svgText(x,y,s,opt={}){
  return '<text x="'+x+'" y="'+y+'" text-anchor="'+(opt.anchor||"start")+'" fill="'+(opt.fill||cMuted)+'" font-size="'+(opt.size||15)+'" font-weight="'+(opt.weight||500)+'">'+s+'</text>';
}
function line(x,y,X,Y,s=cGrid,w=1,dash=""){
  return '<path d="M'+x+' '+y+' L'+X+' '+Y+'" fill="none" stroke="'+s+'" stroke-width="'+w+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
}
function disc(cx,cy,rr,fill,stroke=cGrid){
  return '<circle cx="'+cx+'" cy="'+cy+'" r="'+rr+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="1.5"/>';
}
function point(cx,cy,rr,t){return [cx+rr*Math.cos(t*R),cy-rr*Math.sin(t*R)];}
function arc(cx,cy,r1,r2,a,b,fill,stroke="none"){
 const pts=[point(cx,cy,r2,a),point(cx,cy,r2,b),point(cx,cy,r1,b),point(cx,cy,r1,a)];
 const large=+(b-a>180);
 return '<path d="M'+pts[0]+' A'+r2+' '+r2+' 0 '+large+' 0 '+pts[1]+' L'+pts[2]+' A'+r1+' '+r1+' 0 '+large+' 1 '+pts[3]+' Z" fill="'+fill+'" stroke="'+stroke+'" stroke-width=".65"/>';
}
function arrow(cx,cy,len,t){
 const [x,y]=point(cx,cy,len,t), [l,m]=point(x,y,12,t+156), [r,s]=point(x,y,12,t-156);
 return line(cx,cy,x,y,colors[2],3)+ '<path d="M'+l+' '+m+' L'+x+' '+y+' L'+r+' '+s+'" fill="none" stroke="'+colors[2]+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
}
function chip(x,y,w,h,s,col=colors[0]){
 return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="5" fill="#172e45" stroke="'+col+'" stroke-width="1.5"/>'+svgText(x+w/2,y+h/2+5,s,{anchor:"middle",fill:col,size:14,weight:720});
}
function ring(t,cx,cy,inner,outer,repeat,items,col){
 let s="";
 for(let i=0;i<repeat;i++) if(items(i)) s+=arc(cx,cy,inner,outer,t+(360/repeat)*i,t+(360/repeat)*(i+1),col,"#233950");
 return s;
}
function structure(id,t,p,z,f,cyclesR=1,dir=1){
 const cx=144,cy=139, forward=point(cx,cy,103,0);
 let a=disc(cx,cy,87,"#132b41","#587990")+disc(cx,cy,74,"#0d2033","#4b677f")+line(cx,cy,forward[0],forward[1],"#6b849c",1,"4 4");
 let stack=[], msg="";
 if(id==="resolver"){
    a+=arc(cx,cy,30,50,t,t+180,"#277f8c")+arc(cx,cy,30,50,t+180,t+360,"#6d4061");
    a+=chip(211,126,63,26,"COS",colors[0])+chip(119,42,51,25,"SIN",colors[1]);
    a+=line(144,175,144,210,colors[2],1,"3 3")+chip(113,210,62,26,"EXC",colors[2]);
    stack=[["励磁载波","EXC 对"],["转轴 / 磁耦合","两路空间正交"],["SIN / COS","差分采样 → RDC"]];
    msg="旋变速比 R = "+cyclesR+"：每机械圈 "+cyclesR+" 个感测周期";
 }else if(id==="hall"){
    for(let i=0;i<p*2;i++)a+=arc(cx,cy,42,72,t+i*180/p,t+(i+1)*180/p-.7,i%2?"#2c8a8f":"#754d74");
    const bits=hall(elec(t,p,z),f);
    for(let i=0;i<3;i++){
      const az=([0,120,-120][i]-z)/p, [x,y]=point(cx,cy,101,az);
      a+=chip(x-15-i*3,y-10,25,20,String(i+1),bits[i]==="1"?colors[3]:"#839ab2");
    }
    stack=[["转子 N/S","每圈 "+p+" 对磁极"],["固定 Hall × 3","相差 120° 电角"],["H1/H2/H3","锁存器 → 扇区"]];
    msg="轴指向为金色；H1/H2/H3 为示意观测位";
 }else if(id==="abz"){
    a+=ring(t,cx,cy,52,72,2*PPR,i=>i%2===0,"#72b7bd")+arc(cx,cy,35,43,t,t+12,colors[2]);
    a+=chip(209,101,36,23,"A")+chip(215,132,36,23,"B",colors[1])+chip(191,161,36,23,"Z",colors[2]);
    stack=[["周期栅格","8 脉冲 / 圈"],["相移读头","A 与 B 正交"],["独立索引","Z 每机械圈一次"]];
    msg="Z 只让你找到参考点；不是连续位置";
 }else if(id==="magnetic"){
    a+=arc(cx,cy,6,54,t-90,t+90,"#287e8c")+arc(cx,cy,6,54,t+90,t+270,"#783e6d");
    a+=chip(200,125,67,28,"固定芯片");
    const [x,y]=point(cx,cy,35,t);a+=svgText(x,y+5,"N",{anchor:"middle",fill:"#fff",weight:800});
    const [X,Y]=point(cx,cy,35,t+180);a+=svgText(X,Y+5,"S",{anchor:"middle",fill:"#fff",weight:800});
    stack=[["轴端磁铁","N / S 旋转"],["磁感前端","等效正交分量"],["数字单圈角","采样 → 量化 → 传输"]];
    msg="转子与芯片的轴向间隙实际沿纸面法向";
 }else if(id==="optical"){
    for(let i=0;i<OPT_BITS;i++)a+=ring(t,cx,cy,34+i*9,42+i*9,16,n=>((gray(15-n)>>(OPT_BITS-1-i))&1),colors[i]);
    a+=line(cx+39,cy,cx+99,cy,"#f7f8fb",1.8,"4 3")+chip(212,124,61,27,"读头");
    stack=[["LED 光路","透射 / 反射"],["4 条 Gray 码道","教学码盘 · 16 格"],["光电读头","当前码字 → 角度"]];
    msg="白虚线是读码线；四条彩色码道不是 ABZ";
 }else{
    const cycles=f==="multi"?3:1;
    for(let i=0;i<cycles;i++)a+=arc(cx,cy,31,69,t+i*360/cycles,t+i*360/cycles+110/cycles,"#b28463","#f9ca71");
    for(let i=0;i<3;i++)a+=disc(cx,cy,73+i*4,"none",i%2?colors[1]:colors[0]);
    a+=chip(211,126,54,26,"RX");
    stack=[["固定 PCB","TX 激励"],["导电靶片","涡流改变耦合"],["正交 RX","解调 → 相位"]];
    msg=cycles===3?"三周期感测轨：三个可能机械角":"单周期感测轨：一圈产生一轮正余弦";
 }
 a+='<g data-shaft-angle="'+wrap(t)+'">'+arrow(cx,cy,id==="magnetic"?20:52,t)+disc(cx,cy,5,"#f9ca71","#f9ca71")+'</g>';
 const a0=point(cx,cy,81,t-28*dir),a1=point(cx,cy,81,t-7*dir),tangent=t-7*dir+90*dir;
 const l=point(a1[0],a1[1],7,tangent+150),r=point(a1[0],a1[1],7,tangent-150);
 a+='<g data-rotation-direction="'+dir+'"><path d="M'+a0.join(' ')+' A81 81 0 0 '+(dir>0?0:1)+' '+a1.join(' ')+' M'+l.join(' ')+' L'+a1.join(' ')+' L'+r.join(' ')+'" fill="none" stroke="#83dbf0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>';
 stack.forEach(([s,v],i)=>{
   const y=44+i*66;
   a+='<rect x="294" y="'+y+'" width="182" height="53" rx="8" fill="#182f46" stroke="#435e76"/>';
   a+=svgText(307,y+19,s,{fill:i===0?colors[2]:cText,size:15,weight:780})+svgText(307,y+39,v,{size:13});
   if(i<2)a+=line(386,y+53,386,y+66,"#6a93a9",1.4)+'<path d="M382 '+(y+62)+' l4 4 l4 -4" fill="none" stroke="#6a93a9" stroke-width="1.3"/>';
 });
 return a+svgText(18,269,msg,{fill:cText,size:15})+svgText(18,290,"方位与比例为示意，并非实际装配图。",{size:12})+'<circle cx="144" cy="139" r="89" fill="transparent" class="ps-dial-hit"/>';
}
function waveSpec(id,p,z,f,dir,cyclesR=1){
 if(id==="hall")return {names:["H1","H2","H3"],digital:true,evalAt:t=>hall(elec(t,p,z),f).split("").map(Number)};
 if(id==="abz")return {names:["A","B","Z"],digital:true,evalAt:t=>abz(t,f)};
 if(id==="optical")return {names:["G3","G2","G1","G0"],digital:true,evalAt:t=>{
    let g=gray(q(t,OPT_BITS));if(f==="stuck")g&=~1;
    return [3,2,1,0].map(i=>(g>>i)&1);
 }};
 if(id==="resolver")return {names:["SIN","COS"],evalAt:t=>sc(cyclesR*t,f)};
 if(id==="magnetic")return {names:["S 等效","C 等效"],evalAt:t=>{
    const a=t-(f==="delay"?12*dir:0);return sc(f==="ecc"?a+3*Math.sin(a*R):a,"normal");
 }};
 return {names:["RX S","RX C"],evalAt:t=>sc(t*(f==="multi"?3:1),f)};
}
function digitEvents(id,p,z){
 if(id==="hall"){
    const b=[0,360];
    for(let k=Math.ceil(z/60);k*60<=360*p+z;k++){
       const t=(k*60-z)/p;if(t>0&&t<360)b.push(t);
    }
    return [...new Set(b)].sort((a,b)=>a-b);
 }
 const n=id==="abz"?PPR*4:2**OPT_BITS;
 return Array.from({length:n+1},(_,i)=>i*360/n);
}
function waveform(id,t,p,z,f,dir,shown,cyclesR=1){
 const spec=waveSpec(id,p,z,f,dir,cyclesR), digital=spec.digital, left=62, right=474, ytop=32;
 const width=right-left, dh=digital?(id==="optical"?45:58):100;
 const n=spec.names.length, xp=(a)=>left+width*a/360;
 const ymax=digital?ytop+dh*n+1:159;
 const v=spec.evalAt(t), xc=xp(shown);
 let s='<rect x="'+left+'" y="'+ytop+'" width="'+width+'" height="'+(ymax-ytop)+'" fill="#10253a"/>';
 for(let i=0;i<=4;i++){
   const x=xp(i*90);s+=line(x,ytop,x,ymax,cGrid)+svgText(x,ymax+20,i*90+"°",{anchor:"middle",size:13});
 }
 s+=svgText((left+right)/2,ymax+39,"机械角 θₘ",{anchor:"middle",size:14});
 let transition=digital?digitEvents(id,p,z):null;
 for(let k=0;k<n;k++){
   const col=colors[k], yy=digital?ytop+dh*k+dh*.64:(ytop+ymax)/2;
   const plotY=value=>digital?yy-18*value:yy-42*value;
   s+=line(left,yy,right,yy,cGrid,1,"3 3");
   s+=svgText(left-6,digital?yy-7:yy+4+22*k,spec.names[k],{anchor:"end",fill:col,size:13,weight:680});
   let d="";
   if(digital){
     for(let i=1;i<transition.length;i++){
       const l=transition[i-1],end=transition[i], val=spec.evalAt((l+end)/2)[k];
       d+=(i===1?"M":" L")+xp(l)+" "+plotY(val)+" H"+xp(end);
     }
   }else{
      for(let i=0;i<=360;i+=2)d+=(i?"L":"M")+xp(i).toFixed(2)+" "+plotY(spec.evalAt(i)[k]).toFixed(2)+" ";
   }
   s+='<path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="2.2" stroke-linejoin="round"/>';
   s+=disc(xc,plotY(v[k]),4,col,"#0b1727");
 }
 s+='<g data-wave-angle="'+shown+'">'+line(xc,ytop,xc,ymax,"#f9ca71",1.3,"4 4")+'</g>';
 if(id==="resolver"){
   const yy=247, rawColours=[colors[2],colors[0],colors[1]];
   const amplitudes=[1,v[0],v[1]];
   s+=svgText(19,221,"固定在当前轴角看 3 周期载波",{size:14,fill:cText});
   s+=line(left,yy,right,yy,cGrid);
   amplitudes.forEach((a,j)=>{
      let d="";
      for(let i=0;i<=180;i++){
        const xx=left+width*i/180,y=yy-17*a*Math.sin(i/180*3*TAU);
        d+=(i?"L":"M")+xx.toFixed(2)+" "+y.toFixed(2)+" ";
      }
      s+='<path d="'+d+'" fill="none" stroke="'+rawColours[j]+'" stroke-width="1.4" opacity="'+(j===0?".7":"1")+'"/>';
   });
   s+=svgText(19,285,"黄：励磁基准　青：原始 SIN　粉：原始 COS",{size:14});
   const range=f==="swap"?180:8, ey=e=>351-24*e/range;
   let d="";
   for(let i=0, prev=0;i<=360;i++){
     const error=resolver(i,p,z,f,cyclesR).error;
     d+=(i>0&&Math.abs(error-prev)<180?"L":"M")+xp(i).toFixed(2)+" "+ey(error).toFixed(2)+" ";
     prev=error;
   }
   s+=line(left,351,right,351,cGrid)+line(xc,327,xc,375,colors[2],1,"4 4");
   s+=svgText(19,316,"感测角残差 / °（范围 ±"+range+"°）",{size:15,fill:cText});
   s+='<path d="'+d+'" fill="none" stroke="'+colors[3]+'" stroke-width="2.6"/>';
   s+=disc(xc,ey(resolver(t,p,z,f,cyclesR).error),4.5,colors[3],"#0b1727");
 }else if(!digital){
   s+=svgText(18,231,"当前采样 S ≈ "+v[0].toFixed(3)+"，C ≈ "+v[1].toFixed(3),{size:15,fill:cText});
   s+=svgText(18,258,"曲线是归一化信号，非真实 ADC 电压。",{size:13});
 }else{
   s+=svgText(18,286,"同一机械角游标对应结构图；电平幅值未标定。",{size:12});
 }
 return s;
}
const model={wrap,circ,elec,hall,hallIndex,abz,abStep,count,gray,ungray,q,sc,analogDecode,sensorData,digitEvents,config,resolver};
if(typeof module!=="undefined"&&module.exports){module.exports=model;return;}
const get=(id)=>document.getElementById(id);
if(!get("ps-choices"))return;
const nameOf=(id)=>config[id].title.split("：")[0];
const measure=id=>["resolver","hall","abz","magnetic","optical","inductive"].includes(id);
let sensor="resolver", angle=Number(get("ps-angle").value), shown=angle, turn=0, animation=0, direction=1, origin=0, previous=0, running=false;
const choices=[...get("ps-choices").querySelectorAll("button")];
const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
let oldMap=null;
const mapButtons = [...document.querySelectorAll('[data-ps-p]')];
function renderMap(r,p,z,f,cycles) {
 const figure=get('ps-map-figure'), reading=get('ps-map-reading');
 const show = !!r && cycles===3 && f==='normal';
 reading.hidden = !show; figure.hidden = !show;
 const preset = show && Math.abs(r.decoded-30)<.01 && z===0;
 mapButtons.forEach(b=>b.setAttribute('aria-pressed',String(preset && Number(b.dataset.psP)===p)));
 if(!show){oldMap=null;return;}
 const a=r.branches, b=a.map(t=>elec(t,p,z));
 const px=t=>39+382*t/360, canAnimate=oldMap && oldMap.p!==p && oldMap.phase===r.decoded && oldMap.z===z && !reduced.matches;
 const shape = (attribute,prior,next) => canAnimate && prior!==next ? '<animate attributeName="'+attribute+'" from="'+px(prior)+'" to="'+px(next)+'" dur="0.32s"/>' : '';
 const color = ['#6de3ed','#ffa6c4','#f9ca71'], dash=['','7 3','2 3'];
 const svg=get('ps-map-diagram'), clampLabel=t=>Math.max(43,Math.min(417,px(t)));
 const plotLabel=(t,y,fill)=>'<text x="'+clampLabel(t)+'" y="'+y+'" text-anchor="middle" font-size="16" font-weight="700" fill="'+fill+'">'+fmt(t,1)+(canAnimate&&y===155?'<animate attributeName="opacity" values="0;0;1" keyTimes="0;0.8;1" dur="0.32s"/>':'')+'</text>';
 // One label per distinct electrical destination. All three colored paths still reach that point.
 const destinations=b.slice(0,r.elecSolutions);
 svg.innerHTML='<path d="M39 48H421M39 129H421" stroke="#7087a3"/><g fill="#d7e5f5" font-size="16"><text x="39" y="28">机械轴角</text><text x="421" y="112" text-anchor="end" stroke="#0d192b" stroke-width="5" stroke-linejoin="round" paint-order="stroke">电机电角</text><text x="39" y="177" font-size="13">0°</text><text x="421" y="177" text-anchor="end" font-size="13">360°</text></g>'
  +a.map((t,i)=>'<line x1="'+px(t)+'" y1="48" x2="'+px(b[i])+'" y2="129" stroke="'+color[i]+'" stroke-width="1.8" opacity=".73"'+(dash[i]?' stroke-dasharray="'+dash[i]+'"':'')+'>'+shape('x2',oldMap?.b[i],b[i])+'</line>').join('')
  +a.map((t,i)=>'<circle cx="'+px(t)+'" cy="48" r="4.5" fill="'+color[i]+'"/>'+plotLabel(t,70,color[i])).join('')
  +b.map((t,i)=>'<circle cx="'+px(t)+'" cy="129" r="'+(r.elecSolutions===1?10-i*3:4.5)+'" fill="'+(r.elecSolutions===1?'none':color[i])+'" stroke="'+color[i]+'" stroke-width="1.5">'+shape('cx',oldMap?.b[i],t)+'</circle>').join('')
  +destinations.map((t,i)=>'<g class="ps-map-destination">'+plotLabel(t,155,destinations.length===1?'#edf5ff':color[i])+'</g>').join('');
 svg.setAttribute('aria-label','将三个机械轴角映射到 '+r.elecSolutions+' 个不同电角：'+destinations.map(t=>fmt(t,1)).join('、'));
 get('ps-map-key').innerHTML=a.map((t,i)=>'<span style="color:'+color[i]+'">'+fmt(t,1)+' 轴角 → '+fmt(b[i],1)+' 电角</span>').join('');
 reading.textContent='旋变相位 '+fmt(r.decoded,1)+' · '+p+' 对极 · 3 个机械候选 → '+r.elecSolutions+' 个不同电角';
 oldMap={b,p,phase:r.decoded,z};
}
function render(sync=false){
 const p=Number(get("ps-poles").value), z=Number(get("ps-offset").value), f=get("ps-fault").value, cycles=Number(get("ps-resolver-r").value)||1;
 if(sync){turn=Math.floor(angle/360)*360;shown=Math.min(359.9,Math.round((angle-turn)*10)/10);get("ps-angle").value=String(shown);}
 const mech=shown,d=sensorData(sensor,angle,p,z,f,origin,direction,cycles);
 get("ps-angle-out").value=fmt(mech);get("ps-offset-out").value=fmt(z,0);
 get("ps-read-mech").textContent=fmt(mech);get("ps-read-elec").textContent=fmt(d.te);
 get("ps-read-sensor").textContent=d.read;get("ps-read-err").textContent=d.err;
 get("ps-read-label").textContent=d.label;get("ps-cell-label").textContent=d.tail;
 get("ps-wave-type").textContent=d.labelPlot;get("ps-current").textContent=d.note;
 const r=sensor==="resolver"?resolver(angle,p,z,f,cycles):null;
 renderMap(r,p,z,f,cycles);
 get("ps-resolver-detail").hidden=!r;
 if(r)get("ps-resolver-detail").textContent="真实感测相位 "+fmt(r.phase)+"；S = "+r.s.toFixed(3)+"，C = "+r.c.toFixed(3)+"；感测角残差 "+fmt(r.error)+"。";
 get("ps-angle").setAttribute("aria-valuetext",fmt(mech));
 if(!running&&!drag)get("ps-status").textContent=nameOf(sensor)+"；"+d.label.slice(4)+" "+d.read+"；"+d.tail.slice(4)+" "+d.err+"。";
 const s=get("ps-structure"),w=get("ps-wave");
 s.setAttribute("aria-label",nameOf(sensor)+"结构示意，当前机械角 "+fmt(mech));
 w.setAttribute("aria-label",d.labelPlot+"，当前读数 "+d.read+"，"+d.tail.slice(4)+" "+d.err);
 w.setAttribute("viewBox",sensor==="resolver"?"0 0 500 390":"0 0 500 300");
 s.innerHTML=structure(sensor,angle,p,z,f,cycles,direction);w.innerHTML=waveform(sensor,angle,p,z,f,direction,wrap(angle),cycles);
}
function setSensor(id){
 sensor=id;
 for(const b of choices)b.setAttribute("aria-pressed",String(b.dataset.ps===id));
 const c=config[id];
 get("ps-fault").innerHTML=c.faults.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join("");
 get("ps-zero").hidden=id!=="abz";
 get("ps-r-control").hidden=id!=="resolver";
 if(id==="abz")origin=angle;
 get("ps-card").innerHTML='<h3>'+c.title+'</h3><p>'+c.intro+'</p><div class="ps-steps">'+c.parts.map(([h,t])=>'<div><b>'+h+'</b><p>'+t+'</p></div>').join("")+'</div><p><strong>怎么试：</strong>'+c.try+'</p><p><strong>怎么查：</strong>'+c.check+'</p>';
 render();
}
function setRun(v){
 running=v;get("ps-run").textContent=v?"暂停":"播放";get("ps-run").setAttribute("aria-pressed",String(v));
 cancelAnimationFrame(animation);previous=0;if(v)animation=requestAnimationFrame(frame);
}
function frame(now){
 if(!running)return;
 if(previous===0||now-previous>=33){
    if(previous)angle+=Math.min(now-previous,90)*.033*direction;
    previous=now;render(true);
 }
 animation=requestAnimationFrame(frame);
}
// Direct pointer manipulation of the rotor; the native range is the keyboard equivalent.
const dial=get("ps-structure");
let drag=null;
function polar(e){
 const m=dial.getScreenCTM();if(!m)return null;
 const q0=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());
 const dx=q0.x-144,dy=139-q0.y;
 return {distance:Math.hypot(dx,dy),theta:wrap(Math.atan2(dy,dx)/R)};
}
dial.addEventListener("pointerdown",e=>{
 const q0=polar(e);
 if(!q0||q0.distance>91||q0.distance<5||!e.isPrimary||e.button!==0)return;
 if(running)setRun(false);
 angle+=circ(q0.theta-wrap(angle));
 drag=e.pointerId;
 dial.setPointerCapture(drag);
 render(true);
});
dial.addEventListener("pointermove",e=>{
 if(drag!==e.pointerId)return;
 const q0=polar(e);
 if(q0&&q0.distance>5){angle+=circ(q0.theta-wrap(angle));render(true);}
});
for(const type of ["pointerup","pointercancel","lostpointercapture"])dial.addEventListener(type,e=>{if(e.pointerId===drag){drag=null;render();}});
get("ps-angle").addEventListener("input",e=>{if(running)setRun(false);shown=Number(e.target.value);angle=turn+shown;render();});
for(const id of ["ps-poles","ps-fault","ps-offset","ps-resolver-r"])get(id).addEventListener("input",()=>render());
get("ps-run").addEventListener("click",()=>setRun(!running));
get("ps-reverse").addEventListener("click",()=>{direction*=-1;get("ps-reverse").setAttribute("aria-pressed",String(direction<0));get("ps-reverse").textContent=direction<0?"回到正向":"反向";render();});
get("ps-zero").addEventListener("click",()=>{origin=angle;render();});
for(const b of choices)b.addEventListener("click",()=>setSensor(b.dataset.ps));
document.addEventListener("visibilitychange",()=>{if(document.hidden&&running)setRun(false);});
if(reduced.matches)get("ps-run").setAttribute("title","动画不会自动播放，可用角度滑块逐点查看");
reduced.addEventListener?.("change",e=>{if(e.matches&&running)setRun(false);});
function handleHash(){
 const hash=location.hash.slice(1);
 if(hash==="resolver-gain"){get("ps-resolver-r").value="1";setSensor("resolver");get("ps-fault").value="gain";render();get("sensor-bench").scrollIntoView();return;}
 if(measure(hash)){
   setSensor(hash);
   get("sensor-bench").scrollIntoView();
 }
}
mapButtons.forEach(b=>b.addEventListener('click',()=>{
 const p=b.dataset.psP;
 if(running)setRun(false);
 const targets=[['ps-poles',p],['ps-offset','0'],['ps-resolver-r','3'],['ps-fault','normal'],['ps-angle','10']];
 if(sensor!=='resolver')setSensor('resolver');
 targets.forEach(([id,value])=>{get(id).value=value;});
 turn=0;angle=shown=10;
 render();
 // Reconcile the generic guide with this direct experiment after the entire state is set.
 get('ps-poles').dispatchEvent(new Event('change',{bubbles:true}));
}));
get('ps-map-controls').hidden = false;
window.addEventListener("hashchange",handleHash);
setSensor(sensor);handleHash();
})();
