"""Offline amplitude-invariant Clarke/Park transforms; Python 3 standard library.

abc values share one unit (e.g. phase current A); theta is electrical radians.
Zero sequence is retained separately. No current controller or hardware output.
Run: python3 foc.py
"""
from dataclasses import dataclass
from math import cos, sin, sqrt, pi, isfinite


@dataclass(frozen=True)
class ABC:
    a: float
    b: float
    c: float


@dataclass(frozen=True)
class AB0:
    alpha: float
    beta: float
    zero: float


@dataclass(frozen=True)
class DQ:
    d: float
    q: float


def finite(*values):
    if not all(isfinite(v) for v in values):
        raise ValueError("inputs and results must be finite")


def clarke(x):
    finite(x.a, x.b, x.c)
    result = AB0((2 * x.a - x.b - x.c) / 3,
                 (x.b - x.c) / sqrt(3), (x.a + x.b + x.c) / 3)
    finite(result.alpha, result.beta, result.zero)
    return result


def inverse_clarke(x):
    finite(x.alpha, x.beta, x.zero)
    result = ABC(x.alpha + x.zero,
                 -x.alpha / 2 + sqrt(3) * x.beta / 2 + x.zero,
                 -x.alpha / 2 - sqrt(3) * x.beta / 2 + x.zero)
    finite(result.a, result.b, result.c)
    return result


def park(x, theta):
    finite(x.alpha, x.beta, x.zero, theta)
    result = DQ(cos(theta) * x.alpha + sin(theta) * x.beta,
                -sin(theta) * x.alpha + cos(theta) * x.beta)
    finite(result.d, result.q)
    return result


def inverse_park(x, theta, zero=0.0):
    finite(x.d, x.q, theta, zero)
    result = AB0(cos(theta) * x.d - sin(theta) * x.q,
                 sin(theta) * x.d + cos(theta) * x.q, zero)
    finite(result.alpha, result.beta)
    return result


def selftest():
    def near(a, b):
        assert abs(a - b) < 1e-10, (a, b)

    stationary = clarke(ABC(1, -0.5, -0.5))
    near(stationary.alpha, 1)
    near(stationary.beta, 0)
    near(stationary.zero, 0)
    rotated = park(stationary, pi / 2)
    near(rotated.d, 0)
    near(rotated.q, -1)
    for k in range(360):
        theta = k * pi / 180
        x = ABC(cos(theta) + 0.2, cos(theta - 2 * pi / 3) + 0.2,
                cos(theta + 2 * pi / 3) + 0.2)
        ab = clarke(x)
        dq = park(ab, theta)
        near(dq.d, 1)
        near(dq.q, 0)
        near(ab.zero, 0.2)
        out = inverse_clarke(inverse_park(dq, theta, ab.zero))
        for a, b in zip((x.a, x.b, x.c), (out.a, out.b, out.c)):
            near(a, b)
        near(dq.d ** 2 + dq.q ** 2, ab.alpha ** 2 + ab.beta ** 2)
        # A shared erroneous angle still passes round-trip: it is not a zero calibration.
        shifted = park(ab, theta + 0.1)
        near(shifted.q, -sin(0.1))
        shifted_out = inverse_clarke(inverse_park(shifted, theta + 0.1, ab.zero))
        near(shifted_out.a, x.a)
    x = ABC(2, -0.3, 1.4)  # Unbalanced and nonzero common mode.
    ab = clarke(x)
    out = inverse_clarke(inverse_park(park(ab, 0.73), 0.73, ab.zero))
    for a, b in zip((x.a, x.b, x.c), (out.a, out.b, out.c)):
        near(a, b)
    for value in (float("nan"), float("inf")):
        try:
            park(stationary, value)
        except ValueError:
            pass
        else:
            raise AssertionError("nonfinite angle accepted")
    print("PASS FOC Python: q sign, 360-angle round-trip, zero sequence, norm, angle-offset caveat, invalid inputs")
    print("LIMIT: offline float64 transforms; no PWM, motor angle calibration or DSP precision validation")


if __name__ == "__main__":
    selftest()
