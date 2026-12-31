"""默认比较恒速和升速时的 24 阶与 600 Hz 分量。
--csv 导出另一组升速记录（含固定 160 Hz 干扰），--map 导出该记录的分段阶次谱。"""
from math import cos, hypot, pi, sin, sqrt
from bisect import bisect_right
import sys

N = 4096
TAU = 2 * pi


def peak_bin(values, step, frequency):
    """Periodic Hann, single-sided peak at a non-DC/non-Nyquist frequency."""
    re = im = weight = 0.0
    for i, value in enumerate(values[:N]):
        w = 0.5 - 0.5 * cos(TAU * i / N)
        a = TAU * frequency * step * i
        re += w * value * cos(a)
        im -= w * value * sin(a)
        weight += w
    return 2 * hypot(re, im) / weight


def run(ramp):
    t = [i / N for i in range(N + 1)]
    q = [15 * v + 10 * v**2 if ramp else 25 * v for v in t]
    rotor = [0.72 * sin(TAU * 24 * v) for v in q]
    fixed = [0.64 * sin(TAU * 600 * v + 0.61) for v in t]
    dq = 25 / N
    ar, af = [], []
    j = 0
    for i in range(N):
        x = i * dq
        while j + 1 < N and q[j + 1] < x:
            j += 1
        alpha = (x - q[j]) / (q[j + 1] - q[j])
        ar.append(rotor[j] + alpha * (rotor[j + 1] - rotor[j]))
        af.append(fixed[j] + alpha * (fixed[j + 1] - fixed[j]))
    return (peak_bin(rotor, 1 / N, 600), peak_bin(fixed, 1 / N, 600),
            peak_bin(ar, dq, 24), peak_bin(af, dq, 24))


def record():
    """2 s 的合成记录，600→1800 rpm。振动速度含 1 阶、2 阶和固定的 160 Hz。"""
    for i in range(N + 1):
        t = i / 2048
        q = 10*t + 5*t*t
        y = 0.8*cos(TAU*q) + 0.32*cos(2*TAU*q) + 0.25*sin(TAU*160*t)
        yield t, y, 600 + 600*t, q


def order_map():
    """按机械角切窗，直接计算各个阶次格的单边峰值。"""
    _, y, _, q = zip(*record())
    width = 4
    for frame in range(40 - width + 1):
        j = bisect_right(q, frame) - 1
        n = 64
        while n * (q[j+1] - q[j]) < width:
            n *= 2
        values = []
        for i in range(n):
            x = frame + width*i/n
            while q[j+1] < x:
                j += 1
            r = (x - q[j])/(q[j+1] - q[j])
            values.append(y[j] + r*(y[j+1] - y[j]))
        mean = sum(values)/n
        w = [0.5 - 0.5*cos(TAU*i/n) for i in range(n)]
        weighted = [(v-mean)*wi for v, wi in zip(values, w)]
        # 已知这条合成曲线 q(t)，用其反函数独立计算每一窗的平均转速。
        duration = sqrt(1+(frame+width)/5) - sqrt(1+frame/5)
        for k in range(1, 20*width + 1):
            re = im = 0.0
            for i, v in enumerate(weighted):
                a = TAU*k*i/n
                re += v*cos(a)
                im -= v*sin(a)
            yield frame+1, frame+width/2, 60*width/duration, k/width, 2*hypot(re, im)/sum(w)


if __name__ == "__main__":
    if sys.argv[1:] == ["--csv"]:
        print("time_s,vibration[mm/s],speed[rpm],shaft_rev")
        for row in record():
            print(",".join(f"{v:.12f}" for v in row))
    elif sys.argv[1:] == ["--map"]:
        print("frame,center_rev,mean_abs_rpm,mechanical_order,peak_amplitude")
        for frame, center, rpm, order, amp in order_map():
            print(f"{frame},{center},{rpm:.9f},{order:.2f},{amp:.10f}")
    elif len(sys.argv) == 1:
        print("mode,rot_at_hz600,fixed_at_hz600,rot_at_order24,fixed_at_order24")
        for is_ramp, mode in [(False, "hold"), (True, "ramp")]:
            print(mode + "," + ",".join(f"{x:.8f}" for x in run(is_ramp)))
    else:
        raise SystemExit("Usage: python order_ramp.py [--csv|--map]")
