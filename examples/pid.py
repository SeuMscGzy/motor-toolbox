"""Python 3 standard-library counterpart of pid.c; offline algorithm only."""
from dataclasses import dataclass
import argparse
import csv
import math

@dataclass
class PidCfg:
    kp: float = 2.0
    ki: float = 1.0
    kd: float = 0.2
    dt: float = 0.001
    tau: float = 0.01
    lo: float = -1.0
    hi: float = 1.0

@dataclass
class Pid:
    i: float = 0.0
    dx: float = 0.0
    last_y: float = 0.0
    ready: bool = False

    def step(self, cfg, ref, y):
        """Return output or raise ValueError; rejection leaves state unchanged."""
        c = cfg
        if not all(math.isfinite(v) for v in (ref, y, c.kp, c.ki, c.kd, c.dt, c.tau, c.lo, c.hi)) or not (c.dt > 0 and c.tau >= 0 and c.hi > c.lo and c.ki >= 0):
            raise ValueError("invalid PID configuration or sample")
        error, alpha = ref-y, c.dt/(c.dt+c.tau)
        rate = (y-self.last_y)/c.dt if self.ready else 0.0
        derivative = self.dx+alpha*(rate-self.dx)
        candidate = self.i+c.ki*c.dt*error
        u, integral = c.kp*error+candidate-c.kd*derivative, candidate
        if not all(math.isfinite(v) for v in (candidate, derivative, u)):
            raise ValueError("nonfinite PID calculation")
        if (u > c.hi and error > 0) or (u < c.lo and error < 0):
            integral = self.i
            u = c.kp*error+integral-c.kd*derivative
        if not math.isfinite(u):
            raise ValueError("nonfinite PID calculation")
        out = min(c.hi, max(c.lo, u))
        self.i, self.dx, self.last_y, self.ready = integral, derivative, y, True
        return out

def selftest():
    c, s = PidCfg(), Pid()
    assert abs(s.step(c,.1,0)-.2001) < 1e-12
    s = Pid()
    for _ in range(1000): assert s.step(c,5,0) == 1
    assert s.i == 0 and s.step(c,0,0) == 0
    assert s.step(c,-5,0) == -1
    old = vars(s).copy()
    try: s.step(c,float('nan'),0)
    except ValueError: pass
    else: raise AssertionError("NaN accepted")
    assert vars(s) == old
    d, dc = Pid(), PidCfg(kp=0,ki=0)
    assert d.step(dc,0,0) == 0 and d.step(dc,1,0) == 0
    assert d.step(dc,1,.01) < 0
    print("PASS PID: signed saturation, recovery, NaN refusal, no setpoint kick")

def parity_rows():
    s, c = Pid(), PidCfg()
    for k in range(200):
        ref = 2.0 if k < 50 else (-.5 if k < 120 else .1)
        y = .2*math.sin(k*.07)
        u = s.step(c,ref,y)
        yield (k,ref,y,u,s.i,s.dx)

if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', help='optional deterministic parity-vector CSV')
    parser.add_argument('--selftest',action='store_true')
    args=parser.parse_args()
    selftest()
    if args.output:
        with open(args.output,'w',newline='',encoding='utf-8') as f:
            w=csv.writer(f);w.writerow(('sample','reference','measurement','output','integral','derivative'));w.writerows(parity_rows())
