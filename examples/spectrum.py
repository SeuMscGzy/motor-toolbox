"""Small offline DFT, synthetic signal, standard library only."""
from cmath import exp
from math import pi, sin, cos, isfinite

def spectrum(t, x):
    n=len(x)
    if n<8 or len(t)!=n or not all(isfinite(v) for v in (*t,*x)):
        raise ValueError("bad length or non-finite")
    dt=(t[-1]-t[0])/(n-1)
    if dt<=0 or any(abs((v-u)-dt)>1e-4*dt for u,v in zip(t,t[1:])):
        raise ValueError("uniform time grid required; fix source clock first")
    mean=sum(x)/n
    w=[.5-.5*cos(2*pi*k/n) for k in range(n)]
    a=[(v-mean)*wk for v,wk in zip(x,w)]
    values=[]
    for j in range(1,(n+1)//2): # exclude DC and Nyquist
        z=sum(v*exp(-2j*pi*j*k/n) for k,v in enumerate(a))
        values.append((j/(n*dt),2*abs(z)/sum(w)))
    return values

if __name__=="__main__":
    t=[k/400 for k in range(400)]
    x=[1.2*sin(2*pi*27*v)+.35*sin(2*pi*62*v) for v in t]
    p=sorted(spectrum(t,x),key=lambda v:-v[1])
    assert abs(p[0][0]-27)<1e-8 and abs(p[0][1]-1.2)<1e-7
    assert any(abs(f-62)<1e-8 and abs(a-.35)<1e-7 for f,a in p)
    try:
        spectrum([0]+t[:-1],x)
    except ValueError:
        pass
    else:
        raise AssertionError("duplicate sample timestamp accepted")
    print(f"PASS DFT: main peak {p[0][0]:.1f} Hz, amplitude {p[0][1]:.2f}")
