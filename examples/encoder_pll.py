"""离线范例 · 编码器跨零跟踪与二阶锁相测速
12 位绝对式编码器，固定 5 kHz。连续两次采样之间轴转角的绝对值必须小于半圈。
以计数为位置单位，两个离散极点均取 r = exp(−2π f T)。--csv 对应 f=40 Hz，--fast 对应 f=160 Hz。
异常样本使状态复位。重新开始后位置只相对于本段，初始速度设为 0，估计稳定前不可作有效反馈。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from dataclasses import dataclass


CPR, FS = 4096, 5000


@dataclass
class Tracker:
    previous: int = -1
    measure: float = 0
    position: float = 0
    speed: float = 0

    def reset(self):
        self.previous = -1
        self.measure = self.position = self.speed = 0

    def track(self, code, pole_hz):
        if (type(code) is not int or not 0 <= code < CPR
                or not 1 <= pole_hz <= FS/4):
            self.reset()
            return None
        if self.previous < 0:
            self.previous = self.measure = self.position = code
            self.speed = 0
            return None
        step = code - self.previous
        if abs(step) == CPR//2:
            self.reset()
            return None
        step = (step + CPR//2) % CPR - CPR//2
        r = math.exp(-math.tau * pole_hz / FS)
        alpha, beta = 1 - r*r, (1-r)**2
        predicted = self.position + self.speed / FS
        measured = self.measure + step
        innovation = measured - predicted
        updated = predicted + alpha*innovation
        speed = self.speed + FS*beta*innovation  # count/s
        if not math.isfinite(speed) or not math.isfinite(updated):
            self.reset()
            return None
        self.previous, self.measure = code, measured
        self.position, self.speed = updated, speed
        return step*FS


def selftest():
    for d in (-1, 1):
        s = Tracker()
        for k in range(1501):
            diff = s.track((4092 + d*3*k) % CPR, 40)
            assert (diff is not None) == (k > 0)
        assert abs(s.speed - d*3*FS) < 1e-5
        assert abs(s.position - (4092 + d*4500)) < 1e-6
        assert s.track((s.previous + CPR//2) % CPR, 40) is None
        assert s.previous == -1
        assert s.track(-1, 40) is None and s.track(42, math.nan) is None


def trace(fast):
    s = Tracker()
    print("time_s,encoder,turns,rpm_ref,rpm_diff,rpm_pll,error_rpm")
    for k in range(2500):
        t = k/FS
        angle = 2*math.tau*t
        turns = .93 + .22*(1-math.cos(angle))
        ref = .22 * 2*math.tau * math.sin(angle)*60
        code = math.floor(turns*CPR + 0.5) % CPR
        diff = s.track(code, 160 if fast else 40)
        if diff is None:
            if k:
                raise ValueError("lost position")
            diff = 0
        rpm = s.speed*60/CPR
        print(f"{t:.7f},{code},{s.position/CPR:.10f},{ref:.9f},"
              f"{diff*60/CPR:.9f},{rpm:.9f},{rpm-ref:.9f}")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS encoder_pll Python")
    elif not flags or flags == ["--csv"]:
        trace(0)
    elif flags == ["--fast"]:
        trace(1)
    else:
        raise SystemExit("Usage: python encoder_pll.py [--selftest|--csv|--fast]")
