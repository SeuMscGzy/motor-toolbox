(function(root){
  'use strict';
  const val=(id,value,event='input')=>['#'+id,'input',value,event];
  const check=(id,value,event='input')=>['#'+id,'check',value,event];
  const press=(sel,value=true)=>[sel,'press',value];
  const guide=(highlight,note,actions)=>({highlight,note,actions});
  const hh=(key,view,h5=true,h7=true,angle=30)=>[
    val('hh-case',key),val('hh-view',view),check('hh-h5',h5),check('hh-h7',h7),['#hh-angle','setup',angle]
  ];
  const ps=(sensor,angle,fault='normal',r=1)=>[
    press('#ps-run',false),press('#ps-reverse',false),press('[data-ps="'+sensor+'"]'),
    val('ps-poles',4),val('ps-offset',0),val('ps-resolver-r',r),val('ps-fault',fault),
    ...(sensor==='abz'?[val('ps-angle',0),['#ps-zero','action',true]]:[]), val('ps-angle',angle)
  ];
  const or=(motion,time,mix=false)=>[
    press('#or-play',false),val('or-case','crossing','change'),val('or-motion',motion,'change'),
    check('or-mix',mix,'change'),val('or-time',time)
  ];
  const dt=(d,td,t)=>[val('duty',d),val('deadtime',td),val('cursor',t)];
  const sw=(m,theta,b,h,state='110',pct=50)=>[val('m',m),val('angle',theta),val('f',20),val('b',b),val('h',h),val('sample-state',state,'change'),val('sample-fraction',pct)];
  const ft=(f,w,n)=>[val('frequency',f),val('third',0),val('fifth',0),val('window',w),val('samples',n),check('dc',false)];
  const lm=(n,u,d,q)=>[val('rpm',n),val('bus',u),val('id',d),val('iq',q)];
  const rl=(limit,preset)=>[val('R',1),val('L',2),val('fc',200),val('ts',100),val('U',limit),val('I',4),check('compare',true),['#'+preset,'action',true]];
  const lessons=[
    {id:'current-design',watch:['#form','#stress','#reset','#design-tick'],force:['#stress','#reset'],steps:[
      guide('#tick-cursor','读 k=0：两组命令约 10.053 V。无额外延迟立即施加；延迟组的实际电压先为 0。',rl(12,'reset')),
      guide('#tick-cursor','不改参数，观察游标移到 k=1：即时组电流约 0.490 A，延迟组仍为 0。此时延迟组才施加 k=0 的命令。',[...rl(12,'reset'),val('design-tick',1)]),
      guide('#reading','只把电压上限降到 3 V。R×4 A 需要 4 V，不能靠调 Kp、Ki 补足；看 4 A 指令线和约 3 A 的趋近值。',rl(3,'stress'))
    ]},

    {id:'limits',watch:['#rpm','#bus','#id','#iq','#reset','[data-preset]'],force:['#reset','[data-preset]'],steps:[
      guide('#v-term-q','零转速时此模型无速度相关电压，q 轴仅为 5 V。电压边界远超画布，不表示没有约束。',lm(0,400,0,100)),
      guide('#voltage','电流仍为 100 A，仅升到 3000 rpm；电压模 133.4 V，低于 230.9 V。',lm(3000,400,0,100)),
      guide('#headroom','仅升速到 6000 rpm，电流点没动，电压边界已越过该点；余量 −32.0 V。',lm(6000,400,0,100)),
      guide('#voltage-terms','保持转速、母线、Iq，只改 Id 为 −150 A。q 轴磁链相关项减小，同时电流模增至 180.3 A。',lm(6000,400,-150,100)),
      guide('#status','换工况做反证：Id＝−195 A、Iq＝70 A，只超电流，电压还有约 102.5 V 余量。',lm(6000,400,-195,70)),
      guide('#status','最后是双超限反例。−200 A 与 200 A 各轴看似未超 200 A，但合成电流 282.8 A，需要电压也超限。',lm(6000,400,-200,200))
    ]},

    {id:'deadtime',watch:['#duty','#deadtime','#cursor','#play','#reset','[data-preset]'],force:['#play','#reset','[data-preset]'],steps:[
      guide('#scope','命令占空比 50%；无死区时两路各 25 μs，25 μs 处刚好交接，逻辑模型无留白。',dt(50,0,25)),
      guide('#cursor-state','插入 2 μs；光标仍在 25 μs。上管已关，下管命令虽高，门极输出要到 27 μs 才变高。',dt(50,2,25)),
      guide('#cursor-state','只把光标移到 27 μs。两路有效宽度仍各 23 μs；下管恰从这一点开始变高。',dt(50,2,27)),
      guide('#upper-width','5 μs 的上管命令短于 8 μs 的延迟，上管输出整段消失；下管从 13 μs 起高电平。',dt(10,8,6)),
      guide('#cursor-state','保持延迟 8 μs，但命令在稳态恒定为 100%。此时没有重复边沿；图不是从别的占空比切换到这一状态。',dt(100,8,25))
    ]},
    {id:'sampling',watch:['#angle','#m','#f','#b','#h','#sample-state','#sample-fraction','#edge','#center'],force:['#edge','#center'],steps:[
      guide('#budget','中线工况：首个 100 与 110 分别约 9.375 μs，两者都能留出 6.575 μs 触发起点余量。',sw(.75,30,1.8,1)),
      guide('#budget','仅改变参考角到 3°。110 仍出现，但首段只有约 0.981 μs，不够放下 1.8+1 μs，不能凑齐两种独立读数。',sw(.75,3,1.8,1)),
      guide('#timeline','替换为短驻留对照：两个有效状态首段都恰好 1 μs；0.5 μs 避让与 0.5 μs 保持用完全部时间。没有正裕量，所以没有青色触发区间，也没有黄色保持窗。',sw(.08,30,.5,.5)),
      guide('#timeline','只提高 m 到 0.10。两个首段都长到 1.25 μs，可触发区间长 0.25 μs。把 100 状态的黄条放到最晚触发点，保持窗刚好在段尾结束。',sw(.10,30,.5,.5,'100',100))
    ]},
    {id:'fourier',watch:['#frequency','#third','#fifth','#window','#samples','#dc','#coherent','#leaky'],force:['#coherent','#leaky'],steps:[
      guide('#fft-bins','256 点矩形窗，64 Hz 整点：64 Hz 频点读 1.0000 V。此处只有基波，没有选择三次、五次或直流。',ft(64,'rect',256)),
      guide('#fft-bins','只改成 66.5 Hz。最近频点是 68 Hz，不是实际输入频率；远处的 52 Hz 仍有约 0.091 V。',ft(66.5,'rect',256)),
      guide('#fft-bins','只改 Hann 窗。52 Hz 从约 0.091 降到 0.007 V，但 64 Hz 近邻从约 0.479 升到 0.772 V。',ft(66.5,'hann',256)),
      guide('#fft-bins','样本从 256 增到 512，采样率不变。此时有 66 Hz 频点（约 0.960 V），仍不能把 66 Hz 当成精确频率。',ft(66.5,'hann',512))
    ]},

    {id:'sequence',watch:['#hh-case','#hh-view','#hh-h5','#hh-h7'],steps:[
      guide('#hh-spectrum','只保留 5 次，横轴是电气阶次。a 通道只有第 5 阶；单看这一幅实数谱还不能判断旋向。',hh('sequence','phase',true,false)),
      guide('#hh-vector','仍然只有原来那一个 5 次分量，换到同步 dq 后是 −6 阶。看矢量方向，再看幅值谱：实数谱只显示 6，负号表示相对于坐标轴的旋向。',hh('sequence','dq',true,false)),
      guide('#hh-spectrum','关闭 5 次、只保留 7 次。幅值谱也有第 6 阶，但这是 +6，就是为什么只凭一个谱峰位置分不出来。',hh('sequence','dq',false,true)),
      guide('#hh-spectrum','改看同相等幅的三次。以 a−b 观察，三次抵消；切到 a 通道又能看到。是否抵消取决于三路的幅相，而不是“频率恰好等于三倍”本身。',hh('third-balanced','line')),
      guide('#hh-spectrum','只把 B 路的三次从峰值 2 V 减到 1.5 V。现在 a−b 的三次为 0.5 V，基波仍为约 17.321 V。这里演示的是线电压中的差模三次。',hh('third-mixed','line')),
      guide('#hh-half-pair','理想读数在 90° 为 +10 A、在 270° 为 −10 A，和为零。相谱只有 10 A 基波。',hh('gain-ideal','phase',true,true,90)),
      guide('#hh-peaks','保持真实电流不变，仅让正负半周增益不同。看半周和是否为零，再看 a 相新出现的直流、2 阶和 4 阶。',hh('gain-skew','phase',true,true,90)),
      guide('#hh-signed-order','保持同一组三相读数，只换 Park 坐标。实谱的 3 阶折叠了两个方向；复谱保留 −3/+3。',hh('gain-skew','dq',true,true,90)),
      guide('#hh-peaks','回到理想三相读数，使用正确的电角。q 轴恒为 −10 A；幅值谱直流显示 10 A。',hh('gain-ideal','dq',true,true,90)),
      guide('#hh-park-angle','三相读数不变，只把已经是电角的值再乘 4。90° 折成 0°；d/q 矢量与频谱同步改变，查看复谱的 −3 阶。',hh('gain-double','dq',true,true,90))
    ]},
    {id:'collision',watch:['[data-he-case]'],steps:[
      guide('#he-observed','先记清两行的单位：电流 A 和转矩 N·m。虽然都落在 1,200 Hz，但不能把不同通道的幅值加起来。', [press('[data-he-case="base"]')]),
      guide('#he-prediction','只改转速。齿槽和电气 6× 都移到 960 Hz，混叠仍在 1,200 Hz；这一步只能拆出固定频率一侧。', [press('[data-he-case="speed"]')]),
      guide('#he-observed','恢复原转速，只把记录采样率从 4,096 Hz 调到 8,192 Hz。1,200 Hz 的物理候选不动，5,296 Hz 干扰折到 2,896 Hz，仍是混叠。', [press('[data-he-case="capture"]')]),
      guide('#he-result','频率相同的贡献可能相长或相消。补偿会改变合成幅值，但剩余峰不能反推成唯一根因；另有断驱拖动可做转矩侧对照。', [press('[data-he-case="comp"]')])
    ]},
    {id:'position',watch:['#ps-choices','#ps-angle','#ps-fault','#ps-resolver-r','#ps-poles','#ps-offset','#ps-run','#ps-reverse','#ps-zero','#ps-structure'],steps:[
      guide('#ps-wave','先看单速旋变：转轴在 45°，理想解调 S 与 C 相等，图中的同一条游标同时标出波形和读数。',ps('resolver',45)),
      guide('#ps-wave','转轴仍在 45°，只给 SIN 通道增加 25% 增益。机械解码显示 51.3°，电机为 4 对极，右侧电角残差显示 25.4°。',ps('resolver',45,'gain')),
      guide('#ps-resolver-detail','改为三速旋变、机械角 25°。感测相位是 75°；多速只给一个周期内的位置，三个机械候选不能只靠这一路读数区分。',ps('resolver',25,'normal',3)),
      guide('#ps-wave','切到三路霍尔。图中是离散码而不是正余弦；电机每一电气圈分六个示意扇区，单个码不能给出扇区内的连续角。',ps('hall',25)),
      guide('#ps-wave','比较 A/B 的先后关系和 Z 的单圈索引；计数取决于所设原点，先不要读成绝对角。',ps('abz',90)),
      guide('#ps-read-err','磁编码器的角误差随轴角变化；这是示意偏心模型，不是芯片误差规格。',ps('magnetic',60,'ecc')),
      guide('#ps-wave','对照最低码位与解码角：即使码能解出角，也不一定是正确位置。',ps('optical',45,'stuck')),
      guide('#ps-current','同一正余弦读数对应多个机械扇区；除以周期数并没有消除上电歧义。',ps('inductive',25,'multi'))
    ]},
    {id:'ramp',watch:['#or-case','#or-motion','#or-time','#or-mix','#or-play'],steps:[
      guide('#or-hz','稳在 1500 rpm，两源都落在 600 Hz。仅凭这张等时间 FFT 的峰位置，无法区分两者。',or('steady',500)),
      guide('#or-track','切换到线性升速并把游标放到起点：900 rpm 时随轴分量是 360 Hz，固定项仍为 600 Hz。拖向 1500 rpm 处可以找到交点。',or('ramp',0)),
      guide('#or-order','看同一段升速记录的等角采样：随轴分量收拢在机械 24 阶，固定 600 Hz 扩宽。图中这不是实测故障。',or('ramp',800)),
      guide('#or-hz','最后看混合后的原记录。谱线是两分量叠加后真正算出的 FFT，不是把各自幅值直接相加。',or('ramp',500,true))
    ]}
  ];
  if(typeof module==='object'&&module.exports)module.exports=lessons;
  function init(){for(const cfg of lessons)root.MotorWalkthrough.mount(root.document,cfg);}
  if(root.document)root.document.addEventListener('DOMContentLoaded',init,{once:true});
})(globalThis);
