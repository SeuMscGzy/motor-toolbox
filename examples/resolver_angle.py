"""离线范例 · 旋变正余弦校正与角度解算
输入为同步解调后的两路电压，单位 V。四组已知电角按 0°、90°、180°、270° 的顺序给出。
用相反方向的均值估计中心，半差组成二维基底。示例按本组合成电压限定几何条件与归一化幅值。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from typing import NamedTuple


class Map(NamedTuple):
    origin: complex
    u: complex
    v: complex


def valid(z):
    return abs(z.real) <= 10 and abs(z.imag) <= 10


def cross(a, b):
    return a.real*b.imag - a.imag*b.real


def calibrate(ref):
    if len(ref) != 4 or not all(valid(z) for z in ref):
        raise ValueError("four voltage pairs required")
    a, b = (ref[0] + ref[2])/2, (ref[1] + ref[3])/2
    if abs(a - b) > 0.02:
        raise ValueError("inconsistent center")
    u, v = (ref[0] - ref[2])/2, (ref[1] - ref[3])/2
    if min(abs(u), abs(v)) < .1 or abs(cross(u, v)) < .5*abs(u)*abs(v):
        raise ValueError("degenerate calibration")
    return Map((a + b)/2, u, v)


def decode(m, z):
    det = cross(m.u, m.v)
    if not valid(z) or not math.isfinite(det) or abs(det) < 1e-6:
        raise ValueError("invalid voltage pair or calibration")
    w = z - m.origin
    c, s = cross(w, m.v)/det, cross(m.u, w)/det
    norm = math.hypot(c, s)
    if not .8 <= norm <= 1.2:
        raise ValueError("carrier amplitude out of range")
    return math.atan2(s, c), norm


def wrapped(a):
    return math.atan2(math.sin(a), math.cos(a))


def sensor(a):
    c, s = math.cos(a), math.sin(a)
    return complex(.12 + 1.1*c - .03*s, -.07 + .10*c + .92*s)


def selftest():
    ref = [sensor(j*math.pi/2) for j in range(4)]
    m = calibrate(ref)
    for j in range(-8, 9):
        a = j*math.pi/4
        angle, norm = decode(m, sensor(a))
        assert abs(wrapped(angle-a)) < 1e-10 and abs(norm-1) < 1e-10
    for op in (lambda: decode(m, m.origin), lambda: decode(m, complex(math.nan)),
               lambda: calibrate([ref[0]]*2 + [ref[2]]*2)):
        try:
            op()
        except ValueError:
            continue
        raise AssertionError("degenerate data accepted")


def trace():
    m = calibrate([sensor(j*math.pi/2) for j in range(4)])
    print("time_s,cos_V,sin_V,angle_raw_rad,angle_rad,true_rad,raw_error_deg,error_deg,norm")
    for k in range(1000):
        a = math.tau*((k % 200) + .5)/200
        z = sensor(a) + complex(.004*math.sin(11*a), -.003*math.cos(13*a))
        raw = math.atan2(z.imag, z.real)
        angle, norm = decode(m, z)
        errors = [math.degrees(wrapped(x-a)) for x in (raw, angle)]
        print(f"{k/10000:.8f},{z.real:.9f},{z.imag:.9f},{raw:.9f},{angle:.9f},"
              f"{wrapped(a):.9f},{errors[0]:.9f},{errors[1]:.9f},{norm:.9f}")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS resolver_angle Python")
    elif not flags or flags == ["--csv"]:
        trace()
    else:
        raise SystemExit("Usage: python resolver_angle.py [--selftest|--csv]")
