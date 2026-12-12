((root, factory) => {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.document.querySelectorAll('[data-current-loop-headroom-inline]').forEach(api.mount);
})(globalThis, () => {
  'use strict';
  const R = 0.12, L = 0.0012, flux = 0.015, iq = 10, kp = 2 * Math.PI * 400 * L;
  const scenarios = [
    {label:'低速，同样的阶跃', bus:48, speed:0, step:3.5, pwm:'sv'},
    {label:'高速，单轴未超限', bus:48, speed:1000, step:3.5, pwm:'sv'},
    {label:'高速，母线跌落', bus:24, speed:1000, step:3.5, pwm:'sv'},
  ];
  function solve({bus,speed,step,pwm}) {
    const limit = bus / (pwm === 'sp' ? 2 : Math.sqrt(3));
    const d0 = -speed * L * iq, q0 = R * iq + speed * flux;
    const d = d0, q = q0 + kp * step;
    const norm = Math.hypot(d,q);
    const scale = norm > limit ? limit / norm : 1;
    return {limit,d0,q0,d,q,norm,scale,baselineOK:Math.hypot(d0,q0)<=limit,appliedD:d*scale,appliedQ:q*scale,
      requestedRate:(q-q0)/L/1000, actualRate:(q*scale-q0)/L/1000, dRate:(d*scale-d0)/L/1000};
  }
  const fmt = n => (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);
  function mount(el) {
    if (el.dataset.headroomMounted) return;
    el.dataset.headroomMounted = 'true';
    el.classList.add('motor-headroom');
    el.innerHTML = '<h3>算一拍：电压圆还容得下这次电流阶跃吗？</h3><p>幅值不变 dq；设当拍 i<sub>d</sub>=0、i<sub>q</sub>=10 A，R=0.12 Ω，L<sub>d</sub>=L<sub>q</sub>=1.2 mH，永磁磁链 0.015 Wb。比例增益按 400 Hz 理想 RL 模型取 3.016 V/A；阶跃前馈和积分状态固定为能给出该工作点所需电压的组合。</p><div class="mhr-presets" aria-label="对照工况"></div><div class="mhr-inputs"><label>母线电压（V）<input name="bus" type="number" min="12" max="72" step="1" value="48"></label><label>电角速度（rad/s）<input name="speed" type="number" min="0" max="2000" step="50" value="1000"></label><label>q 轴给定跳变（A）<input name="step" type="number" min="0" max="10" step="0.5" value="3.5"></label><label>理想线性调制<select name="pwm"><option value="sv">SVPWM</option><option value="sp">正弦 PWM</option></select></label></div><p class="mhr-status" role="status"></p><svg viewBox="0 0 320 250" role="img" aria-label="电压圆、请求电压与施加电压示意，数值列于图后"><circle class="mhr-ring" cx="160" cy="125"/><path class="mhr-axes" d="M20 125H298 M160 232V16"/><text x="281" y="116">u_d</text><text x="168" y="25">u_q</text><line class="mhr-req" x1="160" y1="125"/><line class="mhr-applied" x1="160" y1="125"/><circle class="mhr-request-point" r="6"/><circle class="mhr-applied-point" r="3.5"/></svg><p class="mhr-legend">虚线／空心点：请求 &nbsp; 实线／实心点：径向限幅后；不同工况使用同一电压刻度</p><dl></dl><p>只算这一拍的平均电压和初始斜率；模型不含延迟、死区、最小脉宽或硬件裕量。其他限幅策略可能优先保留某一轴，用你的限幅后日志复核。</p>';
    const fields = Object.fromEntries([...el.querySelectorAll('input,select')].map(f=>[f.name,f]));
    const status = el.querySelector('.mhr-status');
    const metrics = el.querySelector('dl');
    const draw = (selector, x, y) => {
      const node=el.querySelector(selector);
      node.setAttribute(node.tagName.toLowerCase()==='line' ? 'x2':'cx', x);
      node.setAttribute(node.tagName.toLowerCase()==='line' ? 'y2':'cy', y);
    };
    function update() {
      if (Object.values(fields).some(f=>!f.validity.valid || !f.value)) {
        status.textContent='输入不完整或超出演示范围。'; metrics.replaceChildren(); el.querySelector('svg').style.visibility='hidden'; return;
      }
      const s=solve({bus:+fields.bus.value,speed:+fields.speed.value,step:+fields.step.value,pwm:fields.pwm.value});
      el.querySelector('svg').style.visibility='';
      const ratio=100/70; // every admissible vector stays within fixed 70 V radius
      el.querySelector('.mhr-ring').setAttribute('r',s.limit*ratio);
      ;['.mhr-req','.mhr-request-point'].forEach(sel=>draw(sel,160+s.d*ratio,125-s.q*ratio));
      ;['.mhr-applied','.mhr-applied-point'].forEach(sel=>draw(sel,160+s.appliedD*ratio,125-s.appliedQ*ratio));
      status.textContent = (s.scale<1 ? (Math.abs(s.q)<=s.limit ? '触限：q 轴单看没有越界，但 dq 合成电压越界。' : '触限：dq 合成电压越界。') : '本拍未触限。') + (!s.baselineOK ? ' 该母线下原工作点也不可维持；这里是压降发生当拍的假定电流，不是稳态。' : '');
      const pair=(d,q)=>`(${fmt(d)}, ${fmt(q)}) V`;
      metrics.replaceChildren();
      for (const [key,value] of [['电压圆半径 / 请求模长',`${fmt(s.limit)} / ${fmt(s.norm)} V`],['工作点所需 (d, q)',pair(s.d0,s.q0)],['请求 → 限幅后 (d, q)',`${pair(s.d,s.q)} → ${pair(s.appliedD,s.appliedQ)}`],['q 轴电流斜率：理想 → 限幅后',`${fmt(s.requestedRate)} → ${fmt(s.actualRate)} A/ms`],['限幅后 d 轴电流斜率',`${fmt(s.dRate)} A/ms`]]) {
        const group=document.createElement('div'), dt=document.createElement('dt'), dd=document.createElement('dd');
        dt.textContent=key; dd.textContent=value; group.append(dt,dd); metrics.append(group);
      }
    }
    for (const sample of scenarios) {
      const button=document.createElement('button');
      button.type='button'; button.textContent=sample.label;
      button.addEventListener('click',()=>{ for (const key in fields) fields[key].value=sample[key]; update(); });
      el.querySelector('.mhr-presets').append(button);
    }
    el.addEventListener('input', update);
    update();
  }
  return {solve,scenarios,mount};
});
