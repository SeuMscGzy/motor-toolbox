"""Offline event timestamps: writing shadow values is not observed PWM loading.

All timestamps are microseconds on one monotonic, already-unwrapped timebase.
ValueError rejects contradictory/nonfinite evidence. No register or device I/O.
Run: python3 timing.py
"""
from dataclasses import dataclass, replace
from math import isfinite
from typing import Optional


@dataclass(frozen=True)
class Trace:
    sample_us: float
    eoc_us: float
    write_done_us: float
    target_load_us: float
    observed_load_us: Optional[float] = None  # None means actual loading is UNKNOWN.


@dataclass(frozen=True)
class Result:
    compute_us: float
    margin_us: float
    sample_to_target_us: float
    timely: bool
    load_confirmed: bool
    sample_to_observed_us: Optional[float]


def analyze(trace, guard_us):
    required = (trace.sample_us, trace.eoc_us, trace.write_done_us,
                trace.target_load_us, guard_us)
    if not all(isfinite(value) for value in required) or guard_us < 0:
        raise ValueError("timestamps/guard must be finite, guard nonnegative")
    if not (trace.sample_us <= trace.eoc_us <= trace.write_done_us
            and trace.eoc_us <= trace.target_load_us):
        raise ValueError("contradictory event order")
    confirmed = trace.observed_load_us is not None
    if confirmed and (not isfinite(trace.observed_load_us)
                      or trace.observed_load_us < trace.write_done_us):
        raise ValueError("observed loading cannot precede this group's completed write")
    compute = trace.write_done_us - trace.eoc_us
    margin = trace.target_load_us - trace.write_done_us
    planned = trace.target_load_us - trace.sample_us
    actual = trace.observed_load_us - trace.sample_us if confirmed else None
    if not all(isfinite(v) for v in (compute, margin, planned)) or (confirmed and not isfinite(actual)):
        raise ValueError("timestamp differences overflow")
    # Illustrative strict deadline contract. Equality is NOT timely.
    return Result(compute, margin, planned, margin > guard_us, confirmed, actual)


def selftest():
    normal = Trace(25, 27, 45, 50)
    r = analyze(normal, 2)
    assert (r.compute_us, r.margin_us, r.sample_to_target_us) == (18, 5, 25)
    assert r.timely and not r.load_confirmed and r.sample_to_observed_us is None
    print(f"write margin {r.margin_us:.1f} us; target delay {r.sample_to_target_us:.1f} us; actual load UNKNOWN")
    equal = analyze(replace(normal, write_done_us=48), 2)
    assert equal.margin_us == 2 and not equal.timely
    late = replace(normal, write_done_us=51)
    r = analyze(late, 2)
    assert r.margin_us == -1 and not r.timely and not r.load_confirmed
    observed = analyze(replace(late, observed_load_us=100), 2)
    assert observed.load_confirmed and observed.sample_to_observed_us == 75
    assert not observed.timely  # Observation doesn't retroactively meet the original deadline.
    print(f"late write; observed load delay {observed.sample_to_observed_us:.1f} us (not inferred)")
    for trace, guard in ((replace(late, observed_load_us=49), 2),
                         (replace(normal, sample_us=float("nan")), 2),
                         (replace(normal, eoc_us=24), 2),
                         (replace(normal, write_done_us=26), 2),
                         (replace(normal, target_load_us=26), 2),
                         (replace(normal, observed_load_us=float("inf")), 2),
                         (normal, -1), (normal, float("nan"))):
        try:
            analyze(trace, guard)
        except ValueError:
            pass
        else:
            raise AssertionError("invalid timing evidence accepted")
    # Moving the origin doesn't change intervals. Zero guard still requires positive margin.
    shifted = analyze(Trace(1025, 1027, 1045, 1050), 2)
    assert shifted == analyze(normal, 2)
    assert not analyze(Trace(25, 27, 50, 50), 0).timely
    print("PASS TIMING Python: normal, equality, late, observed/unknown, invalid inputs, origin invariance")
    print("LIMIT: no ISR utilization, counter unwrap, probe overhead or actual gate timing validation")


if __name__ == "__main__":
    selftest()
