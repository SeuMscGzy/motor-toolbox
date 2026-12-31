/* 离线范例 · 非对称加减速的梯形与三角形轨迹
 * 单轴点到点规划，起点和终点速度均为 0。使用机械转数、转/秒和转/秒²；加速与制动能力可不同。
 * --csv 为正向长行程，--short 为短行程，--reverse 为反向长行程。切换点取右侧加速度，未限制加加速度。
 * 仅处理合成记录，不访问硬件。时间列单位为秒。
 */
#include <assert.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct {
    double start, end, sign, up, down, peak;
    double t_up, t_cruise, total;
} Profile;
typedef struct { double pos, speed, accel; } Motion;

static bool plan(double start, double end, double vmax, double up, double down,
                 Profile *out) {
    if (!out || !isfinite(start) || !isfinite(end)
        || !(vmax > 0 && up > 0 && down > 0)
        || !isfinite(vmax) || !isfinite(up) || !isfinite(down)) return false;
    double distance = fabs(end - start);
    double peak = 0, ta = 0, tc = 0, total = 0;
    if (distance > 0) {
        // 三角形面积给出短行程峰值，较长行程的剩余距离由匀速段承担。
        double need = sqrt(2*distance / (1/up + 1/down));
        if (!(need > 0) || !isfinite(need)) return false;
        peak = fmin(vmax, need);
        ta = peak/up;
        double tb = peak/down;
        tc = need <= vmax ? 0 : fmax(0, distance/peak - (ta+tb)/2);
        total = ta + tc + tb;
        if (!(ta > 0 && tb > 0) || !isfinite(total)) return false;
    }
    *out = (Profile){start, end, end >= start ? 1 : -1, up, down, peak,
                     ta, tc, total};
    return true;
}

static bool evaluate(Profile p, double t, Motion *out) {
    if (!out || !isfinite(t) || t < 0) return false;
    double d = p.sign, v = p.peak;
    if (t < p.t_up) {
        *out = (Motion){p.start + d*p.up*t*t/2, d*p.up*t, d*p.up};
    } else if (t < p.t_up + p.t_cruise) {
        *out = (Motion){p.start + d*v*(t - p.t_up/2), d*v, 0};
    } else if (t < p.total) {
        double left = p.total - t;
        *out = (Motion){p.end - d*p.down*left*left/2, d*p.down*left, -d*p.down};
    } else {
        *out = (Motion){p.end, 0, 0};
    }
    return true;
}

static void selftest(void) {
    Profile p = {0};
    Motion m = {0};
    assert(plan(0, 4, 4, 16, 8, &p));
    assert(p.t_up == .25 && p.t_cruise == .625 && p.total == 1.375);
    assert(evaluate(p, .25, &m) && m.pos == .5 && m.speed == 4);
    assert(evaluate(p, .875, &m) && m.pos == 3 && m.speed == 4);
    assert(plan(1, .5, 4, 16, 8, &p) && p.t_cruise == 0);
    assert(evaluate(p, p.t_up, &m) && m.speed < 0 && fabs(m.speed+p.peak) < 1e-10);
    assert(evaluate(p, p.total, &m) && m.pos == .5 && m.speed == 0);
    assert(plan(2, 2, 4, 16, 8, &p) && p.total == 0);
    assert(!plan(2, 3, 4, 16, 0, &p) && !evaluate(p, NAN, &m));
}

static int trace(int mode) {
    Profile p;
    double end = mode == 1 ? .5 : (mode == 2 ? -4 : 4);
    if (!plan(0, end, 4, 16, 8, &p)) return 1;
    puts("time_s,position_turns,speed_rps,rpm_ref,accel_rps2,remaining_turns");
    for (int k = 0; k <= 1600; ++k) {
        double t = k/1000.0;
        Motion m;
        if (!evaluate(p, t, &m)) return 1;
        printf("%.4f,%.10f,%.10f,%.10f,%.10f,%.10f\n", t, m.pos, m.speed,
               60*m.speed, m.accel, end - m.pos);
    }
    return 0;
}

int main(int argc, char **argv) {
    if (argc == 2 && strcmp(argv[1], "--selftest") == 0) {
        selftest();
        puts("PASS motion_profile C99");
        return 0;
    }
    if (argc == 1 || (argc == 2 && strcmp(argv[1], "--csv") == 0))
        return trace(0);
    if (argc == 2 && strcmp(argv[1], "--short") == 0) return trace(1);
    if (argc == 2 && strcmp(argv[1], "--reverse") == 0) return trace(2);
    fprintf(stderr, "Usage: %s [--selftest|--csv|--short|--reverse]\n", argv[0]);
    return 2;
}
