#!/usr/bin/env python3
"""Exact offline showcase model, not the handbook back-calculation example.
python3 pi_showcase.py 0.65 > trace.csv
Time step 0.02 s; forward Euler plant; sample before each control update.
CSV to stdout, 4–6 s trapezoidal IAE to stderr. All speeds/outputs are p.u.
"""
import argparse
import math
import sys

DT = 0.02
HEADER = 'time_s,speed_reference_pu,speed_pi_pu,speed_conditional_integration_pu,output_limit_pu'

def reference(t):
    return 0.96 if t < 4 else 0.32

def run(limit, conditional):
    if not math.isfinite(limit) or not 0.45 <= limit <= 0.90:
        raise ValueError('limit must be finite and within [0.45, 0.90] p.u.')
    velocity = integral = 0.0
    points = []
    for k in range(501):
        t = k * DT
        points.append((t, velocity))
        error = reference(t) - velocity
        raw = 2.4 * error + integral
        actual = max(-limit, min(limit, raw))
        if (not conditional or raw == actual or
            (raw > limit and error < 0) or (raw < -limit and error > 0)):
            integral += 1.65 * error * DT
        velocity += DT * (actual - velocity) / 0.62
    return points

def iae(points):
    return sum(0.5 * DT * (abs(points[i][1] - 0.32) +
                           abs(points[i + 1][1] - 0.32)) for i in range(200, 300))

def selftest():
    for limit in (0.45, 0.65, 0.85, 0.90):
        a, b = run(limit, False), run(limit, True)
        assert len(a) == len(b) == 501 and a[0] == (0.0, 0.0)
        assert all(math.isfinite(v) for _, v in a + b)
        assert iae(b) < iae(a)
    assert reference(3.98) == 0.96 and reference(4.0) == 0.32
    for value in (float('nan'), 0.0, 1.0):
        try:
            run(value, False)
        except ValueError:
            pass
        else:
            raise AssertionError('invalid input accepted')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('limit', nargs='?', type=float, default=0.65)
    parser.add_argument('--selftest', action='store_true')
    args = parser.parse_args()
    if args.selftest:
        selftest()
        print('PASS: showcase Python selftest')
        sys.exit(0)
    try:
        plain, conditional = run(args.limit, False), run(args.limit, True)
    except ValueError as exc:
        parser.error(str(exc))
    print(HEADER)
    for (t, v), (_, w) in zip(plain, conditional):
        print(f'{t:.2f},{reference(t):.2f},{v:.8f},{w:.8f},{args.limit:.2f}')
    print(f'IAE 4–6 s: plain={iae(plain):.12f}, conditional={iae(conditional):.12f} p.u.·s', file=sys.stderr)
