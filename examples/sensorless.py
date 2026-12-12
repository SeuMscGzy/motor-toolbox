"""Ideal back-EMF angle inference, not a sensorless observer or motor controller.

Known e_alpha/e_beta are in V, minimum in V, direction is externally known +1/-1.
Python returns an angle in [0, 2*pi) rad on success, None on invalid/weak signal.
Unlike the C output-buffer API, None explicitly carries failure; do not reuse
an old angle for commutation. Synthetic signals only. Run: python3 sensorless.py
"""
from math import atan2, cos, sin, hypot, isfinite, pi


def emf_angle(e_alpha, e_beta, minimum, direction):
    if (not all(isfinite(v) for v in (e_alpha, e_beta, minimum))
            or minimum <= 0 or direction not in (-1, 1)):
        return None
    magnitude = hypot(e_alpha, e_beta)
    if not isfinite(magnitude) or magnitude < minimum:
        return None
    angle = atan2(-direction * e_alpha, direction * e_beta) % (2 * pi)
    # Floating-point modulo can round a tiny negative angle to exactly 2*pi.
    return 0.0 if angle >= 2 * pi else angle


def angle_error(a, b):
    return atan2(sin(a - b), cos(a - b))


def selftest():
    for direction in (-1, 1):
        for k in range(360):
            truth = k * pi / 180
            electrical_rad_s = direction * 100.0
            flux_wb = 0.0648
            ea = -electrical_rad_s * flux_wb * sin(truth)
            eb = electrical_rad_s * flux_wb * cos(truth)
            estimate = emf_angle(ea, eb, 0.5, direction)
            assert estimate is not None and 0 <= estimate < 2 * pi
            assert abs(angle_error(estimate, truth)) < 1e-12
    for args in ((0, 0, 0.5, 1), (0.1, 0.1, 0.5, 1),
                 (float("nan"), 1, 0.5, 1), (1, float("inf"), 0.5, 1),
                 (1, 1, 0.5, 0), (1, 1, 0, 1), (1, 1, -1, 1),
                 (1, 1, float("nan"), 1), (1.7e308, 1.7e308, 0.5, 1)):
        assert emf_angle(*args) is None
    assert emf_angle(0, 0.5, 0.5, 1) == 0  # Inclusive signal threshold.
    assert emf_angle(0, 0.499, 0.5, 1) is None
    assert emf_angle(1e-16, 1, 0.5, 1) < 2 * pi
    # Deliberately wrong known direction produces pi ambiguity, not a healthy estimate.
    a = emf_angle(-1, 1, 0.5, 1)
    b = emf_angle(-1, 1, 0.5, -1)
    assert abs(abs(angle_error(a, b)) - pi) < 1e-12
    print("PASS SENSORLESS Python: 720 ideal angles, invalid/weak refusal, inclusive threshold, direction ambiguity")
    print("LIMIT: no EMF reconstruction, observer, PLL, startup, noise model or hardware validation")


if __name__ == "__main__":
    selftest()
