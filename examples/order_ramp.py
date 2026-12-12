"""Python 3 standard-library reference for two spectral bins in the synthetic sweep."""
from math import cos, hypot, pi, sin

N = 4096
TAU = 2 * pi


def peak_bin(values, step, frequency):
    """Periodic Hann, single-sided peak at a non-DC/non-Nyquist frequency."""
    re = im = weight = 0.0
    for i, value in enumerate(values[:N]):
        w = 0.5 - 0.5 * cos(TAU * i / N)
        a = TAU * frequency * step * i
        re += w * value * cos(a)
        im -= w * value * sin(a)
        weight += w
    return 2 * hypot(re, im) / weight


def run(ramp):
    t = [i / N for i in range(N + 1)]
    q = [15 * v + 10 * v**2 if ramp else 25 * v for v in t]
    rotor = [0.72 * sin(TAU * 24 * v) for v in q]
    fixed = [0.64 * sin(TAU * 600 * v + 0.61) for v in t]
    dq = 25 / N
    ar, af = [], []
    j = 0
    for i in range(N):
        x = i * dq
        while j + 1 < N and q[j + 1] < x:
            j += 1
        alpha = (x - q[j]) / (q[j + 1] - q[j])
        ar.append(rotor[j] + alpha * (rotor[j + 1] - rotor[j]))
        af.append(fixed[j] + alpha * (fixed[j + 1] - fixed[j]))
    return (peak_bin(rotor, 1 / N, 600), peak_bin(fixed, 1 / N, 600),
            peak_bin(ar, dq, 24), peak_bin(af, dq, 24))


if __name__ == "__main__":
    print("mode,rot_at_hz600,fixed_at_hz600,rot_at_order24,fixed_at_order24")
    for is_ramp, mode in [(False, "hold"), (True, "ramp")]:
        print(mode + "," + ",".join(f"{x:.8f}" for x in run(is_ramp)))
