"""在逆变器直流端累计取电量和回馈量，单位为 J。正电流流入逆变器。

示例电源可双向流动功率，空载电压 48 V，线路电阻 0.8 Ω，忽略母线电容。
转矩传感器在电机与负载之间。实测记录先核对同步、测点、电流正方向与丢帧。
"""

import math
import sys

PI = math.pi


def area(a, b, dt):
    """线性连接相邻功率采样点，只积分横轴以上的面积。"""
    if a <= 0 and b <= 0:
        return 0.0
    if a >= 0 and b >= 0:
        return (a + b) * dt / 2
    high = max(a, b)
    return 0.5 * dt * high * (high / abs(b - a))


def integrate(rows):
    """输入依次为 s、V、A、rpm、N·m。不要跨越采集间断积分。"""
    taken = returned = work = 0.0
    old_t = None
    old_dc = old_shaft = 0.0
    for t, v, i, rpm, torque in rows:
        dc = v * i
        shaft = torque * rpm * PI / 30
        if not all(map(math.isfinite, (t, dc, shaft))) or v < 0:
            raise ValueError('invalid measurement')
        if old_t is not None:
            dt = t - old_t
            if dt <= 0 or not math.isfinite(dt):
                raise ValueError('invalid time step')
            taken += area(old_dc, dc, dt)
            returned += area(-old_dc, -dc, dt)
            work += (old_shaft + shaft) * dt / 2
            if not all(map(math.isfinite, (taken, returned, work))):
                raise ValueError('invalid integral')
        old_t, old_dc, old_shaft = t, dc, shaft
    return taken, returned, work


def profile(brake_ms):
    for k in range(1000 + brake_ms + 1):
        omega = accel = 0.0
        if 100 < k < 900 + brake_ms:
            braking = k >= 900
            length = brake_ms if braking else 600
            age = k - (900 if braking else 100)
            u = PI * min(1.0, age / length)
            sign = -1 if braking else 1
            omega = 30 * PI * (1 - sign * math.cos(u))
            if age < length:
                accel = sign * 30000 * PI * PI * math.sin(u) / length
        torque = 0.002 * accel + 0.0008 * omega
        loss = 4 + 3 * torque**2 + 0.00024 * omega**2
        p = torque * omega + loss
        v = 0.5 * (48 + math.sqrt(48**2 - 4 * 0.8 * p))
        yield k / 1000, v, p / v, omega * 30 / PI, torque


def test():
    a, b = (0, 40, 1, 0, 0), (3, 40, -2, 0, 0)
    assert integrate([a, b]) == (20.0, 80.0, 0.0)
    try:
        integrate([a, b, b])
    except ValueError:
        pass
    else:
        raise AssertionError('duplicate timestamp')
    taken, fast, work = integrate(profile(600))
    _, slow, _ = integrate(profile(2200))
    assert fast > slow >= 0 and taken - fast > work
    print(f'PASS bus_energy  recovered_J={fast:.6f}  gentle_J={slow:.6f}')


if __name__ == '__main__':
    if sys.argv[1:] == ['--selftest']:
        test()
    elif sys.argv[1:] in (['--csv'], ['--gentle']):
        print('time_s,vdc_V,idc_A,rpm,torque_Nm')
        for t, v, i, n, torque in profile(600 if sys.argv[1] == '--csv' else 2200):
            print(f'{t:.3f},{v:.10f},{i:.10f},{n:.10f},{torque:.10f}')
    else:
        sys.exit('usage: bus_energy.py --csv | --gentle | --selftest')
