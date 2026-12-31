"""离线范例 · 单电阻采样与三相电流重构
相电流从桥臂流向电机为正，直流电流从母线正端流入逆变器为正。三线制，忽略一周期内电流变化。
V1…V6 的上管开关状态依次为 100、110、010、011、001、101。输入为两次实测的矢量编号、有效时长和母线电流。
1.6 μs 是本例给定的最小窗口，含建立和采集时间。任一矢量不可测就丢弃这一对。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from typing import NamedTuple


class Reading(NamedTuple):
    vector: int
    width_us: float
    bus_a: float


def reconstruct(x, y, min_us):
    if not math.isfinite(min_us) or min_us <= 0:
        raise ValueError("invalid minimum window")
    for s in (x, y):
        if type(s.vector) is not int or not 1 <= s.vector <= 6:
            raise ValueError("active vector required")
        if not math.isfinite(s.width_us) or s.width_us < min_us:
            raise ValueError("window too short")
        if not math.isfinite(s.bus_a):
            raise ValueError("invalid bus reading")
    if (y.vector - x.vector) % 6 not in (1, 5):
        raise ValueError("adjacent vectors required")

    # V1 读到 ia；V2 读到 ia+ib=-ic。后续各扇区按相序轮换。
    phase = (0, 2, 1, 0, 2, 1)
    amps = [0.0] * 3
    missing = 3  # 三个下标之和为 3
    for s in (x, y):
        p = phase[s.vector - 1]
        amps[p] = s.bus_a if s.vector % 2 else -s.bus_a
        missing -= p
    amps[missing] = -sum(amps)
    if not math.isfinite(amps[missing]):
        raise ValueError("current overflow")
    return tuple(amps)


def selftest():
    link = (2, -1, -3, -2, 1, 3)  # ia=2, ib=-3, ic=1
    for k in range(6):
        j = (k + 1) % 6
        x, y = Reading(k+1, 2, link[k]), Reading(j+1, 1.6, link[j])
        assert reconstruct(x, y, 1.6) == reconstruct(y, x, 1.6) == (2, -3, 1)
        for bad in (x, y._replace(width_us=1.59), y._replace(vector=0),
                    y._replace(bus_a=math.nan)):
            try:
                reconstruct(x, bad, 1.6)
            except ValueError:
                continue
            raise AssertionError("unobservable sample accepted")


def trace():
    print("time_s,ia_A,ib_A,ic_A,theta_e_rad,bus1_A,bus2_A,v1,v2")
    for k in range(1200):
        theta = math.tau * (k % 240 + 0.5) / 240
        a, b = -5 * math.sin(theta), -5 * math.sin(theta - math.tau/3)
        c = -a - b
        # 合成母线读数由导通上管求和生成，窗口已由调制器保证。
        link = (a, a+b, b, b+c, c, a+c)
        u = k % 240 // 40
        v = (u + 1) % 6
        x, y = Reading(u+1, 10, link[u]), Reading(v+1, 7, link[v])
        ia, ib, ic = reconstruct(x, y, 1.6)
        print(f"{k/12000:.10f},{ia:.9f},{ib:.9f},{ic:.9f},{theta:.10f},"
              f"{x.bus_a:.9f},{y.bus_a:.9f},{x.vector},{y.vector}")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS single_shunt Python")
    elif not flags or flags == ["--csv"]:
        trace()
    else:
        raise SystemExit("Usage: python single_shunt.py [--selftest|--csv]")
