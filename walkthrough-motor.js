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
      guide('#tick-cursor','两组指令相同，绕组实际承受的电压相差 10.053 V。',rl(12,'reset')),
      guide('#tick-cursor','100 µs 时，第一组已有约 0.490 A 的电流，第二组才开始加电压。',[...rl(12,'reset'),val('design-tick',1)]),
      guide('#reading','电压上限降到 3 V 后，即使取消延迟，4 A 给定也无法达到。',rl(3,'stress'))
    ]},

    {id:'limits',watch:['#rpm','#bus','#id','#iq','#reset','[data-preset]'],force:['#reset','[data-preset]'],steps:[
      guide('#v-term-q','零速时电压约束仍在，边界半径已超出图幅。',lm(0,400,0,100)),
      guide('#voltage','转速升到 3000 r/min，电压需求为 133.4 V，仍有约 97.5 V 余量。',lm(3000,400,0,100)),
      guide('#headroom','转到 6000 r/min，白点留在电流圆内，电压却短缺约 32.0 V。',lm(6000,400,0,100)),
      guide('#voltage-terms','加入 −150 A 直轴电流，电压降至约 186.2 V，电流却增至 180.3 A。',lm(6000,400,-150,100)),
      guide('#status','反过来看，电压还有约 102.5 V 余量，电流已超过上限。',lm(6000,400,-195,70)),
      guide('#status','两轴各为 200 A 时，电流幅值达到 282.8 A，电压也已超限。',lm(6000,400,-200,200))
    ]},

    {id:'deadtime',watch:['#duty','#deadtime','#cursor','#play','#reset','[data-preset]'],force:['#play','#reset','[data-preset]'],steps:[
      guide('#scope','先看理想开关模型。上管和下管各导通 25 µs，在周期中点交接。',dt(50,0,25)),
      guide('#cursor-state','25 µs 时上管已关断，下管要等到 27 µs 才收到开通脉冲。',dt(50,2,25)),
      guide('#cursor-state','27 µs 是下管高电平的起点。两路门极的有效脉宽都为 23 µs。',dt(50,2,27)),
      guide('#upper-width','5 µs 的上管命令在等待结束前就已撤销，因此上管没有开通。',dt(10,8,6)),
      guide('#cursor-state','恒定命令进入稳态后不再出现开通边沿，模型不再扣去 8 µs。',dt(100,8,25))
    ]},
    {id:'sampling',watch:['#angle','#m','#f','#b','#h','#sample-state','#sample-fraction','#edge','#center'],force:['#edge','#center'],steps:[
      guide('#budget','100 和 110 各有一段 9.375 µs 的连续时间，采集起点都能移动 6.575 µs。',sw(.75,30,1.8,1)),
      guide('#budget','靠近扇区边界时，110 仍在切换序列里，单段却只剩 0.981 µs。',sw(.75,3,1.8,1)),
      guide('#timeline','等待和采集恰好占满 1 µs。最早与最晚起点重合，可调余量为零。',sw(.08,30,.5,.5)),
      guide('#timeline','调制深度增至 0.10，可选起点的范围增至 0.25 µs。',sw(.10,30,.5,.5,'100',100))
    ]},
    {id:'fourier',watch:['#frequency','#third','#fifth','#window','#samples','#dc','#coherent','#leaky'],force:['#coherent','#leaky'],steps:[
      guide('#fft-bins','64 Hz 恰好落在第 16 个频点，单边谱峰为 1.0000 V。',ft(64,'rect',256)),
      guide('#fft-bins','把输入改为 66.5 Hz。邻近的 68 Hz 和 64 Hz 两个频点都出现了读数。',ft(66.5,'rect',256)),
      guide('#fft-bins','换用 Hann 窗，52 Hz 附近的旁瓣降低，主峰附近却变宽了。',ft(66.5,'hann',256)),
      guide('#fft-bins','样本数增到 512，频点间隔减为 2 Hz，66 Hz 处的读数约为 0.960 V。',ft(66.5,'hann',512))
    ]},

    {id:'sequence',watch:['#hh-case','#hh-view','#hh-h5','#hh-h7'],steps:[
      guide('#hh-spectrum','a 相每个电周期振荡五次，五次谐波峰值为 2 V。',hh('sequence','phase',true,false)),
      guide('#hh-vector','换到同步坐标系，五次负序变为 −6 阶，沿原转向的反方向旋转。',hh('sequence','dq',true,false)),
      guide('#hh-spectrum','七次正序在同步坐标系中为 +6 阶，与前例同频而反向。',hh('sequence','dq',false,true)),
      guide('#hh-spectrum','三相共同的三次分量在线电压中相消，三相平均值里却仍然存在。',hh('third-balanced','line')),
      guide('#hh-spectrum','把 b 相三次分量减小 0.5 V，线电压中便出现 0.5 V 的三次分量。',hh('third-mixed','line')),
      guide('#hh-half-pair','理想正弦在 90° 和 270° 处分别为 +10 A 和 −10 A，两个读数相加为零。',hh('gain-ideal','phase',true,true,90)),
      guide('#hh-peaks','正负半周的增益相差 12 个百分点，90° 与 270° 的读数之和变为 1.2 A。',hh('gain-skew','phase',true,true,90)),
      guide('#hh-signed-order','同一组三相电流在 d、q 轴上出现 3 阶波动，复数谱可以把两个方向分开。',hh('gain-skew','dq',true,true,90)),
      guide('#hh-peaks','使用正确电角度时，d 轴为零，q 轴始终为 −10 A。',hh('gain-ideal','dq',true,true,90)),
      guide('#hh-park-angle','把已经换算好的电角度再乘 4，相电流仍是正弦，复数谱却多了 −3 阶。',hh('gain-double','dq',true,true,90))
    ]},
    {id:'collision',watch:['[data-he-case]'],steps:[
      guide('#he-observed','同一条 1200 Hz 刻度上，可能出现电气谐波、齿槽转矩或折返的高频干扰。', [press('[data-he-case="base"]')]),
      guide('#he-prediction','转速降到 2400 r/min 后，两项随转速变化的频率都降到 960 Hz。', [press('[data-he-case="speed"]')]),
      guide('#he-observed','把记录仪采样率加倍，折返峰移到 2896 Hz，与轴同步的峰仍为 1200 Hz。', [press('[data-he-case="capture"]')]),
      guide('#he-result','减小死区引起的分量后，剩余峰的高度还取决于其他分量的相位。', [press('[data-he-case="comp"]')])
    ]},
    {id:'position',watch:['#ps-choices','#ps-angle','#ps-fault','#ps-resolver-r','#ps-poles','#ps-offset','#ps-run','#ps-reverse','#ps-zero','#ps-structure'],steps:[
      guide('#ps-wave','机械角为 45° 时，正弦和余弦两路解调值相等，四对极电机的电角为 180°。',ps('resolver',45)),
      guide('#ps-wave','正弦通道增益增大 25% 后，机械角仍为 45°，读数变为约 51.3°。',ps('resolver',45,'gain')),
      guide('#ps-resolver-detail','三速旋变读到 75°，对应的机械角可能为 25°、145° 或 265°。',ps('resolver',25,'normal',3)),
      guide('#ps-wave','三路霍尔信号把转子定位到一个 60° 电角扇区。',ps('hall',25)),
      guide('#ps-wave','转轴从零位转到 90°，按图示的四倍频计数，共经过 8 个边沿。',ps('abz',90)),
      guide('#ps-read-err','偏心造成的读数偏差会随轴角变化，单点调零只能修正当前位置。',ps('magnetic',60,'ecc')),
      guide('#ps-wave','最低码位被固定在低电平，读出的格雷码仍可能对应一个合法位置。',ps('optical',45,'stuck')),
      guide('#ps-current','一条每转重复三次的电感式轨道，只能给出当前周期内的相位。',ps('inductive',25,'multi'))
    ]},
    {id:'ramp',watch:['#or-case','#or-motion','#or-time','#or-mix','#or-play'],steps:[
      guide('#or-hz','稳速 1500 r/min 时，两种激励都在 600 Hz 处形成峰值。',or('steady',500)),
      guide('#or-track','在升速起点，两项相隔 240 Hz。指针移到 1500 r/min 时，两条轨迹相交。',or('ramp',0)),
      guide('#or-order','把同一段升速记录按相等转角重排，随轴振动集中在 24 阶。',or('ramp',800)),
      guide('#or-hz','打开混合信号，在同一条测量记录中寻找两种周期特征。',or('ramp',500,true))
    ]}
  ];
  if(typeof module==='object'&&module.exports)module.exports=lessons;
  function init(){for(const cfg of lessons)root.MotorWalkthrough.mount(root.document,cfg);}
  if(root.document)root.document.addEventListener('DOMContentLoaded',init,{once:true});
})(globalThis);
