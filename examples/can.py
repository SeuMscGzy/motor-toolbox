"""离线合成 CAN 帧，与 can.c 的虚构协议一致；不连接任何总线。"""
from dataclasses import dataclass

BAD, IGNORED, CONTROL, STAGED, UNCHANGED = -1, 0, 1, 2, 3

@dataclass
class Frame:
    id: int
    extended: int = 1
    remote: int = 0
    dlc: int = 8
    data: bytes = bytes(8)

@dataclass
class Receiver:
    last_control_ms: int = 0
    control_seen: bool = False
    enable: bool = False
    clear_request: bool = False
    active: tuple = (0, 0)
    pending: object = None
    applications: int = 0

    def receive(self, f, now_ms):
        if f.id not in (0x101, 0x102):
            return IGNORED
        if (f.extended != 1 or f.remote != 0 or f.dlc != 8
                or not isinstance(f.data, bytes) or len(f.data) != 8):
            return BAD
        if type(now_ms) is not int or not 0 <= now_ms <= 0xffffffff:
            return BAD
        a, b, c, d = (int.from_bytes(f.data[i:i+2], 'big') for i in range(0, 8, 2))
        if f.id == 0x101:
            if a & 0xfffc or b or c or d:
                return BAD
            self.last_control_ms, self.control_seen = now_ms, True
            self.clear_request = bool(a & 2)
            self.enable = bool(a & 1) and not self.clear_request
            return CONTROL
        if a > 10000 or b > 10000 or c or d:
            return BAD
        values = (a, b)
        if values == self.pending:
            return UNCHANGED
        if values == self.active:
            self.pending = None  # A活动/B待用，再收A，取消B。
            return UNCHANGED
        self.pending = values
        return STAGED

    def apply_pending(self, safe_boundary):
        if not safe_boundary or self.pending is None:
            return False
        self.active, self.pending = self.pending, None
        self.applications += 1
        return True

    def timed_out(self, now_ms):
        if type(now_ms) is not int or not 0 <= now_ms <= 0xffffffff:
            raise ValueError('now_ms must be uint32')
        return not self.control_seen or ((now_ms-self.last_control_ms) & 0xffffffff) >= 200

def frame(identifier, *words):
    return Frame(identifier, data=b''.join(w.to_bytes(2, 'big') for w in words))

def selftest():
    r = Receiver()
    p = frame(0x102, 100, 20, 0, 0)
    assert r.receive(p, 10) == STAGED and r.active == (0, 0)
    assert r.receive(p, 11) == UNCHANGED and r.pending == (100, 20)
    assert not r.apply_pending(False)
    assert r.apply_pending(True) and r.active == (100, 20)
    assert r.receive(p, 12) == UNCHANGED and r.pending is None
    assert r.receive(frame(0x102, 101, 20, 0, 0), 13) == STAGED
    assert r.receive(p, 14) == UNCHANGED and r.pending is None
    assert r.applications == 1
    for f in (Frame(0x102, dlc=7), Frame(0x102, remote=1), Frame(0x102, extended=0),
              Frame(0x102, data=b''), frame(0x102, 10001, 0, 0, 0), frame(0x102, 1, 2, 1, 0)):
        assert r.receive(f, 15) == BAD
    control = frame(0x101, 1, 0, 0, 0)
    assert r.receive(control, 20) == CONTROL and r.enable
    assert r.receive(control, 100) == CONTROL and not r.timed_out(299)
    assert r.timed_out(300)
    for t in (301, 302):
        assert r.receive(frame(0x101, 2, 0, 0, 0), t) == CONTROL and r.clear_request and not r.enable
    r.last_control_ms = 0xffffffff-49
    assert not r.timed_out(100) and r.timed_out(150)
    print('PASS CAN Python: validation, staged apply, dedup cancellation, heartbeat, wrap')

if __name__ == '__main__':
    selftest()
