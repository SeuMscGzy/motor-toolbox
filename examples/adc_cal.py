"""离线范例 · 三相电流采样的零偏与增益标定
以独立的零电流记录估计偏置和噪声，再由 ±I 两个参考点辨认每通道极性。
本例使用 12 位 ADC，码值 0 和 4095 视为削顶。噪声与对称性阈值仅用于此合成数据。
--zero 导出零电流记录，--raw 导出运行码值，--csv 同时给出标定后的安培值。
每路分别用 ±5 A 参考点。三相的负向、正向 ADC 均值由 mid ∓ 5×gain 生成。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from dataclasses import dataclass


@dataclass(frozen=True)
class Calibration:
    offset: float
    noise_rms: float
    codes_per_a: float

    def convert(self, raw):
        if not 0 < raw < 4095 or not 0 < self.offset < 4095:
            raise ValueError("ADC clipped")
        if not math.isfinite(self.codes_per_a) or self.codes_per_a == 0:
            raise ValueError("invalid gain")
        amps = (raw - self.offset) / self.codes_per_a
        if not math.isfinite(amps):
            raise ValueError("overflow")
        return amps


def fit(zero, minus, plus, ref_a):
    if len(zero) < 16 or not (0 < minus < 4095 and 0 < plus < 4095
                              and 0 < ref_a <= 1000):
        raise ValueError("invalid reference or short record")
    mean = m2 = 0.0
    for n, value in enumerate(zero, start=1):
        if not 0 < value < 4095:
            raise ValueError("clipped zero record")
        delta = value - mean
        mean += delta / n
        m2 += delta * (value - mean)
    noise = math.sqrt(m2 / (len(zero) - 1))
    gain = (plus - minus) / (2 * ref_a)
    if not math.isfinite(gain) or abs(plus - minus) < 32 or noise > 2:
        raise ValueError("excess noise or insufficient span")
    if abs((plus + minus) / 2 - mean) > 4:
        raise ValueError("asymmetric references")
    return Calibration(mean, noise, gain)


def selftest():
    z = [2009, 2011] * 8
    c = fit(z, 2210, 1810, 2)
    assert c.offset == 2010 and abs(c.noise_rms - math.sqrt(16 / 15)) < 1e-9
    assert abs(c.convert(1910) - 1) < 1e-9
    for op in (lambda: c.convert(4095), lambda: c.convert(math.nan),
               lambda: fit(z, 2210, 1810, 0), lambda: fit(z, 2011, 2009, 2),
               lambda: fit(z, 2210, 1820, 2), lambda: fit([0] + z, 2210, 1810, 2)):
        try:
            op()
        except ValueError:
            continue
        raise AssertionError("invalid data accepted")


def trace(mode):
    params = [(2051, 91), (2036, -94), (2043, 88)]
    cal = [fit([mid - 1, mid, mid + 1] * 16, mid - 5*g, mid + 5*g, 5)
           for mid, g in params]
    if mode == "--zero":
        print("time_s,raw_a,raw_b,raw_c")
        for k in range(48):
            values = [str(mid + (k + j) % 3 - 1)
                      for j, (mid, _) in enumerate(params)]
            print(f"{k/10000:.7f}," + ",".join(values))
        return
    print("time_s,raw_a,raw_b,raw_c" if mode == "--raw" else
          "time_s,ia_A,ib_A,ic_A,raw_a,raw_b,raw_c,theta_e_rad,rpm")
    for k in range(1000):
        # 4 对极，750 r/min。B 相采样链的极性与另两相相反。
        t = k / 10000
        angle = math.tau * (k % 200) / 200
        raw, amps = [], []
        for p, (mid, gain) in enumerate(params):
            phase = -6 * math.sin(angle - p*math.tau/3)
            raw.append(math.floor(mid + gain*phase + 0.5))
            amps.append(cal[p].convert(raw[p]))
        if mode == "--raw":
            print(f"{t:.7f},{raw[0]},{raw[1]},{raw[2]}")
            continue
        currents = ",".join(f"{i:.9f}" for i in amps)
        print(f"{t:.7f},{currents},{raw[0]},{raw[1]},{raw[2]},{angle:.10f},750")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS adc_cal Python")
    elif not flags or flags in (["--csv"], ["--raw"], ["--zero"]):
        trace(flags[0] if flags else "--csv")
    else:
        raise SystemExit("Usage: python adc_cal.py [--selftest|--csv|--zero|--raw]")
