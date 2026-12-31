"""离线范例 · 霍尔换相序列校验与边沿测速
三路霍尔信号每个电周期给出 6 个等距边沿，正序 001→101→100→110→010→011。
16 位计数器每拍 1 μs。须用独立超时标志排除长时间静止和整圈计数丢失。方向改变后重等一个完整扇区。
按事件输出，时间间隔不等。valid=0 时 rpm_held 保留上次值，仅便于画图，不可送入闭环。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from dataclasses import dataclass
from typing import NamedTuple


class Speed(NamedTuple):
    delta_us: int
    direction: int
    rpm: float
    valid: bool


@dataclass
class Hall:
    last_sector: int = -1
    direction: int = 0
    last_tick: int = 0
    held: float = 0.0

    def edge(self, code, tick, pairs, timed_out):
        index = (-1, 0, 4, 5, 2, 1, 3, -1)
        invalid = Speed(0, 0, self.held, False)
        now = index[code] if type(code) is int and 0 <= code < 8 else -1
        if (now < 0 or type(pairs) is not int or not 1 <= pairs <= 1000
                or type(tick) is not int or not 0 <= tick < 65536):
            self.last_sector, self.direction = -1, 0
            return invalid
        if self.last_sector < 0 or timed_out:
            self.last_sector, self.direction, self.last_tick = now, 0, tick
            return invalid
        delta = (now - self.last_sector) % 6
        us = (tick - self.last_tick) % 65536
        self.last_sector, self.last_tick = now, tick
        if not 50 <= us < 30000 or delta not in (1, 5):
            self.direction = 0
            return invalid
        sign = 1 if delta == 1 else -1
        valid = sign == self.direction
        if valid:
            self.held = sign * 60e6 / (6 * pairs * us)
        self.direction = sign
        return Speed(us, sign, self.held, valid)


def selftest():
    h = Hall()
    assert not h.edge(1, 63000, 4, False).valid
    assert not h.edge(5, 65000, 4, False).valid
    assert h.edge(4, 1464, 4, False) == Speed(2000, 1, 1250, True)
    assert not h.edge(5, 1700, 4, False).valid
    assert h.edge(1, 3700, 4, False) == Speed(2000, -1, -1250, True)
    assert not h.edge(3, 5700, 4, True).valid
    assert not h.edge(6, 6700, 4, False).valid
    assert not h.edge(7, 7000, 4, False).valid and h.last_sector == -1
    assert not h.edge(0, 8000, 4, False).valid


def trace():
    sequence = (1, 5, 4, 6, 2, 3)
    h = Hall()
    t = pos = 0
    print("time_s,hall,timer_us,delta_us,direction,rpm_held,valid")
    for k in range(384):
        dt = 70000 if k == 240 else 2500 - 7*(k % 144)
        if k:
            t += dt
            pos = (pos + (1 if k < 192 else -1)) % 6
        code = 7 if k == 90 else sequence[pos]
        stamp = (61000 + t) % 65536
        r = h.edge(code, stamp, 4, dt >= 30000)
        print(f"{t/1e6:.6f},{code},{stamp},{r.delta_us},{r.direction},"
              f"{r.rpm:.9f},{int(r.valid)}")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS hall_speed Python")
    elif not flags or flags == ["--csv"]:
        trace()
    else:
        raise SystemExit("Usage: python hall_speed.py [--selftest|--csv]")
