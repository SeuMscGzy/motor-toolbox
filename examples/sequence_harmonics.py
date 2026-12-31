"""离线范例 · 五次负序、七次正序与 dq 六次纹波
4 对极、1500 r/min。对 100 Hz 基波每周期等间隔取 256 点，输出 16 个整周期（4 圈机械转动）。
在 10 A 正弦基波上，叠加 ±1.92 V 方波误差的五、七、十一、十三次分量经过 R-L 绕组后的响应。
用复数投影分别提取带符号的序分量。需要等角采样且覆盖整周期，正阶表示正向旋转。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from cmath import exp


N = 256


def phase(theta, mode):
    i = 10*math.sin(theta)
    for j, h in enumerate((5, 7, 11, 13), start=1):
        if mode and j != mode:
            continue
        x = math.tau*100*h*.001
        peak = 4*1.92/(math.pi*h) / math.hypot(.24, x)
        i -= peak * math.sin(h*theta - math.atan2(x, .24))
    return i


def phases(k, mode):
    a = math.tau*(k % N)/N
    return tuple(phase(a + j*math.tau/3, mode) for j in (0, -1, 1))


def project(abc, angle):
    a, b, c = abc
    alpha = (2*a - b - c)/3
    beta = (b - c)/math.sqrt(3)
    return complex(alpha, beta) * exp(-1j*angle)


def component(rows, order):
    """一个整周期内对旋转矢量求均值。复矢量幅值无需再乘 2。"""
    if len(rows) != N or type(order) is not int or abs(order) >= N//2:
        raise ValueError("one revolution or order out of range")
    z = sum(project(abc, order*math.tau*k/N) for k, abc in enumerate(rows))
    peak = abs(z)/N
    if not math.isfinite(peak):
        raise ValueError("invalid current")
    return peak


def selftest():
    rows = [phases(k, 0) for k in range(N)]
    assert abs(component(rows, 1) - 10) < 1e-9
    assert abs(component(rows, -5) - .155) < .001
    assert abs(component(rows, 7) - .079) < .001
    assert component(rows, 5) < 1e-9 and component(rows, -7) < 1e-9
    for bad, h in ((rows, N//2), ([(0, 0, math.nan)] + rows[1:], -5)):
        try:
            component(bad, h)
        except ValueError:
            continue
        raise AssertionError("invalid spectrum accepted")


def trace(mode):
    print("time_s,ia_A,ib_A,ic_A,theta_e_rad,id_A,iq_A,rpm")
    for k in range(16*N):
        angle = math.tau*(k % N)/N
        a, b, c = phases(k, mode)
        dq = project((a, b, c), angle)
        print(f"{k/(100*N):.12f},{a:.10f},{b:.10f},{c:.10f},{angle:.10f},"
              f"{dq.real:.10f},{dq.imag:.10f},1500")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS sequence_harmonics Python")
    elif not flags or flags == ["--csv"]:
        trace(0)
    elif flags == ["--fifth"]:
        trace(1)
    elif flags == ["--seventh"]:
        trace(2)
    else:
        raise SystemExit("Usage: python sequence_harmonics.py [--selftest|--csv|--fifth|--seventh]")
