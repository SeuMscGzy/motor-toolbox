"""Synthetic voltage/current fit: v = R*i + L*di/dt.
--step / --fall emit synthetic branch data. This does not perform energized testing.
"""
from math import sin, cos, pi, isfinite, exp, log

def fit(rows):
    ii = jj = ij = iv = jv = 0.0
    for i, didt, v in rows:
        if not all(isfinite(x) for x in (i, didt, v)):
            raise ValueError("non-finite input")
        ii += i*i
        jj += didt*didt
        ij += i*didt
        iv += i*v
        jv += didt*v
    determinant = ii*jj - ij*ij
    if ii <= 0 or jj <= 0 or determinant <= 1e-10*ii*jj:
        raise ValueError("insufficient independent excitation")
    return (jj*iv - ij*jv)/determinant, (ii*jv - ij*iv)/determinant


def step_trace(fall=False):
    """One clean voltage step sampled every 50 us. Rotor at rest."""
    initial, final = (2., 1.) if fall else (1., 2.)
    for k in range(1401):
        current = final + (initial-final)*exp(-max(0, k-200)/80)
        voltage = .5*(initial if k < 200 else final)
        yield k/20000, voltage, current


def step_estimate(rows, window=140):
    """Clean single-step fixture only. Use equal sampling intervals."""
    if not (1 <= window and len(rows) >= 2*window+5):
        raise ValueError("at least two separated plateaus required")
    period = rows[1][0]-rows[0][0]
    if period <= 0 or not all(isfinite(z) for r in rows for z in r):
        raise ValueError("invalid recording")
    if any(abs(b[0]-a[0]-period) > 1e-7*period for a,b in zip(rows, rows[1:])):
        raise ValueError("sampling interval changed")

    def mean(series, col):
        return (.5*(series[0][col]+series[-1][col])+sum(r[col] for r in series[1:-1]))/window

    first, last = rows[:window+1], rows[-window-1:]
    initial = mean(first, 2)
    di, dv = mean(last, 2)-initial, mean(last, 1)-mean(first, 1)
    if abs(di)<1e-9 or abs(dv)<1e-9 or dv*di<=0:
        raise ValueError("invalid voltage/current step")

    def cross(fraction):
        for a, b in zip(rows, rows[1:]):
            u, v = (a[2]-initial)/di, (b[2]-initial)/di
            if u < fraction <= v:
                return a[0]+(fraction-u)*(b[0]-a[0])/(v-u)
        raise ValueError("incomplete response")

    duration = cross(.9)-cross(.1)
    if duration < 4*period:
        raise ValueError("too few samples")
    tau = duration/log(9)
    return dv/di, (dv/di)*tau, tau


def step_check(fall):
    values = list(step_trace(fall))
    r, l, tau = step_estimate(values)
    assert abs(r-.5)<1e-6 and abs(l-.002)<2e-8 and abs(tau-.004)<4e-8
    return values, (r, l, tau)


if __name__ == "__main__":
    import sys
    mode = sys.argv[1:]
    if mode in (["--step"], ["--fall"]):
        rows, _ = step_check(mode == ["--fall"])
        print("time_s,terminal_V,winding_A")
        for t, v, i in rows:
            print(f"{t:.8f},{v:.2f},{i:.9f}")
        sys.exit(0)
    if mode in (["--estimates"], ["--selftest"]):
        if mode == ["--estimates"]:
            print("direction,R_ohm,L_H,tau_s")
        for direction in ("rise", "fall"):
            _, (r, l, tau) = step_check(direction == "fall")
            print(f"{direction},{r:.10f},{l:.10f},{tau:.10f}")
        if mode == ["--estimates"]:
            sys.exit(0)
    elif mode:
        sys.exit(2)
    omega, expected_r, expected_l = 2*pi*5, .45, .004
    def sample(t):
        i = 2*sin(omega*t)
        di = 2*omega*cos(omega*t)
        return i, di, expected_r*i + expected_l*di
    r, l = fit(sample(k*.001) for k in range(600))
    assert abs(r-expected_r)<1e-10 and abs(l-expected_l)<1e-10
    try:
        fit([(1.,0.,.45)]*4)
    except ValueError:
        pass
    else:
        raise AssertionError("constant-current data should be rejected")
    residuals=[v-r*i-l*j for i,j,v in (sample(.007+k*.0013) for k in range(300))]
    print(f"PASS synthetic fit: R={r:.3f} ohm, L={l:.4f} H, "
          f"independent time points residual max={max(map(abs,residuals)):.3g} V")
