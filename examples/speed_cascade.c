/* 离线范例 · 速度外环与电流内环的分频调度
 * 速度环 1 kHz，电流环用时间常数为 0.5 ms 的一阶闭环近似，以 10 kHz 更新。速度环输出在两次调度间保持。
 * 内部速度单位 rad/s，记录转为 r/min。负载转矩在正转期间施加。--step 绕过转速斜坡，保留 ±6 A 限流。
 * --fn8 和 --fn18 只改变设计固有频率，默认 12 Hz，保持同一斜坡。
 * 只模拟速度与转矩动态，未模拟逆变器、电压饱和或真实中断延迟。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum { DIV = 10 };
static const double TS = .0001, J = .0018, KT = .18, B = .0004;

typedef struct { double ref, integral, iq_ref; bool limited; } SpeedLoop;
typedef struct { double w, iq; } Plant;

static double clamp(double x, double limit) {
    return fmax(-limit, fmin(limit, x));
}

static bool outer(SpeedLoop *s, double command, double feedback, bool ramp, double fn_hz) {
    if (!(fn_hz >= 8 && fn_hz <= 24)) return false;
    if (!s || !isfinite(command) || !isfinite(feedback)
        || !isfinite(s->ref) || !isfinite(s->integral)) return false;
    double ts = DIV * TS, tau = 2*acos(-1.0);
    double ref = ramp ? s->ref + clamp(command - s->ref, 4000*tau/60*ts) : command;
    double wn = tau*fn_hz, zeta = .9;
    double kp = (2*zeta*wn*J - B)/KT, ki = wn*wn*J/KT;
    double error = ref - feedback;
    double request = kp*error + s->integral;
    if (!isfinite(request)) return false;
    double iq_ref = clamp(request, 6);
    double x = s->integral + ts*(ki*error + 70*(iq_ref - request));
    if (!isfinite(x)) return false;
    *s = (SpeedLoop){ref, x, iq_ref, fabs(request) > 6};
    return true;
}

static bool advance(Plant *p, double iq_ref, double load) {
    if (!p || !isfinite(load) || !isfinite(iq_ref) || fabs(iq_ref) > 6) return false;
    double iq = p->iq + (1-exp(-TS/.0005))*(iq_ref - p->iq);
    double torque = KT*(p->iq + iq)/2;
    double w = p->w + TS*(torque - B*p->w - load)/J;
    if (!isfinite(w) || !isfinite(iq)) return false;
    *p = (Plant){w, iq};
    return true;
}

static void selftest(void) {
    SpeedLoop s = {0};
    Plant p = {0};
    assert(outer(&s, 100, 0, true, 12) && fabs(s.ref*30/acos(-1.0) - 4) < 1e-9);
    assert(outer(&s, 100, 0, false, 12) && s.limited && s.iq_ref == 6);
    assert(!outer(&s, NAN, 0, true, 12) && s.iq_ref == 6);
    assert(!advance(&p, 7, 0));
    for (int k = 0; k < 15000; ++k) {
        if (k % DIV == 0) assert(outer(&s, 50, p.w, true, 12));
        assert(advance(&p, s.iq_ref, .3) && fabs(p.iq) <= 6);
    }
    assert(fabs(p.w - 50) < 1e-7);
    assert(fabs(KT*p.iq - .3 - B*p.w) < 1e-7);
}

static int trace(int step, double fn_hz) {
    SpeedLoop s = {0};
    Plant p = {0};
    double unit = 2*acos(-1.0)/60;
    puts("time_s,rpm_cmd,rpm_ref,rpm,iq_ref_A,iq_A,load_Nm,torque_Nm,limited");
    for (int k = 0; k < 10000; ++k) {
        double cmd = k < 500 ? 0 : (k < 6500 ? 600 : -300);
        double load = k >= 3200 && k < 5600 ? .45 : 0;
        if (k % DIV == 0 && !outer(&s, cmd*unit, p.w, !step, fn_hz)) return 1;
        printf("%.7f,%.0f,%.8f,%.8f,%.9f,%.9f,%.3f,%.9f,%d\n",
               k*TS, cmd, s.ref/unit, p.w/unit, s.iq_ref, p.iq, load,
               KT*p.iq, s.limited ? 1 : 0);
        if (!advance(&p, s.iq_ref, load)) return 1;
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS speed_cascade C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace(0, 12);
    if (argc == 2 && strcmp(argv[1], "--fn8") == 0) return trace(0, 8);
    if (argc == 2 && strcmp(argv[1], "--fn18") == 0) return trace(0, 18);
    if (argc == 2 && strcmp(argv[1], "--step") == 0) return trace(1, 12);
    fprintf(stderr, "Usage: %s [--selftest|--csv|--step|--fn8|--fn18]\n", argv[0]);
    return 2;
}
