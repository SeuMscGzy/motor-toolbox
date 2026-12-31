/* 离线范例 · 编码器跨零跟踪与二阶锁相测速
 * 12 位绝对式编码器，固定 5 kHz。连续两次采样之间轴转角的绝对值必须小于半圈。
 * 以计数为位置单位，两个离散极点均取 r = exp(−2π f T)。--csv 对应 f=40 Hz，--fast 对应 f=160 Hz。
 * 异常样本使状态复位。重新开始后位置只相对于本段，初始速度设为 0，估计稳定前不可作有效反馈。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

enum { CPR = 4096, FS = 5000 };

typedef struct {
    int previous;
    bool ready;
    double measure, position, speed;
} Tracker;

static bool track(Tracker *s, int code, double pole_hz, double *diff) {
    if (code < 0 || code >= CPR || !isfinite(pole_hz)
        || pole_hz < 1 || pole_hz > FS/4) {
        *s = (Tracker){0};
        return false;
    }
    if (!s->ready) {
        *s = (Tracker){code, true, code, code, 0};
        *diff = 0;
        return false;
    }
    int step = code - s->previous;
    if (step == CPR/2 || step == -CPR/2) {
        *s = (Tracker){0};
        return false;
    }
    if (step > CPR/2) step -= CPR;
    if (step < -CPR/2) step += CPR;
    double r = exp(-2 * acos(-1.0) * pole_hz / FS);
    double alpha = 1 - r*r, beta = (1-r)*(1-r);
    double predicted = s->position + s->speed / FS;
    double measured = s->measure + step;
    double innovation = measured - predicted;
    double updated = predicted + alpha*innovation;
    double speed = s->speed + FS*beta*innovation;  // count/s
    if (!isfinite(speed) || !isfinite(updated)) {
        *s = (Tracker){0};
        return false;
    }
    *s = (Tracker){code, true, measured, updated, speed};
    *diff = (double)step*FS;
    return true;
}

static void selftest(void) {
    Tracker s = {0};
    double diff = 0;
    for (int d = -1; d <= 1; d += 2) {
        s = (Tracker){0};
        for (int k = 0; k <= 1500; ++k) {
            int code = (CPR*2 + 4092 + d*3*k) % CPR;
            bool ok = track(&s, code, 40, &diff);
            assert(ok == (k > 0));
        }
        assert(fabs(s.speed - d*3*FS) < 1e-5);
        assert(fabs(s.position - (4092 + d*4500)) < 1e-6);
        assert(!track(&s, (s.previous + CPR/2) % CPR, 40, &diff) && !s.ready);
    }
    assert(!track(&s, -1, 40, &diff));
    assert(!track(&s, 42, NAN, &diff));
}

static int trace(int fast) {
    Tracker s = {0};
    double tau = 2 * acos(-1.0), diff = 0;
    puts("time_s,encoder,turns,rpm_ref,rpm_diff,rpm_pll,error_rpm");
    for (int k = 0; k < 2500; ++k) {
        double t = (double)k / FS, angle = 2*tau*t;
        double turns = .93 + .22*(1-cos(angle));
        double ref = .22 * 2*tau * sin(angle)*60;
        int code = (int)floor(turns*CPR + 0.5) % CPR;
        if (!track(&s, code, fast ? 160 : 40, &diff) && k > 0) return 1;
        double rpm = s.speed * 60 / CPR;
        printf("%.7f,%d,%.10f,%.9f,%.9f,%.9f,%.9f\n",
               t, code, s.position/CPR, ref, diff*60/CPR, rpm, rpm - ref);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS encoder_pll C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace(0);
    if (argc == 2 && strcmp(argv[1], "--fast") == 0) return trace(1);
    fprintf(stderr, "Usage: %s [--selftest|--csv|--fast]\n", argv[0]);
    return 2;
}
