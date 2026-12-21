/* Algebra for the worked measurements. Inputs use the units next to each field.
 * Only the waveform desk reads user files. No values are persisted or transmitted. */
(function(root,factory){
  'use strict';
  const api=factory();
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  else root.MotorMeasurements=api;
})(globalThis,function(){
  'use strict';
  const ok=(test,text)=>{if(!test)throw new RangeError(text);};
  const positive=(...args)=>ok(args.every(x=>x>0),'这些量应为正数，请核对输入和单位。');
  const nonnegative=(...args)=>ok(args.every(x=>x>=0),'时间或幅值不能为负。');
  const count=(...args)=>ok(args.every(Number.isSafeInteger),'计数、极对数和序号必须为整数。');
  const result=(rows,note='',chart=null)=>{
    ok(rows.every(r=>Number.isFinite(r[1])),'数值超出可计算范围，请核对量纲。');
    return {rows,note,chart};
  };
  const definitions=Object.create(null);
  function define(key,name,fields,fn,tip=''){definitions[key]={name,fields,fn,tip};}
  function pair(up,un,bus,period,duty){
    ok([up,un,bus,period,duty].every(Number.isFinite),'请填入两个周期均值及工况。');
    positive(bus,period);
    ok(duty>0 && duty<100,'占空比必须在 0% 和 100% 之间。持续钳位时没有可辨识的换向。');
    // Duty is in percent. Keep reversed signs visible; do not silently sort or abs the readings.
    const target=bus*duty/100, odd=(un-up)/2, bias=(up+un)/2-target;
    const plus=(target-up)*period/bus, minus=(un-target)*period/bus, eq=period*odd/bus;
    ok([target,odd,bias,plus,minus,eq].every(Number.isFinite),'电压或周期超出可计算范围。');
    const invalid=up<=0||un<=0||up>=bus||un>=bus||Math.abs(eq)>=period*Math.min(duty,100-duty)/100;
    let note=invalid?'读数或折算时间越出正常通断范围。检查电压参考、削顶和窄脉冲丢失，本组不用于标定。':
      odd<0?'半差为负。检查正负电流标签、测量极性以及是否已经施加补偿，不能直接取绝对值。':
      odd===0?'两次均值相同。这组记录没有可分辨的极性相关误差，仍需检查载波和电流方向。':
      Math.abs(bias)>Math.abs(odd)?'共同残差大于极性相关误差。先复查占空比、母线与通道零偏。':
      '两组读数同时加上同样的零偏，半差不变，中点残差随之改变。折算时间包含随电流换向的压降。';
    return {target,plus,minus,odd,bias,eq,note,invalid,up,un};
  }
  define('deadtime','正负电流配对',[
    ['正电流均值','V',21.744],['负电流均值','V',26.352],['母线电压','V',48],
    ['PWM 周期','µs',50],['上管指令','%',50]],(...v)=>{
    const a=pair(...v);
    ok(!a.invalid,a.note);
    return result([['等效时间',a.eq,'µs'],['电压半差',a.odd,'V'],['中点残差',a.bias,'V'],
      ['正向单独折算',a.plus,'µs'],['负向单独折算',a.minus,'µs'],['理想均值',a.target,'V']],a.note,a);
  },'两次记录取相同的母线、周期和指令，电流等幅反向。电压均为 A 点相对负母线的整周期均值。');
  define('deadtime-edge','开关边沿估算',[
    ['设定死区','µs',2],['开通延迟','µs',.4],['关断延迟','µs',.1]],(d,on,off)=>{
    nonnegative(d,on,off);
    ok(d+on<25&&off<25,'本例指令半周期为 25 µs，延迟已跨过下一个换向点。先核对脉冲是否仍然存在。');
    const dt=d+on-off;
    return result([['脉宽净损失',dt,'µs'],['实际高电平',25-dt,'µs'],['只计边沿的均值',48*(25-dt)/50,'V']],
      dt<0?'脉宽净损失为负，先核对边沿定义和电流方向。':'开通延迟使脉宽缩短，关断延迟使脉宽回长。这里只计边沿移动，不能据此确认上下管的实际互锁时间。',
      {type:'edge',rise:d+on,fall:25+off,command:d});
  },'正电流、48 V、50 µs、上管指令 50%。固定前两项，增大关断延迟，观察后沿和净损失怎样改变。');
  define('deadtime-frequency','双频分离',[
    ['频率一','kHz',10],['电压半差一','V',1.2],['频率二','kHz',20],['电压半差二','V',2.304],['母线电压','V',48],
    ['复核频率','kHz',15],['复核实测半差','V',1.752]],(f1,e1,f2,e2,u,f3,e3)=>{
    positive(f1,f2,f3,u);ok(f1!==f2,'两组开关频率相同，无法确定斜率。');
    ok(f3!==f1&&f3!==f2,'第三档频率需与用于拟合的两点不同。');
    const slope=(e2-e1)/(f2-f1),b=e1-slope*f1;
    const predicted=b+f3*slope;
    return result([['时间项',1000*slope/u,'µs'],['固定压降项',b,'V'],['第三点预测',predicted,'V'],['实测减预测',e3-predicted,'V',4]],
      slope<0||b<-.000001?'斜率或截距为负，检查测量极性及两组温度、电流和脉冲状态。':
        '第三点不参与拟合。将实测与预测之差同测量不确定度比较，另查电流、温度和脉冲是否相近。');
  },'前两档频率用于拟合。只改变复核点的半差，观察时间项与复核残差各自怎样变化。');
  define('deadtime-log','静止稳态日志',[
    ['正向指令线电压','V',5.088],['反向指令线电压','V',-5.088],['同温线间电阻','Ω',.24],
    ['相电流幅值','A',2],['母线电压','V',48],['PWM 周期','µs',50]],(p,n,r,i,u,t)=>{
    positive(r,i,u,t);
    ok(p>0&&n<0&&Math.max(p,-n)<u,'此例的 A 相电流沿正、负方向各取一段，指令线电压应一正一负且未触及母线极限。');
    const half=(p-n)/2,loss=(half-r*i)/2;
    return result([['每臂等效时间',t*loss/u,'µs'],['每臂误差',loss,'V'],['电阻压降',r*i,'V'],
      ['指令半差',half,'V'],['两臂总差额',2*loss,'V'],['指令中点',(p+n)/2,'V']],
      loss<0?'指令半差小于电阻压降。核对电阻温度、实际装载值、转速和电流方向，不能直接取绝对值。':
        '结果为两臂的平均值，包含随方向改变的压降。若实际线间电阻偏大而反算仍用冷态值，等效时间就会被高估。');
  },'静止、稳态、星接，A 与 B 电流等幅反向，C 相近似为零。用两相装载占空比之差乘母线电压，保留符号。');
  define('machine-comparison','计数窗口与滑差',[
    ['每转计数','计数',4000],['窗口增量','计数',9800],['时间窗','ms',100],['基波频率','Hz',50],['极对数','对',2]],(n,c,ms,hz,p)=>{
    count(n,c,p);positive(n,ms,p,hz);const speed=60000*c/n/ms,ns=60*hz/p;
    return result([['轴转速',speed,'r/min'],['转差率',100*(1-speed/ns),'%'],['一计数对应',60000/n/ms,'r/min']],
      '磁场正向旋转。负转差率表示轴的同向速度超过同步转速。');
  });
  define('hw-motor','星接三相电阻',[
    ['AB 线间','mΩ',246],['BC 线间','mΩ',240],['CA 线间','mΩ',246]],(ab,bc,ca)=>{
    positive(ab,bc,ca);const a=(ab+ca-bc)/2,b=(ab+bc-ca)/2,c=(bc+ca-ab)/2;
    ok(Math.min(a,b,c)>0,'反算出非正支路电阻，请核对接线、读数与表笔补偿。');
    return result([['A 相',a,'mΩ'],['B 相',b,'mΩ'],['C 相',c,'mΩ']],'三角形连接时，以上为端口等效的星形支路。');
  });
  define('hw-inverter','两档损耗反算单次开关能量',[
    ['频率一','kHz',10],['损耗一','W',2],['频率二','kHz',20],['损耗二','W',3]],(a,b,c,d)=>{
    positive(a,c);nonnegative(b,d);ok(a!==c,'需要两档不同的频率。');
    const k=(d-b)/(c-a),p=b-a*k;
    return result([['每对开关能量',1000*k,'µJ'],['频率无关项',p,'W']],k<0||p<0?'拟合出现负损耗，请复查工况和损耗口径。':'假设同一器件每周期各开通和关断一次，其他损耗相同。');
  });
  define('hw-dc-link','预充电曲线估算电容量',[
    ['电源电压','V',48],['串联电阻','Ω',10],['起始电压','V',24],['末端电压','V',36],['经过时间','ms',13.86]],(us,r,a,b,dt)=>{
    positive(us,r,dt);ok(a>=0&&a<b&&b<us,'需满足 0 ≤ 起始电压 < 末端电压 < 电源电压。');
    const tau=dt/Math.log1p((b-a)/(us-b));
    return result([['等效电容',tau/r,'mF'],['时间常数',tau,'ms']],'只用于回路未切换、后级取电可忽略的电阻预充区间。');
  });
  define('hw-gate-drive','自举压降斜率与有效容量',[
    ['时刻一','µs',20],['压降一','V',1],['时刻二','µs',100],['压降二','V',1.8],['开通电荷','nC',80]],(a,x,b,y,q)=>{
    positive(q);nonnegative(a,x);ok(b>a&&y>=x,'第二时刻应更晚，保持期间的累计压降应不减。');
    const k=(y-x)/(b-a),v=x-k*a;ok(v>0,'外推压降不为正。请核对开通起点和刷新过程。');
    return result([['有效容量',q/v,'nF'],['持续电流',k*q/v,'mA'],['开通压降',v,'V']]);
  });
  define('hw-thermal','铜绕组电阻法测温',[
    ['冷态温度','°C',25],['冷态电阻','Ω',.260],['热态电阻','Ω',.290]],(c,x,y)=>{
    positive(x,y);ok(c>-235,'冷态温度超出本例线性模型。');
    const h=(235+c)*y/x-235;
    return result([['平均温度',h,'°C'],['相对冷态温升',h-c,'K']],h<c?'对应负温升。复核温度、测点和电阻顺序。':'线性铜温换算。两次电阻取同一对端子，结果不代表绕组热点。');
  });
  define('thermal','三点温升法',[
    ['初温','°C',25],['第二点','°C',40.74],['第三点','°C',50.28],['等间隔','s',100],['恒定损耗','W',20]],(x,y,z,t,p)=>{
    positive(t,p);const r=(z-y)/(y-x);ok(y>x&&r>0&&r<1,'需要升温且后一个等长区间的温升小于前一个。');
    const tau=-t/Math.log(r),R=(y-x)/((1-r)*p);
    return result([['时间常数',tau,'s'],['热阻',R,'K/W'],['热容',tau/R,'J/K']],'初始温度与环境温度相同。两次增量过于接近时，较小的测温误差也会显著改变结果。');
  });
  define('thermal-duty','间歇温升的谷值外推',[
    ['起始温升','K',0],['第一轮末','K',9.55],['第二轮末','K',13.06]],(x,y,z)=>{
    const q=(z-y)/(y-x);ok(q>0&&q<1,'相邻温升增量应同号且逐轮缩小，读数完全相同时无法估计比例。');
    return result([['最终谷值',x+(y-x)/(1-q),'K'],['相邻增量比',q,'']],'需用后续同相位读数复核，轮内最高温升应另查。');
  });
  define('selection','同速下的等效惯量',[
    ['转矩一','N·m',2.8],['加速度一','rad/s²',40],['转矩二','N·m',1.2],['加速度二','rad/s²',-40]],(m,a,n,b)=>{
    ok(a!==b,'两段加速度相同，无法求出惯量。');const j=(m-n)/(a-b);
    ok(j>0,'辨识惯量不为正，请核对转矩符号、测量时刻和附加制动。');
    return result([['等效惯量',j,'kg·m²',5],['负载转矩',m-j*a,'N·m']],'要求两段同转向、同转速，且负载转矩相同。');
  });
  define('literature','由开路线电压求永磁磁链',[
    ['基波有效值','V',30],['机械转速','r/min',1000],['极对数','对',4]],(u,n,p)=>{
    count(p);positive(p,n);nonnegative(u);const peak=u*Math.sqrt(2/3),we=2*Math.PI*n*p/60;
    return result([['相电压峰值',peak,'V'],['电角速度',we,'rad/s'],['永磁磁链',peak/we,'Wb',5]],'按星接绕组的正弦开路基波换算。');
  });
  define('hw-current-chain','双极性标定与留点复核',[
    ['参考幅值','A',10],['正向原码','码',2668],['负向原码','码',1427],['独立参考','A',5],['独立读数','码',2364]],(a,h,l,q,c)=>{
    positive(a);ok(h!==l,'两个标定码相同，不能确定测量增益。');
    ok([h,l,c].every(x=>x>0&&x<4095),'本例采用 12 位 ADC。满码、零码或越界的样本不能用于线性标定。');
    const k=(h-l)/(2*a),z=(h+l)/2;
    return result([['灵敏度',k,'码/A'],['零点',z,'码'],['独立点残差',(c-z)/k-q,'A',4]],'正负两个标定电流的大小相等。原码可以是平台均值。');
  });
  // Relative to the start of one uninterrupted switching state, in µs.
  // Both the waveform and the editable calculation use this same interval.
  function samplingWindow(t,w,a,g){
    nonnegative(t,w,g);positive(a);
    const required=w+a+g;
    const tol=16*Number.EPSILON*Math.max(t,required);
    const margin=Math.abs(t-required)<=tol?0:t-required;
    const lo=w+a,hi=margin===0?lo:t-g;
    const centered=margin>=0&&t/2+tol>=Math.max(lo,g);
    return {required,margin,centered,lo,hi};
  }
  define('current-sensing','单个连续矢量段的采样裕量',[
    ['连续驻留','µs',9.375],['沿后等待','µs',2],['采集时间','µs',.8],['尾端预留','µs',.5]],(t,w,a,g)=>{
    const {required,margin,centered,lo,hi}=samplingWindow(t,w,a,g);
    const time=n=>String(+n.toFixed(6));
    const note=margin<0?'无法放下整个采集区间。这一段应标为无效。':
      margin===0?'只能在段首后 '+time(lo)+' µs 进入保持，没有额外的时序余量。':
      '从段首计时，允许在 '+time(lo)+' 至 '+time(hi)+' µs 进入保持。'+
      (centered?'几何中点可用。':'几何中点不在允许范围内。')+'单电阻重构还须检查另一个独立矢量段。';
    return result([['窗口余量',margin,'µs'],['最短驻留',required,'µs']],note);
  });
  define('hw-position','单通道的中心与半幅',[
    ['正峰','V',.9],['负峰','V',-.7],['当前读数','V',.5]],(h,l,x)=>{
    ok(h>l,'最大值应大于最小值。');const mid=(h+l)/2,a=(h-l)/2;
    return result([['中心',mid,'V'],['半幅',a,'V'],['归一化读数',(x-mid)/a,'']],(x>h||x<l)?'读数超出标定峰值，复核整圈覆盖及削顶。':'分别检查两路信号，单路归一化无法判断正交性。');
  });
  define('encoder-resolver','整圈计数与极对数',[
    ['机械圈数','圈',5],['累计增量','计数',5120],['展开电角度增量','°',5400]],(r,c,d)=>{
    count(r,c);ok(r>0,'请填入正的整圈数，方向用带符号的增量表示。');
    const p=Math.abs(d)/(360*r);
    return result([['每转计数',Math.abs(c)/r,'计数'],['极对数估计',p,'']],
      (c*d<0?'计数和参考角方向相反，复核方向定义。':c*d===0?'至少一个通道没有变化，无法确认倍率。':'计数与参考角同向。')+'结果按增量的绝对值计算。偏离整数时复查基准和丢计数。');
  });
  define('sample-pair','两次采样的共同误差与差异',[
    ['基线一','A',4.8],['采样一','A',5.4],['基线二','A',5.2],['采样二','A',4.6]],(a,x,b,y)=>{
    const l=x-a,r=y-b;
    return result([['第一点残差',l,'A'],['第二点残差',r,'A'],['均值误差',(l+r)/2,'A'],['残差半差',(l-r)/2,'A']],
      '把第二次采样改成 5.0 A，检查平均值还剩多少误差。基线应来自同一时刻的独立参考。');
  });
  define('angle-delay','角度零偏与总延迟',[
    ['极对数','对',4],['转速一','r/min',-3000],['角差一','°',-2.6],['转速二','r/min',3000],['角差二','°',4.6],['核对转速','r/min',6000]],(p,n,a,m,b,v)=>{
    count(p);positive(p);ok(m!==n,'两个转速相同，无法区分固定偏角和延迟。');
    const k=(b-a)/(m-n),z=a-n*k;
    return result([['总延迟',1e6*k/(6*p),'µs'],['固定偏角',z,'°'],['核对点总角差',z+v*k,'°'],['核对点延迟角',v*k,'°']],
      k<0?'负值表示待测角领先，请核对角差符号和预补偿。':'核对点用同一组角度定义。将第三点的独立读数和预计总角差比较。');
  },'输入展开后同一分支的电角差，按参考角减待测角取值。');
  define('filter','一阶滤波器的实际参数',[
    ['恒定输入','',1],['上一拍输出','',.090909],['本拍输出','',.173554],['更新间隔','ms',10]],(x,y,z,t)=>{
    positive(t);const a=(z-y)/(x-y);
    ok(a>0&&a<1,'这两点不符合单调一阶更新。避开稳态、饱和或输入变化的区间。');
    return result([['更新系数',a,'',6],['后向欧拉',t*(1-a)/a,'ms'],['精确指数离散',-t/Math.log1p(-a),'ms']],
      '两列时间常数对应不同离散公式，按实际实现核对。');
  });
  define('motor-model','电动与发电的功率平衡',[
    ['电动输入','W',1878.33],['发电输入','W',-1797.33],['q 轴电流幅值','A',15]],(x,y,i)=>{
    ok(x>0&&y<0,'以流入电机为正，电动端填正值、发电端填负值。');positive(i);
    const loss=(x+y)/2;
    return result([['功率半和',loss,'W'],['功率半差',(x-y)/2,'W'],['等效相电阻',loss/(1.5*i*i),'Ω']],
      loss<0?'半和为负。复查符号、转速、铜温及功率测点。':'要求同速、同电流幅值、d 轴电流为零。其他损耗若混入半和，会使等效电阻偏大。');
  });
  define('foc','从旋转坐标反算角差',[
    ['d 轴读数','A',-1.253],['q 轴读数','A',9.921]],(d,q)=>{
    const i=Math.hypot(d,q);ok(i>0,'电流矢量为零，没有可辨识的角度。');
    return result([['电流幅值',i,'A'],['计算角减真实角',Math.atan2(d,q)*180/Math.PI,'°']],
      '仅当独立参考确认真实电流沿正 q 轴时成立。弱磁产生的负 d 轴电流不能直接解读为角差。');
  });
  define('svpwm','由指令还原第一扇区的驻留时间',[
    ['周期','µs',50],['A 相占空比','%',87.5],['B 相占空比','%',50],['C 相占空比','%',12.5]],(t,a,b,c)=>{
    positive(t);ok(100>=a&&a>=b&&b>=c&&c>=0,'本例要求 100% ≥ A ≥ B ≥ C ≥ 0%。变更扇区时需重新确认开关状态。');
    const k=t/100;
    return result([['100 总时长',(a-b)*k,'µs'],['110 总时长',(b-c)*k,'µs'],['零矢量合计',(100-a+c)*k,'µs'],['000 时长',(100-a)*k,'µs'],['111 时长',c*k,'µs']],
      '三路取自同一周期、对称排列且尚未插入死区。三相占空比同时平移，两个有效矢量时长不变。');
  });
  define('modulation-tradeoffs','最小脉宽与电压裕量',[
    ['母线电压','V',300],['周期','µs',50],['最小指令脉宽','µs',2.5],['相电压请求峰值','V',165]],(u,t,m,v)=>{
    positive(u,t);nonnegative(m,v);ok(2*m<t,'上下管的最短脉宽已占满整个周期。');
    const lim=u*(1-2*m/t)/Math.sqrt(3);
    return result([['下限占空比',100*m/t,'%'],['相电压峰值上限',lim,'V'],['请求余量',lim-v,'V']],
      lim<v?'请求超出可用范围。核对峰值所在扇区和限幅前的占空比。':'此处按三相都在切换、上下限对称及线性调制估算。');
  });
  define('identify','稳态电阻与动态电感',[
    ['电流一','A',1],['指令电压一','V',.60],['电流二','A',2],['指令电压二','V',1.1],
    ['瞬时电流','A',1],['支路实际电压','V',.7],['电流变化率','A/s',100]],(a,x,b,y,i,v,k)=>{
    ok(a*b>0&&a!==b,'两档稳态电流须同号且不同，避免跨过压降换向点。');
    ok(k!==0,'电流变化率为零，无法估算电感。');
    const r=(y-x)/(b-a),l=(v-r*i)/k;
    ok(r>0&&l>0,'反算参数不为正，请复核电压口径、电流变化率及反电动势。');
    return result([['电阻',r,'Ω'],['指令截距',x-a*r,'V'],['增量电感',1000*l,'mH']],
      '动态点使用已校正的实际支路电压，且反电动势可忽略。不可重复扣除截距。');
  });
  define('current-loop','一阶电流响应的带宽估计',[
    ['初始值','A',0],['稳态值','A',10],['10% 交点','ms',.042],['90% 交点','ms',.916]],(a,b,x,y)=>{
    ok(a!==b&&y>x,'阶跃幅值不能为零，90% 交点应当晚于 10% 交点。');
    return result([['10% 门限',a+.1*(b-a),'A'],['90% 门限',a+.9*(b-a),'A'],['上升时间',y-x,'ms'],['估算带宽',1000*Math.log(9)/(2*Math.PI*(y-x)),'Hz',1]],
      '仅适用于不饱和、近似单调一阶的闭环响应。变化量为负时同样按变化进度取交点。');
  });
  define('pid','微分滤波器的时间常数',[
    ['上一拍 D 项','',-.18182],['本拍 D 项','',-.16529],['更新间隔','ms',1]],(d,q,t)=>{
    positive(t);const k=q/d;ok(k>0&&k<1,'需选测量值不再变化、D 项同号衰减的两个相邻样本。');
    return result([['衰减比',k,'',5],['滤波时间常数',t*k/(1-k),'ms'],['下一拍预计 D 项',q*k,'',5]],'按本节后向欧拉离散式计算，下一拍测量值保持不变。');
  });
  define('sensorless','反电动势与角度误差上界',[
    ['误差模上限','V',.01],['允许偏角','°',5],['理想幅值','V',.1]],(u,a,e)=>{
    positive(e);nonnegative(u);ok(a>0&&a<90,'允许偏角应在 0° 和 90° 之间。');
    const min=u/Math.sin(a*Math.PI/180);
    const rows=[['所需幅值',min,'V',4],['幅值余量',e-min,'V',4]];
    if(e>u)rows.push(['偏角上界',180*Math.asin(u/e)/Math.PI,'°']);
    return result(rows,e<=u?'误差范围包含原点，无法给出可靠的方向界。':'只计算给定电压误差产生的最不利角偏差，其他延迟需另计。');
  });
  define('weakening','固定电流下的正转电压边界',[
    ['d 轴电流','A',-20],['q 轴电流','A',15],['电角速度','rad/s',1300],['电压上限','V',80]],(d,q,w,limit)=>{
    positive(limit);nonnegative(w);
    const i=Math.hypot(d,q),a=.12*d,b=-.0017*q,c=.12*q,e=.065+.0012*d;
    ok(i<=45,'超过本例 45 A 电流圆，请先核对给定。');
    const A=b*b+e*e,B=a*b+c*e,C=a*a+c*c-limit*limit;
    ok(A>0&&C<0,'本例要求静止电阻压降低于电压上限，且合成磁链非零。');
    const root=Math.sqrt(B*B-A*C);
    const wm=B>0?-C/(root+B):(root-B)/A, u=Math.hypot(a+b*w,c+e*w);
    return result([['电流幅值',i,'A'],['合成电压',u,'V',2],['电压余量',limit-u,'V',2],['电角速度边界',wm,'rad/s',1]],
      '参数沿用文中模型。比较 d 轴电流为 0 和 −20 A 的结果。换算轴速还要知道极对数，热、机械及退磁限制需单独核对。');
  });
  define('regeneration','制动过程能量收支',[
    ['惯量','kg·m²',.0002],['起始角速度','rad/s',100],['末端角速度','rad/s',50],['母线电容','mF',2],['起始电压','V',48],['末端电压','V',52]],(j,a,b,c,x,y)=>{
    positive(j,c);nonnegative(x,y);ok(Math.abs(a)>Math.abs(b),'此处分析转动动能减少的时间段。');
    const k=j*(a*a-b*b)/2,cap=c*(y*y-x*x)/2000;
    return result([['减少的动能',k,'J'],['电容增能',cap,'J'],['尚待解释',k-cap,'J'],['电容增能占比',100*cap/k,'%',1],['全部回灌时电压',Math.sqrt(x*x+2000*k/c),'V']],
      '电容只记录净增能。存在其他功率源、负载做功或母线放电时，占比可以超出 0%～100%。');
  });
  define('hw-protection','两组时标的响应范围',[
    ['异常最早','µs',0],['异常最晚','µs',1],['反馈最早','µs',9],['反馈最晚','µs',10],['示例时限','µs',10]],(a,b,c,d,t)=>{
    ok(b>=a&&d>=c,'事件最晚时刻应不早于最早时刻。');positive(t);
    const lo=c-b,hi=d-a;
    return result([['时差下界',lo,'µs'],['时差上界',hi,'µs']],lo<0?'先后关系有疑问，先复查时基及事件配对。':hi<=t?'在给定区间和时基假设下，反馈时差不超过时限。':lo>t?'时差下界已超过示例时限。':'时差跨过判据，当前记录不足以判断。');
  },'按保守闭区间计算，所有通道误差应已计入。此处只判断反馈时间。');
  define('mpc','单步预测与实测残差',[
    ['当前状态','',0],['已执行输入','',1],['下一拍测量','',.039],['给定','',.5]],(x,u,y,r)=>{
    ok(Math.abs(u)<=1,'本例执行输入在 −1 到 1 之间。');
    const pred=.96*x+.04*u;
    return result([['预测状态',pred,''],['给定减预测',r-pred,''],['实测减预测',y-pred,'']],
      '将执行输入和实测值一起改为 0，再只把输入填成 1，比较错配一个周期产生的残差。');
  });
  define('fixed-point','Q15 的舍入与饱和',[
    ['基准电流','A',20],['输入电流','A',20]],(base,i)=>{
    positive(base);const step=base/32768,v=Math.sign(i)*Math.round(Math.abs(i/base)*32768);
    count(v);const sat=Math.max(-32768,Math.min(32767,v)),wrap=((v%65536+98304)%65536)-32768;
    return result([['相邻步距',1e3*step,'mA',6],['舍入后宽整数',v,'码',0],['饱和结果',sat,'码',0],['回绕结果',wrap,'码',0],['饱和后换算',sat*step,'A',6]],
      '本例恰好半格时向远离零的方向舍入。回绕仅作为错误现象的对照。');
  });
  define('hw-aux-io','同一时刻的差模与共模',[
    ['CAN_H','V',3.5],['CAN_L','V',1.5]],(h,l)=>result([['差模电压',h-l,'V'],['共模电压',(h+l)/2,'V']],
      '同时改变两个数，再只改变一根线的读数。取同一参考点、同一时刻的两路数据。'));
  define('can','32 位毫秒计数器的回绕',[
    ['上一帧计数','ms',4294967280],['当前计数','ms',183],['超时阈值','ms',200]],(x,y,t)=>{
    count(x,y,t);nonnegative(x,y);positive(t);
    ok(Math.max(x,y,t)<2**32,'读数和阈值须小于 2³²。');
    const dt=(y-x+2**32)%2**32;
    return result([['过去时间',dt,'ms',0],['剩余裕量',t-dt,'ms',0]],(dt>=t?'已达到超时条件。':'尚未超时。')+'仅在已知时序且间隔不足一个计数周期时成立。');
  });
  define('hw-bench','触发前后的时间跨度',[
    ['采样率','kSa/s',200],['记录长度','点',80000],['触发索引','',32000]],(f,n,k)=>{
    positive(n,f);count(n,k);ok(k>=0&&k<n,'触发索引从 0 开始，应小于总点数。');
    return result([['采样间隔',1e3/f,'µs'],['触发前',k/f,'ms'],['触发后',(n-1-k)/f,'ms'],['首尾时差',(n-1)/f,'ms']],
      '默认连续均匀采样，触发点恰好落在第 k 个索引处。分段采集应按实际时间戳计算。');
  });
  define('experiment','观察窗之外的误差面积',[
    ['时间常数','s',.2],['窗口内面积','s',.12642],['末端误差','',.36788]],(t,area,x)=>{
    positive(t);nonnegative(area);const more=t*Math.abs(x);
    return result([['剩余面积',more,'s',6],['总面积估计',area+more,'s',6]],
      '仅适用于末端误差随后按单一指数趋近零、没有后续输入的情况。');
  });
  define('test-metrics','四个等间隔误差样本',[
    ['误差一','A',4],['误差二','A',0],['误差三','A',0],['误差四','A',0],['观察线','A',3]],(a,b,c,d,t)=>{
    nonnegative(t);const vals=[a,b,c,d],rms=Math.hypot(...vals)/2,peak=Math.max(...vals.map(Math.abs));
    const rows=[['平均偏差',(a+b+c+d)/4,'A'],['均方根',rms,'A'],['越线样本占比',25*vals.filter(x=>Math.abs(x)>t).length,'%']];
    if(rms>0)rows.push(['峰值因数',peak/rms,'']);
    return result(rows,rms?'按绝对误差严格大于观察线统计。占比没有给出最长连续超限时间。':'全部误差为零，峰值因数无定义。');
  });
  define('spectrum','由轴转速定位电流谐波',[
    ['轴转速','r/min',1500],['极对数','对',4],['采样率','Hz',4000]],(n,p,f)=>{
    count(p);positive(n,p,f);const e=n*p/60;
    return result([['电频率',e,'Hz',2],['三相五次',5*e,'Hz',2],['三相七次',7*e,'Hz',2],['旋转系六倍频',6*e,'Hz',2],['对应机械阶次',6*p,'阶',0]],
      f<=14*e?'采样率不足以分辨最高目标频率，不能把混叠谱线当作七次谐波。':'已满足七次谐波的奈奎斯特条件。还需检查抗混叠、带宽、转速稳定性与相序。单条谱线不能定位故障。');
  });
  define('emc-debug','开关沿附近与其他时段的误帧率',[
    ['沿附近帧数','帧',200],['其中错误','帧',4],['其他帧数','帧',800],['其中错误','帧',2]],(n,x,m,y)=>{
    count(n,x,m,y);positive(n,m);nonnegative(x,y);ok(x<=n&&y<=m,'错误帧数不能超过所在组的总帧数。');
    const rows=[['沿附近',100*x/n,'%'],['其他时段',100*y/m,'%'],['总误帧率',100*(x+y)/(n+m),'%']];
    if(y)rows.push(['两组比值',(x/n)/(y/m),'倍']);
    return result(rows,(y?'':'对照组没有错误，不能给出有限的比值。')+'记录需覆盖两组全部帧。样本较少时结果易波动，分组差异不能独立证明因果。');
  });
  define('timing','按序号核对本次装载',[
    ['本次序号','',18],['采样时刻','µs',75],['写完时刻','µs',101],['装载时刻','µs',150],['实际装载序号','',18]],(id,x,y,z,k)=>{
    count(id,k);nonnegative(id,k);ok(z>=y&&y>=x,'本次记录应满足采样、写完、观察装载依次发生。');
    const rows=[['计算至写完',y-x,'µs'],['写完至观察',z-y,'µs']];
    if(id===k)rows.push(['采样至装载',z-x,'µs']);
    return result(rows,id===k?'序号匹配。本项只计到比较值装载，实际电压边沿还要看载波位置。':'序号不匹配，不能给原样本填写装载延迟。若中间无其他装载且后续组已生效，原样本可能已被覆盖。');
  });
  define('pi','从记录核对退出原上限的时间',[
    ['给定跳变','s',1.5],['末次仍在上限','s',1.87],['首次低于上限','s',1.871]],(t,a,b)=>{
    ok(t<=a&&a<b,'按正向饱和持续至跳变之后的情形输入，相邻两拍的时刻必须递增。');
    return result([['记录延迟',1000*(b-t),'ms'],['相邻间隔',1000*(b-a),'ms']],
      '以首次低于原上限的一拍计。若给定跳变当拍已经退出原上限，则这项延迟直接记作零。');
  });
  define('dob','首次越过扰动变化量的 90%',[
    ['扰动阶跃','s⁻¹',-.8],['跳变时刻','s',3],['前一拍','s',3.58],['前一估计','s⁻¹',-.71775],['后一拍','s',3.59],['后一估计','s⁻¹',-.72091]],(d,t,a,x,b,y)=>{
    ok(d!==0&&t<=a&&a<b,'需要非零阶跃及跳变后的相邻时刻。');
    const hit=x/d<.9&&y/d>=.9;
    const rows=[['目标门限',.9*d,'s⁻¹'],['相邻间隔',1000*(b-a),'ms']];
    if(hit)rows.push(['记录延迟',b-t,'s']);
    return result(rows,hit?'两拍夹住门限。还应核对前面的记录没有提前越线。':'这一对样本没有沿阶跃方向跨过门限，不能用来确定首次达到时间。');
  },'本例从零阶跃，上一拍尚未达到门限。负向阶跃应沿负方向比较。');
  const bit=(label,n)=>[label,'',n,['0','1']];
  define('state','同一拍输入下的 STOP 状态转换',[
    bit('已确认关闭',1),bit('设备静止',1),bit('使能',1),bit('清除请求',0)],(a,z,e,c)=>{
    const ready=a&&z&&e&&!c,armed=!e?1:c||ready?0:a;
    return result([['转入 READY',+ready,'',0],['下一拍 armed',armed,'',0]],
      ready?'本拍只进入 READY，启动输入在后续周期判断。':'本拍保持 STOP。使能关闭时记录关闭确认，使能开启且清除仍有效时撤销确认。');
  },'从健康的 STOP 状态开始。1 表示条件成立，0 表示不成立。只改变第一项，对比故障刚清除和已经重新确认关闭两种记录。');
  define('integration','两次积分回放的首个差异',[
    ['增益','s⁻¹',4],['更新周期','ms',1],['三拍误差','',.5],bit('第二拍有效',0)],(g,t,e,v)=>{
    positive(t);const d=g*t*e/1000;
    return result([['第一拍',d,'',5],['第二拍',d*(1+v),'',5],['第三拍',d*(2+v),'',5],['全有效的末值',3*d,'',5]],
      d===0||v?'当前数值没有可见差异。积分增量为零时，即使冻结也无法从结果分辨。':'对照组始终积分。最早差异出现在第二拍，查该拍的有效位和冻结逻辑。');
  },'积分初值为零，第一、三拍有效。把第二拍的有效位从 0 改为 1，复核丢失无效标记时的结果。');
  define('commissioning','逐位核对本例的软件许可',[
    bit('前置检查完成',1),bit('故障锁存',0),bit('独立新请求',1)],(c,l,s)=>{
    const missing=[!c&&'前置检查未完成',l&&'故障仍锁存',!s&&'缺少新的启动请求'].filter(Boolean);
    return result([['许可位',+!missing.length,'',0]],missing.length?missing.join('，')+'。':'三项同时满足，示例判据输出 1。该读数不代表硬件状态。');
  },'1 表示有，0 表示无。以 101 为基准，每次只改变一位，随后恢复。');
  define('signal-workflow','等间隔时间戳残差',[
    ['标称间隔','ms',1],['时刻 0','ms',0],['时刻 1','ms',.9],['时刻 2','ms',2],['时刻 3','ms',3]],(t,a,b,c,d)=>{
    positive(t);ok(a<b&&b<c&&c<d,'时间戳没有严格递增，先检查重复点、回绕或乱序。');
    return result([['第 1 点残差',b-a-t,'ms'],['第 2 点残差',c-a-2*t,'ms'],['第 3 点残差',d-a-3*t,'ms']],
      '以第 0 点为基准。试把四点改成 0、1、3、4 ms。残差跳变后若保持不变，结合设备序号判断是否缺样。');
  });
  define('hil-verdict','检查缺失反馈对结论的影响',[
    ...[0,0,1,1,2,1].map((v,k)=>[k+' ms','',v,['0','1','?']])],(...y)=>{
    let pass=0,total=0;
    function sweep(i,first){
      if(i===6){total++;if(first>=0&&first<=3)pass++;return;}
      for(const v of y[i]===2?[0,1]:[y[i]]){
        const next=first===-2?-2:v?first===-1?i:first:first>=0?-2:-1;
        sweep(i+1,next);
      }
    }
    sweep(0,-1);
    return result([['可能记录',total,'组',0],['满足判据',pass,'组',0],['违反判据',total-pass,'组',0]],
      (pass===total?'所有可能记录都满足本例采样判据。':pass===0?'所有可能记录都违反判据。':'证据不足，两种结论都有可能。')+'枚举的组数不代表发生概率，也不能判断采样点之间的状态。');
  },'0 表示未禁止，1 表示禁止，? 保留缺测标记。首次禁止不迟于 3 ms，且须持续到最后一个样本。');
  define('fault-diagnosis','由两组快照约束事件顺序',[
    ['A 最后为 0','ms',1],['A 首次为 1','ms',2],['B 最后为 0','ms',2],['B 首次为 1','ms',20]],(a,b,c,d)=>{
    ok(b>a&&d>c,'每个标志最后为 0 的时刻必须早于首次为 1 的时刻。');
    return result([['B 减 A 下界',c-b,'ms'],['B 减 A 上界',d-a,'ms']],
      (c>=b?'A 先于 B。':a>=d?'B 先于 A。':'两个置位区间重叠，无法区分先后。')+'时差取开区间，不包含两端。该判断要求时基已对齐、期间标志没有复位。');
  },'A 为驱动禁止，B 为速度超差。每个事件发生在最后一个 0 之后、首次 1 的时刻或之前。');
  function evaluate(key,values){
    const d=definitions[key];
    ok(d&&Array.isArray(values)&&values.length===d.fields.length&&values.every(Number.isFinite),'请填写全部读数，核对数值、正负号和单位。');
    ok(d.fields.every((f,i)=>!f[3]||Number.isInteger(values[i])&&values[i]>=0&&values[i]<f[3].length),'请按记录中的有效状态选择。');
    return d.fn(...values);
  }
  return {definitions,evaluate,pair,samplingWindow};
});
