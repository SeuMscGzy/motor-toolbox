#!/usr/bin/env python3
"""Offline PI anti-windup teaching example. Python 3.9+, standard library only."""
import argparse
import csv
import math


class PI:
    def __init__(self, kp=2.0, ki=4.0, kaw=8.0, low=-0.6, high=0.6):
        vals = (kp, ki, kaw, low, high)
        if not all(math.isfinite(v) for v in vals) or kp < 0 or ki < 0 or kaw < 0 or low >= high:
            raise ValueError("finite nonnegative gains and low < high required")
        self.kp, self.ki, self.kaw = kp, ki, kaw
        self.low, self.high, self.integral = low, high, 0.0

    def reset(self, integral=0.0):
        if not math.isfinite(integral):
            raise ValueError("integral must be finite")
        self.integral = integral

    def step(self, error, dt):
        if not math.isfinite(error) or not math.isfinite(dt) or dt <= 0:
            raise ValueError("finite error and positive dt required")
        # Output uses previous integrator state. Update happens after saturation.
        raw = self.kp * error + self.integral
        output = min(self.high, max(self.low, raw))
        self.integral += dt * (self.ki * error + self.kaw * (output - raw))
        if not math.isfinite(self.integral):
            raise ArithmeticError("integrator overflow")
        return output, raw


def simulate():
    dt, tau = 0.001, 0.12
    plain, anti = PI(kaw=0), PI(kaw=8)
    yp = ya = 0.0
    rows = []
    for k in range(3001):
        t = k * dt
        reference = 1.0 if t < 1.5 else 0.0  # 1.0 cannot be reached with |u| <= .6.
        up, _ = plain.step(reference - yp, dt)
        ua, _ = anti.step(reference - ya, dt)
        rows.append((t, reference, yp, ya, up, ua, plain.integral, anti.integral))
        # Exact zero-order-hold update of dy/dt = (u-y)/tau.
        decay = math.exp(-dt / tau)
        yp, ya = decay * yp + (1-decay)*up, decay * ya + (1-decay)*ua
    return rows


def selftest():
    p = PI()
    assert p.step(100, .001)[0] == .6
    p.reset()
    assert p.integral == 0
    try:
        p.step(1, 0)
        raise AssertionError("zero dt accepted")
    except ValueError:
        pass
    rows = simulate()
    assert all(-.6 <= r[4] <= .6 and -.6 <= r[5] <= .6 for r in rows)
    plain_error = sum(abs(r[2]) * .001 for r in rows if r[0] >= 1.5)
    anti_error = sum(abs(r[3]) * .001 for r in rows if r[0] >= 1.5)
    assert anti_error < plain_error  # Scenario-specific, not a universal guarantee.
    print("selftest: PASS; post-release IAE plain=%.6f anti=%.6f" % (plain_error, anti_error))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--selftest", action="store_true")
    parser.add_argument("--output", default="pi_demo.csv")
    args = parser.parse_args()
    if args.selftest:
        selftest()
        return
    with open(args.output, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(("time_s", "reference", "plain_y", "anti_y", "plain_u", "anti_u", "plain_integral", "anti_integral"))
        writer.writerows(simulate())
    print("Synthetic offline data written to", args.output)


if __name__ == "__main__":
    main()
