'use strict';
// Each calculation reads the selected case or the unrounded live sample, never the formatted meter text.
window.lessonInsight = function (slug, pos, frame, data, q, ms) {
  const v = frame.values;
  const f = (x, digits = 2) => String(Number(x.toFixed(digits))).replace('-', '−');
  switch (slug) {
    case 'machine-comparison': {
      const [ns,n,s]=v, mech=(ns-n)*6*ms/1000;
      if (!pos) return `磁场和转轴均为 ${n} rpm。经过 ${f(ms,1)} ms，两者均转过 ${f(n*ms/60000,3)} 圈，机械角差没有增加。`;
      return `转子电流频率 ${s}% × 50 = ${f(.5*s)} Hz。${f(ms,1)} ms 内轴少转 ${f(mech,1)}° 机械角，折合 ${f(2*mech,1)}° 电角。${s?'':'理想空载时感应电流趋于零。'}`;
    }
    case 'motor-model': {
      const [input,converted,copper]=v;
      return `电端功率减机械转换功率为 ${f(input)} − (${f(converted)}) = ${f(copper)} W。${converted<0?'机械输入功率的一部分转为铜耗，其余部分回馈到电端。':converted>0?'其余输入功率转为机械功率。':'转子静止，电流已稳定，输入功率全部转化为铜耗。'}`;
    }
    case 'foc': {
      const theta = Number(q('[data-park-position]').value);
      return `真实电角 ${theta}°，计算电角 ${f(theta+pos,1)}°。d 轴读数 10 sin(${f(pos,1)}°) ≈ ${f(v[0],3)} A，q 轴读数 10 cos(${f(pos,1)}°) ≈ ${f(v[1],3)} A。`;
    }
    case 'svpwm': {
      const [a,b,z]=v;
      const k=Number(q('[data-svm-split]').value)/100;
      const high=z*k, duty=b+high;
      return `B 相接高的时间为 110 和 111 两种状态的总时长，${f(b/2,3)} + ${f(high/2,3)} ≈ ${f(duty/2,3)} µs。除以 50 µs 得 ${f(duty)}%。A、B 两相的占空比之差为 ${f(a)} 个百分点。`;
    }
    case 'deadtime': {
      const positive = Number(q('[data-leg-direction]').value)>0;
      const high=positive?v[0]:50-v[1];
      const ideal=50*frame.duty, area=48*(high-ideal);
      const result=`高电平 ${f(high)} µs，周期均值 ${f(.96*high)} V。有符号面积 48 × (${f(high)} − ${f(ideal)}) = ${area>0?'+':''}${f(area)} V·µs。`;
      if(frame.duty===0 || frame.duty===1)return result+'整周期钳位，没有换向，不能据此辨识死区。';
      if(!v[0] || !v[1])return result+'有脉冲被吞没，误差受脉宽限制，不能用这一拍标定死区。';
      return result+`按${positive?'正':'负'}电流折算，等效时间为 ${f(Math.abs(area))} ÷ 48 = ${f((positive?-1:1)*area/48)} µs。`;
    }
    case 'modulation-tradeoffs': {
      const [u,sp,sv]=v;
      const range=sp>=0?(sp===0?'SPWM 正好到边界，SVPWM 仍有余量':'两种方式均能合成'):sv>0?'仅 SVPWM 仍在线性区':'SVPWM 正好到边界';
      return `线间基波有效值请求为 √(3/2) × ${f(u,3)} ≈ ${f(u*Math.sqrt(1.5))} V。${range}。`;
    }
    case 'weakening': {
      const {speed,id,iq}=frame.point, {r,ld,lq,flux,imax,umax,p}=data.motor;
      const ud=r*id-speed*lq*iq, uq=r*iq+speed*(flux+ld*id);
      // The white marker is fixed-iq. Compare the same id at the torque
      // requested at id=0 without interpreting an infeasible point as output.
      const k=1.5*p*(flux+(ld-lq)*id),torque=1.5*p*flux*iq;
      const qLoad=torque/k,uLoad=Math.hypot(r*id-speed*lq*qLoad,r*qLoad+speed*(flux+ld*id));
      const base=`电压分量为 ${f(ud)} V 和 ${f(uq)} V，合成 ${f(Math.hypot(ud,uq))} V。`;
      const point=v.some(x=>x<0)?'白点超限，无法维持。':`对应转矩 ${f(k*iq,4)} N·m。`;
      if(!id)return base+point+`若要维持 ${f(torque)} N·m，直轴电流改变后，交轴电流也要重算。`;
      const valid=uLoad<=umax&&Math.hypot(id,qLoad)<=imax;
      return base+point+`同一直轴电流下，${f(torque)} N·m 需交轴 ${f(qLoad)} A、合成电压 ${f(uLoad)} V${valid?'，满足两项限制。':'，仍超限。'}`;
    }
    case 'regeneration': {
      const [speed,e]=v;
      return `转轴还存有 ${f(speed*speed*.0001,3)} J，电容增加 ${f(e,3)} J。末压 √(48² + 2 × ${f(e,3)} ÷ 0.002) ≈ ${f(Math.sqrt(48**2+1000*e),3)} V。`;
    }
    case 'thermal': {
      const [t,p]=v;
      const out=20*(t<200?-Math.expm1(-t/200):(1-Math.exp(-1))*Math.exp(-(t-200)/200));
      return `净热功率 ${f(p)} − ${f(out)} ≈ ${f(p-out)} W。除以 100 J/K，温度斜率约 ${f((p-out)/100,4)} K/s，节点正在${p?'升温':'冷却'}。`;
    }
    case 'literature': {
      return ['只有 400 V 与 230 V 两个数字。先确认各自的测量端点，直接相减的 170 V 还没有可比较的物理意义。','铭牌量取 A、B 两端，绕组量取 A、N 两端。已知为星接，仍需核对两份资料是否都用基波有效值。','平衡正弦、星形连接，A 与 B 相差 120°。两相相量相减，线间有效值应为相有效值的 √3 倍。','230 × √3 ≈ 398.37 V，反向换算 400 ÷ √3 ≈ 230.94 V。两个额定值相容，实际端电压还需测量。'][pos];
    }
    case 'fault-diagnosis': {
      return ['四路均有有效的 0 记录，可用作后续状态的对照。仅凭这一列，无法追溯记录开始前是否发生过短暂变化。','欠压从 0 变 1，其他三项仍为 0。若这些列是轮询快照，变化发生在 0 至 1 ms 之间。','禁止和锁存同列出现，无法区分两者先后。若两路边沿各有 ±0.6 ms 误差，欠压与禁止之差为 1 ± 1.2 ms。','首次读到超差比首次读到禁止晚 20 − 2 = 18 ms。若为边沿时间戳且各偏差不超过 0.6 ms，实际相隔 16.8 至 19.2 ms。','距首次读到欠压已有 100 − 1 = 99 ms。末列欠压已清除，锁存仍为 1，不能据此断言欠压持续了 99 ms。'][pos];
    }
    case 'hw-motor': {
      if (!v || v.length < 2 || !v.slice(0, 2).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const star=frame.connection==='Y';
      const [line, winding]=v, sample=frame.instant;
      const rms=star ? `星接时绕组有效值为 ${f(line)} ÷ √3 ≈ ${f(winding)} V。` :
                       `三角接时绕组有效值等于线电压 ${f(line)} V，约为额定值的 ${f(winding/230,3)} 倍。`;
      if(!sample)return rms;
      const {phase,an,bn,ab}=sample;
      if(!star)return rms+`在 ${phase}° 处，两条曲线的瞬时电压同为 ${f(ab,1)} V。`;
      return rms+`在 ${phase}° 处，线电压的瞬时值为 ${f(an,1)} − (${f(bn,1)}) ≈ ${f(ab,1)} V。`;
    }
    case 'hw-inverter': {
      if (!v || v.length < 3 || !v.slice(0, 3).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const [cond, sw, total] = v;
      if (!(total > 0)) return '图中两项损耗之和为零，无法比较各自占比。';
      const share = 100 * sw / total;
      return `开关损耗占两项小计的比例为 ${f(sw, 3)} ÷ ${f(total, 3)} ≈ ${f(share, 1)}%。${cond === sw ? '青段和金段相等，两项发热一样多' : cond > sw ? '青段更长，沟道导通产生的热量更多' : '金段更长，换向产生的热量更多'}。`;
    }
    case 'hw-dc-link': {
      if (!v || v.length < 1 || !v.slice(0, 1).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const [energy] = v;
      const rest = .721 - energy;
      const comparison = Math.abs(rest) < 1e-8 ? '恰好达到 55 V，储能余量为零' : rest > 0 ? `离 55 V 还可再存 ${f(rest, 3)} J` : `比 55 V 对应的储能多 ${f(-rest, 3)} J`;
      return `电容总储能为 2.304 + ${f(energy, 3)} = ${f(2.304 + energy, 3)} J。${comparison}。`;
    }
    case 'hw-gate-drive': {
      if (!v || v.length < 3 || !v.slice(0, 3).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const [,charge,drop]=v;
      const cap=frame.cap_nF,limit=data.model.limit_V;
      const remaining=limit-drop,room=limit*cap-data.model.gate_nC;
      const check=room<0?'仅栅极充电就超过允许值，缩短保持时间也无济于事。':
        !remaining?'正好达到本例的允许压降，未留设计裕量。':
        remaining>0?'距允许压降还差 '+f(remaining)+' V。':'已超出本例的允许压降 '+f(-remaining)+' V。';
      return `总电荷 ${f(charge)} nC ÷ ${f(cap)} nF = ${f(drop)} V。`+check;
    }
    case 'hw-current-chain': {
      if (!v || v.length < 4 || !v.slice(0, 4).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const [, volts, code, recovered] = v;
      const detail = volts > 3.3 ? '钳位前已超过 3.3 V，回算值低于真实峰值' : Number(pos) === 3 ? '多出的码数来自中点上移' : code === 2048 ? '中点对应零电流' : '原码相对中点的正负给出电流方向';
      return `(${f(code)} − 2048) × 3.3 ÷ (4096 × 0.05) ≈ ${f(recovered, 3)} A。${detail}。`;
    }
    case 'hw-position': {
      if (!v || v.length < 4 || !v.slice(0, 4).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const [s, c, magnitude, degrees] = v;
      if (!(magnitude > 0)) return '正余弦都为零，向量没有确定方向，此时不能给出有效角度。';
      const at=frame.source??30, error=frame.gap??degrees-at;
      const detail = pos===3?'正弦通道反相，模长仍为 1 V。':pos===2?
        (at%90===0?'向量沿坐标轴，方向不受增益差影响。':'正弦幅值乘以 0.8，解算方向偏向横轴。'):
        '两路的增益相等，测量方向不变。';
      return `atan2(${f(s, 4)}, ${f(c, 4)}) ≈ ${f(degrees)}°，相对 ${at}° 的最短角差为 ${f(error)}°。${detail}`;
    }
    case 'hw-aux-io': {
      if (!v || v.length < 3 || !v.slice(0, 3).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const [left, right, ohms] = v;
      const n = left + right;
      if (!n) return '两端都开路，理想直流电阻趋于无穷大，端点电压反射与入射同号。';
      const reflection = right === 0 ? '右端开路，首个反射与入射同号且等幅' : right === 1 ? '右端为 120 Ω，理想反射系数为零' : '右端局部为 60 Ω，电压反射系数为 −1/3';
      return `整线直流电阻为 120 ÷ ${n} = ${f(ohms)} Ω。${reflection}。`;
    }
    case 'hw-thermal': {
      if (!v || v.length < 4 || !v.slice(0, 4).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const [, shell, winding, inner] = v;
      const outer = shell - 25;
      if (!(outer > 0)) return '壳温未高于环境，不能按图中的正向稳态热流计算内外热阻之比。';
      return `绕组温度为 25 + ${f(outer)} + ${f(inner)} = ${f(winding)} °C。内外温差比为 ${f(inner)} ÷ ${f(outer)} = ${f(inner / outer)}，等于这两段热阻之比。`;
    }
    case 'hw-protection': {
      if (!v || v.length < 3 || !v.slice(0, 3).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const total = v[2], low = total - .4, high = total + .4;
      const verdict = high <= 10 ? '上界仍未超过 10 µs' : low > 10 ? '下界已超过 10 µs' : '跨过 10 µs，测量精度不足以判定是否达标';
      return `若首尾各最多偏差 0.2 µs，${f(total)} ± 0.4 µs 对应 ${f(low)} 至 ${f(high)} µs。${verdict}。`;
    }
    case 'hw-bench': {
      if (!v || v.length < 3 || !v.slice(0, 3).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const [rate, total, before] = v;
      if (!(rate > 0)) return '缺少有效的每通道采样率，无法把点数换算成记录时长。';
      const dt=1000/rate,post=total-before;
      if(!post)return '全部采样点都分给了触发前的记录。触发后没有样本，无法判断何时恢复。';
      return `采样间隔为 ${f(dt)} µs。触发后分到 ${f(total)} − ${f(before)} = ${f(post)} ms。若触发点记作第一个样本，末点在 +${f(post-dt/1000,3)} ms。`;
    }
    case 'selection': {
      if (!v || v.length < 4 || !v.slice(0, 4).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const [rpm, torque, , seconds] = v;
      const joules = torque * 2 * Math.PI * rpm / 60 * seconds;
      const work = joules > 0 ? `轴做功约 ${f(joules / 1000)} kJ` : '轴做功为零';
      return `这段${work}。估计铜耗时看转矩平方乘时长，${f(torque)}² × ${f(seconds)} = ${f(torque * torque * seconds)} (N·m)²·s。`;
    }
    case 'thermal-duty': {
      if (!v || v.length < 3 || !v.slice(0, 3).every(Number.isFinite)) return '当前读数不全，无法复算。';
      const [start, peak, end] = v;
      const rise = end - start;
      if (Math.abs(rise) < .01) return `首尾温升都约 ${f(end)} K，相差不足 0.01 K。轮内仍有 ${f(peak)} − ${f(end)} ≈ ${f(peak - end)} K 的峰谷差。`;
      return `整轮净温升约为 ${f(end)} − ${f(start)} = ${f(rise)} K。按图示读数与热容 30 J/K 估算，多存约 ${f(30 * rise, 1)} J 热量。`;
    }
    case 'current-sensing': {
      const k = 3.3/(4096*0.02), ib=(1958-pos)*k;
      return `B 相取两次读数之差，(1958 − ${pos}) × 3.3 ÷ (4096 × 0.02) ≈ ${f(ib,3)} A。${ib===0?'两次相等，B 相恰好无电流。':ib>0?'电流流入电机。':'电流从电机流回桥臂。'}`;
    }
    case 'encoder-resolver': {
      const [count, mechanical, electrical]=v;
      const raw=3*mechanical+15, turns=Math.floor(raw/360);
      return `电角按 3 × (${count}/1024 × 360°) + 15° 计算。${turns?'扣除 '+turns+' 个完整电圈，':'还没走满一个电圈，'}表盘读作 ${f(electrical,3)}°。`;
    }
    case 'sample-pair': {
      const r1=v[0]-4.8, r2=v[1]-5.2;
      return `扣掉各自基线，两点偏差为 ${f(r1)} A 和 ${f(r2)} A。取平均后${Math.abs(r1+r2)<1e-8?'没有留下偏差':'仍偏高 '+f((r1+r2)/2)+' A'}，20 µs 的估计值为 ${f(v[2])} A。`;
    }
    case 'timing': {
      const extra=v[1]-2;
      const verdict=extra>0?'若再多等 '+f(extra,1)+' µs 就会触及严格边界。':extra===0?'恰好用足 21 µs，未达到严格要求。':v[1]<0?'已越过 50 µs 装载沿 '+f(-v[1],1)+' µs。':v[1]===0?'写完与装载同刻，实际顺序待核对。':'距规定的 2 µs 还差 '+f(-extra,1)+' µs。';
      return `结果就绪后用了 ${f(pos,1)} − 27 = ${f(v[0],1)} µs，余量 ${f(v[1],1)} µs。${verdict}`;
    }
    case 'angle-delay': {
      const delta=v[1], id=delta ? -10*Math.sin(delta*Math.PI/180) : 0;
      const advance=v[2],bias=delta-advance;
      if(Math.abs(bias)>.00001)return `固定角差 ${f(bias)}° 加上 50 µs 内的电角增量 ${f(advance)}°，得总角差 ${f(delta)}°。用旧角分解 10 A 纯 q 轴电流，d 轴读数为 ${f(id,3)} A。只按转速补偿，仍差 ${f(bias)}°。`;
      return `50 µs 内转轴转过 ${f(advance/4,3)}°，乘 4 对极得 ${f(advance)}° 电角。用旧角分解 10 A 纯 q 轴电流，d 轴会读到 ${f(id,3)} A。`;
    }
    case 'filter': {
      const k=Math.round(v[0]/10);
      if(!k)return '输入从 0 跃升至 1，初始误差为 1 − 0 = 1。第一拍要等到 10 ms。';
      const before=(10/11)**(k-1);
      return `第 ${k} 次更新，把剩余差值 ${f(before,5)} 的 1/11 加到输出上。新输出约为 ${f(1-before,5)} + ${f(before/11,5)} ≈ ${f(v[2],4)}，还剩 ${f(v[3],4)}。`;
    }
    case 'fixed-point': {
      const raw=v[0]*32768/20;
      const wide=Math.sign(raw)*Math.round(Math.abs(raw)), sat=Math.round(v[1]*32768/20);
      const result=sat===wide?'还原 '+f(v[1],4)+' A，量化误差约 '+f((v[1]-v[0])*1000,3)+' mA。':'饱和保留 '+sat+'，截位却会读成 '+f(v[2],4)+' A。';
      return `${f(v[0])} ÷ 20 × 32768 就近取整得到 ${wide}。${result}`;
    }
    case 'can': {
      const [kp,pending,count,last]=v;
      if(last) return `若再没有合法控制帧，${last} + 200 = ${last+200} ms 时超时。当前参数仍只应用了 ${count} 次，心跳与增益分别计数。`;
      const action=pos===0?'已校验的 03 E8 表示待用增益 1。':pending?'更新边界未获许可，待用增益 1 继续保留。':'这一拍已把待用参数整组交给控制器。';
      return `${action}活动 Kp = ${kp}/1000 = ${f(kp/1000)}，下方时间 0 表示还没收到控制帧。`;
    }
    case 'state': {
      const [s,armed,healthy]=v;
      const check=['若下一拍重新使能且静止，可进入 READY。','本次资格已用掉，最早下一拍才能进入 RUN。','启动电平有效，是否输出还要看硬件反馈。','即使下一拍恢复健康，也要等清除条件同时成立。','若下一拍立即使能，仍会停在 STOP。'][pos];
      return `状态码 ${s}，健康位 ${healthy}，关闭确认 armed = ${armed}。${check}`;
    }
    case 'integration': {
      const b=pos>=3, interval=b?500:100, available=v[0]+v[1]+v[2];
      const next=['先核对编译记录','下一步核对主机回放','仍待实机验证'][available];
      return `按文中周期举例，版本 ${b?'B':'A'} 观察 40 × ${interval} µs = ${interval*40/1000} ms。当前有 ${available} 项通过记录，${next}。`;
    }
    case 'commissioning': {
      const [checked,locked,start,allow]=v;
      const reason=!checked?'检查尚未完成，请求暂不获准':locked?'故障未解除，请求不能覆盖锁存':!start?'复位后还没有独立的新启动请求':'仅说明软件准入，实际动作还要看硬件反馈';
      return `先将锁存位 ${locked} 取反，再核对三项条件。${checked} ∧ ${1-locked} ∧ ${start} = ${allow}，${reason}。`;
    }
    case 'emc-debug': {
      const [peak,errors]=v;
      const delta=peak-data.frames[0].values[0];
      return `${pos?'与首轮 A 相比，尖峰读数降低 '+f(-delta)+' mV':'首轮 A 以 '+f(peak)+' mV 作为幅值参照'}。本轮误帧占比 ${errors}/1000 = ${f(errors/10)}%，只覆盖这 60 s 的记录。`;
    }
    case 'identify': {
      const [i,di,u]=v, loss=.5*i*i, mag=.002*i*di;
      const flow=mag===0?'磁场储能不变':mag>0?'磁场吸收 '+f(mag)+' W':'磁场释放 '+f(-mag)+' W';
      return `端口输入 ${f(u)} × (${f(i)}) = ${f(u*i)} W，铜耗 0.5 × ${f(i*i)} = ${f(loss)} W。${flow}。`;
    }
    case 'current-loop': {
      const [i,,u]=v, drop=.12*i;
      return `扣除电阻压降后，电感还分到 ${f(u,3)} − ${f(drop,3)} ≈ ${f(u-drop,3)} V。除以 1.2 mH，电流此刻上升约 ${f((u-drop)/1.2,3)} A/ms。`;
    }
    case 'pi': {
      if(pos===1.87)return '普通组的请求约为 0.6012，仍被限制为 +0.6。再前进 1 ms，观察请求是否已经小于上限。';
      if(pos===1.871)return '普通组输出约为 0.5988，首次退出正限幅。距给定归零已经过去 1.871 − 1.500 = 0.371 s，此时反馈仍接近 0.6。';
      const e=(pos<1.5?1:0)-v[0], x=v[2]-.004*e, request=2*e+x;
      const action=request>.6?'仍受 +0.6 上限约束':'已退出限幅，仍给正向输出';
      return `普通组拍初积分约 ${f(x,3)}，加上比例项 ${f(2*e,3)}，请求约 ${f(request,3)}。${action}，图中积分是本拍写回值。`;
    }
    case 'pid': {
      if (pos===0) return '当前测量为 0，滤波状态也从 0 起步。此刻只记下差分起点，要等下一次新测量才能算出变化率。';
      if (pos===1) return '若改对误差求差分，给定跳变会产生 0.2 × 1000 ÷ 11 ≈ +18.18 的微分请求。测量没动，所以图中为零。';
      const rate=-v[2]/.2;
      return `由 D 项反算平滑变化率，${f(-v[2],4)} ÷ 0.2 ≈ ${f(rate,4)} s⁻¹。${pos===2?'原始变化率达 10 s⁻¹，滤波器只采纳了其中的 1/11。':'原始变化率已清零，平滑值却仍为上一拍的 10/11。'}`;
    }
    case 'mpc': {
      const [u,,e]=v, follow=10*e*e, cost=pos*u*u;
      return `跟踪代价 10 × ${f(e,5)}² ≈ ${f(follow,4)}，另加输入代价 ${f(cost,4)}。总计约 ${f(follow+cost,4)}，同一权重下不动作的代价为 2.5。`;
    }
    case 'dob': {
      if(pos===3.58 || pos===3.59)return `估计量为 ${f(v[2],5)} /s，达到已知扰动的 ${f(v[2]/-.8*100)}%。`+
        (pos===3.58?'此拍还未达到 90%，下一拍相隔 10 ms。':'这是首次达到 90% 的采样点，距扰动开始已有 0.59 s。');
      const [,y,d]=v, u=.5+.9*(1-y)-d/3, slope=-1.5*y+3*u+(pos<3?0:-.8);
      const trend=Math.abs(slope)<.001?'变化率已接近零':`反馈正以约 ${f(Math.abs(slope),3)}/s ${slope>0?'回升':'下降'}`;
      return `补偿组把估计值除以 −3，额外输入约 ${f(-d/3,3)}。总输入约 ${f(u,3)}，代回对象方程，${trend}。`;
    }
    case 'sensorless': {
      const E=v[2];
      if (!E) return '两个分量都是 0 V，任意磁极角都能产生这组读数。即使函数对零向量返回一个数，也不能当作有效角度。';
      const err=Math.atan(.01/E)*180/Math.PI;
      return `若另加 0.01 V 垂直误差，方向偏差为 arctan(0.01 ÷ ${f(E,3)}) ≈ ${f(err)}°。${v[3]?'通过幅值检查仍有可能偏角。':'本帧信号低于 0.1 V 门槛。'}`;
    }
    case 'signal-workflow': {
      const ts=frame.times_ms, hz=data.model.frequency_Hz;
      const index=ts.reduce((best,t,j)=>Math.abs(t-j)>Math.abs(ts[best]-best)+1e-8?j:best,0);
      const delta=ts[index]-index,phase=360*delta*hz/1000;
      if(!delta)return '三个间隔都是 1 ms，四个样本的时差均为 0。要判断整段记录是否等间隔，还需逐段核对。';
      const issue=['','长间隔需要结合采样序号判断有无丢样。','时间戳相同时不能用这段时差计算变化率。','两段间隔长短相抵，平均值仍是 1 ms。'][pos];
      return `第 ${index+1} 点的时差为 ${f(delta)} ms。按 ${hz} Hz 换算，360° × ${f(delta)} / ${f(1000/hz)} = ${f(phase,1)}°。`+issue;
    }
    case 'experiment': {
      const remaining=.2*v[2];
      return `剩余面积等于时间常数乘当前误差，0.2 s × ${f(v[2],5)} ≈ ${f(remaining,5)} s。加上已累积的 ${f(v[3],5)} s，总面积约为 0.2 s。`;
    }
    case 'spectrum': {
      const loss=Math.max(0,(2-v[2])*50);
      return loss<1e-6
        ? `${f(v[0])} Hz 在 1 s 内正好走完 ${f(v[0])} 周。中心格读回峰值 2，相邻两格各约为 1，来自周期 Hann 窗。`
        : `输入与最高格相差 ${f(Math.abs(v[0]-v[1]))} Hz。用最高格 ${f(v[2],5)} 与真实峰值 2 比，幅度少估约 ${f(loss,3)}%，信号本身没有变弱。`;
    }
    case 'test-metrics': {
      const [,r,,bias]=v, variance=Math.max(0,r*r-bias*bias);
      return `误差均方 ${f(r*r)} A² 中，偏置占 ${f(bias*bias)} A²，波动占 ${f(variance)} A²。扣除均值后，剩余误差的均方根为 ${f(Math.sqrt(variance),3)} A。`;
    }
    case 'hil-verdict': {
      const result=[
        '从请求到首次有效反馈是 3 − 1 = 2 ms。从注入算满 3 ms，随后两格也为 1，恰好通过。',
        '从请求起算只有 4 − 1 = 3 ms，但规定从注入起算。第 3 ms 仍读到 0，已超出截止要求。',
        '第 2 ms 已读到 1，距截止还剩 1 ms。第 4 ms 的 0 打断保持，即使末格恢复也无法弥补。',
        '第 4 ms 若为 1，就得到 001111。若为 0，则得到 001101。两种补全的结论不同，只能保留未知。',
        '所有能通过的六位记录，末三格都应是 111。本帧末三格为 011，前两格即使补全也无法改变失败结论。'
      ];
      return result[pos];
    }
    default: throw new Error('Missing lesson calculation: ' + slug);
  }
};
