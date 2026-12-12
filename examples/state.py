"""非执行 STOP/READY/RUN/FAULT 模拟，与 state.c 转换规则一致。"""
from dataclasses import dataclass
from enum import IntEnum

class State(IntEnum):
    STOP, READY, RUN, FAULT = range(4)

@dataclass
class Input:
    enable: int
    start: int
    clear: int
    healthy: int
    stationary: int

@dataclass
class Machine:
    state: State = State.STOP
    armed: bool = False

    def step(self, x):
        if any(type(v) not in (int, bool) or v not in (0, 1) for v in vars(x).values()) or not x.healthy:
            self.state, self.armed = State.FAULT, False
            return
        if self.state == State.FAULT:
            if x.clear and not x.enable and x.stationary:
                self.state, self.armed = State.STOP, False
            return
        if self.state not in (State.STOP, State.READY, State.RUN):
            self.state, self.armed = State.FAULT, False
            return
        if not x.enable:
            self.state, self.armed = State.STOP, True
            return
        if x.clear:
            self.state, self.armed = State.STOP, False
            return
        if self.state == State.STOP and self.armed and x.stationary:
            self.state, self.armed = State.READY, False
        elif self.state == State.READY and x.start:
            self.state = State.RUN

def selftest():
    m, x = Machine(), Input(1, 1, 0, 1, 1)
    m.step(x); assert m.state == State.STOP
    x.enable = 0; m.step(x); assert m.armed
    x.enable = 1; m.step(x); assert m.state == State.READY
    m.step(x); assert m.state == State.RUN
    x.healthy = 0; m.step(x); assert m.state == State.FAULT
    x.healthy = 1; m.step(x); assert m.state == State.FAULT
    x.clear, x.enable, x.stationary = 1, 0, 0
    m.step(x); assert m.state == State.FAULT
    x.stationary = 1; m.step(x); assert m.state == State.STOP and not m.armed
    x.clear, x.enable = 0, 1; m.step(x); assert m.state == State.STOP
    x.enable = 0; m.step(x); x.enable = 1; m.step(x); assert m.state == State.READY
    x.start = 2; m.step(x); assert m.state == State.FAULT
    x.start, x.clear, x.enable = 0, 1, 0; m.step(x); assert m.state == State.STOP
    m.state = 99; m.step(x); assert m.state == State.FAULT
    print('PASS STATE Python: handshake, guards, fault latch, explicit rearm; no actuation')

if __name__ == '__main__':
    selftest()
