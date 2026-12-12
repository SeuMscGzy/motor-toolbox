"""Offline Q15 reference: signed 16-bit code, 15 fractional bits, base 20 A."""
import math
import sys
from typing import NamedTuple

SCALE, LO, HI, BASE_A = 32768, -32768, 32767, 20.0

class Q15(NamedTuple):
    wide: int
    code: int
    outside_physical: bool
    clipped: bool

def clamp_code(wide, outside_physical):
    code = min(HI, max(LO, wide))
    return Q15(wide, code, outside_physical, code != wide)

def decode(code):
    return code*BASE_A/SCALE

def encode(current_a):
    if not math.isfinite(current_a) or abs(current_a) > 1e6:
        raise ValueError('finite teaching-range current required')
    magnitude = abs(current_a*SCALE/BASE_A)
    floor = math.floor(magnitude)
    nearest = floor + (magnitude-floor >= .5)
    wide = -nearest if current_a < 0 else nearest
    return clamp_code(wide, not -BASE_A <= current_a <= decode(HI))

def multiply(a, b):
    if any(type(q) is not int or not LO <= q <= HI for q in (a,b)):
        raise ValueError('Q15 input codes required')
    product = a*b
    q = (abs(product)+SCALE//2)//SCALE
    return clamp_code(-q if product < 0 else q, not LO*SCALE <= product <= HI*SCALE)

def wrap16(wide):
    """Deliberately wrong path; explain modular truncation only."""
    return (wide+SCALE)%65536-SCALE

def selftest():
    assert encode(-20)==Q15(-32768,-32768,False,False)
    assert encode(20)==Q15(32768,32767,True,True)
    assert encode(22).wide==36045 and wrap16(36045)==-29491
    assert encode(-22).wide==-36045 and wrap16(-36045)==29491
    assert encode(decode(HI)+decode(1)/4)==Q15(32767,32767,True,False)
    assert encode(-decode(1)/2).code==-1 and encode(decode(1)/2).code==1
    assert multiply(24576,-16384).code==-12288 and multiply(LO,LO)==Q15(32768,32767,True,True)
    assert multiply(LO,0).code==0 and multiply(1,-16384).code==-1 and multiply(1,16384).code==1
    for q in range(LO,HI+1):
        assert encode(decode(q))==Q15(q,q,False,False)
    for bad in (math.nan,math.inf,1000001):
        try: encode(bad)
        except ValueError: pass
        else: raise AssertionError('invalid current was accepted')
    print('PASS Q15 Python: 65536 exact codes, signed half ties, endpoints, range flags and product.')

def main():
    if sys.argv[1:]==['--selftest']:
        selftest()
        return
    if sys.argv[1:]:
        raise SystemExit('Usage: python fixed_point.py [--selftest]')
    print('input_a,wide_code,sat_code,wrap_code,outside_physical,clipped,sat_a,wrap_a')
    for current in (-22,-20,15,20,22,decode(HI),decode(HI)+decode(1)/4,-decode(1)/2,decode(1)/2):
        r=encode(current)
        wrapped=wrap16(r.wide)
        print(f'{current:.12f},{r.wide},{r.code},{wrapped},{int(r.outside_physical)},{int(r.clipped)},{decode(r.code):.12f},{decode(wrapped):.12f}')

if __name__=='__main__':
    main()
