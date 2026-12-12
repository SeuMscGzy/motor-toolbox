"""Teaching example: estimate a matched disturbance from an ideal first-order model.
python dob_lab.py prints synthetic tracking-error comparisons; no hardware I/O.
"""
from math import isfinite

def simulate(compensate, dt=0.01):
    a, b, tau = 1.5, 3.0, 0.25
    gain, y, previous, u_last, d_hat = 0.9, 0.0, None, 0.0, 0.0
    score = 0.0
    for k in range(900):
        t = k * dt
        if previous is not None:
            residual = (y - previous) / dt + a * previous - b * u_last
            d_hat += dt / (tau + dt) * (residual - d_hat)
        base = a / b + gain * (1.0 - y)
        u = base - d_hat / b if compensate else base
        u = max(-1.0, min(1.0, u))
        if t >= 4.0:
            score += abs(1.0 - y) * dt
        previous, u_last = y, u
        disturbance = -0.8 if t >= 3.0 else 0.0
        y += dt * (-a * y + b * u + disturbance)
    return score, d_hat

if __name__ == "__main__":
    base, d0 = simulate(False)
    with_dob, d1 = simulate(True)
    assert all(isfinite(v) for v in (base, d0, with_dob, d1))
    assert with_dob < base and abs(d1 - (-0.8)) < .01
    print(f"PASS synthetic matched load: IAE P+feedforward baseline={base:.4f}, "
          f"with disturbance compensation={with_dob:.4f}, estimate={d1:.4f}")
