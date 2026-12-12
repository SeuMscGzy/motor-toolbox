/* 通用非执行状态机：仅计算状态，不产生 PWM，不映射真实设备。 */
#include <assert.h>
#include <stdio.h>
typedef enum { STOP, READY, RUN, FAULT } State;
typedef struct { unsigned enable, start, clear, healthy, stationary; } Input;
typedef struct { State state; unsigned armed; } Machine;
static unsigned valid(Input x)
{
    return x.enable<=1U && x.start<=1U && x.clear<=1U && x.healthy<=1U && x.stationary<=1U;
}
static void step(Machine *m, Input x)
{
    if (!valid(x) || !x.healthy) { m->state=FAULT; m->armed=0U; return; }
    if (m->state==FAULT) {
        if (x.clear && !x.enable && x.stationary) { m->state=STOP; m->armed=0U; }
        return; /* 即使解除成功，本拍也不能起动。 */
    }
    if (m->state!=STOP && m->state!=READY && m->state!=RUN) {
        m->state=FAULT; m->armed=0U; return;
    }
    if (!x.enable) { m->state=STOP; m->armed=1U; return; }
    if (x.clear) { m->state=STOP; m->armed=0U; return; }
    switch (m->state) {
    case STOP:
        if (m->armed && x.stationary) { m->state=READY; m->armed=0U; }
        break;
    case READY:
        if (x.start) m->state=RUN;
        break;
    case RUN: break;
    case FAULT: break;
    }
}
int main(void)
{
    Machine m={STOP,0U}; Input x={1U,1U,0U,1U,1U};
    step(&m,x); assert(m.state==STOP); /* 上电 START 无效，须先 OFF 握手。 */
    x.enable=0U; step(&m,x); assert(m.armed);
    x.enable=1U; step(&m,x); assert(m.state==READY);
    step(&m,x); assert(m.state==RUN);
    x.healthy=0U; step(&m,x); assert(m.state==FAULT);
    x.healthy=1U; step(&m,x); assert(m.state==FAULT);
    x.clear=1U; x.enable=0U; x.stationary=0U; step(&m,x); assert(m.state==FAULT);
    x.stationary=1U; step(&m,x); assert(m.state==STOP && !m.armed);
    x.clear=0U; x.enable=1U; step(&m,x); assert(m.state==STOP);
    x.enable=0U; step(&m,x); x.enable=1U; step(&m,x); assert(m.state==READY);
    x.start=2U; step(&m,x); assert(m.state==FAULT);
    x.start=0U; x.clear=1U; x.enable=0U; step(&m,x); assert(m.state==STOP);
    m.state=(State)99; step(&m,x); assert(m.state==FAULT);
    puts("STATE selftest PASS: guards, fault latch, explicit rearm; no actuation");
    return 0;
}
