"""离线范例 · 速度外环与电流内环的分频调度
速度环 1 kHz，电流环用时间常数为 0.5 ms 的一阶闭环近似，以 10 kHz 更新。速度环输出在两次调度间保持。
内部速度单位 rad/s，记录转为 r/min。负载转矩在正转期间施加。--step 绕过转速斜坡，保留 ±6 A 限流。
--fn8 和 --fn18 保留同一斜坡，分别用 8 Hz 和 18 Hz 的设计固有频率，默认 12 Hz。
只模拟速度与转矩动态，未模拟逆变器、电压饱和或真实中断延迟。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from typing import NamedTuple


DIV = 10
TS, J, KT, B = .0001, .0018, .18, .0004


class SpeedLoop(NamedTuple):
    ref: float = 0
    integral: float = 0
    iq_ref: float = 0
    limited: bool = False


class Plant(NamedTuple):
    w: float = 0
    iq: float = 0


def clamp(x, limit):
    return max(-limit, min(limit, x))


def outer(s, command, feedback, ramp, fn_hz=12):
    if not 8 <= fn_hz <= 24:
        raise ValueError("outside example frequency range")
    if not all(map(math.isfinite, (command, feedback, s.ref, s.integral))):
        raise ValueError("check speed command and feedback")
    ts = DIV * TS
    ref = s.ref + clamp(command - s.ref, 4000*math.tau/60*ts) if ramp else command
    wn, zeta = math.tau*fn_hz, .9
    kp, ki = (2*zeta*wn*J - B)/KT, wn*wn*J/KT
    error = ref - feedback
    request = kp*error + s.integral
    if not math.isfinite(request):
        raise ValueError("nonfinite current request")
    iq_ref = clamp(request, 6)
    x = s.integral + ts*(ki*error + 70*(iq_ref - request))
    if not math.isfinite(x):
        raise ValueError("integrator overflow")
    return SpeedLoop(ref, x, iq_ref, abs(request) > 6)


def advance(p, iq_ref, load):
    if not math.isfinite(load) or not abs(iq_ref) <= 6:
        raise ValueError("invalid load or current")
    iq = p.iq + (1-math.exp(-TS/.0005))*(iq_ref - p.iq)
    torque = KT*(p.iq + iq)/2
    w = p.w + TS*(torque - B*p.w - load)/J
    if not math.isfinite(w) or not math.isfinite(iq):
        raise ValueError("plant overflow")
    return Plant(w, iq)


def selftest():
    s, p = SpeedLoop(), Plant()
    s = outer(s, 100, 0, True)
    assert abs(s.ref*60/math.tau - 4) < 1e-9
    s = outer(s, 100, 0, False)
    assert s.limited and s.iq_ref == 6
    for op in (lambda: outer(s, math.nan, 0, True), lambda: advance(p, 7, 0)):
        try:
            op()
        except ValueError:
            continue
        raise AssertionError("invalid loop input accepted")
    for k in range(15000):
        if k % DIV == 0:
            s = outer(s, 50, p.w, True)
        p = advance(p, s.iq_ref, .3)
        assert abs(p.iq) <= 6
    assert abs(p.w - 50) < 1e-7 and abs(KT*p.iq - .3 - B*p.w) < 1e-7


def trace(step, fn_hz=12):
    s, p = SpeedLoop(), Plant()
    unit = math.tau/60
    print("time_s,rpm_cmd,rpm_ref,rpm,iq_ref_A,iq_A,load_Nm,torque_Nm,limited")
    for k in range(10000):
        cmd = 0 if k < 500 else (600 if k < 6500 else -300)
        load = .45 if 3200 <= k < 5600 else 0
        if k % DIV == 0:
            s = outer(s, cmd*unit, p.w, not step, fn_hz)
        print(f"{k*TS:.7f},{cmd},{s.ref/unit:.8f},{p.w/unit:.8f},{s.iq_ref:.9f},"
              f"{p.iq:.9f},{load:.3f},{KT*p.iq:.9f},{int(s.limited)}")
        p = advance(p, s.iq_ref, load)


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS speed_cascade Python")
    elif not flags or flags == ["--csv"]:
        trace(0)
    elif flags in (["--fn8"], ["--fn18"]):
        trace(0, 8 if flags == ["--fn8"] else 18)
    elif flags == ["--step"]:
        trace(1)
    else:
        raise SystemExit("Usage: python speed_cascade.py [--selftest|--csv|--step|--fn8|--fn18]")
