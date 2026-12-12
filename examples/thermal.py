"""One-node thermal model for explaining trends, not for protection tuning."""
from math import exp, isfinite

def step(temp, ambient, watts, resistance, capacitance, dt):
    if not all(isfinite(x) for x in (temp,ambient,watts,resistance,capacitance,dt)):
        raise ValueError("finite values required")
    if resistance<=0 or capacitance<=0 or dt<=0 or watts<0:
        raise ValueError("nonphysical values")
    final=ambient+watts*resistance
    return final+(temp-final)*exp(-dt/(resistance*capacitance))

if __name__=="__main__":
    ta, r, c, w=25., .8, 180., 30.
    t=ta
    for _ in range(1440):
        t=step(t,ta,w,r,c,1.)
    assert abs(t-(ta+w*r)) < .002
    cool=step(t,ta,0,r,c,120.)
    assert ta<cool<t
    print(f"PASS thermal RC: near steady {t:.2f} deg C, after cooling {cool:.2f} deg C")
