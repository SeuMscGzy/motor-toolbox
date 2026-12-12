#!/usr/bin/env python3
"""Offline scalar horizon-1 MPC teaching demo; not motor-drive firmware."""
import argparse
import csv
import math


def control(x, reference, a=.96, b=.04, q=10., rho=.1, low=-1., high=1.):
    if not all(math.isfinite(v) for v in (x, reference, a, b, q, rho, low, high)):
        raise ValueError("finite values required")
    if q <= 0 or rho <= 0 or low > high or b == 0:
        raise ValueError("q,rho > 0, low <= high and b != 0 required")
    # x_next = a*x + b*u; J = q*(x_next-reference)^2 + rho*u^2.
    # Positive denominator means a unique unconstrained minimum.
    free = q * b * (reference - a*x) / (q*b*b + rho)
    u = max(low, min(high, free))
    return u, a*x + b*u


def cost(u, x, reference, a=.96, b=.04, q=10., rho=.1):
    return q*(a*x + b*u-reference)**2 + rho*u*u


def simulate():
    dt, x = .01, 0.
    rows = []
    for k in range(501):
        t = k * dt
        reference = .5 if t < 2.5 else -.3
        u, prediction = control(x, reference)
        rows.append((t, reference, x, u, prediction))
        x = prediction  # Ideal model, no disturbance and no mismatch.
    return rows


def selftest():
    for x in (-2., -.2, 0., .4, 2.):
        for r in (-1., 0., 1.):
            u, _ = control(x, r)
            assert -1 <= u <= 1
            sampled = [cost(-1 + i*.001, x, r) for i in range(2001)]
            assert cost(u, x, r) <= min(sampled) + 1e-12
    assert control(0, 10)[0] == 1
    assert control(0, -10)[0] == -1
    try:
        control(0, 0, rho=0)
        raise AssertionError("zero rho accepted")
    except ValueError:
        pass
    print("selftest: PASS; optimum verified against bounded grid at 15 states/references")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--selftest", action="store_true")
    parser.add_argument("--output", default="mpc_demo.csv")
    args = parser.parse_args()
    if args.selftest:
        selftest()
        return
    with open(args.output, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(("time_s", "reference", "measurement", "control", "predicted_next"))
        writer.writerows(simulate())
    print("Synthetic ideal-model data written to", args.output)


if __name__ == "__main__":
    main()
