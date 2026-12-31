"""Synthetic voltage/current fit: v = R*i + L*di/dt.
--step / --fall emit synthetic branch data. This does not perform energized testing.
"""
from math import sin, cos, pi, isfinite, exp, log, hypot, sqrt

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


def from_line_peak(peak_v, rpm, pairs):
    """Wye connection. Peak line voltage and peak dq current convention."""
    if not (isfinite(peak_v) and peak_v > 0 and isfinite(rpm) and rpm
            and type(pairs) is int and pairs > 0):
        raise ValueError("need positive line peak, nonzero speed and positive pole pairs")
    we = 2*pi*pairs*abs(rpm)/60
    psi = peak_v/(sqrt(3)*we)
    kt = 1.5*pairs*psi
    if not (0 < psi and isfinite(psi) and isfinite(kt)):
        raise ValueError("out of range")
    return peak_v/sqrt(2), psi, kt


def emf_trace(rpm):
    we = 2*pi*4*rpm/60
    amplitude = sqrt(3)*we*.030
    for k in range(4800):
        t = k/20000
        a = we*t
        v = .35 + amplitude*(sin(a+.3)+.06*sin(5*a-.7)+.03*sin(7*a+.2))
        yield t, v, rpm, rpm*t/60


def emf_check(rpm, emit=False):
    # 0.24 s covers an integer number of periods for all three presets.
    # No duplicate endpoint. Use joint regression on arbitrary time cuts.
    re = im = 0.
    if emit:
        print("time_s,emf_ab_V,speed_rpm,shaft_rev")
    for t, v, rpm, turns in emf_trace(rpm):
        a = 2*pi*4*turns
        re += v*cos(a)
        im += v*sin(a)
        if emit:
            print(f"{t:.8f},{v:.9f},{rpm},{turns:.10f}")
    rms, psi, kt = from_line_peak(2*hypot(re, im)/4800, rpm, 4)
    if not emit:
        print(f"{rpm},{rms:.8f},{psi:.9f},{kt:.9f}")
    assert abs(psi-.030) < 1e-10 and abs(kt-.180) < 1e-10


if __name__ == "__main__":
    import sys
    mode = sys.argv[1:]
    speeds = {"--emf": 1500, "--emf750": 750, "--emf-reverse": -750}
    if len(mode) == 1 and mode[0] in speeds:
        emf_check(speeds[mode[0]], True)
        sys.exit(0)
    if mode in (["--flux"], ["--selftest"]):
        if mode == ["--flux"]:
            print("rpm,line_fundamental_rms_V,flux_Wb,kt_Nm_per_A_peak")
        for speed in speeds.values():
            emf_check(speed)
        if mode == ["--flux"]:
            sys.exit(0)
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
