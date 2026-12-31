"""离线范例 · 正反向极点电压与等效死区测算
同一母线、占空比、温度及电流幅值下，配对正负电流对应的极点电压周期均值。频率单位 Hz。
以 10 和 20 kHz 拟合，15 kHz 留作检验。--drift 在检验点额外引入 0.12 V 半差。
每行代表一组配对均值，时间为记录时刻。估计结果仅描述电压误差，不能替代门极互锁时间。
仅处理合成记录，不访问硬件。时间列单位为秒。
"""
import math
import sys
from typing import NamedTuple


class Pair(NamedTuple):
    hz: float
    positive: float
    negative: float

    def half(self):
        return (self.negative - self.positive) / 2

    def check(self, dc):
        if not (0 < dc <= 1e4 and 1 <= self.hz <= 1e7
                and 0 <= self.positive < self.negative <= dc):
            raise ValueError("invalid voltage pair or frequency")


class Fit(NamedTuple):
    edge_us: float
    drop_v: float

    def predict(self, dc, hz):
        return self.drop_v + dc*hz*self.edge_us*1e-6


def fit(low, high, dc):
    low.check(dc)
    high.check(dc)
    if high.hz - low.hz < 1:
        raise ValueError("two ordered frequencies required")
    slope = (high.half() - low.half())/(high.hz - low.hz)
    edge = slope*1e6/dc
    if not 0 <= edge*high.hz < 1e6:
        raise ValueError("slope inconsistent with the model")
    return Fit(edge, low.half() - slope*low.hz)


class Duty(NamedTuple):
    requested: float
    written: float
    hard: float


def compensate(base, current, band, loss_pu, floor_pu, ceiling_pu):
    """Offline duty commands; positive current flows from the leg to the winding."""
    if not (math.isfinite(current) and 0 < band and math.isfinite(band)
            and 0 <= loss_pu < 1 and 0 <= floor_pu < ceiling_pu <= 1 and 0 <= base <= 1):
        raise ValueError('invalid duty or compensation parameters')
    request = base + loss_pu*min(1., max(-1., current/band))
    hard = base + loss_pu*((current > 0)-(current < 0))
    return Duty(request, min(ceiling_pu, max(floor_pu, request)), hard)


def duty_trace(inverted=False):
    """One record per PWM period. Do not infer the gate interlock from this trace."""
    dc, hz = 48., 20000
    period = 1e6/hz
    model = fit(Pair(10000, 22.848, 25.248), Pair(20000, 21.744, 26.352), dc)
    loss = model.predict(dc, hz)/dc
    print("time_s,ia_used_A,duty_base_pu,duty_request_pu,duty_loaded_pu,duty_hard_pu,requested_us,written_us,unapplied_V,limited")
    for k in range(800):
        x = math.tau*(k%200)/200
        current = 5*math.sin(x)+.08*math.cos(40*x)
        base = .5+.42*math.sin(x)
        # --inverted injects a sign error into the command, not the logged current.
        d = compensate(base, -current if inverted else current, .5, loss, .06, .94)
        print(f"{k/hz:.8f},{current:.9f},{base:.9f},{d.requested:.9f},{d.written:.9f},"
              f"{d.hard:.9f},{(d.requested-base)*period:.9f},{(d.written-base)*period:.9f},"
              f"{(d.requested-d.written)*dc:.9f},{int(d.requested!=d.written)}")


def selftest():
    a = Pair(10000, 22.848, 25.248)
    b = Pair(20000, 21.744, 26.352)
    f = fit(a, b, 48)
    assert abs(b.half()*1e6/(48*b.hz) - 2.4) < 1e-10
    assert abs(f.edge_us - 2.3) < 1e-10 and abs(f.drop_v - .096) < 1e-10
    assert abs(f.predict(48, 15000) - 1.752) < 1e-10
    d = compensate(.5, .08, .5, .048, .06, .94)
    assert abs(d.requested-.50768)<1e-10 and abs(d.hard-.548)<1e-10
    d = compensate(.92, 5, .5, .048, .06, .94)
    assert abs(d.requested-.968)<1e-10 and d.written==.94
    for bad in [(math.nan,.5,.06), (0,0,.06), (0,.5,.95)]:
        i, band, low = bad
        try:
            compensate(.5, i, band, .048, low, .94)
        except ValueError:
            continue
        raise AssertionError('invalid compensation input accepted')
    for second, dc in ((a, 48), (b, 0), (Pair(20000, 24, 22), 48),
                       (b._replace(positive=math.nan), 48)):
        try:
            fit(a, second, dc)
        except ValueError:
            continue
        raise AssertionError("invalid data accepted")


def trace(drift):
    dc = 48
    print("time_s,pwm_Hz,positive_V,negative_V,half_V,equivalent_us,edge_us,drop_V,residual_V")
    for k in range(80):
        group = []
        for j, v in enumerate((1.2, 1.752, 2.304)):
            common = 24.048 + .01*math.sin(math.tau*k/20)
            err = v + .006*math.sin(math.tau*(k + 3*j)/16)
            if j == 1 and drift:
                err += .12
            group.append(Pair(10000 + 5000*j, common - err, common + err))
        f = fit(group[0], group[2], dc)
        for j, p in enumerate(group):
            p.check(dc)
            equiv = p.half()*1e6/(dc*p.hz)
            residual = p.half() - f.predict(dc, p.hz)
            print(f"{(3*k+j)*.5:.2f},{p.hz:.0f},{p.positive:.9f},{p.negative:.9f},"
                  f"{p.half():.9f},{equiv:.9f},{f.edge_us:.9f},"
                  f"{f.drop_v:.9f},{residual:.9f}")


if __name__ == "__main__":
    flags = sys.argv[1:]
    if flags == ["--selftest"]:
        selftest()
        print("PASS deadtime_fit Python")
    elif not flags or flags == ["--csv"]:
        trace(0)
    elif flags == ["--drift"]:
        trace(1)
    elif flags in (["--compensate"], ["--inverted"]):
        duty_trace(flags == ["--inverted"])
    else:
        raise SystemExit("Usage: python deadtime_fit.py [--selftest|--csv|--drift|--compensate|--inverted]")
