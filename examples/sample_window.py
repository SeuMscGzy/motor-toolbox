"""离线范例 · PWM 采样窗口与 ADC 触发计数
输入为同一 PWM 周期内的相对时间，计算单位 ns。触发计数已折算为从周期起点累加的时钟拍。
--csv 为逐周期选点，--center 为固定在 25 μs。选点无解时返回失败，不移动开关沿。
--edges / --overlap 输出互补逻辑波形，仅用于检验测量算法，不能用作功率级驱动信号。
--csv 和 --center 除 time_s 外均为周期内偏移量，单位 μs。loaded_us 独立模拟装载观测。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from dataclasses import dataclass, replace


@dataclass(frozen=True)
class Window:
    left: int        # 相邻开关沿
    right: int
    settling: int    # 建立时间
    acquire: int     # 采集时长
    guard: int       # 末端保护
    jitter: int      # 双向触发误差
    tick: int        # 每拍时长


def choose(w):
    values = (w.left, w.right, w.settling, w.acquire, w.guard, w.jitter, w.tick)
    if any(type(t) is not int or t < 0 or t > 10_000_000 for t in values):
        raise ValueError("invalid time in ns")
    if (w.left >= w.right or not 0 < w.tick <= w.right or w.acquire == 0
            or max(w.settling, w.acquire, w.guard, w.jitter) > w.right):
        raise ValueError("check the event order and tick")
    lo = w.left + w.settling + w.jitter
    hi = w.right - w.guard - w.jitter - w.acquire
    first = (lo + w.tick - 1) // w.tick
    last = hi // w.tick
    if first > last:
        raise ValueError("no valid trigger count")
    # 在可行区间内，取最接近时间中点的整数拍。
    center = (lo + hi + w.tick) // (2 * w.tick)
    return max(first, min(center, last))


def selftest():
    w = Window(2000, 4070, 800, 500, 300, 100, 50)
    assert choose(w) == 61
    w = replace(w, right=3800)
    assert choose(w) * w.tick == 2900
    for bad in (replace(w, tick=60), replace(w, right=3799), replace(w, tick=0)):
        try:
            choose(bad)
        except ValueError:
            continue
        raise AssertionError("infeasible trigger accepted")


def trace(fixed):
    print("time_s,edge_us,trigger_us,hold_us,next_edge_us,eoc_us,write_us,target_us,loaded_us")
    for k in range(512):
        a = math.tau * k / 128
        mid = 25000 + math.floor(2200*math.sin(a) + 0.5)
        half = 2300 + math.floor(800*math.cos(3*a) + 0.5)
        w = Window(mid - half, mid + half, 800, 500, 300, 100, 50)
        start = 25000 if fixed else choose(w) * w.tick
        hold, eoc = start + w.acquire, start + w.acquire + 900
        write = eoc + 18000 + (8000 if k % 97 == 42 else 0)
        load = 100000 if k % 97 == 42 else 50000
        events = (w.left, start, hold, w.right, eoc, write, 50000, load)
        print(f"{k/20000:.8f}," + ",".join(f"{t/1000:.3f}" for t in events))


def logic_trace(exception):
    """Generate two 3.3 V logic channels at 20 MS/s. Times below use ns."""
    def pulse(t, start, stop):
        d = min(t - start, stop - t)
        return 3.3 * max(0, min(100, d + 50)) / 100

    width = (20000, 22000, 25000, 27000, 28000, 27000, 25000, 22000)
    print("time_s,pwm_h_V,pwm_l_V")
    for i in range(17001):
        cycle, index = divmod(i, 1000)
        t = index * 50
        off = 2025 + width[cycle % len(width)]
        hl = -150 if exception and cycle == 8 else 1200
        lh = 0 if exception and cycle == 11 else 800
        previous = 0 if exception and cycle == 12 else 800
        high = pulse(t, 2025, off)
        low = pulse(t, off + hl, 52025 - lh) + pulse(t, -10000, 2025 - previous)
        print(f"{i*5e-8:.8f},{high:.3f},{low:.3f}")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS sample_window Python")
    elif not flags or flags == ["--csv"]:
        trace(0)
    elif flags == ["--center"]:
        trace(1)
    elif flags in (["--edges"], ["--overlap"]):
        logic_trace(flags == ["--overlap"])
    else:
        raise SystemExit("Usage: python sample_window.py [--selftest|--csv|--center|--edges|--overlap]")
