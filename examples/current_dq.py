"""离线范例 · 双轴电流 PI、前馈解耦与电压矢量限幅
PMSM 电角速度固定为 1000 rad/s，幅值不变的 dq 变换，20 kHz 采样。每拍先记录反馈和本拍限幅后的电压，再推进模型。
--csv 模拟母线从 48 V 降到 30 V 后恢复。--stiff 保持 48 V，--no-aw 保留跌落并取消积分反算。
--steps 保持 48 V，在 10、30、50、70 ms 将 q 轴给定依次切换至 4、−4、4、0 A。
采用平均电压模型，假定本拍 dq 电压恒定，忽略开关纹波、量化、采样延迟和机械动态。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from typing import NamedTuple


class DQ(NamedTuple):
    d: float
    q: float


R, LD, LQ, PM = .12, .0009, .0012, .015
TS, WE = 1/20000, 1000


def regulate(ref, i, dc, kaw, integral):
    if (not all(math.isfinite(a) for a in (*ref, *i, *integral))
            or not 0 < dc <= 1000 or not 0 <= kaw*TS < 1):
        raise ValueError("invalid feedback, bus or back-calculation gain")
    wc = math.tau * 400  # 目标极点 rad/s
    e = DQ(ref.d - i.d, ref.q - i.q)
    raw = DQ(LD*wc*e.d + integral.d - WE*LQ*i.q,
             LQ*wc*e.q + integral.q + WE*(LD*i.d + PM))
    # SVPWM 线性区内切圆。按同一系数缩放，保持电压矢量方向。
    limit, mag = dc/math.sqrt(3), math.hypot(*raw)
    if not math.isfinite(mag):
        raise ValueError("voltage overflow")
    scale = limit/mag if mag > limit else 1
    v = DQ(raw.d*scale, raw.q*scale)
    # 积分状态单位 V。反算使用限幅后与请求电压的差，kaw 单位 1/s。
    x = DQ(integral.d + TS*(R*wc*e.d + kaw*(v.d - raw.d)),
           integral.q + TS*(R*wc*e.q + kaw*(v.q - raw.q)))
    if not all(map(math.isfinite, x)):
        raise ValueError("integrator overflow")
    return v, mag > limit, x


def rate(i, v):
    return DQ((v.d - R*i.d + WE*LQ*i.q)/LD,
              (v.q - R*i.q - WE*(LD*i.d + PM))/LQ)


def advance(i, v):
    a = rate(i, v)
    mid = DQ(i.d + TS*a.d/2, i.q + TS*a.q/2)
    b = rate(mid, v)
    return DQ(i.d + TS*b.d, i.q + TS*b.q)


def selftest():
    ref, x = DQ(0, 10), DQ(0, 1.2)
    v, limited, x = regulate(ref, ref, 48, 500, x)
    assert not limited and abs(v.d + 12) < 1e-10 and abs(v.q - 16.2) < 1e-10
    i = advance(ref, v)
    assert abs(i.d) < 1e-9 and abs(i.q - 10) < 1e-9
    v, limited, x = regulate(ref, i, 30, 500, x)
    assert limited and abs(math.hypot(*v) - 30/math.sqrt(3)) < 1e-9
    assert x.d > 0 and x.q < 1.2
    for bad, dc in ((i, 0), (DQ(math.nan, 0), 48)):
        try:
            regulate(ref, bad, dc, 500, x)
        except ValueError:
            continue
        raise AssertionError("invalid feedback accepted")


def trace(mode):
    i = x = DQ(0, 0)
    print("time_s,id_ref_A,id_A,iq_ref_A,iq_A,ud_V,uq_V,udc_V,limited")
    for k in range(2048):
        ref = DQ(0, 0 if k < 200 else 10)
        if mode == "--steps":
            ref = DQ(0, (0, 4, -4, 4, 0)[min((k + 200) // 400, 4)])
        dc = 30 if mode in ("--csv", "--no-aw") and 760 <= k < 1200 else 48
        v, limited, x = regulate(ref, i, dc, 0 if mode == "--no-aw" else 500, x)
        print(f"{k*TS:.8f},0,{i.d:.10f},{ref.q:.0f},{i.q:.10f},"
              f"{v.d:.10f},{v.q:.10f},{dc:.0f},{int(limited)}")
        i = advance(i, v)
        if not all(map(math.isfinite, i)):
            raise ValueError("model overflow")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS current_dq Python")
    elif not flags or flags == ["--csv"]:
        trace("--csv")
    elif len(flags) == 1 and flags[0] in ("--stiff", "--no-aw", "--steps"):
        trace(flags[0])
    else:
        raise SystemExit("Usage: python current_dq.py [--selftest|--csv|--stiff|--no-aw|--steps]")
