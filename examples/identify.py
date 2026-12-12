"""Synthetic voltage/current fit: v = R*i + L*di/dt.
The CSV is generated in memory. This does not perform energized testing.
"""
from math import sin, cos, pi, isfinite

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

if __name__ == "__main__":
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
