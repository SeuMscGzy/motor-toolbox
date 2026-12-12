"""离线低通与8间隔速度窗；与 filter.c 的公式/启动/复位规则一致。"""
import math
import sys
from collections import deque

class SpeedWindow:
    def __init__(self):
        self.reset()

    def reset(self):
        self.last = None
        self.intervals = deque(maxlen=8)

    def push(self, angle, dt):
        if not math.isfinite(angle) or not 0 <= angle < 2*math.pi or not math.isfinite(dt) or dt <= 0:
            self.reset()
            return None
        if self.last is None:
            self.last = angle
            return None
        delta = angle-self.last
        if delta > math.pi:
            delta -= 2*math.pi
        elif delta < -math.pi:
            delta += 2*math.pi
        if abs(abs(delta)-math.pi) <= 8*sys.float_info.epsilon*math.pi:
            self.reset()
            return None
        self.last = angle
        self.intervals.append((delta, dt))
        if len(self.intervals) < 8:
            return None
        total_time = sum(t for _, t in self.intervals)
        estimate = sum(d for d, _ in self.intervals)/total_time
        if not math.isfinite(total_time) or not math.isfinite(estimate):
            self.reset()
            return None
        return estimate

def lowpass(value, dt, tau, state):
    if not all(math.isfinite(v) for v in (value, dt, tau, state)) or dt <= 0 or tau < 0:
        raise ValueError('finite input/state, dt>0 and tau>=0 required')
    return state+dt/(tau+dt)*(value-state)

def selftest():
    y = lowpass(1, .001, .01, 0)
    assert abs(y-1/11) < 1e-12
    for _ in range(200):
        old = y; y = lowpass(1, .001, .01, y); assert old <= y <= 1
    assert y > .999999 and lowpass(3, .001, 0, y) == 3
    try:
        lowpass(1, 0, .01, y)
    except ValueError:
        pass
    else:
        raise AssertionError('zero dt accepted')
    for sign in (-1, 1):
        s, angle, omega = SpeedWindow(), 6.27, sign*800
        assert s.push(angle, .00005) is None
        for k in range(100):
            dt = (55 if k % 2 else 45)*1e-6
            angle = (angle+omega*dt) % (2*math.pi)
            speed = s.push(angle, dt)
            if k < 7:
                assert speed is None
            else:
                assert speed is not None and abs(speed-omega) < 1e-8
        assert s.push(float('nan'), .00005) is None and s.last is None
    for first, second in ((0,math.pi),(math.pi,0)):
        s=SpeedWindow()
        assert s.push(first,50e-6) is None
        assert s.push(second,50e-6) is None and s.last is None
        assert s.push(.1,50e-6) is None and s.last == .1
    print('PASS FILTER Python: LPF, eight intervals, both directions, wrap, varying dt, reset')

def replay_step():
    y=0
    print('time_ms,input,filtered,error')
    for k in range(1,6):
        y=lowpass(1,.010,.100,y)
        print(f'{k*10},1,{y:.12f},{1-y:.12f}')

def replay_window():
    acceleration,omega0,angle0=200000,800,6.27
    s,t,times=SpeedWindow(),0,[0]
    s.push(angle0,50e-6)
    print('sample,start_us,end_us,window_speed_rad_s,midpoint_rad_s,endpoint_rad_s')
    for k in range(1,17):
        dt=(45 if k%2 else 55)*1e-6
        t+=dt
        times.append(t)
        est=s.push((angle0+omega0*t+.5*acceleration*t*t)%(2*math.pi),dt)
        if est is not None:
            start=times[k-8]
            mid,end=omega0+acceleration*(start+t)/2,omega0+acceleration*t
            assert abs(est-mid)<1e-8
            print(f'{k+1},{start*1e6:.6f},{t*1e6:.6f},{est:.9f},{mid:.9f},{end:.9f}')

if __name__ == '__main__':
    if sys.argv[1:] == ['--step']:
        replay_step()
    elif sys.argv[1:] == ['--window']:
        replay_window()
    elif not sys.argv[1:]:
        selftest()
    else:
        raise SystemExit('Usage: python filter.py [--step|--window]')
