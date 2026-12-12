"""Illustrative IPMSM steady-state feasibility at assigned dq currents."""
from dataclasses import dataclass
from math import hypot, isfinite

@dataclass(frozen=True)
class Motor:
    rs: float     # ohm
    ld: float     # henry
    lq: float     # henry
    flux: float   # volt second, consistent peak dq convention

def assess(m, electrical_rad_s, id_a, iq_a, max_a, max_v):
    vals=(m.rs,m.ld,m.lq,m.flux,electrical_rad_s,id_a,iq_a,max_a,max_v)
    if not all(isfinite(x) for x in vals) or min(m.rs,m.ld,m.lq,m.flux,max_a,max_v)<=0:
        raise ValueError("invalid parameter or unit")
    ud=m.rs*id_a-electrical_rad_s*m.lq*iq_a
    uq=m.rs*iq_a+electrical_rad_s*(m.ld*id_a+m.flux)
    return max_a-hypot(id_a,iq_a), max_v-hypot(ud,uq)

if __name__=="__main__":
    m=Motor(.12,.0012,.0017,.065)
    low=assess(m,300,0,15,45,80)
    high=assess(m,1300,0,15,45,80)
    candidate=assess(m,1300,-20,15,45,80)
    assert min(low)>0 and high[0]>0>high[1] and min(candidate)>0
    for name,pair in (("low speed",low),("high speed",high),("illustrative candidate",candidate)):
        print(f"{name}: current margin={pair[0]:.1f} A, voltage margin={pair[1]:.1f} V")
