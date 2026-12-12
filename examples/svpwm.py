"""Offline centered common-mode injection; Python 3 standard library only.

v is three phase-to-neutral voltage references (V); vdc is positive bus V.
Returns an immutable duty tuple on success, None for invalid/out-of-range data.
Does not scale an over-range request, generate switching sequences or drive pins.
Run: python3 svpwm.py
"""
from math import isfinite, cos, pi


def centered_modulate(v, vdc):
    if len(v) != 3 or not isfinite(vdc) or vdc <= 0:
        return None
    if not all(isfinite(value) for value in v):
        return None
    lo, hi = min(v), max(v)
    span = hi - lo
    if not isfinite(span) or span > vdc:
        return None  # Reject before computing duties; no overmodulation strategy here.
    offset = 0.5 * hi + 0.5 * lo
    # The range test is decisive; clamps only remove boundary roundoff.
    return tuple(min(1.0, max(0.0, 0.5 + (value - offset) / vdc)) for value in v)


def selftest():
    d = centered_modulate((40, -20, -20), 100)
    assert d is not None
    assert all(abs(a - b) < 1e-12 for a, b in zip(d, (0.8, 0.2, 0.2)))
    assert abs((d[0] - d[1]) * 100 - 60) < 1e-12
    assert centered_modulate((0, 0, 0), 100) == (0.5, 0.5, 0.5)
    assert centered_modulate((50, -50, 0), 100) == (1, 0, 0.5)
    assert centered_modulate((50 + 1e-9, -50, 0), 100) is None
    for v, bus in (((55, -50, 0), 100), ((1, 2, 3), 0), ((1, 2, 3), -1),
                   ((float("nan"), 0, 0), 100), ((0, 0, 0), float("inf")),
                   ((1e308, -1e308, 0), 100), ((1, 2), 100)):
        assert centered_modulate(v, bus) is None
    maximum_error = 0.0
    for k in range(360):
        theta = k * pi / 180
        v = tuple(40 * cos(theta + phase) for phase in (0, -2 * pi / 3, 2 * pi / 3))
        duties = centered_modulate(v, 100)
        shifted = centered_modulate(tuple(value + 37 for value in v), 100)
        assert duties is not None and shifted is not None
        assert all(0 <= duty <= 1 for duty in duties)
        assert all(abs(a - b) < 1e-12 for a, b in zip(duties, shifted))
        for a, b in ((0, 1), (1, 2), (2, 0)):
            error = abs(100 * (duties[a] - duties[b]) - (v[a] - v[b]))
            maximum_error = max(maximum_error, error)
            assert error < 1e-10
    print("PASS SVPWM Python: zero, exact boundary, refusal, 360 angles, common-mode invariance")
    print(f"Maximum line-voltage reconstruction error: {maximum_error:.3g} V")
    print("LIMIT: ideal duty only; 0/100% are mathematical endpoints, not safe hardware settings")


if __name__ == "__main__":
    selftest()
