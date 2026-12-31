"""离线范例 · 正反转记录中的零位偏差与角度延迟
同一时刻的独立参考电角度减去待测电角度，单位为度。转速是有符号的机械 r/min。
仅选取稳速段，所有样本等权。粗零位附近的剩余角差须落在 ±90° 内且没有整周错位。
合成记录包含 ±3000 和 ±1500 r/min 四段，输出各段原始角差和拟合后的残差。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from typing import NamedTuple


class Point(NamedTuple):
    rpm: float
    ref: float
    encoder: float


class Result(NamedTuple):
    offset_deg: float
    delay_us: float


def wrap(deg):
    return (deg + 180) % 360 - 180


def estimate(rows, pairs, coarse=0):
    if (len(rows) < 2 or type(pairs) is not int or not 1 <= pairs <= 1000
            or not abs(coarse) <= 360):
        raise ValueError("invalid calibration parameters")
    mx = my = xx = xy = 0.0
    forward = reverse = False
    for n, p in enumerate(rows, start=1):
        x = p.rpm
        if not (abs(x) <= 1e6 and abs(p.ref) <= 360 and abs(p.encoder) <= 360):
            raise ValueError("invalid point")
        y = wrap(p.ref - p.encoder - coarse)
        if abs(y) >= 90:
            raise ValueError("check coarse angle and phase branch")
        forward |= x > 0
        reverse |= x < 0
        dx = x - mx
        mx += dx/n
        my += (y - my)/n
        xx += dx * (x - mx)
        xy += dx * (y - my)
    if not forward or not reverse or xx / len(rows) < 1:
        raise ValueError("insufficient speed range or only one direction")
    slope = xy/xx  # 电角度 (°) / (r/min)
    return Result(wrap(coarse + my - slope*mx), slope*1e6 / (6*pairs))


def selftest():
    a = [Point(3000, 1, 356.4), Point(-3000, 359, 1.6)]
    f = estimate(a, 4)
    assert abs(f.offset_deg - 1) < 1e-8 and abs(f.delay_us - 50) < 1e-8
    for op in (lambda: estimate([a[0]]*2, 4), lambda: estimate(a, 4, 180),
               lambda: estimate([a[0], a[1]._replace(encoder=math.nan)], 4)):
        try:
            op()
        except ValueError:
            continue
        raise AssertionError("invalid fit accepted")


def trace():
    rows = []
    for n in (3000, -3000, 1500, -1500):
        for j in range(200):
            ref = wrap(6*4*n*j/10000)
            delta = 1 + 6*4*n*50e-6 + .15*math.sin(math.tau*j/20)
            rows.append(Point(n, ref, wrap(ref-delta)))
    f = estimate(rows, 4)
    print("time_s,rpm,ref_deg,encoder_deg,delta_deg,fit_deg,residual_deg,offset_deg,delay_us")
    for k, p in enumerate(rows):
        t = k//200 + (k%200)/10000  # 稳速段之间留空，未记录加减速
        delta = wrap(p.ref - p.encoder)
        fit = wrap(f.offset_deg + 6*4*p.rpm*f.delay_us*1e-6)
        print(f"{t:.7f},{p.rpm:.0f},{p.ref:.8f},{p.encoder:.8f},{delta:.8f},"
              f"{fit:.8f},{wrap(delta-fit):.8f},{f.offset_deg:.8f},{f.delay_us:.8f}")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS angle_fit Python")
    elif not flags or flags == ["--csv"]:
        trace()
    else:
        raise SystemExit("Usage: python angle_fit.py [--selftest|--csv]")
