"""离线范例 · 故障首因锁存与触发前后环形录波
在 20 kHz 合成信号中捕捉首个非零故障字，最多保留触发前 384 点、触发点和之后 127 点。触发时刻为 0 s。
故障位 0 和位 1 分别代表示例中的电流事件和母线事件；同拍多位置位时整体保留，不推断先后关系。
单写者顺序调用，冻结后再读。只记录已给定的状态，不执行保护、复位或重新使能。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from collections import deque
from typing import NamedTuple


PRE, POST = 384, 127


class Frame(NamedTuple):
    tick: int
    iq: float
    dc: float
    flags: int


class Capture:
    def __init__(self):
        self.ring = deque(maxlen=PRE + 1 + POST)
        self.trigger = self.after = self.first = 0
        self.frozen = False

    def push(self, f):
        if (self.frozen or type(f.tick) is not int or f.tick < 0
                or type(f.flags) is not int or not 0 <= f.flags <= 0xffffffff
                or not math.isfinite(f.iq) or not math.isfinite(f.dc)):
            return False
        if self.ring and f.tick <= self.ring[-1].tick:
            return False
        self.ring.append(f)
        if self.first:
            self.after += 1
            self.frozen = self.after == POST
        elif f.flags:
            self.first = f.flags
            self.trigger = f.tick
        return True

    def snapshot(self):
        if not self.frozen:
            raise RuntimeError("capture in progress")
        return tuple(self.ring)


def selftest():
    c = Capture()
    first = Frame(0, 1, 48, 3)
    assert c.push(first) and not c.push(first) and not c.frozen
    for k in range(1, POST+1):
        assert c.push(Frame(k, 0, 48, 2))
    assert c.frozen and c.first == 3 and len(c.snapshot()) == POST+1
    assert not c.push(Frame(POST+1, 0, 48, 1))
    assert c.snapshot()[0] == first
    c = Capture()
    assert not c.push(Frame(0, math.nan, 48, 0))
    size = PRE + 1 + POST
    for k in range(3*size + POST + 1):
        assert c.push(Frame(k, 1, 48, int(k == 3*size)))
    rows = c.snapshot()
    assert rows[0].tick == 3*size - PRE
    assert rows[PRE].tick == c.trigger and rows[-1].tick == 3*size + POST


def trace(early):
    c = Capture()
    event = 17 if early else 1460
    for k in range(event + POST + 1):
        d = k - event
        if d < -8:
            iq = 4 + .25*math.sin(.12*d)
        else:
            iq = 12 + d if d < 0 else 12*math.exp(-d/18)
        dc = 48 + (8*(1 - math.exp(-d/20)) if d > 0 else 0)
        flags = int(d == 0) | (2 if d >= 20 else 0)
        if not c.push(Frame(k, iq, dc, flags)):
            raise ValueError("invalid sample")
    print("time_s,iq_A,udc_V,flags,first_flags,trigger")
    for f in c.snapshot():
        d = f.tick - c.trigger
        print(f"{d/20000:.8f},{f.iq:.9f},{f.dc:.9f},{f.flags},"
              f"{c.first if d >= 0 else 0},{int(d == 0)}")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS fault_buffer Python")
    elif not flags or flags == ["--csv"]:
        trace(0)
    elif flags == ["--early"]:
        trace(1)
    else:
        raise SystemExit("Usage: python fault_buffer.py [--selftest|--csv|--early]")
