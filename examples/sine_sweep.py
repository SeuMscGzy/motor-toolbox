"""离线范例 · 分段正弦扫频与电流闭环频响
20 kHz 等间隔采样。每个频点记录 12 个整周期，前 4 个周期留给暂态。
反馈先采样，再更新离散一阶模型。--clipped 在 800 Hz 处模拟指令受限。
模型只生成文件，未连接驱动器。估计函数要求同一时钟、同一量纲和整周期窗口。
"""
import cmath
import math
import sys

FS = 20000
POLE = math.exp(-math.tau * 800 / FS)
PERIODS = (800, 500, 320, 200, 125, 80, 64, 50, 40, 32, 25, 20, 16, 13, 10, 8)
CYCLES, SKIP = 12, 4


def sweep(clipped=False):
    """按每周期采样点数切换频率。每行记录实际采到的反馈及当前给定。"""
    tick, y = 0, 4.0
    for period in PERIODS:
        rows = []
        for k in range(period * CYCLES):
            u = 4 + 0.5 * math.sin(math.tau * (k % period) / period)
            applied = max(3.72, min(4.28, u)) if clipped and period == 25 else u
            rows.append((tick / FS, FS / period, u, y, int(applied != u)))
            y = POLE * y + (1 - POLE) * applied
            tick += 1
        yield period, rows


def estimate(rows, period):
    """在共同的激励频率计算相量比值，直流工作点在整周期投影时抵消。"""
    window = rows[SKIP * period:]
    if period < 8 or len(window) < 2 * period or len(window) % period:
        raise ValueError("整周期数据不足")
    if any(row[4] for row in window):
        return None
    cmd = fb = 0j
    for k, row in enumerate(window):
        axis = cmath.exp(-1j * math.tau * (k % period) / period)
        cmd += row[2] * axis
        fb += row[3] * axis
    if min(abs(cmd), abs(fb)) / len(window) < 1e-10:
        raise ValueError("该频率的有效分量过小")
    ratio = fb / cmd
    return 20 * math.log10(abs(ratio)), math.degrees(cmath.phase(ratio))


def selftest():
    for clipped in (False, True):
        for period, rows in sweep(clipped):
            result = estimate(rows, period)
            if clipped and period == 25:
                assert result is None
                continue
            # y[k+1] = a y[k] + (1-a) u[k] 对应 H(z) = (1-a)/(z-a)。
            z = cmath.exp(1j * math.tau / period)
            expected = (1 - POLE) / (z - POLE)
            assert abs(result[0] - 20 * math.log10(abs(expected))) < 0.001
            assert abs(result[1] - math.degrees(cmath.phase(expected))) < 0.01
    print("PASS sine_sweep: 16 tones, complex response and clipping flag")


def main(args):
    if len(args) != 1 or args[0] not in ("--csv", "--clipped", "--response", "--selftest"):
        raise SystemExit("usage: sine_sweep.py --csv | --clipped | --response | --selftest")
    if args[0] == "--selftest":
        selftest()
        return
    response = args[0] == "--response"
    print("tone_Hz,gain_dB,phase_deg" if response else "time_s,tone_Hz,iq_ref_A,iq_A,limited")
    for period, rows in sweep(args[0] == "--clipped"):
        if response:
            gain, phase = estimate(rows, period)
            print(f"{FS / period:.10f},{gain:.10f},{phase:.10f}")
        else:
            for t, f, u, y, limited in rows:
                print(f"{t:.8f},{f:.10f},{u:.10f},{y:.10f},{limited}")


if __name__ == "__main__":
    main(sys.argv[1:])
