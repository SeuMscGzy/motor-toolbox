"""离线范例 · 非对称加减速的梯形与三角形轨迹
单轴点到点规划，起点和终点速度均为 0。使用机械转数、转/秒和转/秒²；加速与制动能力可不同。
--csv 为正向长行程，--short 为短行程，--reverse 为反向长行程。切换点取右侧加速度，未限制加加速度。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from typing import NamedTuple


class Profile(NamedTuple):
    start: float
    end: float
    sign: int
    up: float
    down: float
    peak: float
    t_up: float
    t_cruise: float
    total: float


class Motion(NamedTuple):
    pos: float
    speed: float
    accel: float


def plan(start, end, vmax, up, down):
    if (not all(map(math.isfinite, (start, end, vmax, up, down)))
            or min(vmax, up, down) <= 0):
        raise ValueError("check endpoints and physical limits")
    distance = abs(end - start)
    peak = ta = tc = total = 0.0
    if distance > 0:
        # 三角形面积给出短行程峰值，较长行程的剩余距离由匀速段承担。
        need = math.sqrt(2*distance / (1/up + 1/down))
        if not 0 < need < math.inf:
            raise ValueError("peak speed out of range")
        peak = min(vmax, need)
        ta, tb = peak/up, peak/down
        tc = 0 if need <= vmax else max(0, distance/peak - (ta+tb)/2)
        total = ta + tc + tb
        if min(ta, tb) <= 0 or not math.isfinite(total):
            raise ValueError("duration out of range")
    return Profile(start, end, 1 if end >= start else -1, up, down, peak,
                   ta, tc, total)


def evaluate(p, t):
    if not math.isfinite(t) or t < 0:
        raise ValueError("time outside trajectory")
    d, v = p.sign, p.peak
    if t < p.t_up:
        return Motion(p.start + d*p.up*t*t/2, d*p.up*t, d*p.up)
    if t < p.t_up + p.t_cruise:
        return Motion(p.start + d*v*(t - p.t_up/2), d*v, 0)
    if t < p.total:
        left = p.total - t
        return Motion(p.end - d*p.down*left*left/2, d*p.down*left, -d*p.down)
    return Motion(p.end, 0, 0)


def selftest():
    p = plan(0, 4, 4, 16, 8)
    assert (p.t_up, p.t_cruise, p.total) == (.25, .625, 1.375)
    assert evaluate(p, .25) == Motion(.5, 4, 0)
    assert evaluate(p, .875) == Motion(3, 4, -8)
    p = plan(1, .5, 4, 16, 8)
    assert p.t_cruise == 0 and abs(evaluate(p, p.t_up).speed+p.peak) < 1e-10
    assert evaluate(p, p.total) == Motion(.5, 0, 0)
    assert plan(2, 2, 4, 16, 8).total == 0
    for op in (lambda: plan(2, 3, 4, 16, 0), lambda: evaluate(p, math.nan)):
        try:
            op()
        except ValueError:
            continue
        raise AssertionError("invalid trajectory accepted")


def trace(mode):
    end = (4, .5, -4)[mode]
    p = plan(0, end, 4, 16, 8)
    print("time_s,position_turns,speed_rps,rpm_ref,accel_rps2,remaining_turns")
    for k in range(1601):
        t = k/1000
        m = evaluate(p, t)
        print(f"{t:.4f},{m.pos:.10f},{m.speed:.10f},{60*m.speed:.10f},"
              f"{m.accel:.10f},{end-m.pos:.10f}")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS motion_profile Python")
    elif not flags or flags == ["--csv"]:
        trace(0)
    elif flags == ["--short"]:
        trace(1)
    elif flags == ["--reverse"]:
        trace(2)
    else:
        raise SystemExit("Usage: python motion_profile.py [--selftest|--csv|--short|--reverse]")
